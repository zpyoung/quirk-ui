import { mount } from "../runtime";
import {
  createIdGenerator,
  formatUploadFileSize,
  validateUploadFiles,
} from "@zpyoung/quirk-core";
import type { RejectedUploadFile } from "@zpyoung/quirk-core";

export type { RejectedUploadFile };

export interface FileUploadOptions {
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
  onValueChange?: (files: File[]) => void;
  onRejected?: (rejected: RejectedUploadFile[]) => void;
}

export type FileUploadPatch = {
  [K in keyof FileUploadOptions]?: FileUploadOptions[K];
};

export interface FileUploadHandle {
  element: HTMLElement;
  update: (patch: FileUploadPatch) => void;
  on: (name: string, listener: (detail: unknown) => void) => () => void;
  destroy: () => void;
  focus: () => void;
  clear: () => FileUploadHandle;
  reset: () => FileUploadHandle;
  getFiles: () => File[];
  removeFile: (target: number | File) => FileUploadHandle;
}

const nextUploadId = createIdGenerator("q-upload");

function syncInputFiles(input: HTMLInputElement, files: readonly File[]) {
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

function makeEl(
  doc: Document,
  tag: string,
  className: string,
  part?: string,
): HTMLElement {
  const node = doc.createElement(tag);
  node.className = className;
  if (part) node.dataset.qPart = part;
  return node;
}

function setAttr(el: HTMLElement, name: string, value: string | undefined) {
  if (value === undefined || value === "") el.removeAttribute(name);
  else el.setAttribute(name, value);
}

interface UploadActions {
  clear: () => void;
  reset: () => void;
  getFiles: () => File[];
  removeFile: (target: number | File) => void;
  focus: () => void;
}

export function createFileUpload(
  options: FileUploadOptions,
  element?: HTMLElement,
): FileUploadHandle {
  const host =
    element ??
    (typeof document === "undefined"
      ? (null as unknown as HTMLElement)
      : document.createElement("div"));
  const generatedId = nextUploadId();
  let actions: UploadActions | null = null;

  const handle = mount(host, options, !element, (ctx) => {
    const doc = host.ownerDocument;
    const root = ctx.el;

    const labelEl = makeEl(
      doc,
      "label",
      "q-upload__label",
      "label",
    ) as HTMLLabelElement;
    const dropzone = makeEl(doc, "div", "q-upload__dropzone", "dropzone");
    const dropText = makeEl(doc, "p", "q-upload__drop-text", "dropText");
    const trigger = makeEl(
      doc,
      "button",
      "q-upload__trigger",
      "trigger",
    ) as HTMLButtonElement;
    trigger.type = "button";
    dropzone.append(dropText, trigger);
    const input = makeEl(
      doc,
      "input",
      "q-upload__input",
      "input",
    ) as HTMLInputElement;
    input.type = "file";
    input.tabIndex = -1;
    root.append(labelEl, dropzone, input);

    let internalFiles: File[] = [
      ...(ctx.options.value ?? ctx.options.defaultValue ?? []),
    ];
    const initialDefault: File[] = [...(ctx.options.defaultValue ?? [])];
    let rejected: RejectedUploadFile[] = [];
    let dragCount = 0;
    let dragging = false;
    const previewEntries: { file: File; url: string }[] = [];

    const displayed = (): File[] =>
      ctx.options.value != null ? [...ctx.options.value] : [...internalFiles];

    const revokePreview = (entry: { file: File; url: string }) => {
      const view = doc.defaultView;
      try {
        (view?.URL ?? URL).revokeObjectURL(entry.url);
      } catch {
        /* Already released. */
      }
    };

    const previewUrl = (file: File): string => {
      const existing = previewEntries.find((entry) => entry.file === file);
      if (existing) return existing.url;
      const view = doc.defaultView;
      const url = (view?.URL ?? URL).createObjectURL(file);
      previewEntries.push({ file, url });
      return url;
    };

    const sweepPreviews = (files: readonly File[]) => {
      const show = ctx.options.showPreview === true;
      for (let i = previewEntries.length - 1; i >= 0; i--) {
        const entry = previewEntries[i];
        const keep =
          show &&
          entry.file.type.startsWith("image/") &&
          files.some((file) => file === entry.file);
        if (!keep) {
          revokePreview(entry);
          previewEntries.splice(i, 1);
        }
      }
    };

    function render() {
      const o = ctx.options;
      const files = displayed();
      const disabled = o.disabled === true;
      const inputId = o.id ?? generatedId;
      const hintId = `${inputId}-hint`;
      const errorId = `${inputId}-error`;

      root.dataset.qComponent = "FileUpload";
      root.dataset.qPart = "root";
      root.dataset.state = disabled
        ? "disabled"
        : dragging
          ? "dragging"
          : files.length > 0
            ? "filled"
            : "empty";
      root.className = [
        "q-upload",
        disabled ? "q-upload--disabled" : "",
        dragging ? "q-upload--dragging" : "",
        files.length > 0 ? "q-upload--filled" : "",
        rejected.length > 0 ? "q-upload--invalid" : "",
        o.className ?? "",
      ]
        .filter(Boolean)
        .join(" ");

      labelEl.id = `${inputId}-label`;
      labelEl.htmlFor = inputId;
      labelEl.textContent = o.label ?? "";
      if (o.required) {
        const marker = makeEl(doc, "span", "q-upload__required");
        marker.setAttribute("aria-hidden", "true");
        marker.textContent = "*";
        labelEl.appendChild(marker);
      }

      dropText.textContent = o.dropLabel ?? "Drag files here";
      setAttr(dropzone, "aria-disabled", disabled ? "true" : undefined);
      trigger.textContent = o.buttonLabel ?? "Choose files";
      trigger.disabled = disabled;
      setAttr(trigger, "aria-controls", inputId);

      input.id = inputId;
      setAttr(
        input,
        "name",
        files.length > 0 ? (o.name ?? "files") : undefined,
      );
      setAttr(input, "form", o.form);
      setAttr(input, "accept", o.accept);
      input.multiple = o.multiple !== false;
      input.required = o.required === true;
      input.disabled = disabled;
      setAttr(input, "aria-required", o.required ? "true" : undefined);
      const describedBy = [
        o.hint ? hintId : "",
        rejected.length > 0 ? errorId : "",
      ]
        .filter(Boolean)
        .join(" ");
      setAttr(input, "aria-describedby", describedBy || undefined);

      for (const stale of [...root.children]) {
        const part = (stale as HTMLElement).dataset.qPart;
        if (part === "hint" || part === "list" || part === "rejections")
          stale.remove();
      }

      if (o.hint) {
        const hintEl = makeEl(doc, "p", "q-upload__hint", "hint");
        hintEl.id = hintId;
        hintEl.textContent = o.hint;
        root.appendChild(hintEl);
      }

      sweepPreviews(files);

      if (files.length > 0) {
        const list = makeEl(doc, "ul", "q-upload__list", "list");
        files.forEach((file, index) => {
          const item = makeEl(doc, "li", "q-upload__item", "item");
          if (o.showPreview && file.type.startsWith("image/")) {
            const img = makeEl(
              doc,
              "img",
              "q-upload__preview",
              "preview",
            ) as HTMLImageElement;
            img.src = previewUrl(file);
            img.alt = "";
            item.appendChild(img);
          }
          const nameEl = makeEl(doc, "span", "q-upload__file-name", "fileName");
          nameEl.textContent = file.name;
          item.appendChild(nameEl);
          const metaEl = makeEl(doc, "span", "q-upload__file-meta", "fileMeta");
          metaEl.textContent = `${formatUploadFileSize(file.size)} · ${file.type || "unknown type"}`;
          item.appendChild(metaEl);
          const removeBtn = makeEl(
            doc,
            "button",
            "q-upload__remove",
            "remove",
          ) as HTMLButtonElement;
          removeBtn.type = "button";
          const removeLabel = o.removeLabel ?? "Remove";
          removeBtn.setAttribute("aria-label", `${removeLabel}: ${file.name}`);
          removeBtn.disabled = disabled;
          removeBtn.textContent = removeLabel;
          removeBtn.addEventListener("click", () => removeAt(index));
          item.appendChild(removeBtn);
          list.appendChild(item);
        });
        root.appendChild(list);
      }

      if (rejected.length > 0) {
        const box = makeEl(doc, "div", "q-upload__rejections", "rejections");
        box.id = errorId;
        box.setAttribute("role", "alert");
        for (const entry of rejected) {
          const line = makeEl(doc, "p", "q-upload__rejection", "rejection");
          line.textContent = entry.message;
          box.appendChild(line);
        }
        root.appendChild(box);
      }

      syncInputFiles(input, files);
    }

    const commit = (next: readonly File[]) => {
      if (ctx.options.value == null) internalFiles = [...next];
      render();
      ctx.options.onValueChange?.([...next]);
      ctx.emit("valueChange", [...next]);
    };

    const processFiles = (incoming: readonly File[]) => {
      const o = ctx.options;
      if (o.disabled || incoming.length === 0) return;
      const current = displayed();
      const result = validateUploadFiles(incoming, current, {
        accept: o.accept,
        maxFiles: o.maxFiles,
        maxSize: o.maxSize,
        multiple: o.multiple,
        allowDuplicates: o.allowDuplicates,
      });
      rejected = result.rejected;
      if (result.accepted.length > 0) {
        const next =
          o.multiple === false
            ? [...result.accepted]
            : [...current, ...result.accepted];
        commit(next);
      } else {
        render();
      }
      if (result.rejected.length > 0) {
        ctx.options.onRejected?.(result.rejected);
        ctx.emit("rejected", result.rejected);
      }
    };

    const removeAt = (index: number) => {
      if (ctx.options.disabled) return;
      const files = displayed();
      if (0 > index || index >= files.length) return;
      commit(files.filter((unused, i) => i !== index));
    };

    const resetToDefault = () => {
      const target = [...initialDefault];
      rejected = [];
      const files = displayed();
      const changed =
        target.length !== files.length ||
        target.some((file, i) => file !== files[i]);
      if (changed) commit(target);
      else render();
      queueMicrotask(() => syncInputFiles(input, displayed()));
    };

    const clearSelection = () => {
      rejected = [];
      if (displayed().length > 0) commit([]);
      else render();
    };

    actions = {
      clear: clearSelection,
      reset: resetToDefault,
      getFiles: () => [...displayed()],
      removeFile: (target) => {
        if (typeof target === "number") removeAt(target);
        else {
          const index = displayed().findIndex((file) => file === target);
          if (index >= 0) removeAt(index);
        }
      },
      focus: () => trigger.focus(),
    };

    ctx.listen(trigger, "click", () => input.click());
    ctx.listen(input, "change", () => {
      processFiles(input.files ? [...input.files] : []);
    });
    ctx.listen(dropzone, "dragenter", (event: DragEvent) => {
      event.preventDefault();
      if (ctx.options.disabled) return;
      dragCount += 1;
      dragging = true;
      render();
    });
    ctx.listen(dropzone, "dragover", (event: DragEvent) => {
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
    });
    ctx.listen(dropzone, "dragleave", (event: DragEvent) => {
      event.preventDefault();
      dragCount -= 1;
      if (0 >= dragCount) {
        dragCount = 0;
        dragging = false;
        render();
      }
    });
    ctx.listen(dropzone, "drop", (event: DragEvent) => {
      event.preventDefault();
      dragCount = 0;
      dragging = false;
      if (!ctx.options.disabled && event.dataTransfer)
        processFiles([...event.dataTransfer.files]);
      else render();
    });
    ctx.listen(
      doc,
      "reset",
      (event: Event) => {
        const formEl = event.target as HTMLFormElement | null;
        if (!formEl || formEl.tagName !== "FORM") return;
        if (input.form === formEl || formEl.contains(root)) resetToDefault();
      },
      { capture: true },
    );
    ctx.onUpdate(() => {
      render();
    });
    ctx.onDestroy(() => {
      for (const entry of [...previewEntries]) revokePreview(entry);
      previewEntries.length = 0;
    });
    render();
  });

  const enriched = Object.assign(handle, {
    focus: () => actions?.focus(),
    clear: () => {
      actions?.clear();
      return enriched;
    },
    reset: () => {
      actions?.reset();
      return enriched;
    },
    getFiles: () => actions?.getFiles() ?? [],
    removeFile: (target: number | File) => {
      actions?.removeFile(target);
      return enriched;
    },
  }) as unknown as FileUploadHandle;
  return enriched;
}
