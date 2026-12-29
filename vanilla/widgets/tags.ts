import { mount } from "../runtime";
import type { Handle } from "../runtime";
import {
  addTagValues,
  createFieldIds,
  createIdGenerator,
  isTagDelimiter,
  mergeDescribedBy,
  normalizeTagValue,
  normalizeTagValues,
  reconcileTagItems,
  removeTagAt,
  replaceTagValue,
  sameTagValues,
  splitTagInput,
  tagRemovedAnnouncement,
  tagUpdatedAnnouncement,
  tagsAddedAnnouncement,
  tagsClearedAnnouncement,
  tagsRestoredAnnouncement,
  tagValues,
  validateTag,
} from "@zpyoung/quirk-core";
import type {
  TagItem,
  TagRejection,
  TagsInputOptions as CoreTagsInputOptions,
} from "@zpyoung/quirk-core";

export type { TagItem, TagRejection } from "@zpyoung/quirk-core";

export interface TagsInputOptions extends CoreTagsInputOptions {
  onValueChange?: (value: string[]) => void;
  onInputChange?: (value: string) => void;
  onInvalid?: (rejection: TagRejection) => void;
}

export interface TagsInputHandle extends Handle<TagsInputOptions, HTMLElement> {
  addTag(tag: string): TagsInputHandle;
  removeTag(tag: string): TagsInputHandle;
  clearTags(): TagsInputHandle;
  getValue(): string[];
  reset(): TagsInputHandle;
}

type PendingFocus =
  | { type: "input" }
  | { type: "tag"; key: string }
  | { type: "editor"; key: string };
type RestoreFocus = {
  kind: "input" | "tag" | "remove" | "editor";
  key?: string;
  start: number | null;
  end: number | null;
};

const nextTagsId = createIdGenerator("q-tags-input");

function makeEl(
  doc: Document,
  tag: string,
  className?: string,
  part?: string,
): HTMLElement {
  const el = doc.createElement(tag);
  if (className) el.className = className;
  if (part) el.dataset.qPart = part;
  return el;
}

