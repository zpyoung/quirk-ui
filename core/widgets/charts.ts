import { spec } from "../contract";

/**
 * Framework-neutral chart kernel (FAB-536/581). No framework or DOM code:
 * React, vanilla and static HTML renderers consume the same pure layout.
 *
 * Data model: a {@link ChartPoint} is one labelled value; a non-finite
 * `value` is a gap (no mark, navigation skips it, fallback shows "—").
 * A {@link ChartSeries} is a named run of points sharing categories by
 * index; a {@link ChartDataset} groups series under an optional category
 * axis. Pie uses one series' points; line/area use one series; bars use
 * a dataset. Series identity for legends/non-color encoding is
 * `series.key` plus {@link seriesDashArray}. Active-point selection is
 * {@link activeIndexForKey} / {@link nearestFiniteIndex}, DOM-free.
 */

/** One labelled value. Non-finite `value` marks a gap (unavailable data). */
export interface ChartPoint {
  label: string;
  value: number;
}

/** Named series; `points[i]` belongs to category `i` of the dataset. */
export interface ChartSeries {
  /** Stable machine key (legend, `data-series-key`). */
  key: string;
  /** Human label shown in legends and fallback tables. */
  label: string;
  points: readonly ChartPoint[];
}

/** Multi-series input. `categories` defaults to the first series' labels. */
export interface ChartDataset {
  categories?: readonly string[];
  series: readonly ChartSeries[];
}

/** Category axis labels: explicit categories, else first series' labels. */
export function categoryDomain(dataset: ChartDataset): string[] {
  if (dataset.categories?.length) return [...dataset.categories];
  for (const s of dataset.series)
    if (s.points.length) return s.points.map((p) => p.label);
  return [];
}

/** Series aligned to the category domain; missing cells become gaps. */
export function alignedSeries(dataset: ChartDataset): {
  categories: string[];
  series: { key: string; label: string; points: ChartPoint[] }[];
} {
  const categories = categoryDomain(dataset);
  return {
    categories,
    series: dataset.series.map((s) => ({
      key: s.key,
      label: s.label,
      points: categories.map(
        (label, i) => s.points[i] ?? { label, value: NaN },
      ),
    })),
  };
}

/** Numeric domain expanded to round ticks; `null` when no finite value. */
export interface ChartDomain {
  min: number;
  max: number;
  lo: number;
  hi: number;
  step: number;
  ticks: number[];
}

/** Round-number ticks covering [min, max]; expands flat ranges. */
export function niceTicks(
  min: number,
  max: number,
): { lo: number; hi: number; ticks: number[]; step: number } {
  let lo = min,
    hi = max;
  if (lo === hi) {
    const pad = Math.abs(lo) * 0.1 || 1;
    lo -= pad;
    hi += pad;
  }
  const raw = (hi - lo) / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const norm = raw / mag;
  const stepMul = 1.5 > norm ? 1 : 3.5 > norm ? 2 : 7.5 > norm ? 5 : 10;
  const step = stepMul * mag;
  const start = Math.floor(lo / step) * step;
  const end = Math.ceil(hi / step) * step;
  const count = Math.round((end - start) / step);
  const ticks = Array.from({ length: count + 1 }, (_, i) => start + i * step);
  return { lo: start, hi: end, ticks, step };
}

export function chartDomain(
  values: readonly number[],
  opts?: { includeZero?: boolean },
): ChartDomain | null {
  let min = Infinity,
    max = -Infinity;
  for (const v of values) {
    if (!Number.isFinite(v)) continue;
    if (min > v) min = v;
    if (v > max) max = v;
  }
  if (!Number.isFinite(min)) return null;
  if (opts?.includeZero) {
    min = Math.min(0, min);
    max = Math.max(0, max);
  }
  const t = niceTicks(min, max);
  return { min, max, ...t };
}
const valueFmt = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
const compactFmt = new Intl.NumberFormat(undefined, {
  notation: "compact",
  maximumFractionDigits: 1,
});
const pctFmt = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });

/** Default value formatter (max 2 fraction digits). */
export function formatChartValue(v: number): string {
  return valueFmt.format(v);
}

/** Default tick formatter: compact at step 1000+, else plain fixed decimals for the step. */
export function formatChartTick(v: number, step?: number): string {
  if (step !== undefined && step >= 1000) return compactFmt.format(v);
  if (step !== undefined && step > 0) {
    const dec = step >= 1 ? 0 : Math.min(6, Math.ceil(-Math.log10(step)));
    return new Intl.NumberFormat(undefined, {
      minimumFractionDigits: dec,
      maximumFractionDigits: dec,
    }).format(v);
  }
  return valueFmt.format(v);
}

