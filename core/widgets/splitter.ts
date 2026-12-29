import * as splitter from "@zag-js/splitter";
import { spec } from "../contract";

/** The Zag splitter machine, shared by the React and vanilla adapters. */
export const splitterMachine: typeof splitter.machine = splitter.machine;
/** Connect fn producing root/panel/resize-trigger props for a splitter service. */
export const splitterConnect = splitter.connect;
export type SplitterMachineProps = splitter.Props;
/** Zag splitter props without the required machine `id` (see `toSplitterProps`). */
export type OmitSplitterMachinePropsId = Omit<SplitterMachineProps, "id">;
export type SplitterService = splitter.Service;
export type SplitterApi = splitter.Api;
export type SplitterPanelData = splitter.PanelData;
export type SplitterResizeTriggerId = splitter.ResizeTriggerId;

/** One resizable pane. Sizes are percentages of the group (numbers or `"35%"`). */
export interface SplitterPanel {
  /** Stable pane id; generated from the index when omitted, de-duplicated when repeated. */
  id?: string;
  /** Accessible name source for the adjacent resize handles. Falls back to the id. */
  label?: string;
  /** Pane body content (string in JSON/HTML, Node in vanilla, ReactNode in React). */
  content?: unknown;
  /** Minimum pane size as a percent number or `"35%"` string (default 0). */
  minSize?: number | string;
  /** Maximum pane size as a percent number or `"35%"` string (default 100). */
  maxSize?: number | string;
  /** Whether Enter / collapsePanel may collapse the pane. */
  collapsible?: boolean;
  /** Size the pane shrinks to when collapsed (default 0). */
  collapsedSize?: number | string;
  /** Render order override forwarded to the machine. */
  order?: number;
  /** How the pane behaves when the container is resized. */
  resizeBehavior?: "preserve-relative-size" | "preserve-pixel-size";
}

/** Payload for collapse/expand: which pane changed and its new percent size. */
export interface SplitterCollapseDetails {
  panelId: string;
  size: number;
}

/**
 * Framework-agnostic splitter options shared by the React and vanilla
 * adapters and by the declarative HTML form. `size` controls the panes;
 * `defaultSize` only seeds them. Both are normalized (see
 * {@link normalizeSplitterSizes}) so a restored/host-persisted array with
 * the wrong length, non-finite entries or values outside the panel
 * constraints can never crash the machine or overflow the group.
 * External `size` updates never fire the change callbacks.
 */
export interface SplitterOptions {
  id?: string;
  orientation?: "horizontal" | "vertical";
  panels?: readonly SplitterPanel[];
  /** Controlled pane sizes in percent; hosts persist the `resizeEnd` payload here. */
  size?: readonly (number | string | null | undefined)[];
  /** Initial pane sizes in percent when uncontrolled. */
  defaultSize?: readonly (number | string | null | undefined)[];
  /** Percent points an arrow key moves the divider (default 1, Shift = 10). */
  keyboardResizeBy?: number | null;
  dir?: "ltr" | "rtl";
  /** Disables every resize handle (removed from tab order, inert to input). */
  disabled?: boolean;
  onResize?: (sizes: number[]) => void;
  onResizeStart?: (sizes: number[]) => void;
  onResizeEnd?: (sizes: number[]) => void;
  onCollapse?: (details: SplitterCollapseDetails) => void;
  onExpand?: (details: SplitterCollapseDetails) => void;
}

export const DEFAULT_SPLITTER_PANELS: readonly SplitterPanel[] = [
  { id: "panel-1", label: "Panel 1", content: "Panel 1" },
  { id: "panel-2", label: "Panel 2", content: "Panel 2" },
];

const SIZE_PATTERN = /^\s*(-?\d+(?:\.\d+)?)(%|px|em|rem|vw|vh)?\s*$/;

