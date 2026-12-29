import { spec } from "../contract";

/** Where a field label sits relative to its control. */
export type FieldLabelPosition = "inside" | "above" | "beside";

/** Derived ids for one control and its label, hint and error. */
export interface FieldIds {
  id: string;
  labelId: string;
  hintId: string;
  errorId: string;
}

/** Derive label/hint/error ids from a control id. Pure; reusable by any widget. */
export function createFieldIds(id: string): FieldIds {
  return {
    id,
    labelId: `${id}-label`,
    hintId: `${id}-hint`,
    errorId: `${id}-error`,
  };
}

/**
 * Merge `aria-describedby` contributions: external ids first, then hint and
 * error ids supplied by the caller. Whitespace-split, de-duplicated, order
 * preserved; returns undefined when nothing remains.
 */
export function mergeDescribedBy(
  ...parts: readonly (string | undefined | null | false)[]
): string | undefined {
  const seen = new Set();
  const ids: string[] = [];
  for (const part of parts) {
    if (!part) continue;
    for (const id of part.split(/\s+/)) {
      if (id && !seen.has(id)) {
        seen.add(id);
        ids.push(id);
      }
    }
  }
  return ids.length ? ids.join(" ") : undefined;
}

/** A monotonic id generator (`prefix-1`, `prefix-2`, …) with no global state. */
export function createIdGenerator(prefix = "q-field"): () => string {
  let counter = 0;
  return () => `${prefix}-${++counter}`;
}

export type TextFieldType =
  | "text"
  | "email"
  | "password"
  | "search"
  | "tel"
  | "url"
  | "number"
  | "date"
  | "datetime-local"
  | "month"
  | "time"
  | "week";

/** One select option. In JSON options a bare string may be used instead. */
export interface SelectOption {
  value?: string;
  label: string;
  disabled?: boolean;
  hidden?: boolean;
}

/** One radio option in a segmented control. */
export interface SegmentedOption {
  value: string;
  label: string;
  disabled?: boolean;
}

const fieldTokens = [
  "--accent",
  "--danger",
  "--muted",
  "--ink",
  "--line",
  "--surface",
  "--subtle",
  "--radius",
  "--focus-ring",
];

