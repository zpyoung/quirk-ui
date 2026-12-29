import { spec } from "../contract";
import {
  activeIndexForKey,
  chartDomain,
  formatChartTick,
  formatChartValue,
  type ChartDomain,
} from "./charts";

/**
 * Framework-neutral scatter-chart kernel (FAB-588). No framework or DOM
 * code: React, vanilla and static HTML renderers consume the same pure
 * layout. Each point carries a stable `id`, numeric `x`/`y`, an optional
 * `group` (legend + non-color shape encoding) and an optional display
 * `label` that falls back to the id. The x and y domains are fitted
 * independently with round ticks; a flat axis expands via the shared
 * `niceTicks` logic in `chartDomain`. A point with a non-finite coordinate
 * (either axis) is missing: it is not plotted, keyboard inspection skips
 * it, and the data table shows an em dash for the missing coordinate.
 * Coincident finite points (identical x and y) are fanned deterministically
 * around their shared position — the first stays centered, the rest sit on
 * a ring in data order — so every valid point has its own visible marker
 * and its own keyboard step in data order.
 */

/** One scatter point. `id` should be unique within a dataset. */
export interface ScatterPoint {
  id: string;
  x: number;
  y: number;
  group?: string;
  label?: string;
}

/** Text options shared by point text and table rows. */
export interface ScatterTextOptions {
  formatValue?: (value: number) => string;
  xLabel?: string;
  yLabel?: string;
}

/** Non-color marker shapes, cycled by group index. */
export type ScatterMarkerShape = "circle" | "square" | "triangle" | "diamond";

const SHAPES: readonly ScatterMarkerShape[] = [
  "circle",
  "square",
  "triangle",
  "diamond",
];

/** Marker shape for a group index (cycles every four groups). */
export function scatterMarkerShape(groupIndex: number): ScatterMarkerShape {
  const n = SHAPES.length;
  return SHAPES[((groupIndex % n) + n) % n];
}

