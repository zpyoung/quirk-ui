import * as numberInput from "@zag-js/number-input";
import { spec } from "../contract";

/** The Zag number-input machine, shared by the React and vanilla adapters. */
export const numberInputMachine: typeof numberInput.machine =
  numberInput.machine;
/** Connect fn producing root/label/control/input/trigger props for a service. */
export const numberInputConnect = numberInput.connect;
export type NumberInputMachineProps = numberInput.Props;
/** Zag number-input props without the required machine `id` (see `toNumberInputProps`). */
export type OmitNumberInputMachinePropsId = Omit<NumberInputMachineProps, "id">;
export type NumberInputService = numberInput.Service;
export type NumberInputApi = numberInput.Api;
export type NumberInputValueInvalidReason = numberInput.ValidityState;
export type NumberInputRoundingMode =
  | "ceil"
  | "floor"
  | "expand"
  | "trunc"
  | "halfCeil"
  | "halfFloor"
  | "halfExpand"
  | "halfTrunc"
  | "halfEven";

/** Payload delivered to `onValueInvalid`. */
export interface NumberInputValueInvalidDetails {
  value: number | null;
  reason: NumberInputValueInvalidReason;
}

export type NumberInputValue = number | string | null;

/**
 * Framework-agnostic options shared by the React and vanilla adapters and by
 * the declarative HTML form. `value` controls the field; omit it for an
 * uncontrolled field seeded by `defaultValue`. Values may be numbers or
 * locale-formatted strings; the submitted form value is always the
 * normalized invariant string (`12.5`, never grouped, dot decimal).
 */
export interface NumberInputOptions {
  id?: string;
  label?: string;
  hint?: string;
  error?: string;
  describedBy?: string;
  value?: NumberInputValue;
  defaultValue?: NumberInputValue;
  name?: string;
  form?: string;
  min?: number;
  max?: number;
  step?: number;
  largeStep?: number;
  smallStep?: number;
  locale?: string;
  minimumFractionDigits?: number;
  maximumFractionDigits?: number;
  roundingMode?: NumberInputRoundingMode;
  useGrouping?: boolean;
  clampOnBlur?: boolean;
  allowOverflow?: boolean;
  steppers?: boolean;
  spinOnPress?: boolean;
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
  readOnly?: boolean;
  invalid?: boolean;
  incrementLabel?: string;
  decrementLabel?: string;
  className?: string;
  onValueChange?: (value: number | null) => void;
  onChange?: (value: number | null) => void;
  onValueInvalid?: (details: NumberInputValueInvalidDetails) => void;
}

/** Fully resolved Intl formatting policy for one Number field. */
export interface ResolvedNumberFormat {
  minimumFractionDigits: number;
  maximumFractionDigits: number;
  useGrouping: boolean;
  roundingMode?: NumberInputRoundingMode;
}

export function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function decimalPlaces(value: number): number {
  if (!Number.isFinite(value) || Number.isInteger(value)) return 0;
  const text = Math.abs(value)
    .toFixed(10)
    .replace(/0+$/, "")
    .replace(/\.$/, "");
  const dot = text.indexOf(".");
  return dot === -1 ? 0 : text.length - dot - 1;
}
/**
 * Resolve the Intl fraction/rounding policy. Explicit fraction digits win;
 * otherwise precision derives from step/min/max decimal places (so a 0.01
 * step displays two places), falling back to Intl's defaults (max 3).
 */
