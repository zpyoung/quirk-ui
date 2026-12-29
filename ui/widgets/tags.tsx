import { useEffect, useId, useMemo, useRef, useState } from "react";
import type {
  HTMLProps,
  KeyboardEvent as ReactKeyboardEvent,
  Ref,
} from "react";
import {
  addTagValues,
  createFieldIds,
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
  TagsInputOptions,
} from "@zpyoung/quirk-core";
import { cx } from "../cx";

export type { TagItem, TagRejection } from "@zpyoung/quirk-core";

type PendingFocus =
  | { type: "input" }
  | { type: "tag"; key: string }
  | { type: "editor"; key: string };

export interface TagsInputProps
  extends
    Omit<HTMLProps<HTMLDivElement>, "onInvalid">,
    Omit<TagsInputOptions, "value" | "defaultValue" | "id" | "className"> {
  id?: string;
  className?: string;
  value?: readonly string[];
  defaultValue?: readonly string[];
  ref?: Ref<HTMLDivElement>;
  onValueChange?: (value: string[]) => void;
  onInputChange?: (value: string) => void;
  onInvalid?: (rejection: TagRejection) => void;
}

export function TagsInput(props: TagsInputProps) {
  const {
    label,
    hint,
    error,
    describedBy,
    name,
    form,
    placeholder,
    value,
    defaultValue,
    required,
    disabled,
    readOnly,
    maxTags,
    maxTagLength,
    allowDuplicates,
    delimiters,
    addOnBlur,
    className,
    style,
    onValueChange,
    onInputChange,
    onInvalid,
    ref,
    id,
    "aria-describedby": ariaDescribedBy,
    "aria-label": ariaLabel,
    ...rest
  } = props;
  const uid = useId().replace(/[^A-Za-z0-9_-]/g, "");
  const ids = createFieldIds(id ?? `q-tags-${uid}`);
  const liveId = `${ids.id}-live`;
  const counterRef = useRef(0);
  const makeKeyRef = useRef(() => `q-tag-${uid}-${++counterRef.current}`);
  const makeKey = makeKeyRef.current;
  const commitOnBlur = addOnBlur !== false;
  const rules = { maxTags, maxTagLength, allowDuplicates };
  const controlled = value != null;
  const controlledRef = useRef<TagItem[]>([]);
  const valueKey = controlled ? JSON.stringify(normalizeTagValues(value)) : "";
  const controlledItems = useMemo(() => {
    if (!controlled) return controlledRef.current;
    const reconciled = reconcileTagItems(
      controlledRef.current,
      normalizeTagValues(value),
      makeKey,
    );
    controlledRef.current = reconciled;
    return reconciled;
  }, [valueKey]);
  const [uncontrolledItems, setUncontrolledItems] = useState(() =>
    reconcileTagItems([], normalizeTagValues(defaultValue), makeKey),
  );
  const items = controlled ? controlledItems : uncontrolledItems;
  const [draft, setDraftState] = useState("");
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState("");
  const [internalError, setInternalError] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const draftRef = useRef("");
  const editDraftRef = useRef("");
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const rootRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const editorRef = useRef<HTMLInputElement | null>(null);
  const tagRefs = useRef<Map<string, HTMLElement>>(new Map());
  const pendingFocusRef = useRef<PendingFocus | null>(null);
  const composingRef = useRef(false);
  const editComposingRef = useRef(false);
  const escapeCancelRef = useRef(false);
  const setDraft = (next: string) => {
    draftRef.current = next;
    setDraftState(next);
  };
  const setEditDraftValue = (next: string) => {
    editDraftRef.current = next;
    setEditDraft(next);
  };
  const displayedError = error || internalError || undefined;
  const describedByMerged = mergeDescribedBy(
    describedBy,
    ariaDescribedBy,
    hint ? ids.hintId : undefined,
    displayedError ? ids.errorId : undefined,
  );
  const commitItems = (next: TagItem[], message?: string) => {
    if (!controlled) setUncontrolledItems(next);
    const nextValues = tagValues(next);
    if (!sameTagValues(nextValues, tagValues(itemsRef.current))) {
      onValueChange?.(nextValues);
    }
    if (message) setAnnouncement(message);
  };
  const processCandidates = (text: string) => {
    if (disabled || readOnly) return;
    const candidates = splitTagInput(text, delimiters);
    if (candidates.length === 0) return;
    const current = itemsRef.current;
    const result = addTagValues(current, candidates, rules, makeKey);
    const leftover = result.rejections.map((r) => r.value).join(", ");
    for (const rejection of result.rejections) onInvalid?.(rejection);
    if (result.added.length > 0) {
      commitItems(
        result.items,
        tagsAddedAnnouncement(result.added, result.items.length),
      );
      setInternalError(result.rejections[0]?.message ?? null);
    } else if (result.rejections[0]) {
      // The visible error element is role="alert"; mirroring the same text
      // into the polite live region would announce (and render) it twice.
      setInternalError(result.rejections[0].message);
    }
    if (leftover !== draftRef.current) {
      setDraft(leftover);
      onInputChange?.(leftover);
    }
    pendingFocusRef.current = { type: "input" };
  };
  const focusTagByIndex = (index: number) => {
    const item = itemsRef.current[index];
    if (item) tagRefs.current.get(item.key)?.focus();
  };
  const removeAt = (index: number, focus: "neighbor" | "input") => {
    const current = itemsRef.current;
    const item = current[index];
    if (!item || disabled || readOnly) return;
    const next = removeTagAt(current, index);
    if (editingKey === item.key) setEditingKey(null);
    commitItems(next, tagRemovedAnnouncement(item.value, next.length));
    setInternalError(null);
    pendingFocusRef.current =
      focus === "input" || next.length === 0
        ? { type: "input" }
        : { type: "tag", key: next[Math.min(index, next.length - 1)].key };
  };
  const startEdit = (index: number) => {
    const item = itemsRef.current[index];
    if (!item || disabled || readOnly) return;
    escapeCancelRef.current = false;
    setInternalError(null);
    setEditDraftValue(item.value);
    setEditingKey(item.key);
    pendingFocusRef.current = { type: "editor", key: item.key };
  };
  const cancelEdit = () => {
    const key = editingKey;
    setEditingKey(null);
    if (key) pendingFocusRef.current = { type: "tag", key };
  };
  const commitEdit = () => {
    const current = itemsRef.current;
    const index = current.findIndex((item) => item.key === editingKey);
    if (index < 0 || !editingKey) {
      setEditingKey(null);
      return;
    }
    const original = current[index];
    const nextValue = normalizeTagValue(editDraftRef.current);
    if (!nextValue || nextValue === original.value) {
      setEditingKey(null);
      if (nextValue === original.value) {
        pendingFocusRef.current = { type: "tag", key: original.key };
      }
      return;
    }
    const others = tagValues(current.filter((_, i) => i !== index));
    const rejection = validateTag(nextValue, others, rules);
    if (rejection) {
      onInvalid?.(rejection);
      setInternalError(rejection.message);
      return;
    }
    const next = replaceTagValue(current, index, nextValue);
    setEditingKey(null);
    setInternalError(null);
    commitItems(next, tagUpdatedAnnouncement(nextValue));
    pendingFocusRef.current = { type: "tag", key: original.key };
  };
  const isComposing = (
    native: { isComposing?: boolean; keyCode?: number },
    flag: boolean,
  ) => flag || native.isComposing === true || native.keyCode === 229;
  const onInputKeyDown = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (disabled || readOnly) return;
    if (isComposing(e.nativeEvent, composingRef.current)) return;
    if (e.key === "Enter") {
      e.preventDefault();
      processCandidates(draftRef.current);
    } else if (isTagDelimiter(e.key, delimiters)) {
      e.preventDefault();
      processCandidates(draftRef.current);
    } else if (
      e.key === "Backspace" &&
      draftRef.current === "" &&
      itemsRef.current.length > 0
    ) {
      e.preventDefault();
      removeAt(itemsRef.current.length - 1, "input");
    } else if (
      e.key === "ArrowLeft" &&
      draftRef.current === "" &&
      itemsRef.current.length > 0
    ) {
      e.preventDefault();
      focusTagByIndex(itemsRef.current.length - 1);
    } else if (e.key === "Escape" && draftRef.current !== "") {
      e.preventDefault();
      setDraft("");
      onInputChange?.("");
      setInternalError(null);
    }
  };
  const onTagKeyDown =
    (index: number) => (e: ReactKeyboardEvent<HTMLElement>) => {
      if (disabled) return;
      const last = itemsRef.current.length - 1;
      if (e.key === "ArrowRight") {
        e.preventDefault();
        if (index < last) focusTagByIndex(index + 1);
        else inputRef.current?.focus();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        if (index > 0) focusTagByIndex(index - 1);
        else inputRef.current?.focus();
      } else if (e.key === "Home") {
        e.preventDefault();
        focusTagByIndex(0);
      } else if (e.key === "End") {
        e.preventDefault();
        focusTagByIndex(last);
      } else if (e.key === "Enter" || e.key === "F2") {
        if (!readOnly) {
          e.preventDefault();
          startEdit(index);
        }
      } else if (e.key === "Backspace" || e.key === "Delete") {
        if (!readOnly) {
          e.preventDefault();
          removeAt(index, "neighbor");
        }
      } else if (e.key === "Escape") {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
  const onRemoveKeyDown =
    (index: number) => (e: ReactKeyboardEvent<HTMLButtonElement>) => {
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
        onTagKeyDown(index)(e);
      }
    };
  const restoreRef = useRef(() => {});
  restoreRef.current = () => {
    const targetValues = normalizeTagValues(controlled ? value : defaultValue);
    const currentValues = tagValues(itemsRef.current);
    const wasEditing = editingKey !== null;
    setEditingKey(null);
    if (draftRef.current !== "") {
      setDraft("");
      onInputChange?.("");
    }
    setInternalError(null);
    if (!controlled) {
      setUncontrolledItems(
        reconcileTagItems(itemsRef.current, targetValues, makeKey),
      );
    }
    if (!sameTagValues(currentValues, targetValues)) {
      onValueChange?.(targetValues);
    }
    setAnnouncement(tagsRestoredAnnouncement(targetValues.length));
    if (wasEditing) pendingFocusRef.current = { type: "input" };
  };
  useEffect(() => {
    const doc = rootRef.current?.ownerDocument;
    if (!doc) return;
    const handler = (event: globalThis.Event) => {
      const targetForm = form
        ? doc.getElementById(form)
        : rootRef.current?.closest("form");
      if (targetForm && event.target === targetForm) {
        queueMicrotask(() => restoreRef.current());
      }
    };
    doc.addEventListener("reset", handler, true);
    return () => doc.removeEventListener("reset", handler, true);
  }, [form]);
  useEffect(() => {
    const pending = pendingFocusRef.current;
    if (!pending) return;
    pendingFocusRef.current = null;
    if (pending.type === "input") inputRef.current?.focus();
    else if (pending.type === "tag") tagRefs.current.get(pending.key)?.focus();
    else if (pending.type === "editor") {
      const editor = editorRef.current;
      if (editor) {
        editor.focus();
        editor.select();
      }
    }
  });
  const apiRef = useRef({
    addTag: (tag: string) => processCandidates(tag),
    removeTag: (tag: string) => {
      const index = itemsRef.current.findIndex((item) => item.value === tag);
      if (index >= 0) removeAt(index, "neighbor");
    },
    clearTags: () => {
      if (disabled || readOnly || itemsRef.current.length === 0) return;
      commitItems([], tagsClearedAnnouncement());
      setInternalError(null);
      setEditingKey(null);
      pendingFocusRef.current = { type: "input" };
    },
    getValue: () => tagValues(itemsRef.current),
    reset: () => restoreRef.current(),
  });
  apiRef.current = {
    addTag: (tag: string) => processCandidates(tag),
    removeTag: (tag: string) => {
      const index = itemsRef.current.findIndex((item) => item.value === tag);
      if (index >= 0) removeAt(index, "neighbor");
    },
    clearTags: () => {
      if (disabled || readOnly || itemsRef.current.length === 0) return;
      commitItems([], tagsClearedAnnouncement());
      setInternalError(null);
      setEditingKey(null);
      pendingFocusRef.current = { type: "input" };
    },
    getValue: () => tagValues(itemsRef.current),
    reset: () => restoreRef.current(),
  };
  useEffect(() => {
    const el = rootRef.current as unknown as Record<string, unknown> | null;
    if (!el) return;
    el.addTag = (tag: string) => apiRef.current.addTag(tag);
    el.removeTag = (tag: string) => apiRef.current.removeTag(tag);
    el.clearTags = () => apiRef.current.clearTags();
    el.getValue = () => apiRef.current.getValue();
    el.reset = () => apiRef.current.reset();
    el.focus = () => inputRef.current?.focus();
    return () => {
      delete el.addTag;
      delete el.removeTag;
      delete el.clearTags;
      delete el.getValue;
      delete el.reset;
    };
  }, []);
  const setRootRef = (el: HTMLDivElement | null) => {
    rootRef.current = el;
    if (typeof ref === "function") {
      (ref as (el: HTMLDivElement | null) => void)(el);
    } else if (ref && typeof ref === "object") {
      (ref as { current: HTMLDivElement | null }).current = el;
    }
  };
  const state = displayedError
    ? "error"
    : disabled
      ? "disabled"
      : readOnly
        ? "readonly"
        : editingKey
          ? "editing"
          : "valid";
  return (
    <div
      {...rest}
      ref={setRootRef}
      className={cx(
        "q-tags-input",
        disabled && "q-tags-input--disabled",
        readOnly && "q-tags-input--readonly",
        displayedError && "q-tags-input--error",
        editingKey && "q-tags-input--editing",
        className,
      )}
      style={style}
      data-q-component="TagsInput"
      data-q-part="root"
      data-state={state}
    >
      {label ? (
        <label
          className="q-tags-input__label"
          htmlFor={ids.id}
          data-q-part="label"
        >
          {label}
          {required ? (
            <span className="q-tags-input__required" aria-hidden="true">
              *
            </span>
          ) : null}
        </label>
      ) : null}
      <div
        className="q-tags-input__box"
        data-q-part="box"
        onClick={(e) => {
          if (e.target === e.currentTarget) inputRef.current?.focus();
        }}
      >
        {items.map((item, index) => (
          <span
            key={item.key}
            ref={(el) => {
              if (el) tagRefs.current.set(item.key, el);
              else tagRefs.current.delete(item.key);
            }}
            className="q-tags-input__tag"
            data-q-part="tag"
            data-index={index}
            data-value={item.value}
            tabIndex={disabled ? undefined : -1}
            onKeyDown={onTagKeyDown(index)}
            onDoubleClick={() => startEdit(index)}
          >
            {editingKey === item.key ? (
              <input
                ref={editorRef}
                className="q-tags-input__editor"
                data-q-part="tag-editor"
                type="text"
                value={editDraft}
                disabled={disabled}
                readOnly={readOnly}
                aria-label={`Edit tag ${item.value}`}
                onChange={(e) => {
                  setEditDraftValue(e.target.value);
                }}
                onKeyDown={(e) => {
                  e.stopPropagation();
                  if (isComposing(e.nativeEvent, editComposingRef.current))
                    return;
                  if (e.key === "Enter") {
                    e.preventDefault();
                    escapeCancelRef.current = true;
                    commitEdit();
                    escapeCancelRef.current = false;
                  } else if (e.key === "Escape") {
                    e.preventDefault();
                    escapeCancelRef.current = true;
                    cancelEdit();
                  }
                }}
                onCompositionStart={() => {
                  editComposingRef.current = true;
                }}
                onCompositionEnd={() => {
                  editComposingRef.current = false;
                }}
                onBlur={() => {
                  if (escapeCancelRef.current) {
                    escapeCancelRef.current = false;
                    return;
                  }
                  if (editingKey === item.key) commitEdit();
                }}
              />
            ) : (
              <>
                <span className="q-tags-input__tag-text" data-q-part="tag-text">
                  {item.value}
                </span>
                {readOnly ? null : (
                  <button
                    type="button"
                    className="q-tags-input__remove"
                    data-q-part="remove"
                    aria-label={`Remove tag ${item.value}`}
                    disabled={disabled}
                    onClick={() => removeAt(index, "neighbor")}
                    onKeyDown={onRemoveKeyDown(index)}
                  >
                    ×
                  </button>
                )}
              </>
            )}
          </span>
        ))}
        <input
          ref={inputRef}
          id={ids.id}
          className="q-tags-input__input"
          data-q-part="control"
          type="text"
          placeholder={placeholder}
          value={draft}
          disabled={disabled}
          readOnly={readOnly}
          aria-required={required || undefined}
          aria-invalid={displayedError ? true : undefined}
          aria-describedby={describedByMerged}
          aria-label={!label ? (ariaLabel ?? "Tags") : undefined}
          autoComplete="off"
          onChange={(e) => {
            const next = e.target.value;
            setDraft(next);
            onInputChange?.(next);
            if (internalError) setInternalError(null);
          }}
          onKeyDown={onInputKeyDown}
          onCompositionStart={() => {
            composingRef.current = true;
          }}
          onCompositionEnd={() => {
            composingRef.current = false;
          }}
          onPaste={(e) => {
            if (disabled || readOnly) return;
            const text = e.clipboardData.getData("text/plain");
            if (!text) return;
            e.preventDefault();
            const start =
              e.currentTarget.selectionStart ?? draftRef.current.length;
            const end = e.currentTarget.selectionEnd ?? start;
            processCandidates(
              draftRef.current.slice(0, start) +
                text +
                draftRef.current.slice(end),
            );
          }}
          onBlur={() => {
            if (!commitOnBlur || composingRef.current) return;
            if (draftRef.current.trim()) processCandidates(draftRef.current);
          }}
        />
        {name
          ? items.map((item) => (
              <input
                key={`${item.key}-hidden`}
                type="hidden"
                data-q-part="hidden-value"
                name={name}
                form={form}
                value={item.value}
                disabled={disabled}
              />
            ))
          : null}
      </div>
      {hint ? (
        <p id={ids.hintId} className="q-tags-input__hint" data-q-part="hint">
          {hint}
        </p>
      ) : null}
      <p
        id={ids.errorId}
        className="q-tags-input__error"
        data-q-part="error"
        role={displayedError ? "alert" : undefined}
      >
        {displayedError ?? ""}
      </p>
      <p
        id={liveId}
        className="q-visually-hidden"
        data-q-part="live"
        aria-live="polite"
      >
        {announcement}
      </p>
    </div>
  );
}
