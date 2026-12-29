import { spec } from "../contract";

/**
 * Shared ranked-bar / segmented-bar kernel (FAB-586). Framework-neutral:
 * React, vanilla and static HTML consume the same normalization, shares,
 * ordering and accessible text.
 *
 * Ordering is explicit: BarSort "input" keeps the caller's order,
 * "descending"/"ascending" order by value with a stable tie-break on the
 * original position. Invalid entries (missing, non-finite or negative
 * values) stay visible as unavailable, always sort last, and are excluded
 * from every total. Shares are derived from unrounded nonnegative values;
 * rounding only happens in displayed percentage/width strings, while the
 * raw value and share stay available on the rendered elements
 * (`data-value` / `data-share`).
 */

/** One keyed bar datum. `key` defaults to the label and is de-duplicated. */
export interface BarDatum {
  key?: string;
  label: string;
  value: number;
  unit?: string;
}

/** Alias matching the traffic-sources rows this widget was extracted from. */
export type BarItem = BarDatum;

/** Display ordering. Defaults differ per component (see the specs). */
export type BarSort = "input" | "descending" | "ascending";

/** One datum after validation, share/rank derivation and text formatting. */
export interface NormalizedBarDatum {
  key: string;
  label: string;
  /** Original value when valid, otherwise 0. Never rounded. */
  value: number;
  /** Raw input value, preserved verbatim (may be NaN/negative). */
  rawValue: number;
  /** Finite and >= 0. Invalid entries render as unavailable text. */
  valid: boolean;
  /** Share of the valid total, 0..1, from unrounded values. */
  share: number;
  sharePercent: number;
  /** Width for a ranked bar: value relative to the maximum, as a percent. */
  barPercent: number;
  /** Competition rank by value (ties share a rank); null when invalid. */
  rank: number | null;
  index: number;
  sourceIndex: number;
  /** Palette slot (0..5) following input order, stable across sorting. */
  colorIndex: number;
  unit: string;
  /** Formatted raw value with unit ("1,240 visits"), or an em dash. */
  valueText: string;
  /** Formatted share ("62%" / "33.3%"), or an em dash when invalid. */
  shareText: string;
  /** Display width string for the fill/segment ("62.5%"). */
  width: string;
  /** Screen-reader text carrying label, raw value+unit, share and rank. */
  accessibleText: string;
}

export type BarState = "ready" | "empty" | "zero";

export interface NormalizedBars {
  items: NormalizedBarDatum[];
  /** Sum of valid unrounded values. */
  total: number;
  /** Maximum valid unrounded value (0 when none). */
  max: number;
  state: BarState;
}

export interface BarActiveDetail {
  key: string;
  label: string;
  /** Raw value, or null for an unavailable entry. */
  value: number | null;
  share: number;
  index: number;
  rank: number | null;
}

const valueFmt = new Intl.NumberFormat(undefined, {
  maximumFractionDigits: 2,
});
const shareFmt = new Intl.NumberFormat(undefined, {
  style: "percent",
  maximumFractionDigits: 1,
});

/** Default value formatter (max 2 fraction digits), unrounded input. */
export function formatBarValue(v: number): string {
  return valueFmt.format(v);
}

/** Share text ("62%", "33.3%"); the raw share stays in `data-share`. */
export function formatBarShare(share: number): string {
  if (!Number.isFinite(share) || share === 0) return "0%";
  return shareFmt.format(share);
}

/** Percent width string trimmed to 4 decimals ("62.5%", "33.3333%"). */
export function formatBarWidth(percent: number): string {
  if (!Number.isFinite(percent) || percent === 0) return "0%";
  const rounded = Math.round(percent * 10000) / 10000;
  return `${rounded}%`;
}

export interface NormalizeBarOptions {
  unit?: string;
  sort?: BarSort;
  /** JS-only value formatter; receives the unrounded value. */
  formatValue?: (value: number, datum: BarDatum) => string;
  /** Which percent drives `width`: ranked-bar max or segment share. */
  widthMode?: "bar" | "segment";
}

interface Draft {
  datum: BarDatum;
  sourceIndex: number;
  key: string;
  label: string;
  rawValue: number;
  valid: boolean;
  unit: string;
}

/**
 * Validate, order and annotate bar data. Returned items are in display
 * order; invalid entries stay visible (last in sorted orders, excluded
 * from totals) and non-object rows are skipped.
 */
