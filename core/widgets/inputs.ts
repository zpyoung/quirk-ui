import { spec } from "../contract";
import type { SegmentedOption } from "./fields";

/** Resize policy for a textarea control. */
export type TextareaResize = "none" | "vertical" | "horizontal" | "both";

/** Layout of the options in a radio group. */
export type RadioGroupOrientation = "vertical" | "inline";

/**
 * One radio-group option. Shares the SegmentedControl option shape
 * ({value,label,disabled}) and adds an optional per-option description
 * referenced from the radio via aria-describedby.
 */
export interface RadioOption extends SegmentedOption {
  description?: string;
}

/**
 * Normalise radio options shared with SegmentedControl: stringify
 * value/label, drop entries without a value, keep the first entry for a
 * duplicated value, and preserve order. Pure; used by every renderer.
 */
export function normalizeRadioOptions(
  input: readonly RadioOption[] | undefined | null,
): RadioOption[] {
  if (!input) return [];
  const seen = new Set();
  const out: RadioOption[] = [];
  for (const raw of input) {
    if (!raw) continue;
    const value = raw.value == null ? "" : String(raw.value);
    if (!value || seen.has(value)) continue;
    seen.add(value);
    const option: RadioOption = {
      value,
      label: raw.label == null ? value : String(raw.label),
    };
    if (raw.description !== undefined)
      option.description = String(raw.description);
    if (raw.disabled) option.disabled = true;
    out.push(option);
  }
  return out;
}

/** Ids for one radio option and its description, derived from the group id. */
export function createRadioOptionIds(
  groupId: string,
  value: string,
): { id: string; descriptionId: string } {
  const slug =
    String(value)
      .replace(/[^A-Za-z0-9_-]+/g, "-")
      .replace(/^-+|-+$/g, "") || "option";
  const id = `${groupId}-option-${slug}`;
  return { id, descriptionId: `${id}-description` };
}

/**
 * Clamp a measured auto-grow height between the rows-based minimum and an
 * optional maxRows-based maximum (both already in px). Pure.
 */
export function clampAutoGrowHeight(
  scrollHeight: number,
  minHeight: number,
  maxHeight?: number,
): number {
  let height = Math.max(scrollHeight, minHeight);
  if (maxHeight !== undefined && Number.isFinite(maxHeight))
    height = Math.min(height, Math.max(maxHeight, minHeight));
  return height;
}

const inputTokens = [
  "--accent",
  "--danger",
  "--muted",
  "--ink",
  "--line",
  "--surface",
  "--subtle",
  "--radius",
  "--focus-ring",
  "--on-accent",
];