/** Percent value (number or `"35%"`/`"35"` string) or undefined when not a plain percent size. */
export function parseSplitterPercent(value: unknown): number | undefined {
  if (typeof value === "number")
    return Number.isFinite(value) ? value : undefined;
  if (typeof value !== "string") return undefined;
  const match = SIZE_PATTERN.exec(value);
  if (!match || (match[2] !== undefined && match[2] !== "%")) return undefined;
  const parsed = Number.parseFloat(match[1]);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function isValidSizeValue(value: unknown): boolean {
  if (typeof value === "number") return Number.isFinite(value);
  if (typeof value !== "string") return false;
  const match = SIZE_PATTERN.exec(value);
  return Boolean(match && Number.isFinite(Number.parseFloat(match[1])));
}

/**
 * Validate panes for the machine and the adapters: stable unique ids
 * (generated from the index, repeats suffixed), a label falling back to
 * the id, and only well-formed size values forwarded. Input is never
 * mutated; content passes through untouched for the adapters to render.
 */
export function normalizeSplitterPanels(
  panels?: readonly SplitterPanel[] | null,
): SplitterPanel[] {
  const source =
    Array.isArray(panels) && panels.length > 0
      ? panels
      : DEFAULT_SPLITTER_PANELS;
  const seen = new Map<string, number>();
  return source.map((panel, index) => {
    const raw =
      panel && typeof panel === "object" ? panel : ({} as SplitterPanel);
    const baseId =
      typeof raw.id === "string" && raw.id.trim() !== ""
        ? raw.id.trim()
        : `panel-${index + 1}`;
    const count = (seen.get(baseId) ?? 0) + 1;
    seen.set(baseId, count);
    const id = count === 1 ? baseId : `${baseId}-${count}`;
    const label =
      typeof raw.label === "string" && raw.label.trim() !== "" ? raw.label : id;
    const out: SplitterPanel = { ...raw, id, label };
    if (!isValidSizeValue(raw.minSize)) delete out.minSize;
    if (!isValidSizeValue(raw.maxSize)) delete out.maxSize;
    if (!isValidSizeValue(raw.collapsedSize)) delete out.collapsedSize;
    if (raw.collapsible !== undefined)
      out.collapsible = Boolean(raw.collapsible);
    if (
      raw.resizeBehavior !== "preserve-relative-size" &&
      raw.resizeBehavior !== "preserve-pixel-size"
    ) {
      delete out.resizeBehavior;
    }
    if (typeof raw.order !== "number" || !Number.isFinite(raw.order)) {
      delete out.order;
    }
    return out;
  });
}

function clampPercent(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Round percent sizes to 3 decimals for host persistence and event payloads. */
export function roundSplitterSizes(sizes: readonly number[]): number[] {
  return sizes.map((value) =>
    Number.isFinite(value) ? Math.round(value * 1000) / 1000 : 0,
  );
}

/**
 * Restore pane sizes (e.g. from host persistence) to a valid percent
 * layout: missing/extra/non-finite/negative entries are repaired, the
 * total is scaled to 100, and every pane is clamped into its
 * [minSize, maxSize] range (collapsible panes may sit at their
 * collapsedSize) with the remainder redistributed to panes that still
 * have room. When the minimums alone exceed 100 (tight space) they are
 * scaled proportionally so the group always sums to 100.
 */
export function normalizeSplitterSizes(
  sizes: readonly (number | string | null | undefined)[] | null | undefined,
  panelsInput?: readonly SplitterPanel[] | null,
): number[] {
  const panels = normalizeSplitterPanels(panelsInput);
  const count = panels.length;
  if (count === 0) return [];
  if (count === 1) return [100];

  const mins = panels.map((panel) => {
    const min = parseSplitterPercent(panel.minSize) ?? 0;
    return clampPercent(min, 0, 100);
  });
  const maxs = panels.map((panel, index) => {
    const max = parseSplitterPercent(panel.maxSize) ?? 100;
    return Math.max(clampPercent(max, 0, 100), mins[index]);
  });
  // A collapsible pane may legitimately sit exactly at its collapsedSize;
  // any other value below minSize clamps up to minSize on restore.
  const collapsedMins = panels.map((panel, index) => {
    if (!panel.collapsible) return mins[index];
    const collapsed = clampPercent(
      parseSplitterPercent(panel.collapsedSize) ?? 0,
      0,
      100,
    );
    return Math.min(collapsed, mins[index]);
  });
  function lowerBound(index: number, value: number): number {
    const collapsed = collapsedMins[index];
    if (mins[index] > collapsed && !(Math.abs(value - collapsed) > 0.000001)) {
      return collapsed;
    }
    return mins[index];
  }

  const totalMin = mins.reduce((sum, value) => sum + value, 0);
  if (totalMin > 100) {
    return roundSplitterSizes(mins.map((value) => (value / totalMin) * 100));
  }
  const totalMax = maxs.reduce((sum, value) => sum + value, 0);
  if (100 > totalMax) {
    return roundSplitterSizes(maxs.map((value) => (value / totalMax) * 100));
  }

  const parsed = panels.map((_panel, index) =>
    parseSplitterPercent(Array.isArray(sizes) ? sizes[index] : undefined),
  );
  const valid = parsed.filter((value): value is number => value !== undefined);
  const validSum = valid.reduce((sum, value) => sum + value, 0);
  let values: number[];
  if (valid.length === 0 || 0 >= validSum) {
    values = panels.map(() => 100 / count);
  } else {
    const mean = validSum / valid.length;
    const repaired = parsed.map((value) =>
      clampPercent(value === undefined ? mean : value, 0, 100),
    );
    const repairedSum = repaired.reduce((sum, value) => sum + value, 0);
    values =
      repairedSum > 0
        ? repaired.map((value) => (value / repairedSum) * 100)
        : panels.map(() => 100 / count);
  }

  for (let pass = 0; 2 * count + 2 > pass; pass++) {
    values = values.map((value, index) =>
      clampPercent(value, lowerBound(index, value), maxs[index]),
    );
    const sum = values.reduce((total, value) => total + value, 0);
    const diff = 100 - sum;
    if (1e-9 > Math.abs(diff)) break;
    const rooms = values.map((value, index) =>
      diff > 0 ? maxs[index] - value : value - lowerBound(index, value),
    );
    const totalRoom = rooms.reduce((total, value) => total + value, 0);
    if (0 >= totalRoom) break;
    values = values.map(
      (value, index) => value + (diff * rooms[index]) / totalRoom,
    );
  }

  const rounded = roundSplitterSizes(values);
  const residual = 100 - rounded.reduce((sum, value) => sum + value, 0);
  if (residual !== 0) {
    let target = 0;
    let bestRoom = -1;
    rounded.forEach((value, index) => {
      const room =
        residual > 0 ? maxs[index] - value : value - lowerBound(index, value);
      if (room > bestRoom) {
        bestRoom = room;
        target = index;
      }
    });
    rounded[target] = Math.round((rounded[target] + residual) * 1000) / 1000;
  }
  return rounded;
}

/** Accessible name for the separator between two panes, from their labels. */
export function splitterHandleLabel(
  before: SplitterPanel,
  after: SplitterPanel,
): string {
  const beforeLabel = before.label?.trim() || before.id || "first panel";
  const afterLabel = after.label?.trim() || after.id || "second panel";
  return `Resize ${beforeLabel} and ${afterLabel}`;
}

/** Zag resize-trigger id joining the panes either side of a divider. */
export function splitterTriggerId(
  beforeId: string,
  afterId: string,
): SplitterResizeTriggerId {
  return `${beforeId}:${afterId}`;
}

/**
 * Map shared options to Zag machine props, composing the size/collapse
 * callbacks so adapters only ever hand Zag its detailed payloads while
 * consumers (and the vanilla `q:` events) receive plain percent sizes.
 * `getCurrentSizes` lets adapters report the live sizes on resize start;
 * it falls back to the normalized size/defaultSize.
 */
export function toSplitterProps(
  options: SplitterOptions,
  id: string,
  getCurrentSizes?: () => readonly number[],
): SplitterMachineProps & { id: string };
export function toSplitterProps(
  options: SplitterOptions,
  id?: string,
  getCurrentSizes?: () => readonly number[],
): OmitSplitterMachinePropsId & { id?: string };
export function toSplitterProps(
  options: SplitterOptions,
  id?: string,
  getCurrentSizes?: () => readonly number[],
): OmitSplitterMachinePropsId & { id?: string } {
  const panels = normalizeSplitterPanels(options.panels);
  const machinePanels: SplitterPanelData[] = panels.map((panel) => ({
    id: panel.id as string,
    ...(panel.order !== undefined ? { order: panel.order } : {}),
    ...(panel.minSize !== undefined ? { minSize: panel.minSize } : {}),
    ...(panel.maxSize !== undefined ? { maxSize: panel.maxSize } : {}),
    ...(panel.collapsible !== undefined
      ? { collapsible: panel.collapsible }
      : {}),
    ...(panel.collapsedSize !== undefined
      ? { collapsedSize: panel.collapsedSize }
      : {}),
    ...(panel.resizeBehavior !== undefined
      ? { resizeBehavior: panel.resizeBehavior }
      : {}),
  }));
  const restoredSize =
    options.size === undefined
      ? undefined
      : normalizeSplitterSizes(options.size, panels);
  const restoredDefaultSize =
    options.defaultSize === undefined
      ? undefined
      : normalizeSplitterSizes(options.defaultSize, panels);
  const keyboardResizeBy =
    options.keyboardResizeBy === null
      ? null
      : typeof options.keyboardResizeBy === "number" &&
          Number.isFinite(options.keyboardResizeBy) &&
          options.keyboardResizeBy > 0
        ? options.keyboardResizeBy
        : undefined;
  const roundOne = (value: number): number =>
    Number.isFinite(value) ? Math.round(value * 1000) / 1000 : 0;
  const machineId = id ?? options.id;
  return {
    ...(machineId ? { id: machineId } : {}),
    orientation: options.orientation === "vertical" ? "vertical" : "horizontal",
    dir: options.dir === "rtl" ? "rtl" : "ltr",
    panels: machinePanels,
    ...(restoredSize ? { size: restoredSize } : {}),
    ...(restoredDefaultSize ? { defaultSize: restoredDefaultSize } : {}),
    ...(keyboardResizeBy !== undefined ? { keyboardResizeBy } : {}),
    ...(options.onResize
      ? {
          onResize: (details) =>
            options.onResize?.(roundSplitterSizes(details.size)),
        }
      : {}),
    ...(options.onResizeStart
      ? {
          onResizeStart: () =>
            options.onResizeStart?.(
              roundSplitterSizes(
                getCurrentSizes
                  ? getCurrentSizes()
                  : (restoredSize ?? restoredDefaultSize ?? []),
              ),
            ),
        }
      : {}),
    ...(options.onResizeEnd
      ? {
          onResizeEnd: (details) =>
            options.onResizeEnd?.(roundSplitterSizes(details.size)),
        }
      : {}),
    ...(options.onCollapse
      ? {
          onCollapse: (details) =>
            options.onCollapse?.({
              panelId: details.panelId,
              size: roundOne(details.size),
            }),
        }
      : {}),
    ...(options.onExpand
      ? {
          onExpand: (details) =>
            options.onExpand?.({
              panelId: details.panelId,
              size: roundOne(details.size),
            }),
        }
      : {}),
  };
}

const sizePayload =
  "number[]: pane sizes in percent (rounded to 3 decimals), in panel order";

export const splitterSpecs = [
  spec({
    name: "Splitter",
    description:
      "Resizable multi-pane group built on the Zag splitter machine: pointer, touch and keyboard resizing with per-pane min/max/collapse constraints, container-resize preservation, accessible separator handles and percent sizes exposed for host persistence and restore.",
    parts: ["root", "panel", "resizeTrigger", "resizeTriggerIndicator"],
    props: {
      id: "string; root id and machine scope id; generated when omitted",
      orientation:
        "'horizontal' | 'vertical' (default 'horizontal'); divider movement axis (vertical splitter handles are horizontal separators)",
      panels:
        "SplitterPanel[]: panes in render order, each with a stable id, a label used to name adjacent handles, optional content, minSize/maxSize percent constraints, optional collapsible + collapsedSize, order and resizeBehavior",
      size: "number[] | string[]; controlled pane sizes in percent (normalized on restore: wrong length, non-finite or out-of-constraint values are repaired so panes always sum to 100). Persist the resizeEnd payload here",
      defaultSize:
        "number[] | string[]; initial pane sizes in percent when uncontrolled (default equal split, normalized like size)",
      keyboardResizeBy:
        "number | null; percent points an arrow key moves the divider (default 1, Shift+arrow = 10, Home/End jump to the constraint limits)",
      dir: "'ltr' | 'rtl' (default 'ltr'); mirrors arrow-key direction and drag movement in RTL layouts",
      disabled:
        "boolean; disables every handle: removed from tab order and inert to pointer, touch and keyboard",
      onResize:
        "function (React/vanilla options only, never JSON); called with the percent sizes on every resize step",
      onResizeStart:
        "function; called with the percent sizes when a pointer, touch or keyboard resize begins",
      onResizeEnd:
        "function; called with the final percent sizes when a resize finishes; persist this array",
      onCollapse:
        "function; called with {panelId, size} when a collapsible pane reaches its collapsed size",
      onExpand:
        "function; called with {panelId, size} when a collapsed pane expands again",
      className: "string; extra classes appended to the root element",
      style:
        "string | record; inline styles on the root, merged over the machine layout styles (e.g. a fixed height for a vertical splitter)",
      title: "string; title attribute on the root",
    },
    defaults: {
      orientation: "horizontal",
      dir: "ltr",
      disabled: false,
    },
    slots: ["content"],
    states: [
      "idle",
      "dragging",
      "focused",
      "disabled",
      "collapsed",
      "expanded",
    ],
    events: {
      resize: `${sizePayload}; fired on every resize step during pointer, touch or keyboard moves`,
      resizeStart: `${sizePayload}; fired when a resize gesture starts`,
      resizeEnd: `${sizePayload}; fired when a resize gesture ends; persist this array to restore the layout later`,
      collapse:
        "{panelId, size}: fired when a collapsible pane collapses (Enter on its handle or collapsePanel)",
      expand:
        "{panelId, size}: fired when a collapsed pane expands (Enter on its handle or expandPanel)",
    },
    methods: [
      "getSizes",
      "setSizes",
      "resetSizes",
      "collapsePanel",
      "expandPanel",
      "resizePanel",
      "focus",
      "update",
      "destroy",
    ],
    accessibility:
      "Each divider is a focusable separator (role=separator, tabindex 0) with aria-valuenow/min/max in percent, aria-controls naming both panes and an aria-label built from the adjacent pane labels (e.g. 'Resize Inspector and Preview'). Arrow keys resize by keyboardResizeBy (Shift = 10), Home/End jump to the limits, Enter toggles collapse of a collapsible pane and keeps focus on the handle, F6 cycles between handles. Disabled handles leave the tab order.",
    form: "none",
    tokens: [
      "--accent",
      "--gap",
      "--ink",
      "--line",
      "--muted",
      "--radius",
      "--surface",
      "--subtle",
      "--focus-ring",
      "--q-splitter-handle-size",
    ],
    preferences: ["divider", "density"],
    // Touch resizing is bound by the dedicated dispatchTouchEvent
    // scenario in tests/splitter.spec.ts, not by a generic matrix
    // assertion (see tests/check-coverage.mjs assertion markers).
    assertions: ["render", "a11y", "visual", "cleanup", "keyboard"],
    example: {
      orientation: "horizontal",
      keyboardResizeBy: 5,
      panels: [
        {
          id: "inspector",
          label: "Inspector",
          content: "Inspector panel",
          minSize: 15,
          maxSize: 70,
          collapsible: true,
          collapsedSize: 0,
        },
        {
          id: "preview",
          label: "Preview",
          content: "Preview panel",
          minSize: 15,
        },
      ],
      defaultSize: [35, 65],
    },
  }),
];
