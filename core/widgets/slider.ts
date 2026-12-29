import * as slider from "@zag-js/slider";
import { spec } from "../contract";

/** The Zag slider machine, shared by the React and vanilla adapters. */
export const sliderMachine: typeof slider.machine = slider.machine;
/** Connect fn producing root/label/control/track/range/thumb/hidden-input props. */
export const sliderConnect = slider.connect;
export type SliderMachineProps = slider.Props;
/** Zag slider props without the required machine `id` (see `toSliderProps`). */
export type OmitSliderMachinePropsId = Omit<SliderMachineProps, "id">;
export type SliderService = slider.Service;
export type SliderApi = slider.Api;

/** Slider orientation; the Zag machine also handles vertical keyboard/pointer axes. */
export type SliderOrientation = "horizontal" | "vertical";

/** Details passed to a custom `getAriaValueText`. */
export interface SliderValueTextDetails {
  value: number;
  index: number;
}

/** Change payload for the single-thumb {@link SliderOptions}. */
export type SliderValueChange = (value: number) => void;
/** Change payload for the two-thumb {@link RangeSliderOptions}. */
export type SliderRangeValueChange = (value: number[]) => void;

export interface SliderSharedOptions {
  /** Machine/root scope id; thumb, label and hidden-input ids derive from it. Generated when omitted. */
  id?: string;
  /** Visible label text; also the default accessible name for every thumb. */
  label?: string;
  /** Accessible name per thumb: one string for Slider, `[minLabel, maxLabel]` for RangeSlider. */
  thumbLabels?: string | readonly string[];
  /** Submitted name shared by every thumb's hidden input. */
  name?: string;
  /** Submitted name per thumb; overrides `name` entry-by-entry. */
  names?: readonly string[];
  /** Id of the form the hidden inputs belong to. */
  form?: string;
  /** Minimum value (default 0). */
  min?: number;
  /** Maximum value (default 100). */
  max?: number;
  /** Step between adjacent values; may be fractional (default 1). */
  step?: number;
  /** Step for Shift+arrow and PageUp/PageDown (default `10 * step`). */
  largeStep?: number;
  /** Minimum number of steps kept between thumbs of a range slider (default 0). */
  minStepsBetweenThumbs?: number;
  /** `'horizontal'` (default) or `'vertical'`. */
  orientation?: SliderOrientation;
  /** Reading direction; `'rtl'` mirrors pointer and horizontal arrow behaviour. */
  dir?: "ltr" | "rtl";
  /** Disables interaction; hidden inputs are disabled and excluded from FormData. */
  disabled?: boolean;
  /** Blocks interaction without disabling the hidden inputs. */
  readOnly?: boolean;
  /** Marks the thumbs invalid (`aria-invalid`). */
  invalid?: boolean;
  /** Where the filled range starts for a single slider: `'start'` (default), `'center'` or `'end'`. */
  origin?: "start" | "center" | "end";
  /** Thumb alignment across the track ends: `'contain'` (default) or `'center'`. */
  thumbAlignment?: "contain" | "center";
  /** How thumbs behave on collision during pointer drags: `'none'` (default), `'push'` or `'swap'`. */
  thumbCollisionBehavior?: "none" | "push" | "swap";
  /** Unit suffix appended to the visible value text and `aria-valuetext`, e.g. `'px'`. */
  valueSuffix?: string;
  /** Renders the value-text part (default true). */
  showValue?: boolean;
  /** Extra class on the root. */
  className?: string;
  /** Custom `aria-valuetext` per thumb; overrides `valueSuffix` formatting. JS/React only. */
  getAriaValueText?: (details: SliderValueTextDetails) => string;
}

/** Options for the single-thumb Slider. Payloads are plain numbers. */
export interface SliderOptions extends SliderSharedOptions {
  /** Controlled value. */
  value?: number;
  /** Initial value when uncontrolled; restored on form reset (default: `min`). */
  defaultValue?: number;
  /** Fired on every user change, including each pointer-move step during a drag. */
  onValueChange?: SliderValueChange;
  /** Fired once when a change commits: pointer release/cancel settle, or a keyboard step. */
  onValueChangeEnd?: SliderValueChange;
}

/** Options for the two-thumb RangeSlider. Payloads are `[minValue, maxValue]` arrays. */
export interface RangeSliderOptions extends SliderSharedOptions {
  /** Controlled `[min, max]` values; never crossed (Zag clamps/orders them). */
  value?: readonly number[];
  /** Initial values when uncontrolled; restored on form reset (default: `[min, max]`). */
  defaultValue?: readonly number[];
  /** Fired on every user change, including each pointer-move step during a drag. */
  onValueChange?: SliderRangeValueChange;
  /** Fired once when a change commits: pointer release/cancel settle, or a keyboard step. */
  onValueChangeEnd?: SliderRangeValueChange;
}

