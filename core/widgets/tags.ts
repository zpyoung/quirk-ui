import { spec } from "../contract";

/** One tag with a stable key that survives edits, reorders and removals of siblings. */
export interface TagItem {
  key: string;
  value: string;
}

/** Why a candidate tag was rejected. */
export type TagRejectReason = "duplicate" | "max" | "too-long" | "invalid";

/** A rejected candidate tag plus the user-facing message explaining it. */
export interface TagRejection {
  value: string;
  reason: TagRejectReason;
  message: string;
}

/** Rules shared by every add/edit attempt. */
export interface TagRules {
  /** Maximum number of tags; omitted means unlimited. */
  maxTags?: number;
  /** Maximum length of one tag; omitted means unlimited. */
  maxTagLength?: number;
  /** When false (default) a tag already present (case-insensitive) is rejected. */
  allowDuplicates?: boolean;
}

/** Shared TagsInput options (JSON-safe subset used by all three targets). */
export interface TagsInputOptions extends TagRules {
  label?: string;
  hint?: string;
  error?: string;
  id?: string;
  describedBy?: string;
  name?: string;
  form?: string;
  placeholder?: string;
  /** Controlled tag values. Held until the parent supplies a new array. */
  value?: readonly string[] | null;
  /** Uncontrolled initial tags, restored on form reset. */
  defaultValue?: readonly string[] | null;
  required?: boolean;
  disabled?: boolean;
  readOnly?: boolean;
  /** Paste/typing delimiters beyond the always-on newline split (default [","]). */
  delimiters?: readonly string[];
  /** Commit the draft when the input loses focus (default true). */
  addOnBlur?: boolean;
  className?: string;
}

export type TagKeyFactory = () => string;

/** Trim one candidate tag. Internal spacing is preserved ("machine learning"). */
export function normalizeTagValue(raw: string): string {
  return typeof raw === "string" ? raw.trim() : "";
}