export function createTagsInput(
  options: TagsInputOptions,
  element?: HTMLElement,
): TagsInputHandle {
  const host = element ?? document.createElement("div");
  const generatedId = nextTagsId();
  let counter = 0;
  const makeKey = () => `q-tag-${generatedId}-${++counter}`;
  let uncontrolledItems = reconcileTagItems(
    [],
    normalizeTagValues(options.defaultValue),
    makeKey,
  );
  let controlledItems: TagItem[] = [];
  let draft = "";
  let editingKey: string | null = null;
  let editDraft = "";
  let internalError: string | null = null;
  let announcement = "";
  let composing = false;
  let editComposing = false;
  let escapeCancel = false;
  let rendering = false;
  let pendingFocus: PendingFocus | null = null;
  let emitRef: (name: string, detail: unknown) => boolean = () => true;
  let currentInput: HTMLInputElement | null = null;
  let currentEditor: HTMLInputElement | null = null;
  let tagEls = new Map<string, HTMLElement>();
  let removeEls = new Map<string, HTMLButtonElement>();
  const controlled = () => options.value != null;
  const displayItems = (): TagItem[] => {
    if (controlled()) {
      controlledItems = reconcileTagItems(
        controlledItems,
        normalizeTagValues(options.value),
        makeKey,
      );
      return controlledItems;
    }
    return uncontrolledItems;
  };
  const rules = () => ({
    maxTags: options.maxTags,
    maxTagLength: options.maxTagLength,
    allowDuplicates: options.allowDuplicates,
  });
  const emitValue = (values: string[]) => {
    options.onValueChange?.(values);
    emitRef("valueChange", values);
  };
  const emitInput = (value: string) => {
    options.onInputChange?.(value);
    emitRef("inputChange", value);
  };
  const emitInvalid = (rejection: TagRejection) => {
    options.onInvalid?.(rejection);
    emitRef("invalid", rejection);
  };
  const commitItems = (next: TagItem[], message?: string) => {
    const before = tagValues(displayItems());
    if (!controlled()) uncontrolledItems = next;
    const values = tagValues(next);
    if (!sameTagValues(before, values)) emitValue(values);
    if (message) announcement = message;
  };
  function processCandidates(text: string): void {
    if (options.disabled || options.readOnly) return;
    const candidates = splitTagInput(text, options.delimiters);
    if (candidates.length === 0) return;
    const result = addTagValues(displayItems(), candidates, rules(), makeKey);
    const leftover = result.rejections.map((r) => r.value).join(", ");
    for (const rejection of result.rejections) emitInvalid(rejection);
    if (result.added.length > 0) {
      commitItems(
        result.items,
        tagsAddedAnnouncement(result.added, result.items.length),
      );
      internalError = result.rejections[0]?.message ?? null;
    } else if (result.rejections[0]) {
      // The visible error element is role="alert"; mirroring the same text
      // into the polite live region would announce (and render) it twice.
      internalError = result.rejections[0].message;
    }
    if (leftover !== draft) {
      draft = leftover;
      emitInput(leftover);
    }
    pendingFocus = { type: "input" };
    render();
  }
  function focusTagByIndex(index: number): void {
    const item = displayItems()[index];
    if (item) tagEls.get(item.key)?.focus();
  }
  function removeAt(index: number, focus: "neighbor" | "input"): void {
    const current = displayItems();
    const item = current[index];
    if (!item || options.disabled || options.readOnly) return;
    const next = removeTagAt(current, index);
    if (editingKey === item.key) editingKey = null;
    commitItems(next, tagRemovedAnnouncement(item.value, next.length));
    internalError = null;
    pendingFocus =
      focus === "input" || next.length === 0
        ? { type: "input" }
        : { type: "tag", key: next[Math.min(index, next.length - 1)].key };
    render();
  }
  function startEdit(index: number): void {
    const item = displayItems()[index];
    if (!item || options.disabled || options.readOnly) return;
    escapeCancel = false;
    internalError = null;
    editDraft = item.value;
    editingKey = item.key;
    pendingFocus = { type: "editor", key: item.key };
    render();
  }
  function cancelEdit(): void {
    const key = editingKey;
    editingKey = null;
    if (key) pendingFocus = { type: "tag", key };
    render();
  }
  function commitEdit(): void {
    const current = displayItems();
    const index = current.findIndex((item) => item.key === editingKey);
    if (index < 0 || !editingKey) {
      editingKey = null;
      render();
      return;
    }
    const original = current[index];
    const nextValue = normalizeTagValue(editDraft);
    if (!nextValue || nextValue === original.value) {
      editingKey = null;
      if (nextValue === original.value)
        pendingFocus = { type: "tag", key: original.key };
      render();
      return;
    }
    const others = tagValues(current.filter((_, i) => i !== index));
    const rejection = validateTag(nextValue, others, rules());
    if (rejection) {
      emitInvalid(rejection);
      internalError = rejection.message;
      render();
      return;
    }
    const next = replaceTagValue(current, index, nextValue);
    editingKey = null;
    internalError = null;
    commitItems(next, tagUpdatedAnnouncement(nextValue));
    pendingFocus = { type: "tag", key: original.key };
    render();
  }
  function restoreFromReset(): void {
    const targetValues = normalizeTagValues(
      controlled() ? options.value : options.defaultValue,
    );
    const currentValues = tagValues(displayItems());
    const wasEditing = editingKey !== null;
    editingKey = null;
    if (draft !== "") {
      draft = "";
      emitInput("");
    }
    internalError = null;
    if (!controlled()) {
      uncontrolledItems = reconcileTagItems(
        uncontrolledItems,
        targetValues,
        makeKey,
      );
    }
    if (!sameTagValues(currentValues, targetValues)) emitValue(targetValues);
    announcement = tagsRestoredAnnouncement(targetValues.length);
    if (wasEditing) pendingFocus = { type: "input" };
    render();
  }
  function clearTags(): void {
    if (options.disabled || options.readOnly || displayItems().length === 0)
      return;
    editingKey = null;
    internalError = null;
    commitItems([], tagsClearedAnnouncement());
    pendingFocus = { type: "input" };
    render();
  }
  function tagKeyDown(index: number, e: KeyboardEvent): void {
    if (options.disabled) return;
    const last = displayItems().length - 1;
    if (e.key === "ArrowRight") {
      e.preventDefault();
      if (index < last) focusTagByIndex(index + 1);
      else currentInput?.focus();
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      if (index > 0) focusTagByIndex(index - 1);
      else currentInput?.focus();
    } else if (e.key === "Home") {
      e.preventDefault();
      focusTagByIndex(0);
    } else if (e.key === "End") {
      e.preventDefault();
      focusTagByIndex(last);
    } else if (e.key === "Enter" || e.key === "F2") {
      if (!options.readOnly) {
        e.preventDefault();
        startEdit(index);
      }
    } else if (e.key === "Backspace" || e.key === "Delete") {
      if (!options.readOnly) {
        e.preventDefault();
        removeAt(index, "neighbor");
      }
    } else if (e.key === "Escape") {
      e.preventDefault();
      currentInput?.focus();
    }
  }
  function render(): void {
    const o = options;
    const items = displayItems();
    if (editingKey && !items.some((item) => item.key === editingKey))
      editingKey = null;
    const ids = createFieldIds(o.id ?? generatedId);
    const doc = host.ownerDocument;
    const displayedError = o.error || internalError || undefined;
    const describedBy = mergeDescribedBy(
      o.describedBy,
      o.hint ? ids.hintId : undefined,
      displayedError ? ids.errorId : undefined,
    );
    const state = displayedError
      ? "error"
      : o.disabled
        ? "disabled"
        : o.readOnly
          ? "readonly"
          : editingKey
            ? "editing"
            : "valid";
    host.className = [
      "q-tags-input",
      o.disabled ? "q-tags-input--disabled" : undefined,
      o.readOnly ? "q-tags-input--readonly" : undefined,
      displayedError ? "q-tags-input--error" : undefined,
      editingKey ? "q-tags-input--editing" : undefined,
      o.className || undefined,
    ]
      .filter(Boolean)
      .join(" ");
    host.dataset.qComponent = "TagsInput";
    host.dataset.qPart = "root";
    host.dataset.state = state;
    let restore: RestoreFocus | null = null;
    const active = doc.activeElement as HTMLElement | null;
    if (active && host.contains(active)) {
      const inputEl = active as HTMLInputElement;
      const sel = () =>
        typeof inputEl.selectionStart === "number"
          ? { start: inputEl.selectionStart, end: inputEl.selectionEnd }
          : { start: null, end: null };
      if (active === currentInput) restore = { kind: "input", ...sel() };
      else if (active === currentEditor && editingKey)
        restore = { kind: "editor", key: editingKey, ...sel() };
      else {
        for (const [key, el] of tagEls)
          if (active === el)
            restore = { kind: "tag", key, start: null, end: null };
        for (const [key, el] of removeEls)
          if (active === el)
            restore = { kind: "remove", key, start: null, end: null };
      }
    }
    tagEls = new Map();
    removeEls = new Map();
    currentEditor = null;
    const children: Node[] = [];
    if (o.label) {
      const labelEl = makeEl(
        doc,
        "label",
        "q-tags-input__label",
        "label",
      ) as HTMLLabelElement;
      labelEl.htmlFor = ids.id;
      labelEl.appendChild(doc.createTextNode(o.label));
      if (o.required) {
        const marker = makeEl(doc, "span", "q-tags-input__required");
        marker.setAttribute("aria-hidden", "true");
        marker.textContent = "*";
        labelEl.appendChild(marker);
      }
      children.push(labelEl);
    }
    const box = makeEl(doc, "div", "q-tags-input__box", "box");
    box.addEventListener("click", (e) => {
      if (e.target === box) currentInput?.focus();
    });
    items.forEach((item, index) => {
      const tag = makeEl(doc, "span", "q-tags-input__tag", "tag");
      tag.dataset.index = String(index);
      tag.dataset.value = item.value;
      if (!o.disabled) tag.tabIndex = -1;
      tag.addEventListener("keydown", (e) => tagKeyDown(index, e));
      tag.addEventListener("dblclick", () => startEdit(index));
      tagEls.set(item.key, tag);
      if (editingKey === item.key) {
        const editor = makeEl(
          doc,
          "input",
          "q-tags-input__editor",
          "tag-editor",
        ) as HTMLInputElement;
        editor.type = "text";
        editor.value = editDraft;
        editor.disabled = !!o.disabled;
        editor.readOnly = !!o.readOnly;
        editor.setAttribute("aria-label", `Edit tag ${item.value}`);
        currentEditor = editor;
        editor.addEventListener("input", () => {
          editDraft = editor.value;
        });
        editor.addEventListener("compositionstart", () => {
          editComposing = true;
        });
        editor.addEventListener("compositionend", () => {
          editComposing = false;
        });
        editor.addEventListener("keydown", (e) => {
          e.stopPropagation();
          if (editComposing || e.isComposing || e.keyCode === 229) return;
          if (e.key === "Enter") {
            e.preventDefault();
            escapeCancel = true;
            commitEdit();
            escapeCancel = false;
          } else if (e.key === "Escape") {
            e.preventDefault();
            escapeCancel = true;
            cancelEdit();
          }
        });
        editor.addEventListener("blur", () => {
          if (rendering || escapeCancel) {
            escapeCancel = false;
            return;
          }
          if (editingKey === item.key) commitEdit();
        });
        tag.appendChild(editor);
      } else {
        const text = makeEl(doc, "span", "q-tags-input__tag-text", "tag-text");
        text.textContent = item.value;
        tag.appendChild(text);
        if (!o.readOnly) {
          const btn = makeEl(
            doc,
            "button",
            "q-tags-input__remove",
            "remove",
          ) as HTMLButtonElement;
          btn.type = "button";
          btn.disabled = !!o.disabled;
          btn.setAttribute("aria-label", `Remove tag ${item.value}`);
          btn.textContent = "×";
          btn.addEventListener("click", () => removeAt(index, "neighbor"));
          btn.addEventListener("keydown", (e) => {
            e.stopPropagation();
            if (
              e.key === "ArrowRight" ||
              e.key === "ArrowLeft" ||
              e.key === "Home" ||
              e.key === "End" ||
              e.key === "Escape" ||
              e.key === "Backspace" ||
              e.key === "Delete"
            ) {
              tagKeyDown(index, e);
            }
          });
          removeEls.set(item.key, btn);
          tag.appendChild(btn);
        }
      }
      box.appendChild(tag);
    });
    const input = makeEl(
      doc,
      "input",
      "q-tags-input__input",
      "control",
    ) as HTMLInputElement;
    input.type = "text";
    input.id = ids.id;
    if (o.placeholder !== undefined)
      input.setAttribute("placeholder", o.placeholder);
    input.value = draft;
    input.disabled = !!o.disabled;
    input.readOnly = !!o.readOnly;
    if (o.required) input.setAttribute("aria-required", "true");
    if (displayedError) input.setAttribute("aria-invalid", "true");
    if (describedBy) input.setAttribute("aria-describedby", describedBy);
    if (!o.label) input.setAttribute("aria-label", "Tags");
    input.setAttribute("autocomplete", "off");
    currentInput = input;
    input.addEventListener("input", () => {
      draft = input.value;
      emitInput(draft);
      if (internalError) {
        internalError = null;
        render();
      }
    });
    input.addEventListener("keydown", (e) => {
      if (o.disabled || o.readOnly) return;
      if (composing || e.isComposing || e.keyCode === 229) return;
      if (e.key === "Enter") {
        e.preventDefault();
        processCandidates(draft);
      } else if (isTagDelimiter(e.key, o.delimiters)) {
        e.preventDefault();
        processCandidates(draft);
      } else if (
        e.key === "Backspace" &&
        draft === "" &&
        displayItems().length > 0
      ) {
        e.preventDefault();
        removeAt(displayItems().length - 1, "input");
      } else if (
        e.key === "ArrowLeft" &&
        draft === "" &&
        displayItems().length > 0
      ) {
        e.preventDefault();
        focusTagByIndex(displayItems().length - 1);
      } else if (e.key === "Escape" && draft !== "") {
        e.preventDefault();
        draft = "";
        emitInput("");
        internalError = null;
        render();
      }
    });
    input.addEventListener("compositionstart", () => {
      composing = true;
    });
    input.addEventListener("compositionend", () => {
      composing = false;
    });
    input.addEventListener("paste", (e) => {
      if (o.disabled || o.readOnly) return;
      const text = e.clipboardData?.getData("text/plain") ?? "";
      if (!text) return;
      e.preventDefault();
      draft = input.value;
      const start = input.selectionStart ?? draft.length;
      const end = input.selectionEnd ?? start;
      processCandidates(draft.slice(0, start) + text + draft.slice(end));
    });
    input.addEventListener("blur", () => {
      if (rendering || o.addOnBlur === false || composing) return;
      draft = input.value;
      if (draft.trim()) processCandidates(draft);
    });
    box.appendChild(input);
    if (o.name) {
      for (const item of items) {
        const hidden = makeEl(
          doc,
          "input",
          undefined,
          "hidden-value",
        ) as HTMLInputElement;
        hidden.type = "hidden";
        hidden.name = o.name;
        if (o.form) hidden.setAttribute("form", o.form);
        hidden.value = item.value;
        hidden.disabled = !!o.disabled;
        box.appendChild(hidden);
      }
    }
    children.push(box);
    if (o.hint) {
      const hintEl = makeEl(doc, "p", "q-tags-input__hint", "hint");
      hintEl.id = ids.hintId;
      hintEl.textContent = o.hint;
      children.push(hintEl);
    }
    const errorEl = makeEl(doc, "p", "q-tags-input__error", "error");
    errorEl.id = ids.errorId;
    if (displayedError) errorEl.setAttribute("role", "alert");
    errorEl.textContent = displayedError ?? "";
    children.push(errorEl);
    const liveEl = makeEl(doc, "p", "q-visually-hidden", "live");
    liveEl.id = `${ids.id}-live`;
    liveEl.setAttribute("aria-live", "polite");
    liveEl.textContent = announcement;
    children.push(liveEl);
    function applyFocus(restore: RestoreFocus | null): void {
      const pending = pendingFocus;
      pendingFocus = null;
      if (pending) {
        if (pending.type === "input") currentInput?.focus();
        else if (pending.type === "tag") tagEls.get(pending.key)?.focus();
        else if (pending.type === "editor" && currentEditor) {
          currentEditor.focus();
          currentEditor.select();
        }
        return;
      }
      if (!restore) return;
      if (restore.kind === "input" && currentInput) {
        currentInput.focus();
        if (restore.start != null && restore.end != null) {
          currentInput.setSelectionRange(restore.start, restore.end);
        }
      } else if (restore.kind === "tag" && restore.key) {
        tagEls.get(restore.key)?.focus();
      } else if (restore.kind === "remove" && restore.key) {
        removeEls.get(restore.key)?.focus();
      } else if (restore.kind === "editor" && currentEditor) {
        currentEditor.focus();
        if (restore.start != null && restore.end != null) {
          currentEditor.setSelectionRange(restore.start, restore.end);
        }
      }
    }
    rendering = true;
    host.replaceChildren(...children);
    rendering = false;
    applyFocus(restore);
  }
  const handle = mount(host, options, !element, (ctx) => {
    emitRef = (name, detail) => ctx.emit(name, detail);
    ctx.listen(
      host.ownerDocument,
      "reset",
      (event: Event) => {
        const doc = host.ownerDocument;
        const targetForm = options.form
          ? doc.getElementById(options.form)
          : host.closest("form");
        if (targetForm && event.target === targetForm) {
          queueMicrotask(() => restoreFromReset());
        }
      },
      { capture: true },
    );
    ctx.onUpdate(() => {
      render();
    });
    render();
  });
  const enriched = Object.assign(handle, {
    addTag(tag: string): TagsInputHandle {
      processCandidates(tag);
      return enriched;
    },
    removeTag(tag: string): TagsInputHandle {
      const index = displayItems().findIndex((item) => item.value === tag);
      if (index >= 0) removeAt(index, "neighbor");
      return enriched;
    },
    clearTags(): TagsInputHandle {
      clearTags();
      return enriched;
    },
    getValue(): string[] {
      return tagValues(displayItems());
    },
    reset(): TagsInputHandle {
      restoreFromReset();
      return enriched;
    },
    focus(): void {
      currentInput?.focus();
    },
  }) as TagsInputHandle;
  return enriched;
}
