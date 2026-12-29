import { mount } from "../runtime";
import type { Handle } from "../runtime";
import {
  EDITOR_TOOLBAR_BUTTONS,
  createIdGenerator,
  emptyToolbarState,
  mergeDescribedBy,
  mountEditorEngine,
  sanitizeEditorDocument,
  sanitizeEditorHtml,
} from "@zpyoung/quirk-core";
import type {
  EditorCommand,
  EditorEngineHandle,
  EditorInput,
  EditorToolbarState,
  RichTextDocument,
} from "@zpyoung/quirk-core";

export type {
  EditorCommand,
  EditorDocument,
  EditorInput,
  RichTextDocument,
} from "@zpyoung/quirk-core";

export interface RichTextEditorOptions {
  label: string;
  hint?: string;
  error?: string;
  id?: string;
  describedBy?: string;
  required?: boolean;
  disabled?: boolean;
  readOnly?: boolean;
  name?: string;
  form?: string;
  value?: EditorInput | null;
  defaultValue?: EditorInput | null;
  placeholder?: string;
  className?: string;
  onValueChange?: (doc: RichTextDocument) => void;
}

export interface RichTextEditorHandle extends Handle<
  RichTextEditorOptions,
  HTMLElement
> {
  getValue(): RichTextDocument;
  setValue(value: EditorInput): void;
  clear(): void;
  exec(command: EditorCommand, arg?: string | null): boolean;
  undo(): boolean;
  redo(): boolean;
}

const nextEditorId = createIdGenerator("q-editor");

type Patch = Record<string, unknown>;

function patchHas(patch: Patch | undefined, key: string): boolean {
  return !!patch && Object.prototype.hasOwnProperty.call(patch, key);
}

