import * as combobox from "@zag-js/combobox";
import * as select from "@zag-js/select";
import { spec } from "../contract";

/** Zag combobox machine/connect shared by the React and vanilla adapters. */
export const comboboxMachine: typeof combobox.machine = combobox.machine;
export const comboboxConnect = combobox.connect;
export type ComboboxMachineProps = combobox.Props;
export type ComboboxService = combobox.Service;
export type ComboboxApi = combobox.Api;

/** Zag select machine/connect shared by the React and vanilla adapters. */
export const selectMachine: typeof select.machine = select.machine;
export const selectConnect = select.connect;
export type SelectMachineProps = select.Props;
export type SelectService = select.Service;
export type SelectApi = select.Api;

/**
 * One choice. `value` is the submitted key; `label` is display text only.
 * Duplicate labels are fine when keys differ; duplicate keys are dropped
 * after the first occurrence by {@link normalizeChoices}.
 */
export interface Choice {
  value: string;
  label: string;
  disabled?: boolean;
  /** Optional group heading this choice belongs to. */
  group?: string;
}

/** A choice as accepted from JSON options: a bare string means value=label. */
export type ChoiceInput = Choice | string;

/** Choices grouped under one heading, in first-appearance order. */
export interface ChoiceGroup {
  label: string;
  options: Choice[];
}

/** Normalize arbitrary choice input: stringify keys/labels, drop keyless or duplicate-key entries. */
export function normalizeChoices(
  input: readonly ChoiceInput[] | null | undefined,
): Choice[] {
  if (!input) return [];
  const seen = new Set();
  const out: Choice[] = [];
  for (const raw of input) {
    if (raw == null) continue;
    const item: Choice =
      typeof raw === "string" ? { value: raw, label: raw } : raw;
    const value = item.value == null ? "" : String(item.value);
    if (!value || seen.has(value)) continue;
    seen.add(value);
    const label =
      item.label == null || String(item.label) === ""
        ? value
        : String(item.label);
    const choice: Choice = { value, label, disabled: Boolean(item.disabled) };
    if (item.group != null && String(item.group) !== "") {
      choice.group = String(item.group);
    }
    if (choice.disabled === false) delete choice.disabled;
    out.push(choice);
  }
  return out;
}

/**
 * Filter choices by a query: every whitespace-separated term must appear
 * (case-insensitively) in the label or the submitted key. An empty query
 * returns every choice in order. Always filters the list it is given with
 * the query it is given, so callers re-running it on external updates can
 * never render results for a superseded query.
 */
export function filterChoices(
  input: readonly ChoiceInput[] | null | undefined,
  query: string,
): Choice[] {
  const all = normalizeChoices(input);
  const terms = String(query ?? "")
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  if (!terms.length) return all;
  return all.filter((choice) => {
    const haystack = `${choice.label} ${choice.value}`.toLowerCase();
    return terms.every((term) => haystack.includes(term));
  });
}

/** Group choices by their `group` label, preserving first-appearance order. */
export function groupChoices(
  input: readonly ChoiceInput[] | null | undefined,
): ChoiceGroup[] {
  const groups: ChoiceGroup[] = [];
  const byLabel = new Map();
  for (const choice of normalizeChoices(input)) {
    const label = choice.group ?? "";
    let group = byLabel.get(label);
    if (!group) {
      group = { label, options: [] };
      byLabel.set(label, group);
      groups.push(group);
    }
    group.options.push(choice);
  }
  return groups;
}

/** Display label for a submitted key, or undefined when the key is absent. */
export function choiceLabel(
  input: readonly ChoiceInput[] | null | undefined,
  value: string | null | undefined,
): string | undefined {
  if (!value) return undefined;
  return normalizeChoices(input).find((c) => c.value === value)?.label;
}

/** Keep only selected keys that still exist in the choice list (stale-item prune). */
export function pruneChoiceValues(
  values: readonly string[] | null | undefined,
  input: readonly ChoiceInput[] | null | undefined,
): string[] {
  const known = new Set(normalizeChoices(input).map((c) => c.value));
  const out: string[] = [];
  for (const value of values ?? []) {
    if (value && known.has(value) && !out.includes(value)) out.push(value);
  }
  return out;
}

/** Token minted for one async choice search. */
export interface ChoiceSearch {
  seq: number;
  query: string;
}

/** Race guard for externally fetched results: only the newest search counts. */
export interface ChoiceSearchTracker {
  begin(query: string): ChoiceSearch;
  isCurrent(token: ChoiceSearch | null | undefined): boolean;
  current(): ChoiceSearch | null;
  invalidate(): void;
}

