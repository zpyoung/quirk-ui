import { spec } from "../contract";
import { resolveTone, type Tone } from "./base";

interface IdSet {
  has(value: string): boolean;
  add(value: string): void;
}
function dedupeId(base: string, seen: IdSet): string {
  let id = base;
  let n = 2;
  while (seen.has(id)) id = `${base}-${n++}`;
  seen.add(id);
  return id;
}

function toInt(value: unknown, fallback: number, min: number): number {
  const n = typeof value === "string" ? Number(value) : (value as number);
  if (typeof n !== "number" || !Number.isFinite(n)) return fallback;
  return Math.max(min, Math.floor(n));
}

/* ------------------------------- Breadcrumb ------------------------------ */

/** One JSON-safe breadcrumb entry. `id` must be stable and unique per trail. */
export interface BreadcrumbItem {
  id?: string;
  label: string;
  href?: string;
  current?: boolean;
  disabled?: boolean;
}

/** Breadcrumb entry after current resolution and stable-id assignment. */
export interface ResolvedBreadcrumbItem {
  id: string;
  index: number;
  label: string;
  href?: string;
  current: boolean;
  disabled: boolean;
}

/** One visible trail segment: a crumb, or the ellipsis hiding the middle. */
export type BreadcrumbSegment =
  | { kind: "item"; item: ResolvedBreadcrumbItem }
  | { kind: "ellipsis"; hidden: ResolvedBreadcrumbItem[] };

/**
 * Resolve items to stable ids and exactly one current entry: `currentId`
 * wins, then the first item flagged `current`, then the last item.
 */
export function normalizeBreadcrumbItems(
  items: readonly BreadcrumbItem[] | undefined,
  currentId?: string,
): ResolvedBreadcrumbItem[] {
  const list = Array.isArray(items) ? items : [];
  const seen: IdSet = new Set();
  const resolved: ResolvedBreadcrumbItem[] = list.map((item, index) => ({
    id: dedupeId(item && item.id ? String(item.id) : `crumb-${index}`, seen),
    index,
    label: item && item.label != null ? String(item.label) : "",
    href: item && item.href ? String(item.href) : undefined,
    current: false,
    disabled: Boolean(item && item.disabled),
  }));
  let currentIndex = -1;
  if (currentId != null)
    currentIndex = resolved.findIndex(
      (entry) => entry.id === String(currentId),
    );
  if (!(currentIndex >= 0))
    currentIndex = list.findIndex((item) => Boolean(item && item.current));
  if (!(currentIndex >= 0) && resolved.length > 0)
    currentIndex = resolved.length - 1;
  if (currentIndex >= 0) resolved[currentIndex].current = true;
  return resolved;
}
/**
 * Collapse a long trail to `maxItems` visible segments (first crumb, the
 * current crumb and the tail survive); hidden crumbs ride the ellipsis.
 * A missing or non-positive `maxItems` shows every crumb.
 */
export function collapseBreadcrumbItems(
  items: readonly ResolvedBreadcrumbItem[],
  maxItems?: number,
): BreadcrumbSegment[] {
  const list = Array.isArray(items) ? items : [];
  const max = toInt(maxItems, 0, 0);
  if (!(max >= 3) || !(list.length > max))
    return list.map((item) => ({ kind: "item" as const, item }));
  const keep: number[] = [0];
  for (let i = list.length - 1; i > 0 && !(keep.length >= max - 1); i -= 1)
    keep.push(i);
  const currentIndex = list.findIndex((item) => item.current);
  if (currentIndex > 0 && !keep.includes(currentIndex)) {
    const removable = keep
      .filter((i) => i !== 0 && i !== list.length - 1)
      .sort((a, b) => b - a)[0];
    if (removable !== undefined) {
      keep.splice(keep.indexOf(removable), 1, currentIndex);
    } else keep.push(currentIndex);
  }
  keep.sort((a, b) => a - b);
  const segments: BreadcrumbSegment[] = [];
  let previous = -1;
  for (const index of keep) {
    if (index > previous + 1) {
      segments.push({
        kind: "ellipsis",
        hidden: list.slice(previous + 1, index),
      });
    }
    segments.push({ kind: "item", item: list[index] });
    previous = index;
  }
  return segments;
}

/** Normalize then collapse a trail in one call. */
export function breadcrumbTrail(
  items: readonly BreadcrumbItem[] | undefined,
  options?: { currentId?: string; maxItems?: number },
): BreadcrumbSegment[] {
  return collapseBreadcrumbItems(
    normalizeBreadcrumbItems(items, options && options.currentId),
    options && options.maxItems,
  );
}
/* ------------------------------- Pagination ------------------------------ */

