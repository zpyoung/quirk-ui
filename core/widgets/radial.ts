import { spec } from "../contract";
import { formatChartValue } from "./charts";

/**
 * Framework-neutral radial chart kernel (FAB-587). Pie and donut share
 * one layout: categories are labelled nonnegative values, angles start
 * at the top and sweep clockwise, and a single arc-path builder serves
 * both variants (inner radius 0 is a pie). Negative or non-finite
 * values are invalid: they never contribute to the total, are not
 * drawn, and cannot be selected. A total of zero is the explicit
 * empty state. Selection is keyed by category key so it survives
 * category reordering.
 */

/** One labelled category; `key` defaults to `label` when omitted. */
export interface RadialCategory {
  key?: string;
  label: string;
  value: number;
}

/** Normalized category with its resolved identity and validity. */
export interface RadialSliceInput {
  index: number;
  key: string;
  label: string;
  value: number;
  /** Finite and nonnegative; participates in shares and selection. */
  valid: boolean;
}

/** One laid-out slice of {@link buildRadialLayout}. */
export interface RadialSlice extends RadialSliceInput {
  /** Share of the valid total, 0..1 (0 for invalid slices). */
  fraction: number;
  startAngle: number;
  endAngle: number;
  largeArc: boolean;
  /** SVG arc path; empty when the slice draws nothing. */
  path: string;
  /** Drawn: valid with a positive fraction. */
  available: boolean;
  /** Ordinal among selectable (valid) slices, -1 when invalid. */
  selectIndex: number;
  /** Pattern variant 0..5; cycles independently of hue. */
  patternIndex: number;
}

export interface RadialLayout {
  size: number;
  cx: number;
  cy: number;
  radius: number;
  /** Inner hole radius in layout units (0 for a pie). */
  innerRadius: number;
  total: number;
  state: "ready" | "empty";
  slices: RadialSlice[];
}

export interface RadialLayoutOptions {
  size?: number;
  /** Inner radius as a fraction of the outer radius, clamped 0..0.9. */
  innerRadius?: number;
}

/** Distinct slice patterns; encoding never relies on color alone. */
export const RADIAL_PATTERN_COUNT = 6;

/** Human-readable problems with a category list; empty when clean. */
export function validateRadialData(data: readonly RadialCategory[]): string[] {
  const issues: string[] = [];
  const seen = new Set<string>();
  data.forEach((c, i) => {
    const label =
      typeof c?.label === "string" && c.label !== ""
        ? c.label
        : "Category " + (i + 1);
    if (typeof c?.value !== "number" || !Number.isFinite(c.value))
      issues.push(label + " has a non-finite value");
    else if (0 > c.value) issues.push(label + " has a negative value");
    const key = c?.key ?? label;
    if (seen.has(key)) issues.push('Duplicate category key "' + key + '"');
    seen.add(key);
  });
  return issues;
}

/**
 * Resolve identities: effective key is `key` else `label`; repeated keys
 * gain a `#n` suffix by occurrence so every slice stays addressable.
 */
export function normalizeRadialData(
  data: readonly RadialCategory[],
): RadialSliceInput[] {
  const counts = new Map<string, number>();
  return data.map((c, i) => {
    const rawKey =
      typeof c?.key === "string" && c.key !== ""
        ? c.key
        : typeof c?.label === "string" && c.label !== ""
          ? c.label
          : "Item " + (i + 1);
    const n = (counts.get(rawKey) ?? 0) + 1;
    counts.set(rawKey, n);
    const label =
      typeof c?.label === "string" && c.label !== "" ? c.label : rawKey;
    const value = typeof c?.value === "number" ? c.value : NaN;
    return {
      index: i,
      key: n === 1 ? rawKey : rawKey + "#" + n,
      label,
      value,
      valid: Number.isFinite(value) && value >= 0,
    };
  });
}

function num(v: number): string {
  return String(Math.round(v * 100) / 100);
}