/**
 * Create a tracker for async result fetching: mint a token when a search
 * starts and apply its results only while {@link ChoiceSearchTracker.isCurrent}
 * holds, so a slow earlier response can never replace a newer one.
 */
export function createChoiceSearch(): ChoiceSearchTracker {
  let seq = 0;
  let latest: ChoiceSearch | null = null;
  return {
    begin(query) {
      latest = { seq: ++seq, query: String(query ?? "") };
      return latest;
    },
    isCurrent(token) {
      return token != null && latest != null && token.seq === latest.seq;
    },
    current() {
      return latest;
    },
    invalidate() {
      latest = null;
      seq += 1;
    },
  };
}

/** Build the Zag list collection for a set of choices (value=key, string=label). */
export function createChoiceCollection(
  items: readonly ChoiceInput[],
): NonNullable<combobox.Props<Choice>["collection"]> {
  const choices = normalizeChoices(items);
  const groupOrder: string[] = [];
  for (const choice of choices) {
    const group = choice.group ?? "";
    if (!groupOrder.includes(group)) groupOrder.push(group);
  }
  return combobox.collection({
    items: choices,
    itemToValue: (choice) => choice.value,
    itemToString: (choice) => choice.label,
    isItemDisabled: (choice) => Boolean(choice.disabled),
    groupBy: (choice) => choice.group ?? "",
    groupSort: groupOrder,
  });
}

export type ChoiceCollection = ReturnType<typeof createChoiceCollection>;

/** Shared labelled-choice options used by both Combobox and Select. */
export interface ChoiceFieldOptions {
  id?: string;
  label: string;
  /** Choice list; the source of submitted keys and display labels. */
  options?: readonly ChoiceInput[];
  /** Form field name; a hidden native control submits the selected key(s). */
  name?: string;
  /** Id of the form the hidden control belongs to. */
  form?: string;
  hint?: string;
  error?: string;
  placeholder?: string;
  disabled?: boolean;
  readOnly?: boolean;
  required?: boolean;
  invalid?: boolean;
  loading?: boolean;
  open?: boolean;
  defaultOpen?: boolean;
  /** Render a clear button that empties the selection (default true). */
  clearable?: boolean;
  noResultsText?: string;
  loadingText?: string;
  className?: string;
  onOpenChange?: (open: boolean) => void;
}

/** Options for the Combobox (single key; display text lives in the input). */
export interface ComboboxOptions extends ChoiceFieldOptions {
  /** Controlled selected key; "" means nothing selected. */
  value?: string;
  /** Uncontrolled initial selected key (restored on form reset / reset()). */
  defaultValue?: string;
  /** Controlled input text. */
  inputValue?: string;
  /** Uncontrolled initial input text; defaults to the defaultValue label. */
  defaultInputValue?: string;
  /** Allow submitted values that are not one of the choices (default false). */
  allowCustomValue?: boolean;
  onValueChange?: (key: string) => void;
  onInputValueChange?: (text: string) => void;
  onHighlightChange?: (key: string | null) => void;
}

/** Options for the custom Select (single key string, or key array when multiple). */
export interface SelectOptions extends ChoiceFieldOptions {
  /** Controlled selected key (single) or keys (multiple). */
  value?: string | readonly string[];
  /** Uncontrolled initial selected key(s) (restored on form reset / reset()). */
  defaultValue?: string | readonly string[];
  multiple?: boolean;
  closeOnSelect?: boolean;
  onValueChange?: (value: string | string[]) => void;
  onHighlightChange?: (key: string | null) => void;
}

function toKeyArray(value: string | readonly string[] | undefined): string[] {
  if (value === undefined) return [];
  return (Array.isArray(value) ? [...value] : [value]).filter(
    (v): v is string => typeof v === "string" && v !== "",
  );
}

const choicePositioning = {
  placement: "bottom-start",
  gutter: 4,
  sameWidth: true,
} as const;

/**
 * Map shared combobox options to Zag machine props. `collection` must be the
 * currently filtered choice list; `allChoices` is the full list used to
 * prune stale keys and resolve the default input label. The Zag input never
 * receives `name`: adapters render a hidden control that submits the key.
 */