/** Options accepted by the shared mapping helpers (either flavour). */
export interface AnySliderOptions extends SliderSharedOptions {
  value?: number | readonly number[];
  defaultValue?: number | readonly number[];
  onValueChange?(value: number | number[]): void;
  onValueChangeEnd?(value: number | number[]): void;
}

/** Thumb count a flavour renders: 1 for Slider, 2 for RangeSlider. */
export function sliderThumbCount(range: boolean): number {
  return range ? 2 : 1;
}

/**
 * Resolve `count` finite values from `input`, padding from `fallback`
 * (last resort: min/max for a range, min for a single slider). Zag still
 * snaps to `step`, clamps to min/max and stops thumbs crossing.
 */
export function normalizeSliderValues(
  input: number | readonly number[] | undefined,
  count: number,
  fallback: readonly number[],
  min = 0,
  max = 100,
): number[] {
  const list: number[] = [];
  if (Array.isArray(input)) {
    for (const item of input) {
      if (typeof item === "number" && Number.isFinite(item)) list.push(item);
    }
  } else if (typeof input === "number" && Number.isFinite(input)) {
    list.push(input);
  }
  const out: number[] = [];
  let index = 0;
  while (index !== count) {
    const fallbackValue =
      fallback[index] ??
      fallback[fallback.length - 1] ??
      (count === 1 ? min : index === 0 ? min : max);
    out.push(list[index] ?? fallbackValue);
    index += 1;
  }
  return out;
}

/** Fallback values when neither `value` nor `defaultValue` supplies a thumb. */
export function sliderFallbackValues(
  options: AnySliderOptions,
  range: boolean,
): number[] {
  const min = typeof options.min === "number" ? options.min : 0;
  const max = typeof options.max === "number" ? options.max : 100;
  return range ? [min, max] : [min];
}

/** Values a fresh uncontrolled slider starts with (also the form-reset target). */
export function sliderInitialValues(
  options: AnySliderOptions,
  range: boolean,
): number[] {
  const min = typeof options.min === "number" ? options.min : 0;
  const max = typeof options.max === "number" ? options.max : 100;
  return normalizeSliderValues(
    options.defaultValue,
    sliderThumbCount(range),
    sliderFallbackValues(options, range),
    min,
    max,
  );
}

/** Accessible name for one thumb: its `thumbLabels` entry, else the slider `label`. */
export function sliderThumbLabel(
  options: AnySliderOptions,
  index: number,
): string | undefined {
  const raw = options.thumbLabels;
  const labelled = Array.isArray(raw)
    ? raw[index]
    : index === 0
      ? raw
      : undefined;
  return labelled ?? options.label;
}

/** Submitted name for one thumb's hidden input: `names[index]`, else shared `name`. */
export function sliderThumbName(
  options: AnySliderOptions,
  index: number,
): string | undefined {
  return options.names?.[index] ?? options.name;
}

/** Format one value with its unit suffix, trimming float noise from fractional steps. */
export function formatSliderValue(value: number, suffix = ""): string {
  const rounded = Math.round(value * 1e10) / 1e10;
  return `${rounded}${suffix}`;
}

/** Visible value text: one formatted value, or both range ends joined with an en dash. */
export function sliderValueText(
  values: readonly number[],
  suffix = "",
): string {
  return values
    .map((value) => formatSliderValue(value, suffix))
    .join(" \u2013 ");
}

/** Consumer payload for a Zag value array: number for Slider, a fresh array for RangeSlider. */
export function sliderPayload(
  values: readonly number[],
  range: boolean,
): number | number[] {
  return range ? [...values] : values[0];
}

/** Root `data-state` for a slider flavour, derived the same way in both adapters. */
export function sliderRootState(api: {
  disabled?: boolean;
  readOnly?: boolean;
  dragging: boolean;
  focused: boolean;
}): string {
  if (api.disabled) return "disabled";
  if (api.dragging) return "dragging";
  if (api.focused) return "focus";
  if (api.readOnly) return "readonly";
  return "idle";
}

/**
 * Map shared options to Zag machine props. Consumer callbacks receive an
 * unwrapped payload (number for Slider, `[min, max]` for RangeSlider);
 * `onValueChange` fires on every change while `onValueChangeEnd` fires
 * once when the change commits. Per-thumb submitted names are applied by
 * the adapters through the hidden-input props, not the machine `name`.
 */