export const fieldsSpecs = [
  spec({
    name: "Field",
    description:
      "Wires a label, hint, error, required marker and described-by references around a form control. Renders a default text input when no control is supplied; in vanilla it can bind an existing control element.",
    parts: ["root", "box", "label", "control", "hint", "error"],
    props: {
      label:
        "string; label text associated with the control through its id (htmlFor)",
      hint: "string; hint text referenced from the control via aria-describedby",
      error:
        "string; error text referenced via aria-describedby, sets aria-invalid and the error state, announced with role=alert",
      id: "string; control id, from which hint and error ids derive; generated when omitted",
      describedBy:
        "string; external element ids merged into aria-describedby ahead of hint and error ids",
      required:
        "boolean; shows a required marker and sets aria-required on the control and required on the default control",
      disabled:
        "boolean; applies the disabled state and disables the default control",
      labelPosition:
        "'inside'|'above'|'beside'; placement of the label (default 'inside')",
      name: "string; name of the default control",
      form: "string; id of the form the default control is associated with",
      placeholder: "string; placeholder of the default control",
      type: "string; type of the default control (default 'text')",
      value: "string; value of the default control (controlled)",
      defaultValue:
        "string; initial value of the default control (uncontrolled; restored on form reset)",
      className: "string; extra classes on the root",
    },
    defaults: { labelPosition: "inside", required: false, disabled: false },
    slots: ["control"],
    states: ["error", "disabled", "required"],
    events: {
      change:
        "Emitted by the bound or default control; detail is the control value (string, string[] for a multiple select, boolean checked for checkbox/radio).",
    },
    accessibility:
      "The label is associated with the control, clicking it focuses the control. Hint and error ids are merged into aria-describedby, errors set aria-invalid and use role=alert, required sets aria-required.",
    form: "The control keeps its native name and form association; Field adds labelling only.",
    tokens: fieldTokens,
    preferences: ["labelPosition", "field"],
    example: {
      label: "Task name",
      name: "task",
      placeholder: "Review launch copy",
      hint: "Shown in the task list.",
    },
  }),
  spec({
    name: "TextField",
    description:
      "A labelled single-line text input with hint and error wiring. Supports controlled value and uncontrolled defaultValue, native name/form/required/disabled, and inside, above or beside label placement.",
    parts: ["root", "box", "label", "control", "hint", "error"],
    props: {
      label: "string; label text associated with the input",
      hint: "string; hint text referenced via aria-describedby",
      error:
        "string; error text referenced via aria-describedby, sets aria-invalid and the error state",
      id: "string; input id, from which hint and error ids derive; generated when omitted",
      describedBy:
        "string; external ids merged into aria-describedby ahead of hint and error ids",
      type: "string; text|email|password|search|tel|url|number|date|datetime-local|month|time|week (default 'text')",
      value: "string; controlled value",
      defaultValue:
        "string; uncontrolled initial value, restored on form reset",
      name: "string; input name for form submission",
      form: "string; id of the form the input is associated with",
      required: "boolean; native required validation plus a required marker",
      disabled: "boolean; disables the input (excluded from FormData)",
      placeholder: "string; placeholder text",
      labelPosition:
        "'inside'|'above'|'beside'; placement of the label (default 'inside')",
      className: "string; extra classes on the root",
    },
    defaults: {
      type: "text",
      labelPosition: "inside",
      required: false,
      disabled: false,
    },
    states: ["error", "disabled", "required"],
    events: {
      change: "Detail is the input value string, emitted on each user edit.",
    },
    accessibility:
      "Label associated by id/for; hint and error merged into aria-describedby; error sets aria-invalid and role=alert; required sets aria-required. Label click focuses the input.",
    form: "Native input: participates in FormData when named, honours the form attribute, reset restores defaultValue.",
    tokens: fieldTokens,
    preferences: ["labelPosition", "field"],
    example: {
      label: "Task name",
      name: "task",
      type: "text",
      placeholder: "Review launch copy",
      hint: "Shown in the task list.",
      labelPosition: "inside",
    },
  }),
  spec({
    name: "SelectField",
    description:
      "A labelled native select with hint and error wiring. Options can be supplied as JSON-safe option objects or, in React, as option children. Supports single and multiple selection with controlled value or defaultValue.",
    parts: ["root", "box", "label", "control", "hint", "error"],
    props: {
      label: "string; label text associated with the select",
      hint: "string; hint text referenced via aria-describedby",
      error:
        "string; error text referenced via aria-describedby, sets aria-invalid and the error state",
      id: "string; select id, from which hint and error ids derive; generated when omitted",
      describedBy:
        "string; external ids merged into aria-describedby ahead of hint and error ids",
      options:
        "array of {value?,label,disabled?,hidden?} (bare strings allowed); rendered as option elements. React children options are preserved when used instead.",
      multiple:
        "boolean; allows multiple selection (value is then a string array)",
      value: "string|string[]; controlled selected value(s)",
      defaultValue:
        "string|string[]; uncontrolled initial selection, restored on form reset",
      name: "string; select name for form submission (one entry per selected value when multiple)",
      form: "string; id of the form the select is associated with",
      required: "boolean; native required validation plus a required marker",
      disabled: "boolean; disables the select (excluded from FormData)",
      labelPosition:
        "'inside'|'above'|'beside'; placement of the label (default 'inside')",
      className: "string; extra classes on the root",
    },
    defaults: {
      labelPosition: "inside",
      required: false,
      disabled: false,
      multiple: false,
    },
    states: ["error", "disabled", "required"],
    events: {
      change:
        "Detail is the selected value string, or a string array when multiple is set.",
    },
    accessibility:
      "Label associated by id/for; hint and error merged into aria-describedby; error sets aria-invalid and role=alert; required sets aria-required. Native select keyboard behaviour is preserved.",
    form: "Native select: submits selected values under name (repeated for multiple), honours the form attribute, reset restores defaultValue selection.",
    tokens: fieldTokens,
    preferences: ["labelPosition", "field"],
    example: {
      label: "Priority",
      name: "priority",
      defaultValue: "normal",
      options: [
        { value: "low", label: "Low" },
        { value: "normal", label: "Normal" },
        { value: "high", label: "High" },
      ],
    },
  }),
  spec({
    name: "Switch",
    description:
      "A native checkbox styled as a switch with an associated label. Controlled checked or uncontrolled defaultChecked, with native name/form/required/disabled support.",
    parts: ["root", "control", "text"],
    props: {
      label: "string; text shown beside the switch, wrapping the control",
      id: "string; input id; generated when omitted in vanilla",
      checked: "boolean; controlled checked state",
      defaultChecked:
        "boolean; uncontrolled initial state, restored on form reset",
      value: "string; value submitted when checked (default 'on')",
      name: "string; input name for form submission",
      form: "string; id of the form the input is associated with",
      required: "boolean; native required validation (must be checked)",
      disabled: "boolean; disables the switch (excluded from FormData)",
      className: "string; extra classes on the root",
    },
    defaults: { required: false, disabled: false },
    states: ["checked", "disabled", "required"],
    events: {
      change: "Detail is the checked boolean.",
    },
    accessibility:
      "Native checkbox with role=switch inside its label, so the text is the accessible name and clicking it toggles. Keyboard Space toggles; focus ring is visible.",
    form: "Native checkbox: when named and checked its value is submitted, honours the form attribute, reset restores defaultChecked.",
    tokens: ["--accent", "--line", "--subtle", "--surface", "--focus-ring"],
    preferences: ["switchShape"],
    example: {
      label: "Remind me tomorrow",
      name: "remind",
      defaultChecked: true,
    },
  }),
  spec({
    name: "SegmentedControl",
    description:
      "A labelled radio group presented as segmented options. Native radios share a name for arrow-key movement, FormData submission and reset behaviour; controlled value or defaultValue in both renderers.",
    parts: ["root", "label", "track", "option", "control", "text"],
    props: {
      label: "string; group label referenced with aria-labelledby",
      options: "array of {value,label,disabled?}; rendered as radio options",
      value: "string; controlled selected option value",
      defaultValue:
        "string; uncontrolled initial selection, restored on form reset",
      name: "string; shared radio name; generated when omitted",
      form: "string; id of the form the radios are associated with",
      disabled: "boolean; disables the whole group",
      id: "string; root id; label and generated name ids derive from it when given",
      className: "string; extra classes on the root",
    },
    defaults: { disabled: false },
    states: ["disabled"],
    events: {
      change: "Detail is the selected option value string.",
    },
    accessibility:
      "role=radiogroup labelled by the label span; native radios in one named group give a single tab stop and arrow-key movement between options.",
    form: "Native radios: the checked value submits under the shared name, honours the form attribute, reset restores defaultValue (or the initially checked radio).",
    tokens: [
      "--accent",
      "--muted",
      "--ink",
      "--surface",
      "--subtle",
      "--radius",
      "--focus-ring",
    ],
    example: {
      label: "Priority",
      name: "priority",
      defaultValue: "normal",
      options: [
        { value: "low", label: "Low" },
        { value: "normal", label: "Normal" },
        { value: "high", label: "High" },
      ],
    },
  }),
];