export function resolveNumberFormatOptions(options: {
  step?: number;
  min?: number;
  max?: number;
  minimumFractionDigits?: number;
  maximumFractionDigits?: number;
  roundingMode?: NumberInputRoundingMode;
  useGrouping?: boolean;
}): ResolvedNumberFormat {
  const derivedParts = [options.step, options.min, options.max]
    .filter((value): value is number => isFiniteNumber(value))
    .map((value) => decimalPlaces(value));
  const derived = derivedParts.length ? Math.max(...derivedParts) : undefined;
  const maximumFractionDigits = options.maximumFractionDigits ?? derived ?? 3;
  return {
    minimumFractionDigits:
      options.minimumFractionDigits ?? (derived !== undefined ? derived : 0),
    maximumFractionDigits,
    useGrouping: options.useGrouping ?? true,
    ...(options.roundingMode ? { roundingMode: options.roundingMode } : {}),
  };
}
function escapeRegExpChar(char: string): string {
  return char.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Parse a locale-formatted number string (used for string `value` /
 * `defaultValue` props). Handles grouping and decimal separators for the
 * locale, both-separator strings (`1.234,56`), and invariant strings
 * (`1.5`) passed with a comma-decimal locale. Returns null when invalid.
 */
export function parseLocalizedNumber(
  text: string,
  locale = "en-US",
): number | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const parts = new Intl.NumberFormat(locale).formatToParts(12345.6);
  const decimal = parts.find((part) => part.type === "decimal")?.value ?? ".";
  const group = parts.find((part) => part.type === "group")?.value ?? ",";
  let value = trimmed.replace(/[\s  ]/g, "");
  const hasDot = value.includes(".");
  const hasComma = value.includes(",");
  if (hasDot && hasComma) {
    const decimalChar =
      value.lastIndexOf(".") > value.lastIndexOf(",") ? "." : ",";
    const otherChar = decimalChar === "." ? "," : ".";
    value = value.split(otherChar).join("");
    const first = value.indexOf(decimalChar);
    const last = value.lastIndexOf(decimalChar);
    if (first !== last) {
      value =
        value.slice(0, last).split(decimalChar).join("") +
        "." +
        value.slice(last + 1);
    } else {
      value = value.split(decimalChar).join(".");
    }
  } else if (value.includes(decimal) && decimal !== group) {
    value = value.split(group).join("").split(decimal).join(".");
  } else if (hasDot || hasComma) {
    const sep = hasDot ? "." : ",";
    const thousands = new RegExp(
      "^-?\\d{1,3}(" + escapeRegExpChar(sep) + "\\d{3})+$",
    );
    value = thousands.test(value)
      ? value.split(sep).join("")
      : value.split(sep).join(".");
  }
  if (!/^[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?$/.test(value)) return null;
  const parsed = parseFloat(value);
  return Number.isFinite(parsed) ? parsed : null;
}
/** Coerce a `value`/`defaultValue` prop (number, locale string or null) to a finite number or null. */
export function coerceNumberValue(
  value: NumberInputValue | undefined,
  locale = "en-US",
): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  return parseLocalizedNumber(value, locale);
}

/** Clamp a finite number into [min, max]; bounds apply only when finite. */
export function clampNumberValue(
  value: number,
  min?: number,
  max?: number,
): number {
  let result = value;
  if (isFiniteNumber(min)) result = Math.max(result, min);
  if (isFiniteNumber(max)) result = Math.min(result, max);
  return result;
}

/** Locale-formatted display string for a number ("" for empty/invalid). */
export function formatNumberValue(
  value: number | null | undefined,
  options: NumberInputOptions = {},
): string {
  if (!isFiniteNumber(value)) return "";
  return new Intl.NumberFormat(
    options.locale ?? "en-US",
    resolveNumberFormatOptions(options),
  ).format(value);
}

/**
 * Normalized submission string: invariant dot decimal, no grouping, rounded
 * to the resolved precision with trailing zeros trimmed (`12.50` -> `12.5`).
 * Round-tripping through the formatter keeps `0.1 + 0.2` as `0.3`.
 */
export function normalizeNumberValue(
  value: number | null | undefined,
  options: NumberInputOptions = {},
): string {
  if (!isFiniteNumber(value)) return "";
  const resolved = resolveNumberFormatOptions(options);
  return new Intl.NumberFormat("en-US", {
    useGrouping: false,
    minimumFractionDigits: 0,
    maximumFractionDigits: resolved.maximumFractionDigits,
    ...(resolved.roundingMode ? { roundingMode: resolved.roundingMode } : {}),
  }).format(value);
}

/** Normalized numeric value: finite and precision-rounded, or null. Range clamping is applied on blur/commit by the machine. */
export function normalizeNumber(
  value: number | null | undefined,
  options: NumberInputOptions = {},
): number | null {
  if (!isFiniteNumber(value)) return null;
  const rounded = parseFloat(normalizeNumberValue(value, options));
  if (!Number.isFinite(rounded)) return null;
  return rounded;
}
/** Derived element ids for one Number field, from its root id. */
export interface NumberInputIds {
  root: string;
  label: string;
  input: string;
  incrementTrigger: string;
  decrementTrigger: string;
  hint: string;
  error: string;
  value: string;
}

export function createNumberInputIds(rootId: string): NumberInputIds {
  return {
    root: rootId,
    label: rootId + "-label",
    input: rootId + "-input",
    incrementTrigger: rootId + "-increment",
    decrementTrigger: rootId + "-decrement",
    hint: rootId + "-hint",
    error: rootId + "-error",
    value: rootId + "-value",
  };
}

