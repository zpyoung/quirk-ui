import { spec } from "../contract";
import {
  chartDomain,
  formatChartTick,
  formatChartValue,
  metricDelta,
  seriesDashArray,
  type ChartDataset,
  type ChartDomain,
  type ChartPoint,
  type ChartSeries,
} from "./charts";

/**
 * Shared geometry for LineChart, BarChart and Sparkline (FAB-585).
 * Framework-neutral: both adapters render the same layouts.
 *
 * Data model (compatible with AreaChart): pass either `data` (one
 * series of labelled values, exactly as AreaChart) or `series`
 * (several named series). Multiple series align on one common
 * category domain: explicit `categories` win, otherwise the first
 * series/`data` labels define the domain, missing cells become gaps
 * (non-finite), and every series shares one value domain computed
 * over all finite values. Non-finite values are gaps: no mark is
 * drawn, keyboard/pointer inspection skips them, tables show "—".
 */

export interface SeriesDatasetInput {
  /** Single-series shortcut, identical to AreaChart's `data`. */
  data?: readonly ChartPoint[];
  /** Named series aligned to the common category domain. */
  series?: readonly ChartSeries[];
  /** Explicit category labels for the common domain. */
  categories?: readonly string[];
}

export interface NormalizedSeries {
  key: string;
  label: string;
  points: ChartPoint[];
}

export interface NormalizedSeriesDataset {
  categories: string[];
  series: NormalizedSeries[];
}

/** Align `data`/`series` input onto one common category domain. */
export function normalizeSeriesDataset(
  input: SeriesDatasetInput | null | undefined,
): NormalizedSeriesDataset {
  const inp = input ?? {};
  const rawSeries: readonly ChartSeries[] =
    inp.series && inp.series.length > 0
      ? inp.series
      : inp.data
        ? [
            {
              key: "value",
              label: "Value",
              points: inp.data,
            },
          ]
        : [];
  let categories: string[] = [];
  if (inp.categories && inp.categories.length > 0)
    categories = [...inp.categories];
  else {
    for (const s of rawSeries) {
      if (s.points.length > 0) {
        categories = s.points.map((p) => String(p?.label ?? ""));
        break;
      }
    }
  }
  const series = rawSeries.map((s, si) => ({
    key: s.key || "series-" + (si + 1),
    label: s.label || s.key || "Series " + (si + 1),
    points: categories.map((label, i) => {
      const p = s.points?.[i];
      return {
        label,
        value: p && typeof p.value === "number" ? p.value : Number.NaN,
      };
    }),
  }));
  return { categories, series };
}

/** ChartDataset form of the normalized input (for buildBarLayout). */
export function seriesChartDataset(
  input: SeriesDatasetInput | null | undefined,
): ChartDataset {
  const n = normalizeSeriesDataset(input);
  return { categories: n.categories, series: n.series };
}

/**
 * Per-category inspectability: 1 when any series has a finite value
 * at that category, NaN otherwise. Feeds the shared
 * activeIndexForKey / nearestFiniteIndex / defaultActiveIndex
 * helpers so keyboard and pointer inspection skip empty categories.
 */
export function seriesInspectableValues(
  dataset: NormalizedSeriesDataset,
): number[] {
  return dataset.categories.map((_, i) =>
    dataset.series.some((s) => Number.isFinite(s.points[i]?.value))
      ? 1
      : Number.NaN,
  );
}

export interface SeriesActiveValue {
  key: string;
  label: string;
  value: number;
}

export interface SeriesActiveDetail {
  index: number;
  label: string;
  values: SeriesActiveValue[];
}

/** Active-category detail payload shared by React and vanilla. */
export function seriesActiveDetail(
  dataset: NormalizedSeriesDataset,
  index: number,
): SeriesActiveDetail | null {
  if (0 > index || index >= dataset.categories.length) return null;
  return {
    index,
    label: dataset.categories[index],
    values: dataset.series.map((s) => ({
      key: s.key,
      label: s.label,
      value: s.points[index]?.value ?? Number.NaN,
    })),
  };
}

