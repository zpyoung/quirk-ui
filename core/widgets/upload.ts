import { spec } from "../contract";

/** Why a file was rejected by {@link validateUploadFiles}. */
export type UploadRejectionReason = "type" | "size" | "count" | "duplicate";

/** Limits applied to a batch of incoming files. */
export interface FileUploadLimits {
  /** `accept` attribute value: extensions, exact types or `type/*` wildcards. */
  accept?: string;
  /** Maximum number of selected files (ignored when `multiple` is false). */
  maxFiles?: number;
  /** Maximum size of one file in bytes. */
  maxSize?: number;
  /** When false, a new selection replaces the old one and holds at most one file. */
  multiple?: boolean;
  /** When true, the same name/size/type file may be selected more than once. */
  allowDuplicates?: boolean;
}

/** One rejected file, with the metadata both renderers display. */
export interface RejectedUploadFile {
  file: File;
  name: string;
  size: number;
  type: string;
  reason: UploadRejectionReason;
  message: string;
}

/** Outcome of validating a batch against the current selection. */
export interface UploadValidationResult {
  accepted: File[];
  rejected: RejectedUploadFile[];
}

/** Identity used for duplicate detection: name, size and type. */
export function uploadFileKey(file: {
  name: string;
  size: number;
  type: string;
}): string {
  return `${file.name}\n${file.size}\n${file.type}`;
}

/**
 * Whether a file matches an `accept` string. Tokens may be extensions
 * (`.pdf` or `*.pdf`), exact MIME types (`image/png`) or wildcards
 * (`image/*`), matched case-insensitively. An empty accept matches all.
 */
export function matchesUploadAccept(
  file: { name: string; type: string },
  accept?: string,
): boolean {
  if (!accept) return true;
  const tokens = accept
    .split(",")
    .map((token) => token.trim().toLowerCase())
    .filter(Boolean);
  if (tokens.length === 0) return true;
  const name = file.name.toLowerCase();
  const type = file.type.toLowerCase();
  return tokens.some((token) => {
    if (token.startsWith("*.")) return name.endsWith(token.slice(1));
    if (token.startsWith(".")) return name.endsWith(token);
    if (token.endsWith("/*")) return type.startsWith(token.slice(0, -1));
    return type === token;
  });
}