export function toSliderProps(
  options: AnySliderOptions,
  id: string,
  range?: boolean,
): SliderMachineProps & { id: string };
export function toSliderProps(
  options: AnySliderOptions,
  id?: string,
  range?: boolean,
): OmitSliderMachinePropsId & { id?: string };
export function toSliderProps(
  options: AnySliderOptions,
  id?: string,
  range = false,
): OmitSliderMachinePropsId & { id?: string } {
  const count = sliderThumbCount(range);
  const min = typeof options.min === "number" ? options.min : 0;
  const max = typeof options.max === "number" ? options.max : 100;
  const initial = sliderInitialValues(options, range);
  const hasThumbLabels =
    options.thumbLabels !== undefined &&
    (Array.isArray(options.thumbLabels)
      ? options.thumbLabels.some(Boolean)
      : Boolean(options.thumbLabels));
  const suffix = options.valueSuffix ?? "";
  const resolvedId = id ?? options.id;
  return {
    ...(resolvedId ? { id: resolvedId } : {}),
    ...(options.value !== undefined
      ? {
          value: normalizeSliderValues(
            options.value as number | readonly number[],
            count,
            initial,
            min,
            max,
          ),
        }
      : {}),
    defaultValue: initial,
    ...(hasThumbLabels
      ? {
          "aria-label": Array.from(
            { length: count },
            (_, index) => sliderThumbLabel(options, index) ?? "",
          ),
        }
      : {}),
    ...(options.min !== undefined ? { min: options.min } : {}),
    ...(options.max !== undefined ? { max: options.max } : {}),
    ...(options.step !== undefined ? { step: options.step } : {}),
    ...(options.largeStep !== undefined
      ? { largeStep: options.largeStep }
      : {}),
    ...(options.minStepsBetweenThumbs !== undefined
      ? { minStepsBetweenThumbs: options.minStepsBetweenThumbs }
      : {}),
    ...(options.orientation !== undefined
      ? { orientation: options.orientation }
      : {}),
    ...(options.dir !== undefined ? { dir: options.dir } : {}),
    ...(options.disabled !== undefined ? { disabled: options.disabled } : {}),
    ...(options.readOnly !== undefined ? { readOnly: options.readOnly } : {}),
    ...(options.invalid !== undefined ? { invalid: options.invalid } : {}),
    ...(options.origin !== undefined ? { origin: options.origin } : {}),
    ...(options.thumbAlignment !== undefined
      ? { thumbAlignment: options.thumbAlignment }
      : {}),
    ...(options.thumbCollisionBehavior !== undefined
      ? { thumbCollisionBehavior: options.thumbCollisionBehavior }
      : {}),
    ...(options.form !== undefined ? { form: options.form } : {}),
    onValueChange: ({ value }) => {
      (options.onValueChange as SliderValueChange | undefined)?.(
        sliderPayload(value, range) as number,
      );
    },
    onValueChangeEnd: ({ value }) => {
      (options.onValueChangeEnd as SliderValueChange | undefined)?.(
        sliderPayload(value, range) as number,
      );
    },
    getAriaValueText:
      options.getAriaValueText ??
      (suffix
        ? ({ value }: SliderValueTextDetails) =>
            formatSliderValue(value, suffix)
        : undefined),
  };
}

const sliderTokens = [
  "--accent",
  "--surface",
  "--ink",
  "--muted",
  "--line",
  "--radius",
  "--focus-ring",
  "--shadow",
];

const sliderParts = [
  "root",
  "label",
  "valueText",
  "control",
  "track",
  "range",
  "thumb",
  "hiddenInput",
];

const sliderPropDocs: { [key: string]: string } = {
  label: "string; visible label text and default thumb accessible name",
  thumbLabels:
    "string | string[]; accessible name per thumb (Slider takes one string, RangeSlider [minLabel, maxLabel])",
  value: "number (Slider) or [min, max] (RangeSlider); controlled value",
  defaultValue:
    "number (Slider) or [min, max] (RangeSlider); uncontrolled initial value, restored on form reset",
  min: "number; minimum value (default 0)",
  max: "number; maximum value (default 100)",
  step: "number; step between values, may be fractional (default 1)",
  largeStep:
    "number; step for Shift+arrow and PageUp/PageDown (default 10 * step)",
  minStepsBetweenThumbs:
    "number; minimum steps kept between RangeSlider thumbs (default 0)",
  orientation: "'horizontal' | 'vertical' (default 'horizontal')",
  dir: "'ltr' | 'rtl'; rtl mirrors horizontal pointer and arrow behaviour",
  disabled:
    "boolean; blocks interaction, thumbs lose tabindex and hidden inputs are disabled (excluded from FormData)",
  readOnly: "boolean; blocks interaction without disabling the hidden inputs",
  invalid: "boolean; sets aria-invalid on the thumbs",
  name: "string; submitted name shared by every thumb's hidden input",
  names: "string[]; submitted name per thumb, overrides name entry-by-entry",
  form: "string; id of the form the hidden inputs are associated with",
  id: "string; machine scope id from which thumb, label and hidden-input ids derive",
  origin:
    "'start' | 'center' | 'end'; where a single slider's filled range starts (default 'start')",
  thumbAlignment: "'contain' | 'center' (default 'contain')",
  thumbCollisionBehavior:
    "'none' | 'push' | 'swap'; RangeSlider thumb collision during drags (default 'none')",
  valueSuffix:
    "string; unit suffix appended to the visible value text and aria-valuetext, e.g. 'px'",
  showValue: "boolean; renders the valueText part (default true)",
  getAriaValueText:
    "function; custom aria-valuetext per thumb ({value, index}), overrides valueSuffix (React and vanilla JS only)",
  className: "string; extra classes on the root",
};

