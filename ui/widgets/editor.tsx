import {
  useCallback,
  useEffect,
  useId,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import type { CSSProperties, Ref } from "react";
import {
  EDITOR_TOOLBAR_BUTTONS,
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
import { cx } from "../cx";

export type {
  EditorCommand,
  EditorDocument,
  EditorInput,
  RichTextDocument,
} from "@zpyoung/quirk-core";

export interface RichTextEditorHandle {
  focus(): void;
  getValue(): RichTextDocument;
  setValue(value: EditorInput): void;
  clear(): void;
  exec(command: EditorCommand, arg?: string | null): boolean;
  undo(): boolean;
  redo(): boolean;
}

export interface RichTextEditorProps {
  label: string;
  hint?: string;
  error?: string;
  id?: string;
  describedBy?: string;
  "aria-describedby"?: string;
  required?: boolean;
  disabled?: boolean;
  readOnly?: boolean;
  name?: string;
  form?: string;
  value?: EditorInput | null;
  defaultValue?: EditorInput | null;
  placeholder?: string;
  className?: string;
  style?: CSSProperties;
  onValueChange?: (doc: RichTextDocument) => void;
  ref?: Ref<RichTextEditorHandle | null>;
}

export function RichTextEditor({
  label,
  hint,
  error,
  id,
  describedBy,
  "aria-describedby": ariaDescribedBy,
  required = false,
  disabled = false,
  readOnly = false,
  name,
  form,
  value,
  defaultValue,
  placeholder,
  className,
  style,
  onValueChange,
  ref,
}: RichTextEditorProps) {
  const uid = useId().replace(/[^A-Za-z0-9_-]/g, "");
  const controlId = id ?? `q-editor-${uid}`;
  const hintId = `${controlId}-hint`;
  const errorId = `${controlId}-error`;
  const editable = !disabled && !readOnly;

  const [initialDoc] = useState(() =>
    sanitizeEditorDocument(value ?? defaultValue ?? null),
  );
  const initialHtmlRef = useRef(initialDoc.html);
  const [resetDoc] = useState(() =>
    sanitizeEditorDocument(defaultValue ?? value ?? null),
  );

  const [current, setCurrent] = useState(initialDoc);
  const [engineReady, setEngineReady] = useState(false);
  const [toolbar, setToolbar] = useState(() => ({
    ...emptyToolbarState,
    isEmpty: initialDoc.text.trim() === "",
  }));
  const toolbarRef = useRef(toolbar);
  toolbarRef.current = toolbar;

  const rootRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const hiddenRef = useRef<HTMLInputElement | null>(null);
  const engineRef = useRef<EditorEngineHandle | null>(null);
  const currentRef = useRef(current);
  currentRef.current = current;
  const lastEmittedRef = useRef(initialDoc.html);
  const controlledValueRef = useRef(value);
  controlledValueRef.current = value;
  const onValueChangeRef = useRef(onValueChange);
  onValueChangeRef.current = onValueChange;
  const editableRef = useRef(editable);
  editableRef.current = editable;
  const pendingCommandsRef = useRef<Array<[EditorCommand, string | null]>>([]);
  const destroyedRef = useRef(false);

  const describedByMerged = mergeDescribedBy(
    describedBy,
    ariaDescribedBy,
    hint ? hintId : undefined,
    error ? errorId : undefined,
  );

  const applyDocument = useCallback((nextDoc: RichTextDocument) => {
    currentRef.current = nextDoc;
    setCurrent(nextDoc);
    const engine = engineRef.current;
    if (engine) engine.setDocument(nextDoc, { emitChange: false });
    else if (contentRef.current) contentRef.current.innerHTML = nextDoc.html;
  }, []);

  const emitChange = useCallback(
    (nextDoc: RichTextDocument) => {
      currentRef.current = nextDoc;
      lastEmittedRef.current = nextDoc.html;
      setCurrent(nextDoc);
      onValueChangeRef.current?.(nextDoc);
      // Controlled values hold until the owner echoes a new value back.
      if (controlledValueRef.current != null) {
        const controlledHtml = sanitizeEditorDocument(
          controlledValueRef.current,
        ).html;
        queueMicrotask(() => {
          if (destroyedRef.current) return;
          const latestRaw = controlledValueRef.current;
          if (latestRaw == null) return;
          const latest = sanitizeEditorDocument(latestRaw).html;
          if (latest !== nextDoc.html && latest === controlledHtml) {
            applyDocument(sanitizeEditorDocument(latestRaw));
          }
        });
      }
    },
    [applyDocument],
  );

  const exec = useCallback(
    (command: EditorCommand, arg?: string | null): boolean => {
      if (!editableRef.current) return false;
      const engine = engineRef.current;
      if (!engine) {
        pendingCommandsRef.current.push([command, arg ?? null]);
        return true;
      }
      if (command === "link" && arg === undefined) {
        if (toolbarRef.current.link) return engine.exec("link", null);
        const view = contentRef.current?.ownerDocument.defaultView;
        const url = view?.prompt ? view.prompt("Link URL") : null;
        if (!url) return false;
        return engine.exec("link", url);
      }
      return engine.exec(command, arg ?? null);
    },
    [],
  );

  const getValue = useCallback((): RichTextDocument => {
    return engineRef.current
      ? engineRef.current.getDocument()
      : currentRef.current;
  }, []);

  const setValue = useCallback(
    (valueInput: EditorInput) => {
      applyDocument(sanitizeEditorDocument(valueInput));
    },
    [applyDocument],
  );

  useImperativeHandle(
    ref,
    () => ({
      focus: () => {
        if (engineRef.current) engineRef.current.focus();
        else contentRef.current?.focus();
      },
      getValue,
      setValue,
      clear: () => setValue(null),
      exec,
      undo: () => exec("undo"),
      redo: () => exec("redo"),
    }),
    [exec, getValue, setValue],
  );

  // Mount the lazy ProseMirror engine once; the rendered content element
  // is adopted as the editor DOM node.
  useEffect(() => {
    destroyedRef.current = false;
    const place = contentRef.current;
    if (!place) return;
    let cancelled = false;
    void mountEditorEngine(
      place,
      sanitizeEditorDocument(defaultValue ?? value ?? null),
      {
        editable: editableRef.current,
        ariaLabel: label,
        placeholder: placeholder ?? null,
        describedBy: describedByMerged ?? null,
        invalid: Boolean(error),
        required: Boolean(required),
        readOnly: Boolean(readOnly),
        onChange: (nextDoc) => {
          if (!cancelled && !destroyedRef.current) emitChange(nextDoc);
        },
        onState: (state) => {
          if (!cancelled && !destroyedRef.current) setToolbar(state);
        },
      },
    )
      .then((engine) => {
        if (cancelled || destroyedRef.current) {
          engine.destroy();
          return;
        }
        engineRef.current = engine;
        setEngineReady(true);
        const latest = currentRef.current;
        if (engine.getDocument().html !== latest.html)
          engine.setDocument(latest, { emitChange: false });
        engine.setEditable(editableRef.current);
        for (const [command, arg] of pendingCommandsRef.current.splice(0)) {
          exec(command, arg ?? undefined);
        }
      })
      .catch((error: unknown) => {
        // Surface engine load failures instead of hiding them behind
        // the plain contenteditable fallback.
        throw error;
      });
    return () => {
      cancelled = true;
      destroyedRef.current = true;
      engineRef.current?.destroy();
      engineRef.current = null;
    };
    // Initial mount only; later prop changes are handled by effects below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // External controlled / defaultValue sync.
  const prevValueRef = useRef<RichTextDocument>(initialDoc);
  useEffect(() => {
    if (value === undefined) return;
    const nextDoc = sanitizeEditorDocument(value);
    const prevHtml = prevValueRef.current.html;
    prevValueRef.current = nextDoc;
    if (nextDoc.html === prevHtml) return;
    // An echoed controlled value may already be in the engine; applying
    // it again is a no-op there, and it also repairs a controlled revert.
    void lastEmittedRef;
    applyDocument(nextDoc);
  }, [value, applyDocument]);

  // Editable / attribute sync into a mounted engine.
  useEffect(() => {
    engineRef.current?.setEditable(editable);
  }, [editable]);
  useEffect(() => {
    engineRef.current?.setAttributes({
      ariaLabel: label,
      placeholder: placeholder ?? null,
      describedBy: describedByMerged ?? null,
      invalid: Boolean(error),
      required: Boolean(required),
      readOnly: Boolean(readOnly),
    });
  }, [label, placeholder, describedByMerged, error, required, readOnly]);

  // Native form reset restores the uncontrolled default document.
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const doc = root.ownerDocument;
    const onReset = (event: Event) => {
      const formEl = event.target as HTMLFormElement;
      const hidden = hiddenRef.current;
      if (!formEl || (hidden?.form !== formEl && !formEl.contains(root)))
        return;
      applyDocument(resetDoc);
      queueMicrotask(() => {
        if (!destroyedRef.current) applyDocument(resetDoc);
      });
    };
    doc.addEventListener("reset", onReset);
    return () => doc.removeEventListener("reset", onReset);
  }, [applyDocument, resetDoc]);

  const barsDisabled = disabled || readOnly;
  const pressedFor = (command: EditorCommand): boolean | undefined => {
    switch (command) {
      case "bold":
        return toolbar.bold;
      case "italic":
        return toolbar.italic;
      case "code":
        return toolbar.code;
      case "link":
        return toolbar.link;
      case "paragraph":
        return toolbar.paragraph && toolbar.heading === 0;
      case "heading1":
        return toolbar.heading === 1;
      case "heading2":
        return toolbar.heading === 2;
      case "heading3":
        return toolbar.heading === 3;
      case "bulletList":
        return toolbar.bulletList;
      case "orderedList":
        return toolbar.orderedList;
      default:
        return undefined;
    }
  };

  return (
    <div
      ref={rootRef}
      className={cx(
        "q-editor",
        error && "q-editor--error",
        disabled && "q-editor--disabled",
        readOnly && "q-editor--readonly",
        required && "q-editor--required",
        className,
      )}
      style={style}
      data-q-component="RichTextEditor"
      data-q-part="root"
      data-state={
        error
          ? "error"
          : disabled
            ? "disabled"
            : readOnly
              ? "readonly"
              : "valid"
      }
    >
      <label
        className="q-editor__label"
        htmlFor={controlId}
        data-q-part="label"
        onClick={() => {
          if (engineRef.current) engineRef.current.focus();
          else contentRef.current?.focus();
        }}
      >
        {label}
        {required && (
          <span className="q-editor__required" aria-hidden="true">
            *
          </span>
        )}
      </label>
      <div
        className="q-editor__toolbar"
        role="toolbar"
        aria-label="Formatting"
        data-q-part="toolbar"
        onMouseDown={(event) => event.preventDefault()}
      >
        {EDITOR_TOOLBAR_BUTTONS.map((button) => {
          const pressed = pressedFor(button.command);
          return (
            <button
              key={button.command}
              type="button"
              className="q-editor__toolbar-button"
              data-q-part="toolbarButton"
              data-command={button.command}
              aria-label={`${button.glyph} ${button.label}`}
              aria-pressed={pressed}
              disabled={
                barsDisabled ||
                (button.command === "undo"
                  ? !toolbar.canUndo
                  : button.command === "redo"
                    ? !toolbar.canRedo
                    : false)
              }
              onClick={(event) => {
                const keyboard = event.detail === 0;
                if (exec(button.command)) {
                  if (keyboard) {
                    // Engine focus, not native focus(): view.focus()
                    // syncs the DOM selection to the editor state
                    // synchronously, so ProseMirror does not read the
                    // refocus as a new selection and clear the stored
                    // marks a keyboard toggle just set.
                    if (engineRef.current) engineRef.current.focus();
                    else contentRef.current?.focus();
                  }
                }
              }}
            >
              <span aria-hidden="true">{button.glyph}</span>
            </button>
          );
        })}
      </div>
      <div
        ref={contentRef}
        id={controlId}
        className={cx(
          "q-editor__content",
          engineReady && "ProseMirror q-editor__prose",
        )}
        data-q-part="content"
        data-placeholder={placeholder}
        data-empty={toolbar.isEmpty ? "true" : "false"}
        role="textbox"
        aria-label={label}
        aria-multiline="true"
        aria-describedby={describedByMerged}
        aria-invalid={error ? true : undefined}
        aria-required={required ? true : undefined}
        aria-readonly={readOnly ? true : undefined}
        contentEditable={editable}
        suppressContentEditableWarning
        onInput={() => {
          if (engineRef.current || !contentRef.current) return;
          const nextDoc = sanitizeEditorDocument(
            sanitizeEditorHtml(
              contentRef.current.innerHTML,
              contentRef.current.ownerDocument,
            ),
          );
          if (nextDoc.html !== currentRef.current.html) emitChange(nextDoc);
        }}
        dangerouslySetInnerHTML={{ __html: initialHtmlRef.current }}
      />
      <input
        ref={hiddenRef}
        type="hidden"
        className="q-editor__input"
        data-q-part="input"
        name={name}
        form={form}
        value={current.html}
        disabled={disabled}
        readOnly
      />
      {hint && (
        <p id={hintId} className="q-editor__hint" data-q-part="hint">
          {hint}
        </p>
      )}
      {error && (
        <p
          id={errorId}
          className="q-editor__error"
          data-q-part="error"
          role="alert"
        >
          {error}
        </p>
      )}
    </div>
  );
}