export function normalizeBars(
  data: readonly BarDatum[] | null | undefined,
  opts?: NormalizeBarOptions,
): NormalizedBars {
  const sort: BarSort =
    opts?.sort === "ascending" || opts?.sort === "input"
      ? opts.sort
      : "descending";
  const widthMode = opts?.widthMode ?? "bar";
  const drafts: Draft[] = [];
  const seen: Record<string, number> = {};
  if (Array.isArray(data)) {
    data.forEach((entry, sourceIndex) => {
      if (!entry || typeof entry !== "object") return;
      const datum = entry as BarDatum;
      const labelText = String(datum.label ?? "").trim();
      const label = labelText || "Item " + (sourceIndex + 1);
      const keyText = String(datum.key ?? "").trim();
      const base = keyText || label;
      let key = base;
      if (seen[key] !== undefined) {
        seen[base] = (seen[base] ?? 1) + 1;
        key = base + "-" + seen[base];
      } else {
        seen[base] = 1;
      }
      const rawValue = typeof datum.value === "number" ? datum.value : NaN;
      const unitText = String(datum.unit ?? "").trim();
      drafts.push({
        datum,
        sourceIndex,
        key,
        label,
        rawValue,
        valid: Number.isFinite(rawValue) && rawValue >= 0,
        unit: unitText || String(opts?.unit ?? "").trim(),
      });
    });
  }
  let total = 0;
  let max = 0;
  for (const d of drafts) {
    if (!d.valid) continue;
    total += d.rawValue;
    if (d.rawValue > max) max = d.rawValue;
  }
  const ordered = [...drafts];
  if (sort === "descending") {
    ordered.sort((a, b) => {
      if (a.valid !== b.valid) return a.valid ? -1 : 1;
      if (a.valid && b.valid && a.rawValue !== b.rawValue)
        return b.rawValue - a.rawValue;
      return a.sourceIndex - b.sourceIndex;
    });
  } else if (sort === "ascending") {
    ordered.sort((a, b) => {
      if (a.valid !== b.valid) return a.valid ? -1 : 1;
      if (a.valid && b.valid && a.rawValue !== b.rawValue)
        return a.rawValue - b.rawValue;
      return a.sourceIndex - b.sourceIndex;
    });
  }
  const items = ordered.map((d, index) => {
    const value = d.valid ? d.rawValue : 0;
    const share = d.valid && total > 0 ? d.rawValue / total : 0;
    const barPercent = d.valid && max > 0 ? (d.rawValue / max) * 100 : 0;
    const sharePercent = share * 100;
    let valueText = "—";
    if (d.valid) {
      const formatted = opts?.formatValue
        ? opts.formatValue(d.rawValue, d.datum)
        : formatBarValue(d.rawValue);
      valueText =
        d.unit && !formatted.includes(d.unit)
          ? formatted + " " + d.unit
          : formatted;
    }
    const rank = d.valid
      ? 1 + drafts.filter((o) => o.valid && o.rawValue > d.rawValue).length
      : null;
    const shareText = d.valid ? formatBarShare(share) : "—";
    return {
      key: d.key,
      label: d.label,
      value,
      rawValue: d.rawValue,
      valid: d.valid,
      share,
      sharePercent,
      barPercent,
      rank,
      index,
      sourceIndex: d.sourceIndex,
      colorIndex: d.sourceIndex % 6,
      unit: d.unit,
      valueText,
      shareText,
      width: formatBarWidth(
        widthMode === "segment" ? sharePercent : barPercent,
      ),
      accessibleText: d.valid
        ? (rank !== null ? String(rank) + " " : "") +
          d.label +
          ", " +
          valueText +
          ", " +
          shareText +
          " of total" +
          (rank !== null ? ", rank " + rank : "")
        : d.label + ", unavailable",
    };
  });
  const state: BarState =
    items.length === 0 ? "empty" : total > 0 ? "ready" : "zero";
  return { items, total, max, state };
}

/** Event payload emitted when a row/segment becomes active. */
export function barActiveDetail(item: NormalizedBarDatum): BarActiveDetail {
  return {
    key: item.key,
    label: item.label,
    value: item.valid ? item.rawValue : null,
    share: item.share,
    index: item.index,
    rank: item.rank,
  };
}

/** Visible/accessible title: the caller's label, else a fixed fallback. */
export function resolveBarTitle(label: unknown, fallback: string): string {
  const text = String(label ?? "").trim();
  return text || fallback;
}

/**
 * Next focus index for a navigation key, wrapping at both ends; Home/End
 * jump to the ends. Horizontal arrows follow reading direction (`rtl`
 * flips Left/Right). Returns null for unhandled keys or an empty list.
 */
export function nextBarIndex(
  current: number,
  count: number,
  key: string,
  rtl?: boolean,
): number | null {
  if (count === 0) return null;
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  let step = 0;
  if (key === "ArrowDown") step = 1;
  else if (key === "ArrowUp") step = -1;
  else if (key === "ArrowRight") step = rtl ? -1 : 1;
  else if (key === "ArrowLeft") step = rtl ? 1 : -1;
  else return null;
  const bounded = Math.max(0, Math.min(count - 1, current));
  const start = current >= 0 ? bounded : step > 0 ? -1 : 0;
  return (start + step + count) % count;
}

const barTokens = [
  "--surface",
  "--ink",
  "--muted",
  "--accent",
  "--line",
  "--radius",
  "--gap",
  "--border",
  "--shadow",
  "--focus-ring",
  "--subtle",
  "--q-bar-1",
  "--q-bar-2",
  "--q-bar-3",
  "--q-bar-4",
  "--q-bar-5",
  "--q-bar-6",
];

const barExampleData = [
  { key: "organic", label: "Organic search", value: 1240 },
  { key: "direct", label: "Direct", value: 640 },
  { key: "referral", label: "Referral", value: 380 },
  { key: "social", label: "Social", value: 210 },
];