export function toComboboxProps(
  options: ComboboxOptions,
  id: string,
  collection: ChoiceCollection,
): ComboboxMachineProps & { id: string } {
  const all = options.options ?? [];
  const pruned = (key: string | undefined) =>
    key !== undefined ? pruneChoiceValues(key ? [key] : [], all) : undefined;
  const value = pruned(options.value);
  const defaultValue = pruned(options.defaultValue);
  const defaultInputValue =
    options.defaultInputValue ??
    (options.value !== undefined
      ? (choiceLabel(all, options.value) ?? "")
      : (choiceLabel(all, options.defaultValue ?? "") ?? ""));
  return {
    id,
    collection,
    ...(value !== undefined ? { value } : {}),
    ...(defaultValue !== undefined ? { defaultValue } : {}),
    ...(options.inputValue !== undefined
      ? { inputValue: options.inputValue }
      : { defaultInputValue }),
    ...(options.disabled !== undefined ? { disabled: options.disabled } : {}),
    ...(options.readOnly !== undefined ? { readOnly: options.readOnly } : {}),
    ...(options.required !== undefined ? { required: options.required } : {}),
    ...(options.invalid !== undefined ? { invalid: options.invalid } : {}),
    ...(options.placeholder !== undefined
      ? { placeholder: options.placeholder }
      : {}),
    ...(options.open !== undefined ? { open: options.open } : {}),
    ...(options.defaultOpen !== undefined
      ? { defaultOpen: options.defaultOpen }
      : {}),
    ...(options.loading !== undefined ? { loading: options.loading } : {}),
    allowCustomValue: Boolean(options.allowCustomValue),
    inputBehavior: "autohighlight",
    selectionBehavior: "replace",
    openOnClick: true,
    loopFocus: true,
    positioning: { ...choicePositioning },
    translations: {
      triggerLabel: "Show suggestions",
      clearTriggerLabel: "Clear selection",
      ...(options.noResultsText !== undefined
        ? { noResults: options.noResultsText }
        : {}),
      ...(options.loadingText !== undefined
        ? { loading: options.loadingText }
        : {}),
    },
    ...(options.onValueChange
      ? {
          onValueChange: (details: { value: string[] }) =>
            options.onValueChange?.(details.value[0] ?? ""),
        }
      : {}),
    ...(options.onInputValueChange
      ? {
          onInputValueChange: (details: { inputValue: string }) =>
            options.onInputValueChange?.(details.inputValue),
        }
      : {}),
    ...(options.onOpenChange
      ? {
          onOpenChange: (details: { open: boolean }) =>
            options.onOpenChange?.(details.open),
        }
      : {}),
    ...(options.onHighlightChange
      ? {
          onHighlightChange: (details: { highlightedValue: string | null }) =>
            options.onHighlightChange?.(details.highlightedValue ?? null),
        }
      : {}),
  };
}

/**
 * Map shared select options to Zag machine props. The Zag hidden select
 * carries `name`/`form`/`disabled` so native FormData and reset submit the
 * selected keys; stale keys absent from `options` are pruned.
 */
export function toSelectProps(
  options: SelectOptions,
  id: string,
  collection: ChoiceCollection,
): SelectMachineProps & { id: string } {
  const all = options.options ?? [];
  const value =
    options.value !== undefined
      ? pruneChoiceValues(toKeyArray(options.value), all)
      : undefined;
  const defaultValue =
    options.defaultValue !== undefined
      ? pruneChoiceValues(toKeyArray(options.defaultValue), all)
      : undefined;
  const multiple = Boolean(options.multiple);
  return {
    id,
    collection: collection as SelectMachineProps["collection"],
    name: options.name,
    form: options.form,
    ...(value !== undefined ? { value } : {}),
    ...(defaultValue !== undefined ? { defaultValue } : {}),
    ...(options.disabled !== undefined ? { disabled: options.disabled } : {}),
    ...(options.readOnly !== undefined ? { readOnly: options.readOnly } : {}),
    ...(options.required !== undefined ? { required: options.required } : {}),
    ...(options.invalid !== undefined ? { invalid: options.invalid } : {}),
    ...(options.open !== undefined ? { open: options.open } : {}),
    ...(options.defaultOpen !== undefined
      ? { defaultOpen: options.defaultOpen }
      : {}),
    multiple,
    deselectable: true,
    loopFocus: true,
    closeOnSelect: options.closeOnSelect ?? !multiple,
    positioning: { ...choicePositioning },
    translations: { clearTriggerLabel: "Clear selection" },
    ...(options.onValueChange
      ? {
          onValueChange: (details: { value: string[] }) =>
            options.onValueChange?.(
              multiple ? [...details.value] : (details.value[0] ?? ""),
            ),
        }
      : {}),
    ...(options.onOpenChange
      ? {
          onOpenChange: (details: { open: boolean }) =>
            options.onOpenChange?.(details.open),
        }
      : {}),
    ...(options.onHighlightChange
      ? {
          onHighlightChange: (details: { highlightedValue: string | null }) =>
            options.onHighlightChange?.(details.highlightedValue ?? null),
        }
      : {}),
  };
}