/** Human-readable file size: `512 B`, `1.5 KB`, `2 MB`, … */
export function formatUploadFileSize(bytes: number): string {
  if (!Number.isFinite(bytes)) return "0 B";
  const size = Math.max(0, bytes);
  if (1024 > size) return `${size} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let value = size;
  let unitIndex = -1;
  while (value >= 1024 && units.length > unitIndex + 1) {
    value /= 1024;
    unitIndex++;
  }
  return `${value.toFixed(1).replace(/\.0$/, "")} ${units[unitIndex]}`;
}

/**
 * Validate incoming files against the current selection and limits.
 * Rejection checks run in type, size, duplicate, then count order.
 * When `multiple` is false the existing selection is replaced.
 */
export function validateUploadFiles(
  incoming: readonly File[],
  existing: readonly File[],
  limits: FileUploadLimits = {},
): UploadValidationResult {
  const multiple = limits.multiple !== false;
  const limit = multiple
    ? limits.maxFiles !== undefined && Number.isFinite(limits.maxFiles)
      ? Math.max(0, Math.floor(limits.maxFiles))
      : Infinity
    : 1;
  const base = multiple ? existing : [];
  const allowDuplicates = limits.allowDuplicates === true;
  const seen = new Set(base.map(uploadFileKey));
  const room = limit - base.length;
  const accepted: File[] = [];
  const rejected: RejectedUploadFile[] = [];
  const reject = (
    file: File,
    reason: UploadRejectionReason,
    message: string,
  ) => {
    rejected.push({
      file,
      name: file.name,
      size: file.size,
      type: file.type,
      reason,
      message,
    });
  };
  for (const file of incoming) {
    if (!matchesUploadAccept(file, limits.accept)) {
      reject(file, "type", `${file.name} has an unsupported file type.`);
    } else if (limits.maxSize !== undefined && file.size > limits.maxSize) {
      reject(
        file,
        "size",
        `${file.name} exceeds the maximum file size of ${formatUploadFileSize(limits.maxSize)}.`,
      );
    } else if (!allowDuplicates && seen.has(uploadFileKey(file))) {
      reject(file, "duplicate", `${file.name} is already selected.`);
    } else if (accepted.length >= room) {
      reject(
        file,
        "count",
        `${file.name} exceeds the maximum of ${limit} file${limit === 1 ? "" : "s"}.`,
      );
    } else {
      accepted.push(file);
      seen.add(uploadFileKey(file));
    }
  }
  return { accepted, rejected };
}

/** Build multipart form data with one entry per file under `name`. */
export function createUploadFormData(
  files: readonly File[],
  name = "files",
  formData?: FormData,
): FormData {
  const data = formData ?? new FormData();
  for (const file of files) data.append(name, file);
  return data;
}

const uploadTokens = [
  "--accent",
  "--danger",
  "--muted",
  "--ink",
  "--line",
  "--surface",
  "--subtle",
  "--tint",
  "--radius",
  "--button-bg",
  "--button-ink",
  "--button-height",
  "--button-radius",
];

export const uploadSpecs = [
  spec({
    name: "FileUpload",
    description:
      "A native file input paired with an accessible trigger, a drop target and a selected-file list with removal. Selections accumulate (or replace when multiple is false), are validated against accept, per-file size, count and duplicate limits in shared core logic, and stay synced to the native input so a surrounding form submits them as multipart FormData. Transport, storage and server validation stay with the application; selected File objects are exposed through callbacks.",
    parts: [
      "root",
      "label",
      "dropzone",
      "dropText",
      "trigger",
      "input",
      "hint",
    ],
    props: {
      label: "string; label text associated with the file input by htmlFor",
      name: "string; form field name of the native input while files are selected (default 'files'); omitted while empty so no empty file entry is submitted",
      form: "string; id of the form the input is associated with",
      hint: "string; hint text referenced from the input via aria-describedby",
      id: "string; input id, from which label, hint and error ids derive; generated when omitted",
      accept:
        "string; accept attribute value (extensions, MIME types or type/* wildcards); non-matching files are rejected with reason 'type'",
      multiple:
        "boolean; allows accumulating selections (default true); false replaces and holds one file",
      maxFiles:
        "number; maximum number of selected files; extras are rejected with reason 'count'",
      maxSize:
        "number; maximum size of one file in bytes; larger files are rejected with reason 'size'",
      allowDuplicates:
        "boolean; allows the same name/size/type file twice (default false; repeats are rejected with reason 'duplicate')",
      value: "File[]; controlled selected files",
      defaultValue:
        "File[]; uncontrolled initial selection, restored on form reset",
      disabled:
        "boolean; disables trigger, input and removal (excluded from FormData)",
      required:
        "boolean; native required validation (needs at least one file) plus a required marker",
      buttonLabel: "string; trigger button text (default 'Choose files')",
      dropLabel: "string; drop target text (default 'Drag files here')",
      removeLabel:
        "string; removal action text, prefixed to each file name as its aria-label (default 'Remove')",
      showPreview:
        "boolean; shows image thumbnails for image files (default false); preview object URLs are revoked on removal, replacement and destroy",
      className: "string; extra classes on the root",
    },
    defaults: {
      name: "files",
      multiple: true,
      allowDuplicates: false,
      disabled: false,
      required: false,
      showPreview: false,
      buttonLabel: "Choose files",
      dropLabel: "Drag files here",
      removeLabel: "Remove",
    },
    slots: [
      "list",
      "item",
      "fileName",
      "fileMeta",
      "remove",
      "preview",
      "rejections",
      "rejection",
    ],
    states: ["empty", "filled", "dragging", "disabled"],
    events: {
      valueChange:
        "Detail is the selected File objects (File[]) after a selection, removal, clear or form reset; not fired for external controlled updates.",
      rejected:
        "Detail is an array of {file,name,size,type,reason,message} for files rejected by the accept, size, count or duplicate limits.",
    },
    methods: ["clear", "getFiles", "removeFile"],
    accessibility:
      "The label is associated with the native file input, the trigger button activates the same input (the input itself is visually hidden with tabindex=-1 so the trigger is the single tab stop), each removal button is named 'Remove {file name}', rejections are announced with role=alert and referenced from the input via aria-describedby, and the drop target mirrors the disabled state.",
    form: "Native file input named by `name` while files are selected and associated by `form`: selected files are synced into the input so FormData(form) carries one multipart entry per file and no entry while empty; form reset restores defaultValue and re-syncs the input.",
    tokens: uploadTokens,
    preferences: ["field"],
    example: {
      label: "Upload files",
      name: "files",
      hint: "Images or PDF, up to 1 MB each.",
      accept: "image/*,.pdf",
      multiple: true,
      maxFiles: 4,
      maxSize: 1048576,
      buttonLabel: "Choose files",
      dropLabel: "Drag files here",
    },
  }),
];