export const barsSpecs = [
  spec({
    name: "BarList",
    description:
      "A reusable ranked bar treatment (extracted from the traffic-sources bars): each row shows rank, label, a bar relative to the maximum, the formatted raw value with its unit, and its share of the total. Ordering defaults to descending by value and can follow input or ascending order instead; equal values keep input order and share a competition rank. Shares come from unrounded nonnegative values, invalid entries render as unavailable and sort last, and text is never placed inside the bar so rounded labels cannot overflow or hide raw values.",
    parts: [
      "root",
      "title",
      "list",
      "row",
      "rank",
      "label",
      "track",
      "fill",
      "value",
      "share",
      "empty",
    ],
    props: {
      label: "string; visible title and accessible name source for the list",
      data: "array of {key?,label,value,unit?}; key defaults to label and duplicates are suffixed, per-item unit overrides the shared unit",
      unit: "string; accessible unit appended to every value unless an item sets its own",
      sort: "input, descending (default) or ascending; ties keep input order and invalid entries sort last",
      showValue:
        "boolean; show the formatted raw value with unit (default true)",
      showShare:
        "boolean; show the percentage share of the valid total (default true)",
      formatValue:
        "optional function formatting the unrounded numeric value in JS renderers; never part of the JSON example",
      activeKey: "string or null; controlled active row key",
      defaultActiveKey:
        "string or null; initial active row key for uncontrolled use",
      emptyText: "string; text shown when data is empty (default 'No data')",
    },
    events: {
      activeChange:
        "payload {key,label,value,share,index,rank} when a row is activated by keyboard navigation, hover or click; focus alone moves the active highlight without emitting, value is null and share 0 for unavailable entries, no event on external updates",
    },
    defaults: {
      sort: "descending",
      showValue: true,
      showShare: true,
      unit: "",
      emptyText: "No data",
    },
    states: ["ready", "empty", "zero"],
    methods: ["focus", "update", "destroy", "on"],
    accessibility:
      "The label names the list (aria-labelledby) and each row is a native button whose accessible name is the label, formatted raw value with unit, share of total and rank; arrow keys move between rows, Home and End jump to the ends, and the same values are visible text so the bars are never the only encoding.",
    tokens: barTokens,
    preferences: ["chartKind"],
    assertions: ["render", "a11y", "visual", "cleanup", "keyboard"],
    example: { label: "Traffic sources", unit: "visits", data: barExampleData },
  }),
  spec({
    name: "BarSegment",
    description:
      "A single segmented bar with a keyed legend: segments are sized by each datum's share of the valid total (from unrounded nonnegative values) and the legend repeats label, formatted raw value with unit and share for every segment, including unavailable entries. Ordering follows input by default so segment colour stays tied to the datum key; descending or ascending can be requested explicitly. Zero totals render zero-width segments with 0% shares, invalid entries render unavailable in the legend, and no text sits inside a segment so a dominant segment cannot overflow its label.",
    parts: [
      "root",
      "title",
      "track",
      "segment",
      "legend",
      "legend-item",
      "swatch",
      "label",
      "value",
      "share",
      "empty",
    ],
    props: {
      label: "string; visible title and accessible name source for the bar",
      data: "array of {key?,label,value,unit?}; key defaults to label and duplicates are suffixed, per-item unit overrides the shared unit",
      unit: "string; accessible unit appended to every value unless an item sets its own",
      sort: "input (default), descending or ascending; ties keep input order and invalid entries sort last",
      showValue:
        "boolean; show the formatted raw value with unit in the legend (default true)",
      showShare:
        "boolean; show the percentage share of the valid total in the legend (default true)",
      showLegend:
        "boolean; show the keyed legend under the track (default true)",
      formatValue:
        "optional function formatting the unrounded numeric value in JS renderers; never part of the JSON example",
      activeKey: "string or null; controlled active segment key",
      defaultActiveKey:
        "string or null; initial active segment key for uncontrolled use",
      emptyText: "string; text shown when data is empty (default 'No data')",
    },
    events: {
      activeChange:
        "payload {key,label,value,share,index,rank} when a segment or legend item is activated by keyboard navigation, hover or click; focus alone moves the active highlight without emitting, value is null and share 0 for unavailable entries, no event on external updates",
    },
    defaults: {
      sort: "input",
      showValue: true,
      showShare: true,
      showLegend: true,
      unit: "",
      emptyText: "No data",
    },
    states: ["ready", "empty", "zero"],
    methods: ["focus", "update", "destroy", "on"],
    accessibility:
      "The label names the bar (aria-labelledby) and each segment is a native button whose accessible name is the label, formatted raw value with unit and share of total; the legend repeats the same text for every key, arrow keys move between segments (flipped in RTL), Home and End jump to the ends, and colour is never the only encoding.",
    tokens: barTokens,
    preferences: ["chartKind"],
    assertions: ["render", "a11y", "visual", "cleanup", "keyboard"],
    example: { label: "Traffic sources", unit: "visits", data: barExampleData },
  }),
];