/**
 * Map shared options to Zag number-input machine props. The visible input
 * deliberately carries no `name`: the adapters render a hidden native input
 * that submits the normalized value. `formatOptions` is always present so
 * the machine parses and formats with the requested locale. `value` only
 * seeds the machine (via `defaultValue`); adapters apply later `value`
 * changes with `setValue` so edits are not reverted by the prop.
 */
export function toNumberInputProps(
  options: NumberInputOptions,
  ids: NumberInputIds,
): NumberInputMachineProps & { id: string };
export function toNumberInputProps(
  options: NumberInputOptions,
  ids?: NumberInputIds,
): OmitNumberInputMachinePropsId & { id?: string };
export function toNumberInputProps(
  options: NumberInputOptions,
  ids?: NumberInputIds,
): OmitNumberInputMachinePropsId & { id?: string } {
  const rootId = ids?.root ?? options.id;
  const locale = options.locale ?? "en-US";
  const toMachineValue = (
    value: NumberInputValue | undefined,
  ): string | undefined => {
    if (value === undefined) return undefined;
    const coerced = coerceNumberValue(value, locale);
    return coerced === null ? "" : formatNumberValue(coerced, options);
  };
  // The machine is seeded uncontrolled from `value` (falling back to
  // `defaultValue`) and never fed a controlled `value` prop: adapters sync
  // external `value` changes into the machine with `setValue`, so user edits
  // are not reverted by an unchanged prop and transient text survives.
  const seedValue =
    options.value !== undefined ? options.value : options.defaultValue;
  const onValueChange =
    options.onValueChange || options.onChange
      ? (details: { valueAsNumber: number }) => {
          const normalized = normalizeNumber(details.valueAsNumber, options);
          options.onValueChange?.(normalized);
          options.onChange?.(normalized);
        }
      : undefined;
  const onValueInvalid = options.onValueInvalid
    ? (details: {
        valueAsNumber: number;
        reason: NumberInputValueInvalidReason;
      }) => {
        options.onValueInvalid?.({
          value: normalizeNumber(details.valueAsNumber, options),
          reason: details.reason,
        });
      }
    : undefined;
  const translations =
    options.incrementLabel || options.decrementLabel
      ? {
          ...(options.incrementLabel
            ? { incrementLabel: options.incrementLabel }
            : {}),
          ...(options.decrementLabel
            ? { decrementLabel: options.decrementLabel }
            : {}),
        }
      : undefined;
  return {
    ...(rootId ? { id: rootId } : {}),
    ...(ids
      ? {
          ids: {
            root: ids.root,
            label: ids.label,
            input: ids.input,
            incrementTrigger: ids.incrementTrigger,
            decrementTrigger: ids.decrementTrigger,
          },
        }
      : {}),
    locale,
    formatOptions: resolveNumberFormatOptions(options),
    ...(toMachineValue(seedValue) !== undefined
      ? { defaultValue: toMachineValue(seedValue) }
      : {}),
    ...(isFiniteNumber(options.min) ? { min: options.min } : {}),
    ...(isFiniteNumber(options.max) ? { max: options.max } : {}),
    ...(isFiniteNumber(options.step) ? { step: options.step } : {}),
    ...(isFiniteNumber(options.largeStep)
      ? { largeStep: options.largeStep }
      : {}),
    ...(isFiniteNumber(options.smallStep)
      ? { smallStep: options.smallStep }
      : {}),
    allowOverflow: options.allowOverflow ?? false,
    clampValueOnBlur: options.clampOnBlur ?? true,
    spinOnPress: options.spinOnPress ?? true,
    ...(options.disabled !== undefined ? { disabled: options.disabled } : {}),
    ...(options.readOnly !== undefined ? { readOnly: options.readOnly } : {}),
    ...(options.required !== undefined ? { required: options.required } : {}),
    ...(options.invalid || options.error ? { invalid: true } : {}),
    ...(translations ? { translations } : {}),
    ...(onValueChange ? { onValueChange } : {}),
    ...(onValueInvalid ? { onValueInvalid } : {}),
  };
}

