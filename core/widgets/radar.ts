import { spec } from "../contract";

/**
 * Framework-neutral radar-chart kernel (FAB-589). No framework or DOM
 * code: React, vanilla and static HTML renderers consume the same pure
 * layout so geometry, labels and fallback values match on every target.
 *
 * Axes are ordered and keyed, each with its own explicit range and unit;
 * a series supplies one original value per axis key. Values are
 * normalized per dimension against that axis' range (clamped to
 * 0..1), so differently scaled dimensions share one polygon.
 *
 * Scale handling: a missing bound is derived from the finite values
 * supplied for that axis (0..1 when there are none); an inverted range
 * is swapped; a zero-width range is expanded by a pad around the bound
 * so every fraction stays finite. Non-finite or absent values are gaps:
 * no dot, the polygon breaks around them, and tables show an em dash.
 * Axis and series keys are expected to be unique; labels may repeat.
 */

/** One ordered dimension with its own range and unit. */
export interface RadarAxis {
  /** Stable machine key matching series value keys. */
  key: string;
  /** Human label; shown with the unit, may repeat across axes. */
  label: string;
  /** Optional unit appended to the label, e.g. "km/h". */
  unit?: string;
  /** Explicit lower bound; derived from data when absent or non-finite. */
  min?: number;
  /** Explicit upper bound; derived from data when absent or non-finite. */
  max?: number;
}

/** One named run of original (unnormalized) values keyed by axis key. */
export interface RadarSeries {
  /** Stable machine key (legend, `data-series-key`). */
  key: string;
  /** Human label shown in the legend and fallback table. */
  label: string;
  /** Original value per axis key; absent/non-finite keys are gaps. */
  values: { [key: string]: number | null | undefined };
}

export interface RadarAxisRange {
  lo: number;
  hi: number;
}

export interface RadarAxisLayout {
  key: string;
  label: string;
  unit?: string;
  /** Label text shared by the SVG label and the table header. */
  text: string;
  lo: number;
  hi: number;
  angle: number;
  /** Outer (fraction 1) point on this axis. */
  x: number;
  y: number;
  labelX: number;
  labelY: number;
  anchor: "start" | "middle" | "end";
}

export interface RadarPointLayout {
  axisKey: string;
  label: string;
  unit?: string;
  /** Original value, or null when missing/non-finite. */
  value: number | null;
  /** Normalized fraction in 0..1, or null for a gap. */
  fraction: number | null;
  available: boolean;
  angle: number;
  x: number | null;
  y: number | null;
}

export interface RadarSeriesLayout {
  key: string;
  label: string;
  /** Position in the declared series order (color/dash encoding). */
  index: number;
  points: RadarPointLayout[];
  /** Open/broken path around gaps; closed only when every point finite. */
  path: string;
  missingCount: number;
}

export interface RadarRingLayout {
  fraction: number;
  /** Closed polygon points string at this fraction of every axis. */
  points: string;
}

export interface RadarChartLayout {
  width: number;
  height: number;
  cx: number;
  cy: number;
  radius: number;
  axes: RadarAxisLayout[];
  rings: RadarRingLayout[];
  series: RadarSeriesLayout[];
}

export interface RadarLayoutOptions {
  /** Guide-ring count (clamped 1..8, default 4). */
  rings?: number;
  width?: number;
  height?: number;
  radius?: number;
}

export const RADAR_CHART_WIDTH = 400;
export const RADAR_CHART_HEIGHT = 340;

const round2 = (v: number): number => Math.round(v * 100) / 100;
const fmtCoord = (v: number): string => String(round2(v));

/**
 * Effective range for one axis. Missing/non-finite bounds are derived
 * from the finite values supplied for the axis (0..1 when none);
 * inverted bounds swap; a zero-width range is padded symmetrically.
 */
export function radarAxisRange(
  axis: RadarAxis,
  values: readonly (number | null | undefined)[],
): RadarAxisRange {
  let lo = Number.isFinite(axis.min) ? (axis.min as number) : null;
  let hi = Number.isFinite(axis.max) ? (axis.max as number) : null;
  let seenLo = Infinity;
  let seenHi = -Infinity;
  for (const v of values) {
    if (typeof v !== "number" || !Number.isFinite(v)) continue;
    if (seenLo > v) seenLo = v;
    if (v > seenHi) seenHi = v;
  }
  const hasData = Number.isFinite(seenLo);
  if (lo === null) lo = hasData ? seenLo : 0;
  if (hi === null) hi = hasData ? seenHi : lo + 1;
  if (lo > hi) [lo, hi] = [hi, lo];
  if (lo === hi) {
    const pad = Math.max(1, Math.abs(lo) * 0.1);
    lo -= pad;
    hi += pad;
  }
  return { lo, hi };
}

