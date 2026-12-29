import { createElement, useEffect, useId, useRef, useState } from "react";
import type { CSSProperties, DragEvent, FormEvent, ReactNode } from "react";
import { formatUploadFileSize, validateUploadFiles } from "@zpyoung/quirk-core";
import type { RejectedUploadFile } from "@zpyoung/quirk-core";
import { cx } from "../cx";

export type { RejectedUploadFile };

export interface FileUploadProps {
  label: string;
  hint?: string;
  id?: string;
  name?: string;
  form?: string;
  accept?: string;
  multiple?: boolean;
  maxFiles?: number;
  maxSize?: number;
  allowDuplicates?: boolean;
  value?: readonly File[];
  defaultValue?: readonly File[];
  disabled?: boolean;
  required?: boolean;
  buttonLabel?: string;
  dropLabel?: string;
  removeLabel?: string;
  showPreview?: boolean;
  className?: string;
  style?: CSSProperties;
  onValueChange?: (files: File[]) => void;
  onRejected?: (rejected: RejectedUploadFile[]) => void;
  ref?:
    { current: HTMLDivElement | null } | ((el: HTMLDivElement | null) => void);
}

function syncInputFiles(
  input: HTMLInputElement | null,
  files: readonly File[],
) {
  if (!input) return;
  try {
    const Ctor = input.ownerDocument.defaultView?.DataTransfer;
    if (!Ctor) return;
    const transfer = new Ctor();
    for (const file of files) transfer.items.add(file);
    input.files = transfer.files;
  } catch {
    /* Programmatic file assignment unsupported; keep the native list. */
  }
}