/**
 * SVG path for one annular (or pie, when `innerRadius` is 0) slice
 * sweeping clockwise from `startAngle` to `endAngle`. Full circles are
 * emitted as two half arcs; a full donut adds a reversed inner circle
 * so the hole punches through under the nonzero fill rule.
 */
export function radialArcPath(
  cx: number,
  cy: number,
  radius: number,
  innerRadius: number,
  startAngle: number,
  endAngle: number,
): string {
  const sweep = endAngle - startAngle;
  if (!(sweep > 0) || !(radius > 0)) return "";
  const inner = Math.max(0, Math.min(innerRadius, radius));
  const pt = (a: number, r: number) =>
    num(cx + r * Math.cos(a)) + " " + num(cy + r * Math.sin(a));
  const arc = (r: number, large: number, dir: number, a: number) =>
    "A" + num(r) + " " + num(r) + " 0 " + large + " " + dir + " " + pt(a, r);
  if (sweep >= Math.PI * 2 - 1e-9) {
    let path =
      "M" +
      pt(startAngle, radius) +
      arc(radius, 1, 1, startAngle + Math.PI) +
      arc(radius, 1, 1, startAngle + Math.PI * 2) +
      "Z";
    if (inner > 0)
      path +=
        "M" +
        pt(startAngle, inner) +
        arc(inner, 1, 0, startAngle + Math.PI) +
        arc(inner, 1, 0, startAngle + Math.PI * 2) +
        "Z";
    return path;
  }
  const large = sweep > Math.PI ? 1 : 0;
  if (inner === 0)
    return (
      "M" +
      num(cx) +
      " " +
      num(cy) +
      "L" +
      pt(startAngle, radius) +
      arc(radius, large, 1, endAngle) +
      "Z"
    );
  return (
    "M" +
    pt(startAngle, radius) +
    arc(radius, large, 1, endAngle) +
    "L" +
    pt(endAngle, inner) +
    arc(inner, large, 0, startAngle) +
    "Z"
  );
}

/**
 * Shared pie/donut geometry. `innerRadius` is a fraction of the outer
 * radius clamped to 0..0.9. State is "empty" unless some valid value
 * is positive; invalid slices keep fraction 0 and an empty path.
 */
export function buildRadialLayout(
  data: readonly RadialCategory[],
  opts?: RadialLayoutOptions,
): RadialLayout {
  const size =
    opts?.size !== undefined && Number.isFinite(opts.size) && opts.size > 0
      ? opts.size
      : 200;
  const cx = size / 2;
  const cy = size / 2;
  const radius = size / 2;
  const frac =
    opts?.innerRadius !== undefined && Number.isFinite(opts.innerRadius)
      ? Math.max(0, Math.min(0.9, opts.innerRadius))
      : 0;
  const innerRadius = radius * frac;
  const base = normalizeRadialData(data);
  let total = 0;
  for (const s of base) if (s.valid && s.value > 0) total += s.value;
  let angle = -Math.PI / 2;
  let selectIndex = 0;
  const slices: RadialSlice[] = base.map((s) => {
    const fraction = s.valid && total > 0 ? s.value / total : 0;
    const startAngle = angle;
    const endAngle = angle + fraction * Math.PI * 2;
    angle = endAngle;
    const mySelect = s.valid ? selectIndex++ : -1;
    return {
      ...s,
      fraction,
      startAngle,
      endAngle,
      largeArc: fraction > 0.5,
      path:
        fraction > 0
          ? radialArcPath(cx, cy, radius, innerRadius, startAngle, endAngle)
          : "",
      available: fraction > 0,
      selectIndex: mySelect,
      patternIndex: s.index % RADIAL_PATTERN_COUNT,
    };
  });
  return {
    size,
    cx,
    cy,
    radius,
    innerRadius,
    total,
    state: total > 0 ? "ready" : "empty",
    slices,
  };
}