/** Metric delta text; null for non-finite change. Kind drives pos/neg/flat styling. */
export interface MetricDelta {
  amount: string;
  word: string;
  kind: "pos" | "neg" | "flat";
}
export function metricDelta(change: number): MetricDelta | null {
  if (!Number.isFinite(change)) return null;
  const abs = Math.abs(change);
  const rounded = Math.round(abs * 10) / 10;
  const shown =
    rounded === 0 && abs > 0
      ? String(Number(abs.toFixed(2)))
      : pctFmt.format(abs);
  if (change > 0) return { amount: shown + "%", word: "higher", kind: "pos" };
  if (change !== 0) return { amount: shown + "%", word: "lower", kind: "neg" };
  return { amount: shown + "%", word: "unchanged", kind: "flat" };
}

/** Non-color series encoding: dash patterns cycle by series index. */
export const SERIES_DASH_PATTERNS: readonly string[] = [
  "none",
  "7 4",
  "2 3",
  "11 4 3 4",
  "5 5",
];
export function seriesDashArray(index: number): string {
  const n = SERIES_DASH_PATTERNS.length;
  return SERIES_DASH_PATTERNS[((index % n) + n) % n];
}

/** Data-only table model shared by React, vanilla and HTML tables. */
export interface TableColumn {
  key: string;
  label: string;
  numeric?: boolean;
}
export type TableRow = { [key: string]: string | number };

/** Cell text for a data row: missing keys render as an em dash. */
export function tableCellText(row: TableRow, key: string): string {
  const v = row[key];
  return v === undefined || v === null ? "—" : String(v);
}

/** Index of the last finite value, or -1 when there is none. */
export function defaultActiveIndex(values: readonly number[]): number {
  for (let i = values.length - 1; i >= 0; i--)
    if (Number.isFinite(values[i])) return i;
  return -1;
}

/** Nearest finite index to `idx` (lower neighbour wins ties); -1 if none. */
export function nearestFiniteIndex(
  values: readonly number[],
  idx: number,
): number {
  const n = values.length;
  if (n === 0) return -1;
  const start = Math.max(0, Math.min(n - 1, Math.round(idx)));
  if (Number.isFinite(values[start])) return start;
  for (let d = 1; n > d; d++) {
    if (start - d >= 0 && Number.isFinite(values[start - d])) return start - d;
    if (n > start + d && Number.isFinite(values[start + d])) return start + d;
  }
  return -1;
}

/** Index for a pointer fraction across the plot, clamped to range. */
export function indexAtFraction(fraction: number, count: number): number {
  if (1 > count) return -1;
  const f = Math.max(0, Math.min(1, fraction));
  return Math.round(f * (count - 1));
}

/**
 * Active index for a keyboard key, or null when the key is unhandled.
 * Arrow keys step one finite point, Page keys step a tenth of the
 * series, Home/End jump to the first/last finite point.
 */
export function activeIndexForKey(
  values: readonly number[],
  current: number,
  key: string,
): number | null {
  const n = values.length;
  const shown =
    current >= 0 && n > current && Number.isFinite(values[current])
      ? current
      : defaultActiveIndex(values);
  if (shown === -1) return null;
  const page = Math.max(1, Math.round(n / 10));
  const move = (dir: number, by: number): number => {
    let i = shown;
    for (let s = 0; by > s; s++) {
      let j = i + dir;
      while (j >= 0 && n > j && !Number.isFinite(values[j])) j += dir;
      if (j === -1 || j === n) break;
      i = j;
    }
    return i;
  };
  switch (key) {
    case "ArrowLeft":
    case "ArrowDown":
      return move(-1, 1);
    case "ArrowRight":
    case "ArrowUp":
      return move(1, 1);
    case "PageDown":
      return move(-1, page);
    case "PageUp":
      return move(1, page);
    case "Home": {
      let i = 0;
      while (n > i && !Number.isFinite(values[i])) i++;
      return i;
    }
    case "End":
      return defaultActiveIndex(values);
    default:
      return null;
  }
}
/** Tooltip placement: clamped horizontally, flips below near the top. */
export function tooltipPlacement(
  point: { x: number; y: number },
  width: number,
): { left: number; below: boolean } {
  return {
    left: Math.min(Math.max(point.x, 56), Math.max(56, width - 56)),
    below: 56 > point.y,
  };
}

/** Accessible fallback rows: formatted value text, em dash for gaps. */
export function chartTableRows(
  data: readonly ChartPoint[],
  formatValue?: (v: number) => string,
): { label: string; text: string; finite: boolean }[] {
  const fmt = formatValue ?? formatChartValue;
  return data.map((p) => ({
    label: p.label,
    text: Number.isFinite(p.value) ? fmt(p.value) : "—",
    finite: Number.isFinite(p.value),
  }));
}