/** Shared pagination settings; page numbers are one-based everywhere. */
export interface PaginationStateInput {
  page?: number;
  defaultPage?: number;
  pageSize?: number;
  defaultPageSize?: number;
  totalItems?: number;
  totalPages?: number;
  siblingCount?: number;
  boundaryCount?: number;
}

/** Fully resolved pagination state with a clamped one-based page. */
export interface ResolvedPagination {
  page: number;
  pageSize: number;
  totalItems?: number;
  totalPages: number;
  siblingCount: number;
  boundaryCount: number;
}

/** Payload carried by the `pageChange` callback/event. */
export interface PaginationChangeDetail {
  page: number;
  pageSize: number;
  totalItems?: number;
  totalPages: number;
}

/** A page number, or the ellipsis marker between two gaps. */
export type PaginationToken = number | "ellipsis";

/** Clamp a one-based page into range; zero pages still report page 1. */
export function clampPaginationPage(page: number, totalPages: number): number {
  const total = toInt(totalPages, 0, 0);
  const wanted = toInt(page, 1, 1);
  return total === 0 ? 1 : Math.min(wanted, total);
}

/** Resolve totals and the clamped page without mutating the input. */
export function resolvePagination(
  input?: PaginationStateInput,
): ResolvedPagination {
  const source = input ?? {};
  const pageSize = toInt(source.pageSize ?? source.defaultPageSize, 10, 1);
  const totalItems =
    source.totalItems == null ? undefined : toInt(source.totalItems, 0, 0);
  const totalPages =
    source.totalPages != null
      ? toInt(source.totalPages, 0, 0)
      : totalItems != null
        ? Math.ceil(totalItems / pageSize)
        : 1;
  return {
    page: clampPaginationPage(
      source.page ?? source.defaultPage ?? 1,
      totalPages,
    ),
    pageSize,
    totalItems,
    totalPages,
    siblingCount: toInt(source.siblingCount, 1, 0),
    boundaryCount: toInt(source.boundaryCount, 1, 0),
  };
}
/**
 * Visible page tokens for a state: boundary pages, the window around the
 * current page, a filled single missing page, and ellipses beyond that.
 */
export function paginationRange(
  input: PaginationStateInput,
): PaginationToken[] {
  const state = resolvePagination(input);
  const total = state.totalPages;
  if (!(total > 0)) return [];
  const wanted: number[] = [];
  const add = (page: number) => {
    if (page >= 1 && !(page > total) && !wanted.includes(page))
      wanted.push(page);
  };
  for (let i = 1; i !== state.boundaryCount + 1; i += 1) {
    add(i);
    add(total - i + 1);
  }
  const from = Math.max(1, state.page - state.siblingCount);
  const to = Math.min(total, state.page + state.siblingCount);
  for (let page = from; !(page > to); page += 1) add(page);
  const sorted = [...wanted].sort((a, b) => a - b);
  const tokens: PaginationToken[] = [];
  let previous = 0;
  for (const page of sorted) {
    if (page > previous + 1) {
      if (page === previous + 2 && previous > 0) tokens.push(previous + 1);
      else tokens.push("ellipsis");
    }
    tokens.push(page);
    previous = page;
  }
  return tokens;
}

/** Expand every `{page}` placeholder in a href template. */
export function paginationHref(template: string, page: number): string {
  return String(template).split("{page}").join(String(page));
}

/** Accessible name for a page control, announcing the current page. */
export function paginationPageLabel(page: number, current: boolean): string {
  return current ? `Page ${page}, current page` : `Page ${page}`;
}

/** Build the `pageChange` payload for a resolved state. */
export function paginationChangeDetail(
  state: ResolvedPagination,
): PaginationChangeDetail {
  const detail: PaginationChangeDetail = {
    page: state.page,
    pageSize: state.pageSize,
    totalPages: state.totalPages,
  };
  if (state.totalItems !== undefined) detail.totalItems = state.totalItems;
  return detail;
}
/* -------------------------------- Timeline ------------------------------- */

/** A timestamp as supplied by JSON (string/number) or JS callers (Date). */
export type TimelineTimestamp = string | number | Date;

/** Status label, or a label with tone/pending/live flags for Status. */
export type TimelineStatusInput =
  | string
  | {
      label: string;
      tone?: Tone | string;
      pending?: boolean;
      live?: boolean;
    };

/** Optional per-event action; href renders a link, otherwise a button. */
export interface TimelineActionInput {
  id?: string;
  label: string;
  href?: string;
  disabled?: boolean;
}