export const inputsSpecs = [
  spec({
    name: "Textarea",
    description:
      "A labelled multiline native textarea bound to shared Field wiring (label, hint, error, described-by ids). Supports rows, min/max length, resize policy, required, disabled and read-only states, controlled value or uncontrolled defaultValue, and optional auto-grow capped at a maximum row count. Normal newline and IME composition behaviour is retained; valueChange is deferred until composition ends.",
    parts: ["root", "box", "label", "control", "hint"],
    props: {
      label:
        "string; label text associated with the textarea through its id (htmlFor)",
      hint: "string; hint text referenced via aria-describedby",
      error:
        "string; error text referenced via aria-describedby, sets aria-invalid and the error state, announced with role=alert",
      id: "string; textarea id, from which hint and error ids derive; generated when omitted",
      describedBy:
        "string; external element ids merged into aria-describedby ahead of hint and error ids",
      "aria-describedby":
        "string; external element ids merged ahead of hint and error ids (alias of describedBy)",
      labelPosition:
        "'inside'|'above'|'beside'; placement of the label (default 'inside')",
      name: "string; textarea name for form submission",
      form: "string; id of the form the textarea is associated with",
      placeholder: "string; placeholder text",
      value: "string; controlled value",
      defaultValue:
        "string; uncontrolled initial value, restored on form reset",
      rows: "number; visible row count (default 3)",
      minLength: "number; native minlength validation",
      maxLength: "number; native maxlength validation",
      required: "boolean; native required validation plus a required marker",
      disabled: "boolean; disables the textarea (excluded from FormData)",
      readOnly: "boolean; makes the textarea read-only (still submitted)",
      resize:
        "'none'|'vertical'|'horizontal'|'both'; native resize policy (default 'vertical')",
      autoGrow:
        "boolean; grows the textarea with its content, shrinking again after deletion, capped by maxRows",
      maxRows:
        "number; maximum visible rows when autoGrow is set (unbounded when omitted)",
      className: "string; extra classes on the root",
    },
    defaults: {
      rows: 3,
      resize: "vertical",
      autoGrow: false,
      labelPosition: "inside",
      required: false,
      disabled: false,
      readOnly: false,
    },
    slots: ["error"],
    states: ["error", "disabled", "required"],
    events: {
      valueChange:
        "Detail is the textarea value string, emitted on each user edit; deferred during IME composition until compositionend.",
    },
    methods: ["focus"],
    accessibility:
      "The label is associated with the textarea by id/for and clicking it focuses the control. Hint and error ids are merged into aria-describedby, errors set aria-invalid and use role=alert, required sets aria-required.",
    form: "Native textarea: participates in FormData when named (newlines preserved), honours the form attribute, reset restores defaultValue.",
    tokens: inputTokens,
    preferences: ["labelPosition", "field"],
    example: {
      label: "Notes",
      name: "notes",
      placeholder: "Add notes",
      hint: "Markdown is supported.",
      defaultValue: "First line",
      rows: 3,
      labelPosition: "inside",
    },
  }),
  spec({
    name: "Checkbox",
    description:
      "A labelled native checkbox with shared Field description wiring (hint, error, described-by). Supports checked, defaultChecked and indeterminate (DOM property) states, with a shared mixed-state visual, and native name, submitted value, required and disabled handling.",
    parts: ["root", "label", "control", "text", "hint"],
    props: {
      label: "string; text shown beside the checkbox, wrapping the control",
      hint: "string; hint text referenced from the checkbox via aria-describedby",
      error:
        "string; error text referenced via aria-describedby, sets aria-invalid and the error state, announced with role=alert",
      id: "string; checkbox id, from which hint and error ids derive; generated when omitted",
      describedBy:
        "string; external element ids merged into aria-describedby ahead of hint and error ids",
      "aria-describedby":
        "string; external element ids merged ahead of hint and error ids (alias of describedBy)",
      checked: "boolean; controlled checked state",
      defaultChecked:
        "boolean; uncontrolled initial state, restored on form reset",
      indeterminate:
        "boolean; sets the DOM indeterminate property (mixed visual state) on mount and when updated",
      value:
        "string; value submitted when checked (native default 'on' when omitted)",
      name: "string; checkbox name for form submission",
      form: "string; id of the form the checkbox is associated with",
      required:
        "boolean; native required validation (must be checked) plus a required marker",
      disabled: "boolean; disables the checkbox (excluded from FormData)",
      className: "string; extra classes on the root",
    },
    defaults: { indeterminate: false, required: false, disabled: false },
    slots: ["error"],
    states: ["checked", "indeterminate", "disabled", "required", "error"],
    events: {
      valueChange:
        "Detail is the checked boolean, emitted exactly once per user toggle.",
    },
    methods: ["focus"],
    accessibility:
      "Native checkbox whose accessible name is its label text; hint and error ids are merged into aria-describedby, errors set aria-invalid and role=alert, required sets aria-required. Space toggles and label clicks toggle once.",
    form: "Native checkbox: when named, enabled and checked its value is submitted, honours the form attribute, reset restores defaultChecked.",
    tokens: inputTokens,
    preferences: ["field"],
    example: {
      label: "Subscribe to updates",
      name: "subscribe",
      hint: "You can unsubscribe anytime.",
      defaultChecked: false,
    },
  }),
  spec({
    name: "RadioGroup",
    description:
      "A native radio group rendered as a fieldset with an accessible legend. Options share the SegmentedControl option shape (value, label, disabled) plus optional per-option descriptions, support vertical and inline layouts, and default or controlled selection. It is the distinct radio presentation of the shared option normalization.",
    parts: [
      "root",
      "label",
      "options",
      "option",
      "control",
      "text",
      "text-wrap",
      "description",
      "hint",
    ],
    props: {
      label: "string; legend text naming the group",
      hint: "string; hint text referenced from every radio via aria-describedby",
      error:
        "string; error text referenced via aria-describedby, announced with role=alert",
      id: "string; root id, from which label, option and description ids derive; generated when omitted",
      describedBy:
        "string; external element ids merged into aria-describedby ahead of description, hint and error ids",
      "aria-describedby":
        "string; external element ids merged ahead of hint and error ids (alias of describedBy)",
      options:
        "array of {value,label,description?,disabled?}; rendered as native radio options sharing one name",
      value: "string; controlled selected option value",
      defaultValue:
        "string; uncontrolled initial selection, restored on form reset",
      name: "string; shared radio name; generated when omitted",
      form: "string; id of the form the radios are associated with",
      required:
        "boolean; native required validation on the group (a selection is required) plus a required marker",
      disabled: "boolean; disables the whole group",
      orientation: "'vertical'|'inline'; option layout (default 'vertical')",
      className: "string; extra classes on the root",
    },
    defaults: { orientation: "vertical", disabled: false, required: false },
    slots: ["error"],
    states: ["disabled", "required", "error"],
    events: {
      valueChange:
        "Detail is the selected option value string, emitted once per user selection.",
    },
    methods: ["focus"],
    accessibility:
      "Native fieldset/legend names the group; native radios in one named group give a single tab stop and arrow-key movement. Per-option descriptions, the hint and any error are referenced from each radio via aria-describedby.",
    form: "Native radios: the checked value submits once under the shared name, honours the form attribute, reset restores defaultValue (or the initially checked radio). Groups in separate forms stay independent.",
    tokens: inputTokens,
    preferences: ["field"],
    example: {
      label: "Priority",
      name: "priority",
      defaultValue: "normal",
      hint: "Choose one.",
      orientation: "vertical",
      options: [
        { value: "low", label: "Low", description: "Earliest delivery" },
        { value: "normal", label: "Normal", description: "Standard delivery" },
        { value: "high", label: "High", description: "Urgent delivery" },
      ],
    },
  }),
];
