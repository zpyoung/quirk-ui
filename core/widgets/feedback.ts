import { spec } from "../contract";

/* Skeleton */

export type SkeletonShape = "block" | "text" | "circle";
export const SKELETON_SHAPES: readonly SkeletonShape[] = [
  "block",
  "text",
  "circle",
];

export interface SkeletonOptions {
  shape?: SkeletonShape | string;
  count?: number;
  width?: string | number;
  height?: string | number;
  busy?: boolean;
  label?: string;
}

export interface NormalizedSkeleton {
  shape: SkeletonShape;
  count: number;
  width?: string;
  height?: string;
  busy: boolean;
  label: string;
}

export function resolveSkeletonShape(
  shape: string | null | undefined,
): SkeletonShape {
  return (SKELETON_SHAPES as readonly string[]).includes(shape as string)
    ? (shape as SkeletonShape)
    : "text";
}

export function skeletonDimension(
  value: string | number | null | undefined,
): string | undefined {
  if (typeof value === "number")
    return Number.isFinite(value) ? `${value}px` : undefined;
  if (typeof value === "string" && value.trim() !== "") return value;
  return undefined;
}

export function normalizeSkeletonCount(
  count: number | null | undefined,
  shape: SkeletonShape = "text",
): number {
  if (typeof count !== "number" || !Number.isFinite(count))
    return shape === "text" ? 3 : 1;
  return Math.min(24, Math.max(0, Math.floor(count)));
}

export function normalizeSkeleton(
  options: SkeletonOptions | null | undefined,
): NormalizedSkeleton {
  const opts = options ?? {};
  const shape = resolveSkeletonShape(opts.shape);
  let width = skeletonDimension(opts.width);
  let height = skeletonDimension(opts.height);
  if (shape === "circle") {
    if (width !== undefined && height === undefined) height = width;
    if (height !== undefined && width === undefined) width = height;
  }
  const label =
    typeof opts.label === "string" && opts.label.trim() !== ""
      ? opts.label
      : "Loading";
  return {
    shape,
    count: normalizeSkeletonCount(opts.count, shape),
    width,
    height,
    busy: opts.busy !== false,
    label,
  };
}

/* Progress */

export interface NormalizedProgress {
  determinate: boolean;
  value?: number;
  max: number;
  percent: number | null;
}

export function normalizeProgress(
  value: number | null | undefined,
  max?: number | null,
): NormalizedProgress {
  const resolvedMax =
    typeof max === "number" && Number.isFinite(max) && max > 0 ? max : 100;
  if (typeof value !== "number" || !Number.isFinite(value))
    return { determinate: false, max: resolvedMax, percent: null };
  const clamped = Math.min(resolvedMax, Math.max(0, value));
  return {
    determinate: true,
    value: clamped,
    max: resolvedMax,
    percent: (clamped / resolvedMax) * 100,
  };
}

export function progressDisplayText(state: NormalizedProgress): string {
  return state.determinate && state.percent !== null
    ? `${Math.round(state.percent)}%`
    : "—";
}
export const formatProgressValue = progressDisplayText;

const toneProp =
  "'info' | 'success' | 'warning' | 'danger' | 'neutral'; maps to the q-<tone> class setting --tone";
const commonProps = {
  className: "string; extra classes appended to the root class list",
  id: "string; id applied to the root element",
  style: "string | record; inline styles on the root element",
} as const;