export function createRichTextEditor(
  options: RichTextEditorOptions,
  element?: HTMLElement,
): RichTextEditorHandle {
  const generatedId = nextEditorId();
  const api: {
    getValue?: () => RichTextDocument;
    setValue?: (value: EditorInput) => void;
    exec?: (command: EditorCommand, arg?: string | null) => boolean;
    focus?: () => void;
  } = {};
  let handle: Handle<RichTextEditorOptions, HTMLElement> | null = null;

  const mountEl = element ?? document.createElement("div");

  const setup = (ctx: {
    el: HTMLElement;
    options: RichTextEditorOptions;
    listen: (
      target: EventTarget,
      type: string,
      listener: (event: any) => void,
      opts?: AddEventListenerOptions,
    ) => void;
    emit: (name: string, detail: unknown) => boolean;
    onUpdate: (fn: (patch: Partial<RichTextEditorOptions>) => void) => void;
    onDestroy: (fn: () => void) => void;
  }) => {
    const el = ctx.el;
    const doc = el.ownerDocument;
    const opts = ctx.options;
    const initial = sanitizeEditorDocument(
      opts.value ?? opts.defaultValue ?? null,
    );
    const resetDoc = sanitizeEditorDocument(
      opts.defaultValue ?? opts.value ?? null,
    );
    let current: RichTextDocument = initial;
    let lastEmittedHtml = initial.html;
    let engine: EditorEngineHandle | null = null;
    let destroyed = false;
    let toolbar: EditorToolbarState = {
      ...emptyToolbarState,
      isEmpty: initial.text.trim() === "",
    };

    const controlId = () => opts.id ?? generatedId;
    const hintId = () => `${controlId()}-hint`;
    const errorId = () => `${controlId()}-error`;

    // --- Build the exact markup shared with the React renderer. ---
    el.className = "q-editor";
    el.dataset.qComponent = "RichTextEditor";
    el.dataset.qPart = "root";

    const labelEl = doc.createElement("label");
    labelEl.className = "q-editor__label";
    labelEl.dataset.qPart = "label";
    labelEl.htmlFor = controlId();

    const toolbarEl = doc.createElement("div");
    toolbarEl.className = "q-editor__toolbar";
    toolbarEl.dataset.qPart = "toolbar";
    toolbarEl.setAttribute("role", "toolbar");
    toolbarEl.setAttribute("aria-label", "Formatting");

    const buttonEls = new Map<EditorCommand, HTMLButtonElement>();
    for (const button of EDITOR_TOOLBAR_BUTTONS) {
      const btn = doc.createElement("button");
      btn.type = "button";
      btn.className = "q-editor__toolbar-button";
      btn.dataset.qPart = "toolbarButton";
      btn.dataset.command = button.command;
      btn.setAttribute("aria-label", `${button.glyph} ${button.label}`);
      if (button.command !== "undo" && button.command !== "redo") {
        btn.setAttribute("aria-pressed", "false");
      }
      const glyph = doc.createElement("span");
      glyph.setAttribute("aria-hidden", "true");
      glyph.textContent = button.glyph;
      btn.appendChild(glyph);
      toolbarEl.appendChild(btn);
      buttonEls.set(button.command, btn);
    }

    const contentEl = doc.createElement("div");
    contentEl.className = "q-editor__content";
    contentEl.dataset.qPart = "content";
    contentEl.id = controlId();
    contentEl.innerHTML = initial.html;

    const inputEl = doc.createElement("input");
    inputEl.type = "hidden";
    inputEl.className = "q-editor__input";
    inputEl.dataset.qPart = "input";
    inputEl.value = initial.html;
    inputEl.defaultValue = resetDoc.html;

    const hintEl = doc.createElement("p");
    hintEl.className = "q-editor__hint";
    hintEl.dataset.qPart = "hint";
    const errorEl = doc.createElement("p");
    errorEl.className = "q-editor__error";
    errorEl.dataset.qPart = "error";
    errorEl.setAttribute("role", "alert");

    el.append(labelEl, toolbarEl, contentEl, inputEl);

    const editable = () => !opts.disabled && !opts.readOnly;

    const syncHidden = () => {
      inputEl.value = current.html;
    };

    const applyState = (state: EditorToolbarState) => {
      toolbar = state;
      const ro = Boolean(opts.disabled || opts.readOnly);
      for (const [command, btn] of buttonEls) {
        btn.disabled =
          ro ||
          (command === "undo"
            ? !state.canUndo
            : command === "redo"
              ? !state.canRedo
              : false);
        if (command === "bold")
          btn.setAttribute("aria-pressed", String(state.bold));
        else if (command === "italic")
          btn.setAttribute("aria-pressed", String(state.italic));
        else if (command === "code")
          btn.setAttribute("aria-pressed", String(state.code));
        else if (command === "link")
          btn.setAttribute("aria-pressed", String(state.link));
        else if (command === "paragraph")
          btn.setAttribute(
            "aria-pressed",
            String(state.paragraph && state.heading === 0),
          );
        else if (command === "heading1")
          btn.setAttribute("aria-pressed", String(state.heading === 1));
        else if (command === "heading2")
          btn.setAttribute("aria-pressed", String(state.heading === 2));
        else if (command === "bulletList")
          btn.setAttribute("aria-pressed", String(state.bulletList));
        else if (command === "orderedList")
          btn.setAttribute("aria-pressed", String(state.orderedList));
      }
      contentEl.dataset.empty = state.isEmpty ? "true" : "false";
    };

    const describedBy = () =>
      mergeDescribedBy(
        opts.describedBy,
        opts.hint ? hintId() : undefined,
        opts.error ? errorId() : undefined,
      );

    const syncShell = () => {
      const id = controlId();
      el.classList.toggle("q-editor--error", Boolean(opts.error));
      el.classList.toggle("q-editor--disabled", Boolean(opts.disabled));
      el.classList.toggle("q-editor--readonly", Boolean(opts.readOnly));
      el.classList.toggle("q-editor--required", Boolean(opts.required));
      const extra = (opts.className ?? "").split(/\s+/).filter(Boolean);
      for (const cls of Array.from(el.classList)) {
        if (
          cls.startsWith("q-editor--") &&
          ![
            "q-editor--error",
            "q-editor--disabled",
            "q-editor--readonly",
            "q-editor--required",
          ].includes(cls)
        ) {
          el.classList.remove(cls);
        }
      }
      // Rebuild class list deterministically (base + states + consumer).
      const classes = [
        "q-editor",
        ...(opts.error ? ["q-editor--error"] : []),
        ...(opts.disabled ? ["q-editor--disabled"] : []),
        ...(opts.readOnly ? ["q-editor--readonly"] : []),
        ...(opts.required ? ["q-editor--required"] : []),
        ...extra,
      ];
      el.className = classes.join(" ");
      el.dataset.qComponent = "RichTextEditor";
      el.dataset.qPart = "root";
      el.dataset.state = opts.error
        ? "error"
        : opts.disabled
          ? "disabled"
          : opts.readOnly
            ? "readonly"
            : "valid";

      labelEl.htmlFor = id;
      labelEl.textContent = "";
      labelEl.appendChild(doc.createTextNode(opts.label ?? ""));
      if (opts.required) {
        const marker = doc.createElement("span");
        marker.className = "q-editor__required";
        marker.setAttribute("aria-hidden", "true");
        marker.textContent = "*";
        labelEl.appendChild(marker);
      }

      contentEl.id = id;
      contentEl.setAttribute("role", "textbox");
      contentEl.setAttribute("aria-multiline", "true");
      contentEl.setAttribute("aria-label", opts.label ?? "RichTextEditor");
      const desc = describedBy();
      if (desc) contentEl.setAttribute("aria-describedby", desc);
      else contentEl.removeAttribute("aria-describedby");
      if (opts.error) contentEl.setAttribute("aria-invalid", "true");
      else contentEl.removeAttribute("aria-invalid");
      if (opts.required) contentEl.setAttribute("aria-required", "true");
      else contentEl.removeAttribute("aria-required");
      if (opts.readOnly) contentEl.setAttribute("aria-readonly", "true");
      else contentEl.removeAttribute("aria-readonly");
      if (opts.placeholder) contentEl.dataset.placeholder = opts.placeholder;
      else delete contentEl.dataset.placeholder;
      contentEl.contentEditable = editable() ? "true" : "false";

      inputEl.disabled = Boolean(opts.disabled);
      if (opts.name) inputEl.name = opts.name;
      else inputEl.removeAttribute("name");
      if (opts.form) inputEl.setAttribute("form", opts.form);
      else inputEl.removeAttribute("form");
      inputEl.defaultValue = resetDoc.html;

      if (opts.hint) {
        hintEl.id = hintId();
        hintEl.textContent = opts.hint;
        if (!hintEl.isConnected) el.appendChild(hintEl);
        if (
          errorEl.isConnected &&
          hintEl.compareDocumentPosition(errorEl) &
            Node.DOCUMENT_POSITION_FOLLOWING
        ) {
          el.insertBefore(hintEl, errorEl);
        }
      } else if (hintEl.isConnected) hintEl.remove();

      if (opts.error) {
        errorEl.id = errorId();
        errorEl.textContent = opts.error;
        if (!errorEl.isConnected) el.appendChild(errorEl);
      } else if (errorEl.isConnected) errorEl.remove();

      applyState(toolbar);
      syncHidden();
    };

    const emitChange = (nextDoc: RichTextDocument) => {
      current = nextDoc;
      lastEmittedHtml = nextDoc.html;
      void lastEmittedHtml;
      syncHidden();
      opts.onValueChange?.(nextDoc);
      ctx.emit("valueChange", nextDoc);
      // Controlled values hold until the owner echoes a new value back.
      if (opts.value != null) {
        const controlledHtml = sanitizeEditorDocument(opts.value).html;
        queueMicrotask(() => {
          if (destroyed) return;
          const latest =
            opts.value != null ? sanitizeEditorDocument(opts.value).html : null;
          if (
            latest !== null &&
            latest !== nextDoc.html &&
            latest === controlledHtml
          ) {
            applyDocument(sanitizeEditorDocument(opts.value), false);
          }
        });
      }
    };

    const applyDocument = (nextDoc: RichTextDocument, emit: boolean) => {
      current = nextDoc;
      syncHidden();
      if (engine) engine.setDocument(nextDoc, { emitChange: false });
      else contentEl.innerHTML = nextDoc.html;
      if (emit) emitChange(nextDoc);
      else
        applyState(
          engine
            ? toolbar
            : { ...toolbar, isEmpty: nextDoc.text.trim() === "" },
        );
    };

    const execCommand = (
      command: EditorCommand,
      arg?: string | null,
    ): boolean => {
      if (destroyed || !editable()) return false;
      if (!engine) {
        pendingCommands.push([command, arg ?? null]);
        return true;
      }
      if (command === "link" && !toolbar.link && arg === undefined) {
        const view = doc.defaultView;
        const url = view?.prompt ? view.prompt("Link URL") : null;
        if (!url) return false;
        return engine.exec("link", url);
      }
      return engine.exec(command, arg ?? null);
    };
    const pendingCommands: Array<[EditorCommand, string | null]> = [];

    ctx.listen(labelEl, "click", () => {
      if (destroyed) return;
      if (engine) engine.focus();
      else contentEl.focus();
    });

    for (const [, btn] of buttonEls) {
      const command = btn.dataset.command as EditorCommand;
      ctx.listen(btn, "mousedown", (event: Event) => event.preventDefault());
      ctx.listen(btn, "click", (event: Event) => {
        const keyboard = (event as MouseEvent).detail === 0;
        if (execCommand(command)) {
          if (keyboard) {
            // Engine focus, not native focus(): view.focus() syncs
            // the DOM selection to the editor state synchronously,
            // so ProseMirror does not read the refocus as a new
            // selection and clear the stored marks a keyboard
            // toggle just set.
            if (engine) engine.focus();
            else contentEl.focus();
          }
        }
      });
    }

    // Fallback editing path used only until the engine mounts (or if the
    // lazy package cannot load): keep the hidden field and events in sync.
    ctx.listen(contentEl, "input", () => {
      if (destroyed || engine) return;
      const nextDoc = sanitizeEditorDocument(
        sanitizeEditorHtml(contentEl.innerHTML, doc),
      );
      if (nextDoc.html !== current.html) emitChange(nextDoc);
    });

    // Form reset: restore the uncontrolled default (native semantics),
    // once synchronously and once after the native reset algorithm runs.
    ctx.listen(doc, "reset", (event: Event) => {
      if (destroyed) return;
      const form = event.target as HTMLFormElement;
      if (inputEl.form !== form && !form.contains(el)) return;
      applyDocument(resetDoc, false);
      queueMicrotask(() => {
        if (!destroyed) applyDocument(resetDoc, false);
      });
    });

    ctx.onDestroy(() => {
      destroyed = true;
      engine?.destroy();
      engine = null;
    });

    api.focus = () => {
      if (destroyed) return;
      if (engine) engine.focus();
      else contentEl.focus();
    };
    api.getValue = () => (engine ? engine.getDocument() : current);
    api.setValue = (value: EditorInput) =>
      applyDocument(sanitizeEditorDocument(value), false);
    api.exec = (command: EditorCommand, arg?: string | null) =>
      execCommand(command, arg);

    syncShell();

    void mountEditorEngine(contentEl, current, {
      editable: editable(),
      ariaLabel: opts.label,
      placeholder: opts.placeholder ?? null,
      describedBy: describedBy() ?? null,
      invalid: Boolean(opts.error),
      required: Boolean(opts.required),
      readOnly: Boolean(opts.readOnly),
      onChange: (nextDoc) => {
        if (!destroyed) emitChange(nextDoc);
      },
      onState: (state) => {
        if (!destroyed) applyState(state);
      },
    })
      .then((loaded) => {
        if (destroyed) {
          loaded.destroy();
          return;
        }
        engine = loaded;
        if (loaded.getDocument().html !== current.html)
          loaded.setDocument(current, { emitChange: false });
        loaded.setEditable(editable());
        for (const [command, arg] of pendingCommands.splice(0))
          execCommand(command, arg ?? undefined);
      })
      .catch((error: unknown) => {
        if (!destroyed)
          contentEl.contentEditable = editable() ? "true" : "false";
        // Surface engine load failures instead of hiding them behind
        // the plain contenteditable fallback.
        throw error;
      });

    ctx.onUpdate((patch: Partial<RichTextEditorOptions>) => {
      if (destroyed) return;
      if (patchHas(patch as Patch, "value") && opts.value != null) {
        const nextDoc = sanitizeEditorDocument(opts.value);
        if (nextDoc.html !== current.html) {
          applyDocument(nextDoc, false);
        }
      }
      syncShell();
      engine?.setEditable(editable());
      engine?.setAttributes({
        ariaLabel: opts.label,
        placeholder: opts.placeholder ?? null,
        describedBy: describedBy() ?? null,
        invalid: Boolean(opts.error),
        required: Boolean(opts.required),
        readOnly: Boolean(opts.readOnly),
      });
    });
  };

  handle = mount(mountEl, options, !element, setup);

  const base = handle as Handle<RichTextEditorOptions, HTMLElement>;
  const extra: RichTextEditorHandle = {
    ...base,
    focus: () => {
      if (api.focus) api.focus();
      else base.focus();
    },
    getValue: () =>
      api.getValue?.() ??
      sanitizeEditorDocument(options.value ?? options.defaultValue ?? null),
    setValue: (value: EditorInput) => {
      api.setValue?.(value);
    },
    clear: () => {
      api.setValue?.(sanitizeEditorDocument(null));
    },
    exec: (command: EditorCommand, arg?: string | null) =>
      api.exec?.(command, arg) ?? false,
    undo: () => api.exec?.("undo") ?? false,
    redo: () => api.exec?.("redo") ?? false,
  };
  return extra;
}