/** Share text such as "40%" or "12.5%"; "—" for invalid fractions. */
const shareFmt = new Intl.NumberFormat(undefined, {
  style: "percent",
  maximumFractionDigits: 1,
});
export function formatRadialShare(fraction: number): string {
  if (!Number.isFinite(fraction) || 0 > fraction || fraction > 1) return "—";
  return shareFmt.format(fraction);
}

/** Accessible one-line slice description shared by every target. */
export function radialSliceText(
  slice: RadialSlice,
  formatValue: (value: number) => string = formatChartValue,
): string {
  if (!slice.valid) return slice.label + ": unavailable";
  return (
    slice.label +
    ": " +
    formatValue(slice.value) +
    " (" +
    formatRadialShare(slice.fraction) +
    ")"
  );
}

/**
 * Accessible name for a legend button. For valid slices this is exactly
 * the visible legend text (label, value, share) so the name contains
 * the visible label (WCAG Label in Name); invalid slices keep the
 * "label: unavailable" name from {@link radialSliceText}.
 */
export function radialLegendLabel(
  slice: RadialSlice,
  formatValue: (value: number) => string = formatChartValue,
): string {
  if (!slice.valid) return radialSliceText(slice, formatValue);
  return (
    slice.label +
    " " +
    formatValue(slice.value) +
    " " +
    formatRadialShare(slice.fraction)
  );
}

/** Textual-breakdown rows for the legend and fallback table. */
export function radialBreakdownRows(
  slices: readonly RadialSlice[],
  formatValue: (value: number) => string = formatChartValue,
): {
  key: string;
  label: string;
  valueText: string;
  shareText: string;
  valid: boolean;
  patternIndex: number;
}[] {
  return slices.map((s) => ({
    key: s.key,
    label: s.label,
    valueText: s.valid ? formatValue(s.value) : "—",
    shareText: s.valid ? formatRadialShare(s.fraction) : "—",
    valid: s.valid,
    patternIndex: s.patternIndex,
  }));
}

/**
 * Resolve a requested selection key to a slice index: an exact valid
 * match wins, otherwise the first positive slice, else the first valid
 * slice, else -1. Keying (not position) keeps selection stable when
 * categories are reordered.
 */
export function resolveRadialSelection(
  slices: readonly RadialSlice[],
  requestedKey?: string | null,
): number {
  if (requestedKey !== undefined && requestedKey !== null) {
    const hit = slices.findIndex((s) => s.valid && s.key === requestedKey);
    if (hit >= 0) return hit;
  }
  let firstValid = -1;
  for (let i = 0; slices.length > i; i++) {
    if (!slices[i].valid) continue;
    if (firstValid === -1) firstValid = i;
    if (slices[i].value > 0) return i;
  }
  return firstValid;
}

/**
 * Keyboard inspection over valid slices (invalid slices are skipped).
 * Arrows step one slice, Page keys a tenth of the valid count, Home and
 * End jump to the first/last valid slice; movement clamps at the ends.
 * Returns the next slice index, or null for unhandled keys/no data.
 */
export function radialIndexForKey(
  slices: readonly RadialSlice[],
  current: number,
  key: string,
): number | null {
  const validIdx: number[] = [];
  slices.forEach((s, i) => {
    if (s.valid) validIdx.push(i);
  });
  if (validIdx.length === 0) return null;
  const shownPos = validIdx.indexOf(current);
  const pos =
    shownPos >= 0 ? shownPos : validIdx.indexOf(resolveRadialSelection(slices));
  const page = Math.max(1, Math.round(validIdx.length / 10));
  const clamp = (p: number) => Math.max(0, Math.min(validIdx.length - 1, p));
  switch (key) {
    case "ArrowLeft":
    case "ArrowDown":
      return validIdx[clamp(pos - 1)];
    case "ArrowRight":
    case "ArrowUp":
      return validIdx[clamp(pos + 1)];
    case "PageDown":
      return validIdx[clamp(pos - page)];
    case "PageUp":
      return validIdx[clamp(pos + page)];
    case "Home":
      return validIdx[0];
    case "End":
      return validIdx[validIdx.length - 1];
    default:
      return null;
  }
}