/** One timeline event as supplied by the consumer (order is explicit). */
export interface TimelineItemInput {
  id?: string;
  heading: string;
  body?: string;
  timestamp?: TimelineTimestamp;
  timeLabel?: string;
  status?: TimelineStatusInput;
  tone?: Tone | string;
  action?: TimelineActionInput;
}

export interface ResolvedTimelineStatus {
  label: string;
  tone: Tone;
  pending: boolean;
  live: boolean;
}

/** Timeline event after id assignment and timestamp formatting. */
export interface ResolvedTimelineItem {
  id: string;
  index: number;
  heading: string;
  body?: string;
  timestamp?: TimelineTimestamp;
  dateTime?: string;
  timeLabel: string;
  hasTime: boolean;
  tone: Tone;
  status?: ResolvedTimelineStatus;
  action?: { id: string; label: string; href?: string; disabled: boolean };
}

/** Parse a timestamp to a valid Date, or undefined when unparseable. */
export function timelineDate(
  value: TimelineTimestamp | undefined | null,
): Date | undefined {
  if (value == null) return undefined;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date;
}
/**
 * Display text for a timestamp: the custom formatter when it returns a
 * value, else a locale medium date plus short time, else the raw value.
 */
export function formatTimelineTimestamp(
  value: TimelineTimestamp,
  formatter?: (date: Date, raw: TimelineTimestamp) => string | undefined,
): string {
  const date = timelineDate(value);
  if (!date) return String(value);
  if (formatter) {
    try {
      const custom = formatter(date, value);
      if (custom !== undefined && custom !== null) return String(custom);
    } catch {
      // A broken formatter falls back to the default rendering.
    }
  }
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

/**
 * Resolve ids, statuses and time labels in explicit input order (never
 * sorted by time); `reverse` flips that order for newest-first streams.
 */
export function normalizeTimelineItems(
  items: readonly TimelineItemInput[] | undefined,
  options?: {
    reverse?: boolean;
    formatTime?: (date: Date, raw: TimelineTimestamp) => string | undefined;
  },
): ResolvedTimelineItem[] {
  const list = Array.isArray(items) ? items : [];
  const seen: IdSet = new Set();
  const resolved = list.map((item, index) => {
    const id = dedupeId(
      item && item.id ? String(item.id) : `event-${index}`,
      seen,
    );
    const rawStatus = item ? item.status : undefined;
    const status: ResolvedTimelineStatus | undefined =
      rawStatus == null
        ? undefined
        : typeof rawStatus === "string"
          ? {
              label: rawStatus,
              tone: resolveTone(item.tone, "neutral"),
              pending: false,
              live: false,
            }
          : String(rawStatus.label ?? "").trim()
            ? {
                label: String(rawStatus.label),
                tone: resolveTone(rawStatus.tone ?? item.tone, "neutral"),
                pending: Boolean(rawStatus.pending),
                live: Boolean(rawStatus.live),
              }
            : undefined;
    const rawAction = item ? item.action : undefined;
    const timestamp = item ? item.timestamp : undefined;
    const date = timelineDate(timestamp);
    return {
      id,
      index,
      heading: item && item.heading != null ? String(item.heading) : "",
      body:
        item && item.body != null && String(item.body) !== ""
          ? String(item.body)
          : undefined,
      timestamp,
      dateTime: date ? date.toISOString() : undefined,
      timeLabel:
        item && item.timeLabel != null && String(item.timeLabel) !== ""
          ? String(item.timeLabel)
          : timestamp !== undefined && timestamp !== null
            ? formatTimelineTimestamp(timestamp, options && options.formatTime)
            : "",
      hasTime: timestamp !== undefined && timestamp !== null,
      tone: resolveTone(
        (status && status.tone) ?? (item && item.tone),
        "neutral",
      ),
      status,
      action:
        rawAction && rawAction.label != null && String(rawAction.label) !== ""
          ? {
              id: rawAction.id ? String(rawAction.id) : `${id}-action`,
              label: String(rawAction.label),
              href: rawAction.href ? String(rawAction.href) : undefined,
              disabled: Boolean(rawAction.disabled),
            }
          : undefined,
    } satisfies ResolvedTimelineItem;
  });
  return options && options.reverse ? [...resolved].reverse() : resolved;
}
const navContainerProps = {
  className: "string; extra classes appended to the root class list",
  id: "string; id applied to the root element",
  title: "string; title attribute on the root",
  style:
    "string | record; inline styles on the root (CSS custom properties allowed)",
  hidden: "boolean; hidden attribute on the root",
} as const;

const clickEventText =
  "Detail is the native MouseEvent. React calls onClick (bubbling from the links); vanilla calls onClick and emits q:click once per activation. External updates emit nothing.";

export const navigationSpecs = [
  spec({
    name: "Breadcrumb",
    description:
      "Labeled navigation landmark holding an ordered trail of native links with a single aria-current page. A long trail collapses toward maxItems segments (first crumb, ellipsis, tail ending at the current page; the current page is always kept) and wraps in narrow or RTL containers. Decorative separators render between crumbs and are hidden from assistive technology.",
    parts: [
      "root",
      "nav",
      "list",
      "item",
      "link",
      "current",
      "separator",
      "ellipsis",
    ],
    props: {
      ...navContainerProps,
      label:
        "string; aria-label for the breadcrumb nav landmark (default 'Breadcrumb'; 'aria-label' wins)",
      "aria-label": "string; accessible-name override for the nav landmark",
      items:
        "array of {id?,label,href?,current?,disabled?}; stable ids are assigned when omitted and exactly one item resolves as current (currentId, then the first current flag, then the last item)",
      currentId: "string; id of the current item, wins over item current flags",
      maxItems:
        "number; collapse long trails toward this many visible segments, preserving the first crumb, current page and tail (default 0 = never collapse; effective minimum 3; keeping a mid-trail current page can exceed a tiny maximum)",
      disabled: "boolean; disables every link in the trail",
      children:
        "string | Node (ReactNode in React); custom trail content rendered inside the list instead of items when supplied",
      onClick:
        "function (React/vanilla options only, never JSON); called with the native MouseEvent bubbling from a link, so consumers can intercept navigation with preventDefault",
    },
    defaults: { label: "Breadcrumb", maxItems: 0, disabled: false },
    slots: ["children"],
    states: ["current", "disabled"],
    events: { click: clickEventText },
    methods: ["focus"],
    accessibility:
      "nav landmark named by label; links in an ordered list in reading order; the current page is plain text with aria-current='page' (announced as current, not a tab stop); Tab reaches each enabled link and Enter follows it; decorative separators are aria-hidden so they add no noise.",
    form: "Not a form control: native anchors inside a nav. Links never submit form data; disabled or href-less crumbs render as non-focusable text.",
    tokens: [
      "--ink",
      "--muted",
      "--accent",
      "--line",
      "--surface",
      "--tint",
      "--focus-ring",
      "--gap",
    ],
    preferences: ["navigation", "density"],
    example: {
      label: "Breadcrumb",
      maxItems: 4,
      items: [
        { id: "home", label: "Home", href: "#home" },
        { id: "catalog", label: "Catalog", href: "#catalog" },
        { id: "clothing", label: "Clothing", href: "#clothing" },
        { id: "shoes", label: "Shoes", href: "#shoes" },
        {
          id: "running",
          label: "Running shoes",
          href: "#running-shoes",
          current: true,
        },
      ],
    },
  }),
  spec({
    name: "Pagination",
    description:
      "One-based pagination over a consumer-owned dataset: previous/next controls, boundary and sibling page window with ellipses, a 'Page X of Y' status summary, and native links when a href builder is supplied (buttons otherwise). Fetching and sorting stay with the consumer; external total or page-size changes clamp the current page silently.",
    parts: [
      "root",
      "nav",
      "list",
      "item",
      "previous",
      "page",
      "next",
      "ellipsis",
      "summary",
    ],
    props: {
      ...navContainerProps,
      label:
        "string; aria-label for the pagination nav landmark (default 'Pagination'; 'aria-label' wins)",
      "aria-label": "string; accessible-name override for the nav landmark",
      page: "number; controlled one-based current page, clamped into range; omit for uncontrolled state seeded by defaultPage",
      defaultPage: "number; initial page in uncontrolled mode (default 1)",
      pageSize:
        "number; items per page used to derive totalPages from totalItems (default 10)",
      defaultPageSize: "number; fallback page size when pageSize is omitted",
      totalItems:
        "number; total dataset size; totalPages derives as ceil(totalItems / pageSize) unless totalPages is set",
      totalPages:
        "number; explicit page count, wins over the totalItems derivation",
      siblingCount:
        "number; pages shown on each side of the current page (default 1)",
      boundaryCount: "number; pages always shown at each end (default 1)",
      hrefTemplate:
        "string; native href template with a {page} placeholder, e.g. '?page={page}'; supplying it (or hrefFor) renders anchors instead of buttons",
      hrefFor:
        "function (React/vanilla options only, never JSON); (page) => href string, wins over hrefTemplate",
      disabled: "boolean; disables every control",
      onPageChange:
        "function (React/vanilla options only, never JSON); called once per user navigation with {page,pageSize,totalItems?,totalPages}; never called for external updates or same-page activation",
    },
    defaults: {
      label: "Pagination",
      pageSize: 10,
      siblingCount: 1,
      boundaryCount: 1,
      disabled: false,
    },
    slots: [],
    states: ["current", "disabled"],
    events: {
      pageChange:
        "Detail is {page,pageSize,totalItems?,totalPages} for the newly selected one-based page; emitted once per user navigation, never on external updates.",
    },
    methods: ["focus"],
    accessibility:
      "nav landmark named by label; controls are native links or buttons in an ordered list; the current page carries aria-current='page' and an accessible name 'Page N, current page' while others read 'Page N'; previous/next are disabled at the boundaries; the Page X of Y summary is a polite status so changes are announced; focus stays on the activated control (or moves to the current page when that control disables).",
    form: "Not a form control: native anchors or type=button buttons inside a nav; they never submit form data.",
    tokens: [
      "--ink",
      "--muted",
      "--accent",
      "--on-accent",
      "--line",
      "--surface",
      "--subtle",
      "--tint",
      "--radius",
      "--button-height",
      "--focus-ring",
      "--gap",
    ],
    preferences: ["navigation", "density"],
    example: {
      label: "Pagination",
      defaultPage: 5,
      pageSize: 10,
      totalItems: 95,
      siblingCount: 1,
      boundaryCount: 1,
      hrefTemplate: "#page-{page}",
    },
  }),
  spec({
    name: "Timeline",
    description:
      "Ordered stream of events with stable ids, semantic time elements, an explicit input order (optionally reversed), a tone marker plus Status label, optional body text and a per-event action. Connectors are CSS lines in the theme line token; meaning is carried by the heading, time and status text, never by colour or line alone. Streaming updates reuse existing items so focus on an action survives new events.",
    parts: [
      "root",
      "list",
      "item",
      "marker",
      "content",
      "heading",
      "time",
      "body",
      "status",
      "action",
    ],
    props: {
      ...navContainerProps,
      items:
        "array of {id?,heading,body?,timestamp?,timeLabel?,status?,tone?,action?}; ids must be stable and unique, timestamps are ISO strings/numbers in JSON (Date in JS), status is a label string or {label,tone?,pending?,live?}, action is {id?,label,href?,disabled?}",
      reverse:
        "boolean; render items in reverse of the supplied order for newest-first streams (default false; input is never sorted by time)",
      live: "boolean; announce added events politely by setting aria-live='polite' on the list (default false)",
      emptyLabel:
        "string; text shown when there are no events (default 'No events yet.')",
      formatTime:
        "function (React/vanilla options only, never JSON); (date, raw) => display string for each timestamp, wins over the default locale format; item timeLabel wins over both",
      onAction:
        "function (React/vanilla options only, never JSON); called with {id,actionId,label} when an item action activates (href actions still navigate). Item action.onClick, when supplied in JS, receives the native event first.",
    },
    defaults: { reverse: false, live: false, emptyLabel: "No events yet." },
    slots: [],
    states: ["empty", "ready"],
    events: {
      action:
        "Detail is {id,actionId,label} identifying the event and action activated; emitted once per activation.",
    },
    methods: ["focus"],
    accessibility:
      "Ordered list in reading (DOM) order; each event announces its heading, its time element text (with a machine-readable dateTime), body and status label as ordinary text; action buttons/links are native and keyboard reachable in order; the tone dot and connector are aria-hidden decoration. New events never steal or drop focus from an existing action.",
    form: "Not a form control: a presentational list whose optional actions are native buttons (type=button) or anchors; they never submit form data.",
    tokens: [
      "--ink",
      "--muted",
      "--accent",
      "--line",
      "--surface",
      "--positive",
      "--danger",
      "--tone",
      "--gap",
      "--radius",
    ],
    preferences: ["connectors", "density", "tone"],
    example: {
      items: [
        {
          id: "created",
          heading: "Order created",
          body: "Maya Chen placed the order for the spring release kit.",
          timestamp: "2026-12-28T09:42:00.000Z",
          status: { label: "Completed", tone: "success" },
        },
        {
          id: "address",
          heading: "Address confirmed",
          body: "Delivery address verified against the billing profile.",
          timestamp: "2026-12-28T10:05:00.000Z",
          status: "Confirmed",
          tone: "info",
        },
        {
          id: "carrier",
          heading: "Handed to carrier",
          body: "Parcel collected from the fulfilment centre.",
          timestamp: "2026-12-28T11:20:00.000Z",
          status: { label: "In transit", tone: "info", live: true },
          action: {
            id: "track",
            label: "Track shipment",
            href: "#track-shipment",
          },
        },
      ],
    },
  }),
];