export interface SeriesTableCell {
  key: string;
  label: string;
  text: string;
  finite: boolean;
}

export interface SeriesTableRow {
  label: string;
  cells: SeriesTableCell[];
}

/** Tabular fallback rows: one row per category, "—" for gaps. */
export function seriesTableRows(
  dataset: NormalizedSeriesDataset,
  formatValue?: (v: number) => string,
): SeriesTableRow[] {
  const fmt = formatValue ?? formatChartValue;
  return dataset.categories.map((label, i) => ({
    label,
    cells: dataset.series.map((s) => {
      const v = s.points[i]?.value ?? Number.NaN;
      const finite = Number.isFinite(v);
      return {
        key: s.key,
        label: s.label,
        text: finite ? fmt(v) : "—",
        finite,
      };
    }),
  }));
}

export interface SeriesLayoutOptions {
  height?: number;
  stepped?: boolean;
  includeZero?: boolean;
  formatValue?: (v: number) => string;
  formatTick?: (v: number) => string;
}

export interface SeriesLayoutPoint {
  index: number;
  label: string;
  value: number;
  x: number;
  y: number;
  finite: boolean;
}

export interface SeriesLineSeriesLayout {
  key: string;
  label: string;
  index: number;
  dash: string;
  points: SeriesLayoutPoint[];
  path: string;
  finiteCount: number;
}

export interface SeriesYTick {
  value: number;
  label: string;
  y: number;
}

export interface SeriesLineLayout {
  width: number;
  height: number;
  margins: { l: number; r: number; t: number; b: number };
  plotWidth: number;
  plotHeight: number;
  bottom: number;
  domain: ChartDomain;
  yTicks: SeriesYTick[];
  xTickIndices: number[];
  categories: string[];
  series: SeriesLineSeriesLayout[];
  showDots: boolean;
  baselineY: number;
  crossesZero: boolean;
}

function tickLabels(domain: ChartDomain, opts?: SeriesLayoutOptions): string[] {
  if (opts?.formatValue) return domain.ticks.map((v) => opts.formatValue!(v));
  if (opts?.formatTick) return domain.ticks.map((v) => opts.formatTick!(v));
  return domain.ticks.map((v) => formatChartTick(v, domain.step));
}

function xTickIndicesFor(n: number, width: number): number[] {
  if (n === 0) return [];
  if (n === 1) return [0];
  const count = Math.min(n, 340 > width ? 3 : 480 > width ? 4 : 5);
  const out: number[] = [];
  for (let i = 0; count > i; i++) {
    const v = Math.round((i / (count - 1)) * (n - 1));
    if (!out.includes(v)) out.push(v);
  }
  return out;
}

function segmentPath(seg: SeriesLayoutPoint[], stepped: boolean): string {
  if (seg.length === 0) return "";
  let d = "M" + seg[0].x.toFixed(1) + " " + seg[0].y.toFixed(1);
  for (let i = 1; seg.length > i; i++) {
    const p = seg[i];
    if (stepped) {
      d += " H" + p.x.toFixed(1) + " V" + p.y.toFixed(1);
    } else {
      d += " L" + p.x.toFixed(1) + " " + p.y.toFixed(1);
    }
  }
  return d;
}

function seriesPaths(points: SeriesLayoutPoint[], stepped: boolean): string {
  let path = "";
  let seg: SeriesLayoutPoint[] = [];
  const flush = () => {
    path += segmentPath(seg, stepped);
    seg = [];
  };
  for (const p of points) {
    if (p.finite) seg.push(p);
    else flush();
  }
  flush();
  return path;
}