function finiteCoord(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

/** True when both coordinates are finite numbers (a plottable point). */
export function scatterPointFinite(point: ScatterPoint): boolean {
  return finiteCoord(point?.x) && finiteCoord(point?.y);
}

/** Display label: explicit `label` when non-empty, otherwise the stable id. */
export function scatterDisplayLabel(point: ScatterPoint): string {
  if (point?.label != null && String(point.label).trim() !== "")
    return String(point.label);
  return point?.id != null && String(point.id) !== ""
    ? String(point.id)
    : "Point";
}

/** Group text when present and non-empty, otherwise undefined. */
export function scatterGroup(point: ScatterPoint): string | undefined {
  if (point?.group == null) return undefined;
  const group = String(point.group);
  return group.trim() !== "" ? group : undefined;
}

/**
 * One-line point text used for `aria-valuetext` and tooltips, e.g.
 * `"Ana (Morning): Hours 2, Score 62"`. Missing coordinates read "—".
 */
export function scatterPointText(
  point: ScatterPoint,
  opts?: ScatterTextOptions,
): string {
  const fmt = opts?.formatValue ?? formatChartValue;
  const xText = finiteCoord(point?.x) ? fmt(point.x) : "—";
  const yText = finiteCoord(point?.y) ? fmt(point.y) : "—";
  const group = scatterGroup(point);
  const who = group
    ? scatterDisplayLabel(point) + " (" + group + ")"
    : scatterDisplayLabel(point);
  return (
    who +
    ": " +
    (opts?.xLabel ?? "X") +
    " " +
    xText +
    ", " +
    (opts?.yLabel ?? "Y") +
    " " +
    yText
  );
}

/** Payload emitted when keyboard or pointer inspection changes the active point. */
export interface ScatterActiveDetail {
  id: string;
  label: string;
  x: number;
  y: number;
  group?: string;
}

/** Event detail for a finite point; `group` is omitted when ungrouped. */
export function scatterActiveDetail(point: ScatterPoint): ScatterActiveDetail {
  const detail: ScatterActiveDetail = {
    id: String(point.id ?? ""),
    label: scatterDisplayLabel(point),
    x: point.x,
    y: point.y,
  };
  const group = scatterGroup(point);
  if (group !== undefined) detail.group = group;
  return detail;
}

/** One accessible-table row; missing coordinates and groups read "—". */
export interface ScatterTableRow {
  id: string;
  label: string;
  group: string;
  xText: string;
  yText: string;
  finite: boolean;
}

/** Table rows for every point, in data order (visible and tabular values agree). */
export function scatterTableRows(
  data: readonly ScatterPoint[],
  opts?: ScatterTextOptions,
): ScatterTableRow[] {
  const fmt = opts?.formatValue ?? formatChartValue;
  return (data ?? []).map((point) => ({
    id: String(point?.id ?? ""),
    label: scatterDisplayLabel(point),
    group: scatterGroup(point) ?? "—",
    xText: finiteCoord(point?.x) ? fmt(point.x) : "—",
    yText: finiteCoord(point?.y) ? fmt(point.y) : "—",
    finite: scatterPointFinite(point),
  }));
}

export interface ScatterXTick {
  value: number;
  label: string;
  x: number;
}
export interface ScatterYTick {
  value: number;
  label: string;
  y: number;
}
export interface ScatterGroupEntry {
  /** Group key; "" is the ungrouped entry. */
  key: string;
  /** Legend label; "Ungrouped" for the empty key. */
  label: string;
  index: number;
  shape: ScatterMarkerShape;
}
export interface ScatterLayoutPoint {
  index: number;
  id: string;
  label: string;
  group?: string;
  groupIndex: number;
  shape: ScatterMarkerShape;
  valueX: number;
  valueY: number;
  /** Plotted pixel position (center fanned by the coincident offset). */
  x: number;
  y: number;
  centerX: number;
  centerY: number;
  finite: boolean;
  coincidentIndex: number;
  coincidentCount: number;
}
export interface ScatterLayout {
  width: number;
  height: number;
  margins: { l: number; r: number; t: number; b: number };
  plotWidth: number;
  plotHeight: number;
  bottom: number;
  xDomain: ChartDomain;
  yDomain: ChartDomain;
  xTicks: ScatterXTick[];
  yTicks: ScatterYTick[];
  groups: ScatterGroupEntry[];
  points: ScatterLayoutPoint[];
}

export interface ScatterLayoutOptions {
  height?: number;
  formatValue?: (value: number) => string;
  formatTick?: (value: number) => string;
}

function tickLabel(
  value: number,
  step: number,
  opts?: ScatterLayoutOptions,
): string {
  if (opts?.formatTick) return opts.formatTick(value);
  if (opts?.formatValue) return opts.formatValue(value);
  return formatChartTick(value, step);
}

/**
 * Scatter geometry at a given pixel width. Domains are fitted
 * independently over finite (plottable) pairs only, so a missing pair's
 * remaining coordinate does not stretch an axis; coincident finite
 * points are fanned on a deterministic ring (radius grows with the
 * coincident count). Null when no point has both coordinates finite.
 */
export function buildScatterLayout(
  data: readonly ScatterPoint[],
  width: number,
  opts?: ScatterLayoutOptions,
): ScatterLayout | null {
  const points = data ?? [];
  const finitePoints = points.filter((p) => scatterPointFinite(p));
  const xDomain = chartDomain(finitePoints.map((p) => p.x));
  const yDomain = chartDomain(finitePoints.map((p) => p.y));
  if (!xDomain || !yDomain) return null;
  if (!points.some((p) => scatterPointFinite(p))) return null;
  const height = opts?.height ?? 220;
  const yLabels = yDomain.ticks.map((v) => tickLabel(v, yDomain.step, opts));
  const maxLabel = yLabels.reduce((a, s) => Math.max(a, s.length), 0);
  const margins = {
    l: Math.min(76, Math.max(34, maxLabel * 6.2 + 12)),
    r: 14,
    t: 12,
    b: 42,
  };
  const pw = Math.max(40, width - margins.l - margins.r);
  const ph = Math.max(40, height - margins.t - margins.b);
  const bottom = margins.t + ph;
  const centerXFor = (v: number) =>
    margins.l + ((v - xDomain.lo) / (xDomain.hi - xDomain.lo)) * pw;
  const centerYFor = (v: number) =>
    margins.t + ((yDomain.hi - v) / (yDomain.hi - yDomain.lo)) * ph;

  // Groups from finite points in first-appearance order.
  const groups: ScatterGroupEntry[] = [];
  const groupIndexByKey = new Map<string, number>();
  for (const point of points) {
    if (!scatterPointFinite(point)) continue;
    const key = scatterGroup(point) ?? "";
    if (groupIndexByKey.has(key)) continue;
    const index = groups.length;
    groupIndexByKey.set(key, index);
    groups.push({
      key,
      label: key === "" ? "Ungrouped" : key,
      index,
      shape: scatterMarkerShape(index),
    });
  }

  // Coincident counts over finite pairs, keyed by exact coordinates.
  const coincidentCounts = new Map<string, number>();
  for (const point of points) {
    if (!scatterPointFinite(point)) continue;
    const key = String(point.x) + "|" + String(point.y);
    coincidentCounts.set(key, (coincidentCounts.get(key) ?? 0) + 1);
  }
  const coincidentSeen = new Map<string, number>();

  const layoutPoints: ScatterLayoutPoint[] = points.map((point, index) => {
    const finite = scatterPointFinite(point);
    const group = scatterGroup(point);
    const groupKey = group ?? "";
    const knownGroup = groupIndexByKey.get(groupKey);
    const groupIndex = finite
      ? (knownGroup ?? 0)
      : knownGroup === undefined
        ? -1
        : knownGroup;
    const shape =
      groupIndex >= 0 ? scatterMarkerShape(groupIndex) : scatterMarkerShape(0);
    let coincidentIndex = 0;
    let coincidentCount = 0;
    let centerX = margins.l;
    let centerY = bottom;
    let x = centerX;
    let y = centerY;
    if (finite) {
      const key = String(point.x) + "|" + String(point.y);
      coincidentCount = coincidentCounts.get(key) ?? 1;
      coincidentIndex = coincidentSeen.get(key) ?? 0;
      coincidentSeen.set(key, coincidentIndex + 1);
      centerX = centerXFor(point.x);
      centerY = centerYFor(point.y);
      x = centerX;
      y = centerY;
      if (coincidentCount > 1 && coincidentIndex > 0) {
        const radius = coincidentCount > 5 ? 12 : 8;
        const angle =
          ((coincidentIndex - 1) / (coincidentCount - 1)) * Math.PI * 2;
        x = centerX + Math.cos(angle) * radius;
        y = centerY + Math.sin(angle) * radius;
      }
    }
    const layoutPoint: ScatterLayoutPoint = {
      index,
      id: String(point?.id ?? ""),
      label: scatterDisplayLabel(point),
      groupIndex,
      shape,
      valueX: point?.x as number,
      valueY: point?.y as number,
      x,
      y,
      centerX,
      centerY,
      finite,
      coincidentIndex,
      coincidentCount,
    };
    if (group !== undefined) layoutPoint.group = group;
    return layoutPoint;
  });

  return {
    width,
    height,
    margins,
    plotWidth: pw,
    plotHeight: ph,
    bottom,
    xDomain,
    yDomain,
    xTicks: xDomain.ticks.map((value) => ({
      value,
      label: tickLabel(value, xDomain.step, opts),
      x: centerXFor(value),
    })),
    yTicks: yDomain.ticks.map((value, i) => ({
      value,
      label: yLabels[i],
      y: centerYFor(value),
    })),
    groups,
    points: layoutPoints,
  };
}

/**
 * Index of the finite layout point nearest a pixel position. Ties
 * (including coincident points before fanning is considered) keep the
 * current point when it is among the tied, otherwise the earliest index.
 * Returns -1 when no point is finite.
 */
export function nearestScatterIndex(
  points: readonly { x: number; y: number; finite: boolean }[],
  px: number,
  py: number,
  current = -1,
): number {
  let best = -1;
  let bestDist = Infinity;
  for (let i = 0; points.length > i; i++) {
    const point = points[i];
    if (!point.finite) continue;
    const dx = point.x - px;
    const dy = point.y - py;
    const dist = dx * dx + dy * dy;
    if (bestDist - 1e-9 > dist) {
      best = i;
      bestDist = dist;
    } else if (Math.abs(dist - bestDist) > 1e-9) {
      continue;
    } else if (i === current) {
      best = i;
      bestDist = dist;
    }
  }
  return best;
}

/**
 * Active index for a keyboard key over plottable points, or null when the
 * key is unhandled. Delegates stepping to the shared chart navigation:
 * arrows move one finite point in data order (coincident points included,
 * one step each), Page keys step a tenth of the data, Home/End jump to
 * the first/last finite point.
 */
export function scatterIndexForKey(
  data: readonly ScatterPoint[],
  current: number,
  key: string,
): number | null {
  const values = (data ?? []).map((point) =>
    scatterPointFinite(point) ? 1 : NaN,
  );
  return activeIndexForKey(values, current, key);
}

const scatterTokens = [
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

export const scatterSpecs = [
  spec({
    name: "ScatterChart",
    description:
      "A scatter chart of x/y point pairs with stable ids, optional groups and display labels, independently fitted numeric axes, deterministic keyboard inspection (coincident points fan out around their shared coordinates and are reached one step at a time in data order), shape-coded group markers with a legend, and a screen-reader data table whose values agree with the plot. Points with a non-finite coordinate are not plotted and show an em dash in the table.",
    parts: ["root", "plot", "svg", "legend", "hint", "table"],
    props: {
      label:
        "string; required accessible name of the chart and data table caption prefix",
      data: "array of {id,x,y,group?,label?}; ids should be unique, label falls back to id, a non-finite x or y marks that coordinate missing",
      xLabel: "string; horizontal axis and table column name (default X)",
      yLabel: "string; vertical axis and table column name (default Y)",
      formatValue:
        "optional function formatting values and ticks in JS renderers; never part of the JSON example",
    },
    events: {
      activeChange:
        "point inspected by keyboard or pointer: {id,label,x,y,group?} ({group} omitted when ungrouped), or null when inspection clears on blur or pointer leave; external updates never emit",
    },
    defaults: { xLabel: "X", yLabel: "Y" },
    states: ["ready", "empty"],
    methods: ["focus"],
    accessibility:
      "The plot is a horizontal slider named by label announcing the active point as label, group, X and Y values; ArrowLeft/Down and ArrowRight/Up step one finite point in data order (including each coincident point), Page keys step a tenth of the points, Home/End jump to the first/last finite point; groups are encoded by marker shape as well as color and named in a legend; a visually hidden table lists every point with em dashes for missing coordinates and groups.",
    tokens: scatterTokens,
    preferences: ["chartKind", "chartGrid"],
    assertions: ["render", "a11y", "visual", "cleanup", "keyboard"],
    example: {
      label: "Study hours and score",
      xLabel: "Hours",
      yLabel: "Score",
      data: [
        { id: "hal", x: 1, y: 49, group: "Morning", label: "Hal" },
        { id: "ana", x: 2, y: 62, group: "Morning", label: "Ana" },
        { id: "dee", x: 3, y: 58, group: "Evening", label: "Dee" },
        { id: "ben", x: 4, y: 71, group: "Morning", label: "Ben" },
        { id: "eli", x: 5, y: 77, group: "Evening", label: "Eli" },
        { id: "fay", x: 5, y: 77, group: "Evening", label: "Fay" },
        { id: "cy", x: 6, y: 84, group: "Morning", label: "Cy" },
        { id: "gus", x: 8, y: 91, group: "Evening", label: "Gus" },
      ],
    },
  }),
];