/** Trim a value list and drop entries that become empty or are not strings. */
export function normalizeTagValues(
  values: readonly (string | null | undefined)[] | null | undefined,
): string[] {
  if (!values) return [];
  const out: string[] = [];
  for (const value of values) {
    const tag = normalizeTagValue(value as string);
    if (tag) out.push(tag);
  }
  return out;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Effective typing/paste delimiters: the configured list, or [","] when omitted. */
export function resolveTagDelimiters(
  delimiters?: readonly string[] | null,
): readonly string[] {
  return delimiters ?? [","];
}

/** True when a typed key commits the draft (single-character delimiters only). */
export function isTagDelimiter(
  key: string,
  delimiters?: readonly string[] | null,
): boolean {
  return key.length === 1 && resolveTagDelimiters(delimiters).includes(key);
}

/**
 * Split pasted/typed text into candidate tags on the given delimiters
 * (default comma) and on newlines. Candidates are trimmed; empties dropped.
 */
export function splitTagInput(
  text: string,
  delimiters: readonly string[] = [","],
): string[] {
  if (typeof text !== "string" || text === "") return [];
  const parts = resolveTagDelimiters(delimiters).filter(
    (d) => typeof d === "string" && d !== "",
  );
  const pattern = new RegExp(
    [...parts.map(escapeRegExp), "\\r\\n", "\\n", "\\r"].join("|"),
  );
  return text
    .split(pattern)
    .map((part) => normalizeTagValue(part))
    .filter(Boolean);
}

/** True when `candidate` (trimmed, case-insensitive) is already in `values`. */
export function isDuplicateTag(
  values: readonly string[],
  candidate: string,
  allowDuplicates = false,
): boolean {
  if (allowDuplicates) return false;
  const wanted = normalizeTagValue(candidate).toLowerCase();
  if (!wanted) return false;
  return values.some((value) => value.trim().toLowerCase() === wanted);
}

/**
 * Validate one candidate against the existing values. `existingValues` is the
 * list the candidate would join (for an edit: the list without the edited
 * tag, so the maximum check sees the true resulting length).
 */
export function validateTag(
  candidateRaw: string,
  existingValues: readonly string[],
  rules: TagRules = {},
): TagRejection | null {
  const value = normalizeTagValue(candidateRaw);
  if (!value) {
    return { value, reason: "invalid", message: "Enter a tag first." };
  }
  if (rules.maxTagLength != null && value.length > rules.maxTagLength) {
    return {
      value,
      reason: "too-long",
      message: `Tag "${value}" is longer than ${rules.maxTagLength} characters.`,
    };
  }
  if (isDuplicateTag(existingValues, value, rules.allowDuplicates)) {
    return {
      value,
      reason: "duplicate",
      message: `Tag "${value}" is already added.`,
    };
  }
  if (rules.maxTags != null && existingValues.length >= rules.maxTags) {
    return {
      value,
      reason: "max",
      message:
        rules.maxTags === 1
          ? "You can add at most 1 tag."
          : `You can add at most ${rules.maxTags} tags.`,
    };
  }
  return null;
}

/** Add every acceptable candidate in order; report the rest as rejections. */
export function addTagValues(
  items: readonly TagItem[],
  candidates: readonly string[],
  rules: TagRules,
  makeKey: TagKeyFactory,
): { items: TagItem[]; added: string[]; rejections: TagRejection[] } {
  const next = [...items];
  const added: string[] = [];
  const rejections: TagRejection[] = [];
  for (const raw of candidates) {
    const value = normalizeTagValue(raw);
    if (!value) continue;
    const rejection = validateTag(
      value,
      next.map((item) => item.value),
      rules,
    );
    if (rejection) {
      rejections.push(rejection);
      continue;
    }
    next.push({ key: makeKey(), value });
    added.push(value);
  }
  return { items: next, added, rejections };
}

/**
 * Reconcile previous items with a new value list, reusing the key of the
 * first still-unused previous item carrying the same value. Keys therefore
 * stay stable across external updates and sibling removals.
 */
export function reconcileTagItems(
  previous: readonly TagItem[],
  values: readonly string[],
  makeKey: TagKeyFactory,
): TagItem[] {
  const pool: Record<string, TagItem[]> = Object.create(null);
  for (const item of previous) {
    const queue = pool[item.value];
    if (queue) queue.push(item);
    else pool[item.value] = [item];
  }
  return normalizeTagValues(values).map((value) => {
    const queue = pool[value];
    const hit = queue && queue.length > 0 ? queue.shift() : undefined;
    return hit ? { key: hit.key, value } : { key: makeKey(), value };
  });
}

/** Remove the item at `index`; returns a new array (input untouched). */
export function removeTagAt(
  items: readonly TagItem[],
  index: number,
): TagItem[] {
  return items.filter((_, i) => i !== index);
}

/** Replace the value at `index`, keeping its stable key. */
export function replaceTagValue(
  items: readonly TagItem[],
  index: number,
  value: string,
): TagItem[] {
  return items.map((item, i) =>
    i === index ? { key: item.key, value } : item,
  );
}

/** The plain string values of a tag list, in order. */
export function tagValues(items: readonly TagItem[]): string[] {
  return items.map((item) => item.value);
}

/** Order-sensitive equality for tag value lists. */
export function sameTagValues(
  a: readonly string[],
  b: readonly string[],
): boolean {
  return a.length === b.length && a.every((value, i) => value === b[i]);
}

function countLabel(total: number): string {
  return `${total} ${total === 1 ? "tag" : "tags"}`;
}

/** Live-region message after one or more tags were added. */
export function tagsAddedAnnouncement(
  added: readonly string[],
  total: number,
): string {
  return added.length === 1
    ? `Tag added: ${added[0]}. ${countLabel(total)}.`
    : `Tags added: ${added.join(", ")}. ${countLabel(total)}.`;
}

/** Live-region message after a tag was removed. */
export function tagRemovedAnnouncement(value: string, total: number): string {
  return `Removed tag: ${value}. ${countLabel(total)}.`;
}

/** Live-region message after a tag was edited. */
export function tagUpdatedAnnouncement(value: string): string {
  return `Tag updated to ${value}.`;
}

/** Live-region message after every tag was cleared. */
export function tagsClearedAnnouncement(): string {
  return "All tags removed. 0 tags.";
}

/** Live-region message after a form reset restored the initial tags. */
export function tagsRestoredAnnouncement(total: number): string {
  return `Tags restored. ${countLabel(total)}.`;
}

const tagsTokens = [
  "--accent",
  "--danger",
  "--ink",
  "--muted",
  "--radius",
  "--surface",
  "--subtle",
  "--tint",
  "--focus-ring",
];

export const tagsSpecs = [
  spec({
    name: "TagsInput",
    description:
      "An editable tag/token input with stable item keys, duplicate and maximum rules, paste splitting on delimiters and newlines, inline tag editing, accessible removal buttons, repeated hidden form values and form-reset restoration of defaultValue. IME composition is kept separate from delimiter and Enter handling, so composing text never commits a tag.",
    parts: [
      "root",
      "label",
      "box",
      "tag",
      "tag-text",
      "remove",
      "control",
      "hidden-value",
      "hint",
      "error",
      "live",
    ],
    props: {
      label:
        "string; label text associated with the text input through its id (htmlFor). Without a label the input falls back to aria-label or 'Tags'",
      hint: "string; hint text referenced from the input via aria-describedby",
      error:
        "string; external error text; shown with role=alert, sets aria-invalid and merges its id into aria-describedby. Takes precedence over the latest validation message",
      id: "string; input id, from which label, hint, error and live-region ids derive; generated when omitted",
      describedBy:
        "string; external element ids merged into aria-describedby ahead of hint and error ids",
      name: "string; name of the repeated hidden inputs carrying one value per tag, in tag order",
      form: "string; id of the form the hidden inputs (and reset handling) are associated with",
      placeholder: "string; placeholder of the draft text input",
      value: "string[]; controlled tag values, held until an external update",
      defaultValue:
        "string[]; uncontrolled initial tags, restored on form reset",
      required:
        "boolean; shows a required marker and sets aria-required on the input",
      disabled:
        "boolean; disables the input, remove buttons and hidden values (excluded from FormData)",
      readOnly:
        "boolean; tags cannot be added, edited or removed and no remove buttons are rendered; hidden values still submit",
      maxTags:
        "number; maximum number of tags, excess candidates are rejected with an error",
      maxTagLength: "number; maximum length of a single tag",
      allowDuplicates:
        "boolean; when true duplicate tags are allowed (default false, compared case-insensitively after trimming)",
      delimiters:
        "string[]; characters that commit the draft while typing and split pasted text (default [',']; newlines always split pastes)",
      addOnBlur:
        "boolean; commit the draft when the input loses focus (default true)",
      className: "string; extra classes on the root",
    },
    defaults: {
      required: false,
      disabled: false,
      readOnly: false,
      allowDuplicates: false,
      addOnBlur: true,
      delimiters: [","],
    },
    states: ["valid", "error", "disabled", "readonly", "editing"],
    events: {
      valueChange:
        "string[]; tag values after an add, remove, edit, paste, clear or form reset. Never emitted for external controlled updates or no-op attempts.",
      inputChange:
        "string; draft text after typing, committing, pasting or clearing the input.",
      invalid:
        "{value:string,reason:'duplicate'|'max'|'too-long'|'invalid',message:string}; a candidate tag was rejected and the message is shown as the error and announced.",
    },
    methods: ["addTag", "removeTag", "clearTags", "getValue", "reset", "focus"],
    accessibility:
      "The label is associated with the draft input by id/for and clicking it focuses the input. Every tag has a remove button named 'Remove tag X'. ArrowLeft from the empty input focuses the last tag; arrows, Home and End move between tags, Enter or F2 (or double-click) edits a tag inline, Escape cancels an edit or returns focus to the input, and Backspace/Delete removes the focused tag or, from the empty input, the last tag. After a removal focus moves to the neighbouring tag or the input. A visually hidden aria-live=polite region announces additions, removals, updates, rejections and resets. Validation messages use role=alert, set aria-invalid and merge into aria-describedby; IME composition never commits on Enter or delimiters.",
    form: "One hidden input per tag, all named by name in tag order, so FormData carries repeated values in submission order; the form attribute is honoured when given. Disabled tags are excluded from FormData, read-only tags still submit. A form reset restores defaultValue (or the controlled value), clears the draft, any edit and the error, and announces the restoration.",
    tokens: tagsTokens,
    preferences: ["field"],
    example: {
      label: "Tags",
      name: "tags",
      placeholder: "Add a tag",
      hint: "Press Enter or comma to add a tag.",
      defaultValue: ["Design", "React"],
    },
  }),
];