const radialTokens = [
  "--surface",
  "--ink",
  "--muted",
  "--accent",
  "--positive",
  "--danger",
  "--line",
  "--border",
  "--radius",
  "--shadow",
  "--gap",
  "--subtle",
  "--focus-ring",
  "--q-radial-1",
  "--q-radial-2",
  "--q-radial-3",
  "--q-radial-4",
  "--q-radial-5",
  "--q-radial-6",
];

const radialProps = {
  label: "string; required accessible name of the chart",
  data: "array of {key?,label,value}; key defaults to label and keeps selection stable across reordering, non-finite or negative values are invalid and never drawn or selectable",
  formatValue:
    "optional function formatting slice values in JS renderers; never part of the JSON example",
  selectedKey:
    "string or null; controlled selection by category key, omit or pass null for uncontrolled selection",
  defaultSelectedKey:
    "string; initial uncontrolled selection by category key, defaults to the first positive category",
  summary:
    "string; optional center summary for DonutChart, shown in place of the selected share (empty string is treated as absent)",
  disabled:
    "boolean; disables keyboard inspection, slice clicks and legend buttons",
};

const radialEvents = {
  selectionChange:
    "string category key of the newly selected slice from keyboard, slice or legend input; never emitted for external updates",
};

const fruitData = [
  { key: "apple", label: "Apples", value: 40 },
  { key: "banana", label: "Bananas", value: 25 },
  { key: "cherry", label: "Cherries", value: 15 },
  { key: "date", label: "Dates", value: 20 },
];

export const radialSpecs = [
  spec({
    name: "PieChart",
    description:
      "A pie chart of labelled nonnegative shares with a keyed legend, keyboard inspection and a textual breakdown; slices carry distinct patterns so meaning never relies on color alone.",
    parts: [
      "root",
      "plot",
      "svg",
      "slice",
      "legend",
      "legend-item",
      "detail",
      "hint",
      "table",
    ],
    props: radialProps,
    events: radialEvents,
    defaults: {},
    states: ["ready", "empty"],
    accessibility:
      "The plot is a slider named by label announcing the selected slice as label colon value colon share; arrow, Page, Home and End keys move between valid slices, invalid values are unavailable and unselectable, the legend buttons select the same slices, and a visually hidden table lists every label, value and share.",
    tokens: radialTokens,
    preferences: ["chartKind"],
    assertions: ["render", "a11y", "visual", "cleanup", "keyboard"],
    example: { label: "Fruit sales", data: fruitData },
  }),
  spec({
    name: "DonutChart",
    description:
      "A donut chart sharing the PieChart arc layout with an inner-radius hole and an optional center summary; it carries the same keyed legend, keyboard inspection and textual breakdown.",
    parts: [
      "root",
      "plot",
      "svg",
      "slice",
      "center",
      "center-value",
      "center-label",
      "legend",
      "legend-item",
      "detail",
      "hint",
      "table",
    ],
    props: {
      ...radialProps,
      innerRadius:
        "number; hole radius as a fraction of the outer radius clamped to 0..0.9, default 0.55",
    },
    events: radialEvents,
    defaults: { innerRadius: 0.55 },
    states: ["ready", "empty"],
    accessibility:
      "The plot is a slider named by label announcing the selected slice as label colon value colon share; arrow, Page, Home and End keys move between valid slices, invalid values are unavailable and unselectable, the legend buttons select the same slices, the center text duplicates the selected share or summary, and a visually hidden table lists every label, value and share.",
    tokens: radialTokens,
    preferences: ["chartKind"],
    assertions: ["render", "a11y", "visual", "cleanup", "keyboard"],
    example: {
      label: "Travel budget",
      summary: "FY26",
      data: [
        { key: "flights", label: "Flights", value: 12 },
        { key: "hotels", label: "Hotels", value: 8 },
        { key: "food", label: "Food", value: 5 },
        { key: "local", label: "Local transport", value: 3 },
      ],
    },
  }),
];