/** Normalized 0..1 fraction for a value, or null when the value is a gap. */
export function normalizeRadarValue(
  value: number | null | undefined,
  range: RadarAxisRange,
): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  const f = (value - range.lo) / (range.hi - range.lo);
  if (!Number.isFinite(f)) return null;
  return Math.min(1, Math.max(0, f));
}

function finiteValue(
  values: { [key: string]: number | null | undefined },
  key: string,
): number | null {
  const v = values?.[key];
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

/** Path through the finite points of one series, broken at gaps. */
function seriesPath(points: readonly RadarPointLayout[]): string {
  const n = points.length;
  const finiteAt = points.map((p) => p.available);
  if (!finiteAt.some(Boolean)) return "";
  const allFinite = finiteAt.every(Boolean);
  // Start just after a gap so a run wrapping past the last axis to the
  // first stays one run; with no gap the whole ring closes.
  let start = 0;
  if (!allFinite) {
    const gap = finiteAt.indexOf(false);
    start = (gap + 1) % n;
  }
  const runs: RadarPointLayout[][] = [];
  let run: RadarPointLayout[] = [];
  for (let step = 0; n > step; step++) {
    const p = points[(start + step) % n];
    if (p.available) run.push(p);
    else if (run.length) {
      runs.push(run);
      run = [];
    }
  }
  if (run.length) runs.push(run);
  return runs
    .map((r) => {
      const head = r[0];
      let d =
        "M" + fmtCoord(head.x as number) + " " + fmtCoord(head.y as number);
      for (let i = 1; r.length > i; i++)
        d +=
          " L" + fmtCoord(r[i].x as number) + " " + fmtCoord(r[i].y as number);
      if (allFinite) d += " Z";
      return d;
    })
    .join(" ");
}

/**
 * Radar geometry for ordered axes and keyed series at a fixed chart
 * size (400x340 by default, so every target renders identical
 * coordinates). Returns null — the renderers' empty state — when
 * there are fewer than three axes, no series, or no finite value
 * on any declared axis.
 */
export function buildRadarLayout(
  input: {
    axes: readonly RadarAxis[];
    series: readonly RadarSeries[];
  },
  opts?: RadarLayoutOptions,
): RadarChartLayout | null {
  const axes = input.axes ?? [];
  const series = input.series ?? [];
  if (3 > axes.length || series.length === 0) return null;
  const width =
    opts?.width && Number.isFinite(opts.width) && opts.width > 0
      ? opts.width
      : RADAR_CHART_WIDTH;
  const height =
    opts?.height && Number.isFinite(opts.height) && opts.height > 0
      ? opts.height
      : RADAR_CHART_HEIGHT;
  const cx = width / 2;
  const cy = height / 2;
  const radius =
    opts?.radius && Number.isFinite(opts.radius) && opts.radius > 0
      ? opts.radius
      : Math.max(10, Math.min(width, height) / 2 - 72);
  const labelDist = radius + 20;
  const n = axes.length;
  const angleAt = (i: number) => -Math.PI / 2 + (i * Math.PI * 2) / n;

  let anyFinite = false;
  const axisLayouts: RadarAxisLayout[] = axes.map((axis, i) => {
    const range = radarAxisRange(
      axis,
      series.map((s) => finiteValue(s.values, axis.key)),
    );
    if (series.some((s) => finiteValue(s.values, axis.key) !== null))
      anyFinite = true;
    const angle = angleAt(i);
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    return {
      key: axis.key,
      label: axis.label,
      unit: axis.unit,
      text: axis.unit ? axis.label + " (" + axis.unit + ")" : axis.label,
      lo: range.lo,
      hi: range.hi,
      angle,
      x: round2(cx + cos * radius),
      y: round2(cy + sin * radius),
      labelX: round2(cx + cos * labelDist),
      labelY: round2(cy + sin * labelDist),
      anchor: cos > 0.3 ? "start" : -0.3 > cos ? "end" : "middle",
    };
  });
  if (!anyFinite) return null;

  const ringCount =
    opts?.rings !== undefined && Number.isFinite(opts.rings)
      ? Math.min(8, Math.max(1, Math.round(opts.rings)))
      : 4;
  const rings: RadarRingLayout[] = Array.from({ length: ringCount }, (_, r) => {
    const fraction = (r + 1) / ringCount;
    return {
      fraction,
      points: axisLayouts
        .map(
          (a) =>
            fmtCoord(cx + Math.cos(a.angle) * radius * fraction) +
            "," +
            fmtCoord(cy + Math.sin(a.angle) * radius * fraction),
        )
        .join(" "),
    };
  });

  const seriesLayouts: RadarSeriesLayout[] = series.map((s, index) => {
    let missingCount = 0;
    const points: RadarPointLayout[] = axes.map((axis, i) => {
      const axisLayout = axisLayouts[i];
      const value = finiteValue(s.values, axis.key);
      const fraction =
        value === null ? null : normalizeRadarValue(value, axisLayout);
      if (fraction === null) missingCount++;
      const angle = axisLayout.angle;
      return {
        axisKey: axis.key,
        label: axis.label,
        unit: axis.unit,
        value,
        fraction,
        available: fraction !== null,
        angle,
        x:
          fraction === null
            ? null
            : round2(cx + Math.cos(angle) * radius * fraction),
        y:
          fraction === null
            ? null
            : round2(cy + Math.sin(angle) * radius * fraction),
      };
    });
    return {
      key: s.key,
      label: s.label,
      index,
      points,
      path: seriesPath(points),
      missingCount,
    };
  });

  return {
    width,
    height,
    cx,
    cy,
    radius,
    axes: axisLayouts,
    rings,
    series: seriesLayouts,
  };
}

const radarTokens = [
  "--surface",
  "--ink",
  "--muted",
  "--accent",
  "--line",
  "--positive",
  "--danger",
  "--radius",
  "--gap",
  "--focus-ring",
  "--radar-series-5",
  "--radar-series-6",
];

export const radarSpecs = [
  spec({
    name: "RadarChart",
    description:
      "A radar (spider) chart over ordered, keyed axes with explicit per-axis ranges and units. Each series is normalized per dimension against its axis range, drawn as a polygon inside guide rings, selectable from the legend, and listed with its original values in a fallback table.",
    parts: [
      "root",
      "plot",
      "svg",
      "ring",
      "axis",
      "series",
      "dot",
      "axis-label",
      "legend",
      "legend-item",
      "legend-swatch",
      "table-wrap",
      "table",
      "caption",
    ],
    props: {
      label:
        "string; required accessible name of the chart and data table caption prefix",
      axes: "array of {key,label,unit?,min?,max?}; ordered dimensions with explicit ranges and units (at least three required, keys unique, labels may repeat). Missing bounds derive from data, inverted bounds swap, zero-width bounds are padded",
      series:
        "array of {key,label,values}; keyed series whose values map axis keys to original numbers. Absent or non-finite values are gaps: no dot, the polygon breaks, the table shows an em dash",
      visibleSeries:
        "array of series keys; controlled set of visible series. Omit for uncontrolled behavior seeded by defaultVisibleSeries",
      defaultVisibleSeries:
        "array of series keys; initially visible series in uncontrolled mode (default all)",
      rings: "number; guide-ring count clamped to 1..8 (default 4)",
      formatValue:
        "optional function (value, axis) => string formatting original values in the table; never part of the JSON example",
      disabled: "boolean; disables the legend series toggles (default false)",
      onSeriesChange:
        "function; called with the visible series keys in declared order after a legend toggle. Vanilla emits q:seriesChange with the same array",
    },
    events: {
      seriesChange:
        "readonly string[]; visible series keys in declared order after a legend toggle",
    },
    defaults: { rings: 4, disabled: false },
    states: ["ready", "empty", "visible", "hidden"],
    accessibility:
      "The plot is a named image (label) with decorative SVG; every series is identified by its legend toggle button (aria-pressed, series label) and by its row header in the original-values table, which also carries each axis label with its unit. Series are distinguished by dash pattern and swatch as well as color.",
    form: "none",
    tokens: radarTokens,
    preferences: ["chartKind", "chartGrid"],
    assertions: ["render", "a11y", "visual", "cleanup", "keyboard"],
    example: {
      label: "Capability radar",
      axes: [
        { key: "speed", label: "Speed", unit: "km/h", min: 0, max: 120 },
        { key: "strength", label: "Strength", unit: "kg", min: 0, max: 100 },
        { key: "accuracy", label: "Accuracy", unit: "%", min: 0, max: 100 },
        { key: "endurance", label: "Endurance", unit: "min", min: 0, max: 60 },
        { key: "teamwork", label: "Teamwork", unit: "/5", min: 1, max: 5 },
      ],
      series: [
        {
          key: "current",
          label: "Current",
          values: {
            speed: 84,
            strength: 62,
            accuracy: 71,
            endurance: 38,
            teamwork: 4,
          },
        },
        {
          key: "target",
          label: "Target",
          values: {
            speed: 102,
            strength: 78,
            accuracy: 88,
            endurance: 51,
            teamwork: 5,
          },
        },
      ],
    },
  }),
];