export const sliderSpecs = [
  spec({
    name: "Slider",
    description:
      "Single-thumb slider on the Zag slider machine: pointer drag, touch and keyboard stepping over min/max with fractional steps, RTL mirroring, a visible value readout and a hidden input per thumb for FormData. The registry example is the corner-radius editor fixture.",
    parts: sliderParts,
    props: {
      ...sliderPropDocs,
      value: "number; controlled value",
      defaultValue:
        "number; uncontrolled initial value (default: min), restored on form reset",
      onValueChange:
        "function; called with the number value on every user change, including during a drag",
      onValueChangeEnd:
        "function; called with the number value once when a change commits (pointer release or keyboard step)",
    },
    defaults: {
      min: 0,
      max: 100,
      step: 1,
      orientation: "horizontal",
      dir: "ltr",
      disabled: false,
      readOnly: false,
      invalid: false,
      showValue: true,
    },
    states: ["idle", "focus", "dragging", "disabled", "readonly"],
    events: {
      valueChange:
        "number; fired on every user change (drag steps, keyboard, programmatic setValue through the handle)",
      valueChangeEnd:
        "number; fired once when a user change commits (pointer release or keyboard step)",
    },
    accessibility:
      "Each thumb is role=slider with aria-valuemin/max/now (clamped to neighbouring thumbs) and aria-valuetext from getAriaValueText or valueSuffix; the visible label names the thumb via aria-labelledby/htmlFor unless thumbLabels supplies aria-label. Arrow keys step, Shift+arrow and PageUp/PageDown use largeStep, Home/End jump to bounds; RTL swaps horizontal arrows.",
    form: "One hidden text input carries name (or names[0]) and form, is synced to the thumb value, is disabled with the slider (excluded from FormData) and restores defaultValue on native form reset.",
    tokens: sliderTokens,
    methods: ["setValue", "getValue", "reset", "focus"],
    example: {
      label: "Corner radius",
      name: "radius",
      defaultValue: 12,
      min: 0,
      max: 24,
      step: 1,
      valueSuffix: "px",
      showValue: true,
    },
  }),
  spec({
    name: "RangeSlider",
    description:
      "Two-thumb range slider on the same Zag slider machine: thumbs never cross (collision behaviour is configurable), each thumb has its own label and submitted name, and payloads are [min, max] arrays.",
    parts: sliderParts,
    props: {
      ...sliderPropDocs,
      value: "[min, max]; controlled values",
      defaultValue:
        "[min, max]; uncontrolled initial values (default: [min, max]), restored on form reset",
      onValueChange:
        "function; called with the [min, max] array on every user change, including during a drag",
      onValueChangeEnd:
        "function; called with the [min, max] array once when a change commits (pointer release or keyboard step)",
    },
    defaults: {
      min: 0,
      max: 100,
      step: 1,
      orientation: "horizontal",
      dir: "ltr",
      disabled: false,
      readOnly: false,
      invalid: false,
      showValue: true,
      minStepsBetweenThumbs: 0,
    },
    states: ["idle", "focus", "dragging", "disabled", "readonly"],
    events: {
      valueChange:
        "[min, max]; fired on every user change (drag steps, keyboard, programmatic setValue through the handle)",
      valueChangeEnd:
        "[min, max]; fired once when a user change commits (pointer release or keyboard step)",
    },
    accessibility:
      "Each thumb is role=slider with aria-valuemin/max clamped to its neighbour and thumbLabels (or the shared label) as its accessible name; value text shows both ends. Arrow keys step the focused thumb, Shift+arrow and PageUp/PageDown use largeStep, Home/End jump within the thumb's bounds; RTL swaps horizontal arrows.",
    form: "One hidden text input per thumb carries names[i] (falling back to the shared name repeated) and form, is synced to its thumb value, is disabled with the slider (excluded from FormData) and restores defaultValue on native form reset.",
    tokens: sliderTokens,
    methods: ["setValue", "getValue", "reset", "focus"],
    example: {
      label: "Price range",
      thumbLabels: ["Minimum price", "Maximum price"],
      names: ["minPrice", "maxPrice"],
      defaultValue: [20, 80],
      min: 0,
      max: 100,
      step: 1,
      showValue: true,
    },
  }),
];