/**
 * Multi-series line geometry on one common value domain (all finite
 * values of all series). Gaps split each path; `stepped` joins points
 * with horizontal-then-vertical steps. Null when no finite value.
 * Compatible with buildAreaLayout for a single series without steps:
 * identical margins, ticks and point coordinates.
 */
export function buildSeriesLineLayout(
  input: SeriesDatasetInput,
  width: number,
  opts?: SeriesLayoutOptions,
): SeriesLineLayout | null {
  const dataset = normalizeSeriesDataset(input);
  if (dataset.categories.length === 0 || dataset.series.length === 0)
    return null;
  const allValues: number[] = [];
  for (const s of dataset.series)
    for (const p of s.points) allValues.push(p.value);
  const domain = chartDomain(allValues, {
    includeZero: opts?.includeZero,
  });
  if (!domain) return null;
  const height = opts?.height ?? 190;
  const labels = tickLabels(domain, opts);
  const maxLabel = labels.reduce((a, s) => Math.max(a, s.length), 0);
  const margins = {
    l: Math.min(76, Math.max(34, maxLabel * 6.2 + 12)),
    r: 10,
    t: 12,
    b: 28,
  };
  const plotWidth = Math.max(40, width - margins.l - margins.r);
  const plotHeight = Math.max(40, height - margins.t - margins.b);
  const bottom = margins.t + plotHeight;
  const n = dataset.categories.length;
  const xFor = (i: number) =>
    n === 1 ? margins.l + plotWidth / 2 : margins.l + (i / (n - 1)) * plotWidth;
  const yFor = (v: number) =>
    margins.t + ((domain.hi - v) / (domain.hi - domain.lo)) * plotHeight;
  const zero = Math.max(domain.lo, Math.min(domain.hi, 0));
  let totalFinite = 0;
  const series: SeriesLineSeriesLayout[] = dataset.series.map((s, si) => {
    const points: SeriesLayoutPoint[] = s.points.map((p, i) => {
      const finite = Number.isFinite(p.value);
      if (finite) totalFinite++;
      return {
        index: i,
        label: p.label,
        value: p.value,
        x: xFor(i),
        y: finite ? yFor(p.value) : bottom,
        finite,
      };
    });
    return {
      key: s.key,
      label: s.label,
      index: si,
      dash: seriesDashArray(si),
      points,
      path: seriesPaths(points, !!opts?.stepped),
      finiteCount: points.filter((p) => p.finite).length,
    };
  });
  return {
    width,
    height,
    margins,
    plotWidth,
    plotHeight,
    bottom,
    domain,
    yTicks: domain.ticks.map((v, i) => ({
      value: v,
      label: labels[i],
      y: yFor(v),
    })),
    xTickIndices: xTickIndicesFor(n, width),
    categories: dataset.categories,
    series,
    showDots: 21 > totalFinite,
    baselineY: yFor(zero),
    crossesZero: 0 > domain.min && domain.max > 0,
  };
}

export interface SparklineSeriesLayout {
  key: string;
  label: string;
  index: number;
  dash: string;
  points: SeriesLayoutPoint[];
  path: string;
  finiteCount: number;
}

export interface SparklineLayout {
  width: number;
  height: number;
  domain: ChartDomain;
  categories: string[];
  series: SparklineSeriesLayout[];
}

/**
 * Compact axis-free geometry on the same common domain rules as the
 * line layout: no ticks or margins, just the plotted paths padded
 * inside the box. Null when no finite value.
 */