const choiceTokens = [
  "--accent",
  "--danger",
  "--ink",
  "--line",
  "--muted",
  "--on-accent",
  "--radius",
  "--surface",
];

const fruitOptions = [
  { value: "apple", label: "Apple", group: "Fruit" },
  { value: "apricot", label: "Apricot", group: "Fruit" },
  { value: "carrot", label: "Carrot", group: "Vegetable" },
  { value: "cucumber", label: "Cucumber", group: "Vegetable", disabled: true },
];

export const choicesSpecs = [
  spec({
    name: "Combobox",
    description:
      "A Zag-backed combobox: a labelled text input with a filtered listbox popup. Display labels stay in the input while the selected choice key is submitted through a hidden native control. Supports externally supplied (possibly async) results with a loading state, grouping, disabled choices, clearing, controlled or uncontrolled selection, and form reset.",
    parts: [
      "root",
      "label",
      "control",
      "input",
      "trigger",
      "clearTrigger",
      "positioner",
      "content",
      "list",
      "item",
      "itemText",
      "itemIndicator",
      "itemGroup",
      "itemGroupLabel",
      "hiddenValue",
    ],
    props: {
      label: "string; required visible label associated with the input",
      options:
        "Choice[]; choices with submitted key (value), display text (label), optional disabled and group; bare strings mean value=label; duplicate keys dropped after first",
      value: "string; controlled selected key ('' for none)",
      defaultValue:
        "string; uncontrolled initial selected key, restored on reset",
      inputValue: "string; controlled input text",
      defaultInputValue:
        "string; uncontrolled initial input text (defaults to the defaultValue label)",
      name: "string; hidden control name submitting the selected key via FormData",
      form: "string; id of the form the hidden control belongs to",
      placeholder: "string; input placeholder",
      hint: "string; hint text below the control, referenced via aria-describedby",
      error:
        "string; error text below the control, sets aria-invalid, referenced via aria-describedby",
      disabled: "boolean; disables input, trigger and the hidden control",
      readOnly: "boolean; input is readable but not editable/selectable",
      required:
        "boolean; required marker and native required on the hidden control",
      invalid: "boolean; invalid state (aria-invalid)",
      loading:
        "boolean; results are being fetched: listbox is aria-busy and the loading text replaces the empty state",
      open: "boolean; controlled popup open state",
      defaultOpen: "boolean; uncontrolled initial popup open state",
      clearable: "boolean; render the clear button (default true)",
      allowCustomValue:
        "boolean; Enter on free text submits the typed text as the key (default false: free typing submits nothing)",
      noResultsText:
        "string; text shown when the filtered list is empty (default 'No results')",
      loadingText: "string; text shown while loading (default 'Loading…')",
      onValueChange:
        "function; called with the selected key string ('' when cleared)",
      onInputValueChange: "function; called with the input text on each change",
      onOpenChange: "function; called with the popup open boolean",
      onHighlightChange: "function; called with the highlighted key or null",
      id: "string; explicit id base for the input and popup parts",
      className: "string; extra classes on the root",
    },
    defaults: {
      allowCustomValue: false,
      clearable: true,
      disabled: false,
      loading: false,
      readOnly: false,
      required: false,
      invalid: false,
      noResultsText: "No results",
      loadingText: "Loading…",
      placeholder: "",
    },
    states: [
      "open",
      "closed",
      "disabled",
      "invalid",
      "required",
      "readonly",
      "loading",
      "empty",
    ],
    events: {
      valueChange:
        "selected key string; '' when cleared. Never fired for external value updates; free typing with allowCustomValue=false leaves the submitted key empty.",
      inputValueChange: "input text string on each edit or selection sync",
      openChange: "boolean; popup opened or closed",
    },
    methods: [
      "focus",
      "clear",
      "setValue",
      "getValue",
      "open",
      "close",
      "reset",
    ],
    accessibility:
      "Label is associated with the combobox input (role=combobox, aria-expanded/controls/autocomplete). The active option is exposed with aria-activedescendant, options are role=option with aria-selected/aria-disabled, groups use labelled group containers, and result counts/no-results/loading are announced by the Zag live regions. Arrow keys move, Enter selects, Escape closes and reverts free text, composing IME input never selects.",
    form: "A hidden input named by `name` submits only the selected key (never the display label); it is empty while the typed text differs from the selected label, excluded while disabled, and form reset restores defaultValue.",
    tokens: choiceTokens,
    preferences: ["field"],
    example: {
      label: "Fruit",
      name: "fruit",
      placeholder: "Search fruit",
      options: fruitOptions,
      defaultValue: "apple",
    },
    assertions: ["render", "a11y", "visual", "cleanup", "keyboard"],
  }),
  spec({
    name: "Select",
    description:
      "A Zag-backed custom select (rich alternative to the native SelectField, which stays unchanged): a labelled trigger button opening a listbox with grouped options, typeahead, optional clearing, and single or multiple selection. Submitted keys travel through a hidden native select so FormData, disabled and reset behave natively.",
    parts: [
      "root",
      "label",
      "control",
      "trigger",
      "valueText",
      "indicator",
      "clearTrigger",
      "positioner",
      "content",
      "list",
      "item",
      "itemText",
      "itemIndicator",
      "itemGroup",
      "itemGroupLabel",
      "hiddenSelect",
    ],
    props: {
      label: "string; required visible label associated with the trigger",
      options:
        "Choice[]; choices with submitted key (value), display text (label), optional disabled and group; duplicate labels with distinct keys are kept",
      value: "string | string[]; controlled selected key(s)",
      defaultValue:
        "string | string[]; uncontrolled initial selected key(s), restored on reset",
      multiple:
        "boolean; allow multiple selection (popup stays open between picks)",
      name: "string; hidden select name submitting the selected key(s) via FormData",
      form: "string; id of the form the hidden select belongs to",
      placeholder: "string; trigger text when nothing is selected",
      hint: "string; hint text below the control, referenced via aria-describedby",
      error:
        "string; error text below the control, sets aria-invalid on the trigger, referenced via aria-describedby",
      disabled: "boolean; disables trigger, clear button and the hidden select",
      readOnly: "boolean; readable trigger that cannot be opened",
      required:
        "boolean; required marker and native required on the hidden select",
      invalid: "boolean; invalid state (aria-invalid)",
      loading: "boolean; show the loading text in the popup list",
      open: "boolean; controlled popup open state",
      defaultOpen: "boolean; uncontrolled initial popup open state",
      closeOnSelect:
        "boolean; close after selecting (single: true, multiple: false)",
      clearable: "boolean; render the clear button (default true)",
      noResultsText:
        "string; text shown when the list is empty (default 'No results')",
      loadingText: "string; text shown while loading (default 'Loading…')",
      onValueChange:
        "function; called with the selected key string (single) or key array (multiple)",
      onOpenChange: "function; called with the popup open boolean",
      onHighlightChange: "function; called with the highlighted key or null",
      id: "string; explicit id base for the trigger and popup parts",
      className: "string; extra classes on the root",
    },
    defaults: {
      multiple: false,
      clearable: true,
      disabled: false,
      loading: false,
      readOnly: false,
      required: false,
      invalid: false,
      noResultsText: "No results",
      loadingText: "Loading…",
      placeholder: "",
    },
    states: [
      "open",
      "closed",
      "disabled",
      "invalid",
      "required",
      "readonly",
      "loading",
      "empty",
    ],
    events: {
      valueChange:
        "selected key string (single, '' when cleared) or key string[] (multiple). Never fired for external value updates or dynamic removal pruning of controlled values.",
      openChange: "boolean; popup opened or closed",
    },
    methods: [
      "focus",
      "clear",
      "setValue",
      "getValue",
      "open",
      "close",
      "reset",
    ],
    accessibility:
      "Label is associated with the trigger (aria-haspopup=listbox, aria-expanded). Options are role=option with aria-selected/aria-disabled and selected indicators, groups use labelled containers, and keyboard typeahead plus arrow navigation move the highlight with focus kept on the trigger.",
    form: "A hidden native select named by `name` submits the selected key(s) (one entry per key when multiple); disabled excludes it, read-only blocks opening, and form reset restores defaultValue.",
    tokens: choiceTokens,
    preferences: ["field"],
    example: {
      label: "Fruit",
      name: "fruit",
      placeholder: "Choose fruit",
      options: fruitOptions,
      defaultValue: "apple",
    },
    assertions: ["render", "a11y", "visual", "cleanup", "keyboard"],
  }),
];