function FilePreview(props: { file: File }) {
  const file = props.file;
  const [url, setUrl] = useState(() => undefined as string | undefined);
  useEffect(() => {
    const objectUrl = URL.createObjectURL(file);
    setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [file]);
  if (!url) return null;
  return createElement("img", {
    className: "q-upload__preview",
    "data-q-part": "preview",
    src: url,
    alt: "",
  });
}

export function FileUpload(props: FileUploadProps) {
  const {
    label,
    hint,
    id,
    name = "files",
    form,
    accept,
    multiple = true,
    maxFiles,
    maxSize,
    allowDuplicates = false,
    value,
    defaultValue,
    disabled = false,
    required = false,
    buttonLabel = "Choose files",
    dropLabel = "Drag files here",
    removeLabel = "Remove",
    showPreview = false,
    className,
    style,
    onValueChange,
    onRejected,
    ref: refProp,
  } = props;
  const uid = useId().replace(/[^A-Za-z0-9_-]/g, "");
  const inputId = id ?? `q-upload-${uid}`;
  const labelId = `${inputId}-label`;
  const hintId = `${inputId}-hint`;
  const errorId = `${inputId}-error`;
  const inputRef = useRef(null as HTMLInputElement | null);
  const rootRef = useRef(null as HTMLDivElement | null);
  const dragCount = useRef(0);
  const [initialDefault] = useState(() => [...(defaultValue ?? [])]);
  const [internalFiles, setInternalFiles] = useState(() => [
    ...(value ?? defaultValue ?? []),
  ]);
  const [rejected, setRejected] = useState(() => [] as RejectedUploadFile[]);
  const [dragging, setDragging] = useState(false);
  const controlled = value != null;
  const files = controlled ? [...value] : internalFiles;

  const setRootRef = (node: HTMLDivElement | null) => {
    rootRef.current = node;
    if (typeof refProp === "function") refProp(node);
    else if (refProp && typeof refProp === "object") refProp.current = node;
  };

  useEffect(() => {
    syncInputFiles(inputRef.current, files);
  }, [files]);

  const commit = (next: readonly File[]) => {
    if (!controlled) setInternalFiles([...next]);
    syncInputFiles(inputRef.current, next);
    onValueChange?.([...next]);
  };

  const processFiles = (incoming: readonly File[]) => {
    if (disabled || incoming.length === 0) return;
    const result = validateUploadFiles(incoming, files, {
      accept,
      maxFiles,
      maxSize,
      multiple,
      allowDuplicates,
    });
    setRejected(result.rejected);
    if (result.accepted.length > 0) {
      const next = multiple
        ? [...files, ...result.accepted]
        : [...result.accepted];
      commit(next);
    } else {
      syncInputFiles(inputRef.current, files);
    }
    if (result.rejected.length > 0) onRejected?.(result.rejected);
  };

  const removeAt = (index: number) => {
    if (disabled) return;
    commit(files.filter((unused, i) => i !== index));
  };

  const resetToDefault = () => {
    const target = [...initialDefault];
    setRejected([]);
    const changed =
      target.length !== files.length ||
      target.some((file, i) => file !== files[i]);
    if (changed) commit(target);
    else syncInputFiles(inputRef.current, target);
    queueMicrotask(() => syncInputFiles(inputRef.current, target));
  };

  useEffect(() => {
    const onReset = (event: Event) => {
      const formEl = event.target;
      if (!(formEl instanceof HTMLFormElement)) return;
      const input = inputRef.current;
      if (
        input?.form === formEl ||
        (rootRef.current && formEl.contains(rootRef.current))
      )
        resetToDefault();
    };
    document.addEventListener("reset", onReset, true);
    return () => document.removeEventListener("reset", onReset, true);
  });

  const describedBy = [
    hint ? hintId : undefined,
    rejected.length > 0 ? errorId : undefined,
  ]
    .filter(Boolean)
    .join(" ");

  const state = disabled
    ? "disabled"
    : dragging
      ? "dragging"
      : files.length > 0
        ? "filled"
        : "empty";

  const children: ReactNode[] = [
    createElement(
      "label",
      {
        key: "label",
        id: labelId,
        className: "q-upload__label",
        htmlFor: inputId,
        "data-q-part": "label",
      },
      label,
      required
        ? createElement(
            "span",
            {
              key: "required",
              className: "q-upload__required",
              "aria-hidden": "true",
            },
            "*",
          )
        : null,
    ),
    createElement(
      "div",
      {
        key: "dropzone",
        className: "q-upload__dropzone",
        "data-q-part": "dropzone",
        "aria-disabled": disabled || undefined,
        onDragEnter: (event: DragEvent) => {
          event.preventDefault();
          if (disabled) return;
          dragCount.current += 1;
          setDragging(true);
        },
        onDragOver: (event: DragEvent) => {
          event.preventDefault();
          if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
        },
        onDragLeave: (event: DragEvent) => {
          event.preventDefault();
          dragCount.current -= 1;
          if (0 >= dragCount.current) {
            dragCount.current = 0;
            setDragging(false);
          }
        },
        onDrop: (event: DragEvent) => {
          event.preventDefault();
          dragCount.current = 0;
          setDragging(false);
          if (!disabled && event.dataTransfer)
            processFiles([...event.dataTransfer.files]);
        },
      },
      createElement(
        "p",
        {
          key: "dropText",
          className: "q-upload__drop-text",
          "data-q-part": "dropText",
        },
        dropLabel,
      ),
      createElement(
        "button",
        {
          key: "trigger",
          type: "button",
          className: "q-upload__trigger",
          "data-q-part": "trigger",
          "aria-controls": inputId,
          disabled,
          onClick: () => inputRef.current?.click(),
        },
        buttonLabel,
      ),
    ),
    createElement("input", {
      key: "input",
      ref: inputRef,
      id: inputId,
      type: "file",
      name: files.length > 0 && name ? name : undefined,
      form,
      accept,
      multiple,
      required,
      disabled,
      tabIndex: -1,
      className: "q-upload__input",
      "data-q-part": "input",
      "aria-required": required || undefined,
      "aria-describedby": describedBy || undefined,
      onChange: (event: FormEvent) => {
        const target = event.currentTarget as HTMLInputElement;
        processFiles(target.files ? [...target.files] : []);
      },
    }),
  ];

  if (hint) {
    children.push(
      createElement(
        "p",
        {
          key: "hint",
          id: hintId,
          className: "q-upload__hint",
          "data-q-part": "hint",
        },
        hint,
      ),
    );
  }

  if (files.length > 0) {
    children.push(
      createElement(
        "ul",
        {
          key: "list",
          className: "q-upload__list",
          "data-q-part": "list",
        },
        files.map((file, index) =>
          createElement(
            "li",
            {
              key: `${uploadFileKeyOf(file)}-${index}`,
              className: "q-upload__item",
              "data-q-part": "item",
            },
            showPreview && file.type.startsWith("image/")
              ? createElement(FilePreview, { key: "preview", file })
              : null,
            createElement(
              "span",
              {
                key: "fileName",
                className: "q-upload__file-name",
                "data-q-part": "fileName",
              },
              file.name,
            ),
            createElement(
              "span",
              {
                key: "fileMeta",
                className: "q-upload__file-meta",
                "data-q-part": "fileMeta",
              },
              `${formatUploadFileSize(file.size)} · ${file.type || "unknown type"}`,
            ),
            createElement(
              "button",
              {
                key: "remove",
                type: "button",
                className: "q-upload__remove",
                "data-q-part": "remove",
                "aria-label": `${removeLabel}: ${file.name}`,
                disabled,
                onClick: () => removeAt(index),
              },
              removeLabel,
            ),
          ),
        ),
      ),
    );
  }

  if (rejected.length > 0) {
    children.push(
      createElement(
        "div",
        {
          key: "rejections",
          id: errorId,
          role: "alert",
          className: "q-upload__rejections",
          "data-q-part": "rejections",
        },
        rejected.map((entry, index) =>
          createElement(
            "p",
            {
              key: `${entry.name}-${index}`,
              className: "q-upload__rejection",
              "data-q-part": "rejection",
            },
            entry.message,
          ),
        ),
      ),
    );
  }

  return createElement(
    "div",
    {
      ref: setRootRef,
      className: cx(
        "q-upload",
        disabled && "q-upload--disabled",
        dragging && "q-upload--dragging",
        files.length > 0 && "q-upload--filled",
        rejected.length > 0 && "q-upload--invalid",
        className,
      ),
      style,
      "data-q-component": "FileUpload",
      "data-q-part": "root",
      "data-state": state,
    },
    ...children,
  );
}

function uploadFileKeyOf(file: File): string {
  return `${file.name}-${file.size}-${file.type}`;
}