export function buildSparklineLayout(
  input: SeriesDatasetInput,
  width: number,
  opts?: { height?: number; stepped?: boolean },
): SparklineLayout | null {
  const dataset = normalizeSeriesDataset(input);
  if (dataset.categories.length === 0 || dataset.series.length === 0)
    return null;
  const allValues: number[] = [];
  for (const s of dataset.series)
    for (const p of s.points) allValues.push(p.value);
  const domain = chartDomain(allValues);
  if (!domain) return null;
  const height = opts?.height ?? 48;
  const padX = 3;
  const padY = 4;
  const plotWidth = Math.max(10, width - padX * 2);
  const plotHeight = Math.max(10, height - padY * 2);
  const n = dataset.categories.length;
  const xFor = (i: number) =>
    n === 1 ? padX + plotWidth / 2 : padX + (i / (n - 1)) * plotWidth;
  const yFor = (v: number) =>
    padY + ((domain.hi - v) / (domain.hi - domain.lo)) * plotHeight;
  const series: SparklineSeriesLayout[] = dataset.series.map((s, si) => {
    const points: SeriesLayoutPoint[] = s.points.map((p, i) => {
      const finite = Number.isFinite(p.value);
      return {
        index: i,
        label: p.label,
        value: p.value,
        x: xFor(i),
        y: finite ? yFor(p.value) : padY + plotHeight,
        finite,
      };
    });
    return {
      key: s.key,
      label: s.label,
      index: si,
      dash: seriesDashArray(si),
      points,
      path: seriesPaths(points, !!opts?.stepped),
      finiteCount: points.filter((p) => p.finite).length,
    };
  });
  return { width, height, domain, categories: dataset.categories, series };
}

/**
 * Concise sparkline summary text. Single series: latest finite point
 * plus its change from the first finite point in words ("640
 * (12.3% higher)" style is spelled out by metricDelta). Multiple
 * series: latest finite point per series, named. "No data" when
 * nothing is finite.
 */
export function sparklineSummaryText(
  input: SeriesDatasetInput,
  formatValue?: (v: number) => string,
): string {
  const fmt = formatValue ?? formatChartValue;
  const dataset = normalizeSeriesDataset(input);
  const parts: string[] = [];
  for (const s of dataset.series) {
    const finite = s.points.filter((p) => Number.isFinite(p.value));
    if (finite.length === 0) continue;
    const last = finite[finite.length - 1];
    if (dataset.series.length > 1) {
      parts.push(s.label + " " + last.label + ": " + fmt(last.value));
    } else {
      let text = last.label + ": " + fmt(last.value);
      const first = finite[0];
      if (finite.length > 1 && first.value !== 0) {
        const pct = ((last.value - first.value) / Math.abs(first.value)) * 100;
        const delta = metricDelta(pct);
        if (delta) text += " (" + delta.amount + " " + delta.word + ")";
      }
      parts.push(text);
    }
  }
  return parts.length > 0 ? parts.join("; ") : "No data";
}

const trafficData = [
  { label: "Jun 1", value: 230 },
  { label: "Jun 2", value: 360 },
  { label: "Jun 3", value: 290 },
  { label: "Jun 4", value: 475 },
  { label: "Jun 5", value: 415 },
  { label: "Jun 6", value: 590 },
  { label: "Jun 7", value: 540 },
  { label: "Jun 8", value: 640 },
];

const seriesTokens = [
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
];