export interface ChartMargins {
  l: number;
  r: number;
  t: number;
  b: number;
}
export interface ChartLayoutOptions {
  height?: number;
  formatValue?: (v: number) => string;
  formatTick?: (v: number) => string;
  includeZero?: boolean;
}
export interface ChartYTick {
  value: number;
  label: string;
  y: number;
}
export interface ChartLayoutPoint {
  index: number;
  label: string;
  value: number;
  x: number;
  y: number;
  finite: boolean;
}
export interface ChartSegment {
  start: number;
  end: number;
  points: ChartLayoutPoint[];
}

export interface AreaChartLayout {
  width: number;
  height: number;
  margins: ChartMargins;
  plotWidth: number;
  plotHeight: number;
  bottom: number;
  domain: ChartDomain;
  yTicks: ChartYTick[];
  xTickIndices: number[];
  points: ChartLayoutPoint[];
  segments: ChartSegment[];
  linePath: string;
  areaPaths: string[];
  showDots: boolean;
}

function marginsFor(tickLabels: readonly string[]): ChartMargins {
  const maxLabel = tickLabels.reduce((a, s) => Math.max(a, s.length), 0);
  return {
    l: Math.min(76, Math.max(34, maxLabel * 6.2 + 12)),
    r: 10,
    t: 12,
    b: 28,
  };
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

function tickLabelsFor(
  domain: ChartDomain,
  opts?: ChartLayoutOptions,
): string[] {
  const fmtValue = opts?.formatValue;
  if (fmtValue) return domain.ticks.map((v) => fmtValue(v));
  const fmtTick = opts?.formatTick;
  if (fmtTick) return domain.ticks.map((v) => fmtTick(v));
  return domain.ticks.map((v) => formatChartTick(v, domain.step));
}
/**
 * Line/area geometry for one series at a given pixel width.
 * `segments` are finite runs split at gaps; `linePath` joins them as
 * separate subpaths, `areaPaths` closes runs of more than one point
 * down to the baseline. Null when there is no finite value.
 */
export function buildAreaLayout(
  data: readonly ChartPoint[],
  width: number,
  opts?: ChartLayoutOptions,
): AreaChartLayout | null {
  if (data.length === 0) return null;
  const domain = chartDomain(
    data.map((p) => p.value),
    { includeZero: opts?.includeZero },
  );
  if (!domain) return null;
  const height = opts?.height ?? 190;
  const tickLabels = tickLabelsFor(domain, opts);
  const m = marginsFor(tickLabels);
  const pw = Math.max(40, width - m.l - m.r);
  const ph = Math.max(40, height - m.t - m.b);
  const bottom = m.t + ph;
  const n = data.length;
  const xFor = (i: number) =>
    n === 1 ? m.l + pw / 2 : m.l + (i / (n - 1)) * pw;
  const yFor = (v: number) =>
    m.t + ((domain.hi - v) / (domain.hi - domain.lo)) * ph;
  const points: ChartLayoutPoint[] = data.map((p, i) => {
    const finite = Number.isFinite(p.value);
    return {
      index: i,
      label: p.label,
      value: p.value,
      x: xFor(i),
      y: finite ? yFor(p.value) : bottom,
      finite,
    };
  });
  const segments: ChartSegment[] = [];
  const areaPaths: string[] = [];
  let linePath = "";
  let seg: ChartLayoutPoint[] = [];
  const flush = () => {
    if (seg.length === 0) return;
    const path = seg
      .map(
        (p, i) => (i === 0 ? "M" : "L") + p.x.toFixed(1) + " " + p.y.toFixed(1),
      )
      .join(" ");
    linePath += path;
    if (seg.length > 1)
      areaPaths.push(path + " V" + bottom + " H" + seg[0].x.toFixed(1) + " Z");
    segments.push({
      start: seg[0].index,
      end: seg[seg.length - 1].index,
      points: seg,
    });
    seg = [];
  };
  for (const p of points) {
    if (p.finite) seg.push(p);
    else flush();
  }
  flush();
  const yTicks = domain.ticks.map((v, i) => ({
    value: v,
    label: tickLabels[i],
    y: yFor(v),
  }));
  return {
    width,
    height,
    margins: m,
    plotWidth: pw,
    plotHeight: ph,
    bottom,
    domain,
    yTicks,
    xTickIndices: xTickIndicesFor(n, width),
    points,
    segments,
    linePath,
    areaPaths,
    showDots: 21 > points.reduce((acc, p) => acc + (p.finite ? 1 : 0), 0),
  };
}
export interface ChartBar {
  seriesKey: string;
  seriesIndex: number;
  index: number;
  label: string;
  value: number;
  x: number;
  y: number;
  width: number;
  height: number;
  finite: boolean;
}
export interface BarChartLayout {
  width: number;
  height: number;
  margins: ChartMargins;
  plotWidth: number;
  plotHeight: number;
  bottom: number;
  domain: ChartDomain;
  yTicks: ChartYTick[];
  xTickIndices: number[];
  categories: string[];
  bars: ChartBar[];
  groupWidth: number;
  barWidth: number;
  baselineY: number;
}

/**
 * Grouped bar geometry for a dataset. The value axis includes zero
 * unless `includeZero: false`; bars grow from the zero baseline.
 * Non-finite cells keep their slot with height 0 and `finite: false`.
 * Null when there are no categories or no finite value.
 */
export function buildBarLayout(
  dataset: ChartDataset,
  width: number,
  opts?: ChartLayoutOptions,
): BarChartLayout | null {
  const { categories, series } = alignedSeries(dataset);
  if (categories.length === 0 || series.length === 0) return null;
  const values: number[] = [];
  for (const s of series) for (const p of s.points) values.push(p.value);
  const domain = chartDomain(values, {
    includeZero: opts?.includeZero ?? true,
  });
  if (!domain) return null;
  const height = opts?.height ?? 190;
  const tickLabels = tickLabelsFor(domain, opts);
  const m = marginsFor(tickLabels);
  const pw = Math.max(40, width - m.l - m.r);
  const ph = Math.max(40, height - m.t - m.b);
  const bottom = m.t + ph;
  const yFor = (v: number) =>
    m.t + ((domain.hi - v) / (domain.hi - domain.lo)) * ph;
  const zero = Math.max(domain.lo, Math.min(domain.hi, 0));
  const baselineY = yFor(zero);
  const groupWidth = pw / categories.length;
  const barWidth = (groupWidth * 0.8) / series.length;
  const bars: ChartBar[] = [];
  series.forEach((s, si) => {
    s.points.forEach((p, i) => {
      const finite = Number.isFinite(p.value);
      const yv = finite ? yFor(p.value) : baselineY;
      bars.push({
        seriesKey: s.key,
        seriesIndex: si,
        index: i,
        label: categories[i],
        value: p.value,
        x: m.l + i * groupWidth + groupWidth * 0.1 + si * barWidth,
        y: Math.min(yv, baselineY),
        width: barWidth,
        height: Math.abs(yv - baselineY),
        finite,
      });
    });
  });
  return {
    width,
    height,
    margins: m,
    plotWidth: pw,
    plotHeight: ph,
    bottom,
    domain,
    yTicks: domain.ticks.map((v, i) => ({
      value: v,
      label: tickLabels[i],
      y: yFor(v),
    })),
    xTickIndices: xTickIndicesFor(categories.length, width),
    categories,
    bars,
    groupWidth,
    barWidth,
    baselineY,
  };
}
export interface PieSlice {
  index: number;
  label: string;
  value: number;
  fraction: number;
  startAngle: number;
  endAngle: number;
  largeArc: boolean;
  path: string;
  available: boolean;
}
export interface PieChartLayout {
  size: number;
  cx: number;
  cy: number;
  radius: number;
  total: number;
  slices: PieSlice[];
}

/**
 * Pie geometry for one series: angles in radians starting at the top
 * (-PI/2), sweeping clockwise. Non-finite or negative values are
 * unavailable slices (fraction 0, empty path). Null when the available
 * total is not positive.
 */
export function buildPieLayout(
  data: readonly ChartPoint[],
  size: number = 190,
): PieChartLayout | null {
  let total = 0;
  for (const p of data)
    if (Number.isFinite(p.value) && p.value > 0) total += p.value;
  if (1 > total) return null;
  const cx = size / 2,
    cy = size / 2,
    radius = Math.max(0, size / 2);
  const pt = (a: number) =>
    (cx + radius * Math.cos(a)).toFixed(1) +
    " " +
    (cy + radius * Math.sin(a)).toFixed(1);
  let angle = -Math.PI / 2;
  const slices: PieSlice[] = data.map((p, i) => {
    const available = Number.isFinite(p.value) && p.value > 0;
    const fraction = available ? p.value / total : 0;
    const startAngle = angle;
    const endAngle = angle + fraction * Math.PI * 2;
    angle = endAngle;
    const largeArc = fraction > 0.5;
    let path = "";
    if (fraction === 1) {
      path =
        "M" +
        pt(0) +
        " A" +
        radius +
        " " +
        radius +
        " 0 1 1 " +
        pt(Math.PI) +
        " A" +
        radius +
        " " +
        radius +
        " 0 1 1 " +
        pt(0) +
        " Z";
    } else if (fraction > 0) {
      path =
        "M" +
        cx +
        " " +
        cy +
        " L" +
        pt(startAngle) +
        " A" +
        radius +
        " " +
        radius +
        " 0 " +
        (largeArc ? 1 : 0) +
        " 1 " +
        pt(endAngle) +
        " Z";
    }
    return {
      index: i,
      label: p.label,
      value: p.value,
      fraction,
      startAngle,
      endAngle,
      largeArc,
      path,
      available,
    };
  });
  return { size, cx, cy, radius, total, slices };
}
const chartTokens = [
  "--surface",
  "--ink",
  "--muted",
  "--accent",
  "--line",
  "--positive",
  "--danger",
  "--radius",
  "--shadow",
  "--gap",
  "--border",
  "--subtle",
  "--focus-ring",
  "--tracking",
];

export const chartsSpecs = [
  spec({
    name: "Metric",
    description:
      "A labelled headline value with an optional signed percentage delta stated in words (higher, lower, unchanged) as well as numbers.",
    parts: ["root", "label", "value", "delta"],
    props: {
      label: "string; required label text above the value",
      value:
        "string or number; the headline value (React also accepts any node)",
      change:
        "number; optional percentage change, non-finite values hide the delta",
    },
    events: {},
    defaults: {},
    states: ["pos", "neg", "flat"],
    accessibility:
      "Label, value and delta are plain text in reading order; direction is spelled out in words, never color alone.",
    tokens: chartTokens,
    preferences: ["delta", "metricLayout"],
    assertions: ["render", "a11y", "visual", "cleanup"],
    example: { label: "Active users", value: "12,480", change: 4.2 },
  }),
  spec({
    name: "Table",
    description:
      "A captioned data table in a keyboard-focusable horizontally scrolling region. Content comes from React children or from data-only columns and rows in every target.",
    parts: ["root", "table", "caption"],
    props: {
      caption:
        "string; required visible table caption, also the scroll region accessible name",
      children:
        "React node content (thead/tbody); takes precedence over columns and rows when present",
      columns:
        "array of {key,label,numeric?}; column order, headings and numeric alignment for data rendering",
      rows: "array of objects mapping column key to string or number; missing cells render an em dash",
    },
    events: {},
    defaults: {},
    slots: ["children"],
    accessibility:
      "The caption is referenced by the scroll region (tabindex 0, role region); numeric columns align right with tabular numerals and the region scrolls horizontally at narrow widths.",
    tokens: chartTokens,
    preferences: ["tableStyle"],
    assertions: ["render", "a11y", "visual", "cleanup"],
    example: {
      caption: "Visits in June",
      columns: [
        { key: "date", label: "Date" },
        { key: "visits", label: "Visits", numeric: true },
      ],
      rows: [
        { date: "Jun 1", visits: 230 },
        { date: "Jun 2", visits: 360 },
        { date: "Jun 3", visits: 290 },
      ],
    },
  }),
  spec({
    name: "AreaChart",
    description:
      "A single-series area chart with a slider-style plot: pointer and keyboard inspection of points, round-number value ticks, a screen-reader data table and a no-data fallback.",
    parts: ["root", "plot", "svg", "hint", "table"],
    props: {
      label:
        "string; required accessible name of the chart and data table caption prefix",
      data: "array of {label,value}; non-finite values are gaps that split the line and show an em dash in the table",
      formatValue:
        "optional function formatting values and ticks in JS renderers; never part of the JSON example",
    },
    events: {},
    defaults: {},
    states: ["empty", "ready"],
    accessibility:
      "The plot is a horizontal slider named by label, announcing the active point as label colon formatted value; arrow, Page, Home and End keys move between finite points; a visually hidden table lists every point.",
    tokens: chartTokens,
    preferences: ["chartKind", "chartGrid"],
    assertions: ["render", "a11y", "visual", "cleanup", "keyboard"],
    example: {
      label: "Daily visits in June",
      data: [
        { label: "Jun 1", value: 230 },
        { label: "Jun 2", value: 360 },
        { label: "Jun 3", value: 290 },
        { label: "Jun 4", value: 475 },
        { label: "Jun 5", value: 415 },
        { label: "Jun 6", value: 590 },
        { label: "Jun 7", value: 540 },
        { label: "Jun 8", value: 640 },
      ],
    },
  }),
];