export const feedbackSpecs = [
  spec({
    name: "Skeleton",
    description:
      "Loading placeholder region. While busy it renders count aria-hidden placeholders (block, text line or circle) with token radii and pulse that honours reduced motion; when busy clears the real children replace them in the same root, so a loaded list or card keeps its layout.",
    parts: ["root", "placeholder"],
    props: {
      shape:
        "'block' | 'text' | 'circle' (default 'text'); placeholder shape and radius",
      count:
        "number (default 3 for text, 1 otherwise); placeholder count, floored and clamped to 0..24",
      width:
        "string | number; placeholder width (numbers become px). A circle given only width mirrors it to height",
      height:
        "string | number; placeholder height (numbers become px). A circle given only height mirrors it to width",
      busy: "boolean (default true); true renders placeholders with aria-busy, false renders children and clears the busy state",
      label:
        "string (default 'Loading'); accessible name announced while busy via role=status",
      children:
        "string | Node (ReactNode in React); real content shown once busy is false",
      ...commonProps,
      "aria-label":
        "string; accessible-name override for the busy region, wins over label",
    },
    defaults: { shape: "text", busy: true },
    slots: ["children"],
    states: ["loading", "ready"],
    events: {},
    accessibility:
      "While busy the root is role=status with aria-busy=true and the label (or aria-label) as its name; every placeholder is aria-hidden with no interactive descendants, so assistive tech hears only the loading announcement. Clearing busy removes the role, sets aria-busy=false and exposes the real children.",
    tokens: ["--radius", "--surface", "--ink", "--gap"],
    preferences: ["radius", "density", "motion"],
    example: { shape: "text", count: 3, busy: true, label: "Loading results" },
  }),
  spec({
    name: "Progress",
    description:
      "Native progress control extracted from the style test: a themed track with a visible label and optional percentage. Values clamp to 0..max, zero is a known value, unknown values are indeterminate, and a non-positive or non-finite max falls back to 100.",
    parts: ["root", "header", "label", "track", "value"],
    props: {
      label:
        "string; visible header label and the accessible name of the progress track",
      value:
        "number | null; current value clamped to 0..max (default unknown). Undefined, null or non-finite means indeterminate; 0 is determinate",
      max: "number (default 100); maximum value. Non-finite or non-positive maxima are rejected in favour of 100",
      showValue:
        "boolean (default false); shows the rounded percentage text in the header",
      ...commonProps,
      "aria-label":
        "string; accessible-name override for the track, wins over label",
    },
    defaults: { max: 100, showValue: false },
    states: ["progress", "complete", "indeterminate"],
    events: {},
    accessibility:
      "The track is a native progress element (implicit progressbar role) named by label or aria-label. Determinate values expose value/max/aria-valuenow/aria-valuetext (rounded percent); indeterminate omits valuenow. The visible label text is always rendered, never colour alone.",
    tokens: ["--accent", "--surface", "--ink", "--muted", "--radius", "--gap"],
    preferences: ["radius", "motion"],
    example: { label: "Completed topics", value: 2, max: 5, showValue: true },
  }),
  spec({
    name: "EmptyState",
    description:
      "Neutral empty-results region with decorative icon, heading title, detail text and an optional native action button (retry, reset or clear filters). Plain by default; the host opts into a polite live region with announce after a user action.",
    parts: ["root", "icon", "title", "detail", "action"],
    props: {
      title: "string; heading text (h1/h2/h3 by headingLevel, default h2)",
      headingLevel:
        "1 | 2 | 3 (default 2); heading element level for the title",
      detail:
        "string | Node (ReactNode in React); supporting text or content under the title",
      icon: "string | Node (ReactNode in React); decorative glyph or icon rendered aria-hidden above the title",
      actionLabel:
        "string; label of the native button action (button rendered only when supplied)",
      actionDisabled: "boolean (default false); disables the action button",
      announce:
        "boolean (default false); when true the root is a polite live region (role=status) so host-driven changes are announced",
      onAction:
        "function (React/vanilla options only, never JSON); called with the native MouseEvent when the action activates",
      children:
        "string | Node (ReactNode in React); extra content between the detail and the action",
      ...commonProps,
    },
    defaults: { headingLevel: 2, announce: false, actionDisabled: false },
    slots: ["children", "icon", "detail", "action"],
    states: ["empty"],
    events: {
      action:
        "Detail is the native MouseEvent. React calls onAction; vanilla calls onAction and emits q:action once per activation. External updates emit nothing.",
    },
    methods: ["focus"],
    accessibility:
      "Title is a real heading so it joins the page outline in order; the icon is aria-hidden decorative. The action is a native button reachable by Tab and activatable with Enter/Space; focus() lands on it. Without announce nothing is announced; with announce the root is role=status.",
    tokens: ["--ink", "--muted", "--gap", "--radius"],
    preferences: ["density"],
    example: {
      title: "No results found",
      detail: "Try a different search or clear the filters.",
      icon: "◎",
      actionLabel: "Clear filters",
    },
  }),
  spec({
    name: "Status",
    description:
      "Compact tone status pill: a decorative marker plus the textual state label, sharing the Badge/Alert tone palette. pending shows a spinning marker (static under reduced motion) with aria-busy; live opts into a polite live region. Meaning is always in the text, never colour alone.",
    parts: ["root", "marker", "label"],
    props: {
      label:
        "string; visible status text and the accessible content (e.g. Ready, Held, Failed, Pending)",
      tone: toneProp + " (default 'neutral')",
      pending:
        "boolean (default false); pending state: spinning marker, aria-busy=true, data-state=pending",
      live: "boolean (default false); when true the root is a polite live region (role=status, aria-atomic) announcing label changes exactly once",
      ...commonProps,
    },
    defaults: { tone: "neutral", pending: false, live: false },
    states: ["ready", "pending"],
    events: {},
    accessibility:
      "The label text is the status signal and survives forced colours; the marker is aria-hidden. Pending never replaces the text and adds aria-busy. With live, changing the label text in the existing live region announces the new value once.",
    tokens: [
      "--tone",
      "--accent",
      "--positive",
      "--danger",
      "--muted",
      "--surface",
      "--ink",
    ],
    preferences: ["tone", "motion"],
    example: { label: "Ready", tone: "success" },
  }),
];