export const seriesSpecs = [
  spec({
    name: "LineChart",
    description:
      "A multi-series line chart (smooth or stepped) sharing scales, grid and pointer/keyboard inspection with AreaChart; series align on a common category and value domain, gaps split the line, and a visually hidden data table is the fallback.",
    parts: ["root", "plot", "svg", "hint", "table"],
    props: {
      label:
        "string; required accessible name of the chart and data table caption prefix",
      data: "array of {label,value}; single-series shortcut identical to AreaChart data, non-finite values are gaps",
      series:
        "array of {key,label,points}; named series aligned by index onto the common category domain, missing cells are gaps",
      categories:
        "array of strings; explicit common category labels, defaults to the first series or data labels",
      stepped:
        "boolean; draw horizontal-then-vertical steps instead of straight segments (default false)",
      includeZero:
        "boolean; extend the common value domain to zero (default false)",
      formatValue:
        "optional function formatting values and ticks in JS renderers; never part of the JSON example",
      onActiveChange:
        "optional callback receiving {index,label,values} when pointer or keyboard inspection changes the active category",
    },
    events: {
      activeChange:
        "{index,label,values:[{key,label,value}]} for the inspected category; fires only on pointer/keyboard inspection, never on external updates",
    },
    defaults: { stepped: false, includeZero: false },
    states: ["empty", "ready"],
    accessibility:
      "The plot is a horizontal slider named by label announcing the active category and every series value at it; arrow, Page, Home and End keys move between categories with a finite value; dash patterns distinguish series beyond color; a visually hidden table lists every category and value with em dashes for gaps.",
    tokens: seriesTokens,
    preferences: ["chartKind", "chartGrid"],
    assertions: ["render", "a11y", "visual", "cleanup", "keyboard"],
    example: { label: "Daily traffic in June", data: trafficData },
  }),
  spec({
    name: "BarChart",
    description:
      "A grouped bar chart sharing scales, grid and pointer/keyboard inspection with AreaChart; bars grow from the zero baseline (negative bars below it), series align on a common category domain, and a visually hidden data table is the fallback.",
    parts: ["root", "plot", "svg", "hint", "table"],
    props: {
      label:
        "string; required accessible name of the chart and data table caption prefix",
      data: "array of {label,value}; single-series shortcut identical to AreaChart data, non-finite values are gaps",
      series:
        "array of {key,label,points}; named series grouped by category on the common domain, missing cells are gaps with no bar",
      categories:
        "array of strings; explicit common category labels, defaults to the first series or data labels",
      includeZero:
        "boolean; include zero in the value domain so bars start at the zero baseline (default true)",
      formatValue:
        "optional function formatting values and ticks in JS renderers; never part of the JSON example",
      onActiveChange:
        "optional callback receiving {index,label,values} when pointer or keyboard inspection changes the active category",
    },
    events: {
      activeChange:
        "{index,label,values:[{key,label,value}]} for the inspected category; fires only on pointer/keyboard inspection, never on external updates",
    },
    defaults: { includeZero: true },
    states: ["empty", "ready"],
    accessibility:
      "The plot is a horizontal slider named by label announcing the active category and every series value at it; arrow, Page, Home and End keys move between categories with a finite value; bar value is never color alone because each bar sits in its labelled category group in legend order; a visually hidden table lists every category and value with em dashes for gaps.",
    tokens: seriesTokens,
    preferences: ["chartKind", "chartGrid"],
    assertions: ["render", "a11y", "visual", "cleanup", "keyboard"],
    example: { label: "Daily traffic in June", data: trafficData },
  }),
  spec({
    name: "Sparkline",
    description:
      "A compact axis-free sparkline of the same series data with a concise visible text summary (latest value and change in words) and a visually hidden data table; stepped drawing is supported.",
    parts: ["root", "plot", "svg", "summary", "table"],
    props: {
      label:
        "string; required accessible name of the sparkline and data table caption prefix",
      data: "array of {label,value}; single-series shortcut identical to AreaChart data, non-finite values are gaps",
      series:
        "array of {key,label,points}; named series drawn together on a common domain, missing cells are gaps",
      categories:
        "array of strings; explicit common category labels, defaults to the first series or data labels",
      stepped:
        "boolean; draw horizontal-then-vertical steps instead of straight segments (default false)",
      formatValue:
        "optional function formatting values in JS renderers; never part of the JSON example",
    },
    events: {},
    defaults: { stepped: false },
    states: ["empty", "ready"],
    accessibility:
      "The sparkline is decorative next to its concise summary: the summary text states the latest finite label and value (and change versus the first finite point for a single series), and a visually hidden table lists every category and value with em dashes for gaps.",
    tokens: seriesTokens,
    preferences: ["chartKind"],
    assertions: ["render", "a11y", "visual", "cleanup"],
    example: { label: "Daily traffic in June", data: trafficData },
  }),
];