const numberTokens = [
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

export const numberSpecs = [
  spec({
    name: "NumberInput",
    description:
      "A labelled locale-aware decimal number field built on the Zag number-input machine. Transient editing text (a lone minus sign, a trailing decimal separator) is preserved while typing; on blur or Enter the value is formatted for the locale, rounded to the configured precision and clamped to min/max, while a hidden native input submits the normalized invariant value. Optional stepper buttons step by step (Shift for the large step, Alt for the small step) and repeat while held.",
    parts: [
      "root",
      "label",
      "control",
      "input",
      "incrementTrigger",
      "decrementTrigger",
      "value",
      "hint",
      "error",
    ],
    props: {
      label:
        "string; label text associated with the spinbutton input (defaults to 'Number')",
      hint: "string; hint text referenced via aria-describedby",
      error:
        "string; error text referenced via aria-describedby, sets aria-invalid and the error state",
      id: "string; root id, from which label/input/trigger/hint/error/hidden ids derive; generated when omitted",
      describedBy:
        "string; external ids merged into aria-describedby ahead of hint and error ids",
      value:
        "number|string|null; externally synced value (numbers or locale-formatted strings accepted); changes are applied to the field, while user edits persist until the prop changes again",
      defaultValue:
        "number|string|null; uncontrolled initial value, restored on form reset",
      name: "string; name of the hidden normalized-value input used for form submission",
      form: "string; id of the form the hidden input is associated with",
      min: "number; minimum value; stepping and blur-clamping stop here and aria-valuemin uses it",
      max: "number; maximum value; stepping and blur-clamping stop here and aria-valuemax uses it",
      step: "number; amount added by ArrowUp/ArrowDown and the steppers (default 1)",
      largeStep: "number; amount used with Shift held (default 10x step)",
      smallStep: "number; amount used with Alt held (default step/10)",
      locale:
        "string; BCP 47 locale for parsing and display formatting (default 'en-US')",
      minimumFractionDigits:
        "number; minimum digits after the decimal separator in the display",
      maximumFractionDigits:
        "number; maximum digits after the decimal separator; also the rounding precision of the normalized value",
      roundingMode:
        "string; Intl roundingMode: ceil|floor|expand|trunc|halfCeil|halfFloor|halfExpand|halfTrunc|halfEven",
      useGrouping:
        "boolean; show group separators in the display (default true); the submitted value is never grouped",
      clampOnBlur:
        "boolean; clamp out-of-range values on blur/Enter (default true)",
      allowOverflow:
        "boolean; allow values outside min/max instead of clamping (default false)",
      steppers:
        "boolean; render increment/decrement stepper buttons (default true)",
      spinOnPress:
        "boolean; repeat stepping while a stepper is held (default true)",
      placeholder: "string; placeholder text of the visible input",
      required: "boolean; native required validation plus a required marker",
      disabled:
        "boolean; disables input and steppers and excludes the value from FormData",
      readOnly: "boolean; makes the field read-only",
      invalid: "boolean; marks the field aria-invalid without an error message",
      incrementLabel:
        "string; aria-label for the increment stepper (default 'increment value')",
      decrementLabel:
        "string; aria-label for the decrement stepper (default 'decrease value')",
      className: "string; extra classes on the root",
      onValueChange:
        "function; called with the normalized number (or null when empty/invalid) on every parseable change",
      onChange: "function; alias for onValueChange with the same payload",
      onValueInvalid:
        "function; called with {value, reason} when a committed value is outside min/max",
    },
    defaults: {
      locale: "en-US",
      step: 1,
      steppers: true,
      clampOnBlur: true,
      allowOverflow: false,
      spinOnPress: true,
      useGrouping: true,
      required: false,
      disabled: false,
      readOnly: false,
    },
    states: ["valid", "error", "disabled"],
    events: {
      valueChange:
        "Normalized number or null when empty/invalid; emitted on each parseable edit, step, commit and external-value sync.",
      valueInvalid:
        "{value:number|null, reason:'rangeUnderflow'|'rangeOverflow'} when a committed value falls outside min/max.",
    },
    methods: [
      "increment",
      "decrement",
      "setValue",
      "clearValue",
      "reset",
      "focus",
    ],
    accessibility:
      "The label is associated with the input (role=spinbutton, aria-valuemin/aria-valuemax/aria-valuenow/aria-valuetext from the machine). ArrowUp/ArrowDown step, Shift/Alt scale the step, Home/End jump to min/max. Steppers are buttons with aria-labels kept out of the tab order so focus stays in the field. Hint and error ids merge into aria-describedby; errors set aria-invalid and use role=alert; required sets aria-required.",
    form: "A hidden native input carries name/form and submits the normalized invariant value (dot decimal, no grouping, precision-rounded, e.g. 12.5 in a de-DE field showing 12,50). The visible spinbutton is unnamed. Disabled excludes the hidden input from FormData. Form reset restores defaultValue in both the display and the submitted value.",
    tokens: numberTokens,
    preferences: ["field"],
    example: {
      label: "Amount",
      name: "amount",
      defaultValue: 12.5,
      min: 0,
      max: 1000,
      step: 0.01,
      locale: "en-US",
      hint: "Enter an amount between 0 and 1000.",
    },
  }),
];
