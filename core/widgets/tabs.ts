import * as tabs from "@zag-js/tabs";
import { spec } from "../contract";

/** The Zag tabs machine, shared by the React and vanilla adapters. */
export const tabsMachine: typeof tabs.machine = tabs.machine;
/** Connect fn producing root/list/trigger/content/indicator props. */
export const tabsConnect = tabs.connect;
export type TabsMachineProps = tabs.Props;
/** Zag tabs props without the required machine `id` (see `toTabsProps`). */
export type OmitTabsMachinePropsId = Omit<TabsMachineProps, "id">;
export type TabsService = tabs.Service;
export type TabsApi = tabs.Api;

export type TabsOrientation = "horizontal" | "vertical";
export type TabsActivationMode = "automatic" | "manual";
/** Visual treatment of the tab list; `"segment"` is the saved profile default. */
export type TabsAppearance = "segment" | "line" | "pill";
export type TabsDirection = "ltr" | "rtl";

export interface TabItem {
  value: string;
  label: string;
  content?: string;
  disabled?: boolean;
}

/**
 * Framework-agnostic tabs options shared by the React and vanilla adapters
 * and by the declarative HTML forms. `value` controls the selected tab;
 * omit it for uncontrolled state seeded by `defaultValue` (or the first
 * enabled tab). External value updates never fire the change callbacks,
 * except that removing the active tab resolves and reports a fallback.
 */
export interface TabsOptions {
  id?: string;
  label?: string;
  items?: readonly TabItem[];
  value?: string | null;
  defaultValue?: string | null;
  orientation?: TabsOrientation;
  activationMode?: TabsActivationMode;
  appearance?: TabsAppearance;
  lazy?: boolean;
  loopFocus?: boolean;
  composite?: boolean;
  deselectable?: boolean;
  disabled?: boolean;
  dir?: TabsDirection;
  onValueChange?: (value: string | null) => void;
  onFocusChange?: (focusedValue: string | null) => void;
}

/** Normalize tab items: drop value-less entries, de-duplicate by value. */
export function normalizeTabsItems(
  input?: readonly TabItem[] | null,
  disabled?: boolean,
): TabItem[] {
  const seen = new Set();
  const out: TabItem[] = [];
  for (const raw of input ?? []) {
    if (!raw || typeof raw !== "object") continue;
    const value =
      raw.value === undefined || raw.value === null ? "" : String(raw.value);
    if (!value || seen.has(value)) continue;
    seen.add(value);
    const label =
      raw.label === undefined || raw.label === null || raw.label === ""
        ? value
        : String(raw.label);
    out.push({
      value,
      label,
      content:
        raw.content === undefined || raw.content === null
          ? undefined
          : String(raw.content),
      disabled: Boolean(disabled || raw.disabled),
    });
  }
  return out;
}

/** Value of the first enabled tab, or null when there is none. */
export function firstEnabledTab(items: readonly TabItem[]): string | null {
  const found = items.find((item) => !item.disabled);
  return found ? found.value : null;
}

/**
 * Resolve a requested selection against the enabled items. `undefined`
 * picks the first enabled tab, `null` keeps nothing selected, a known
 * enabled value resolves to itself, and anything else (missing or
 * disabled) falls back to the first enabled tab.
 */
export function resolveTabsValue(
  items: readonly TabItem[],
  requested: string | null | undefined,
): string | null {
  if (requested === null) return null;
  if (
    requested !== undefined &&
    items.some((item) => item.value === requested && !item.disabled)
  ) {
    return requested;
  }
  return firstEnabledTab(items);
}

/**
 * Fallback selection after the active tab is removed (or disabled):
 * the next enabled tab that followed it, otherwise the nearest enabled
 * tab before it, otherwise the first enabled tab, otherwise null.
 */
export function fallbackTabAfterRemoval(
  previousItems: readonly TabItem[],
  removedValue: string | null | undefined,
  nextItems: readonly TabItem[],
): string | null {
  if (!removedValue) return firstEnabledTab(nextItems);
  const enabledNext = new Set(
    nextItems.filter((item) => !item.disabled).map((item) => item.value),
  );
  const index = previousItems.findIndex((item) => item.value === removedValue);
  if (index >= 0) {
    for (const item of previousItems.slice(index + 1)) {
      if (enabledNext.has(item.value)) return item.value;
    }
    for (const item of previousItems.slice(0, index).reverse()) {
      if (enabledNext.has(item.value)) return item.value;
    }
  }
  return firstEnabledTab(nextItems);
}

/** Zag trigger id for a machine id and tab value. */
export function tabsTriggerId(machineId: string, value: string): string {
  return `tabs:${machineId}:trigger-${value}`;
}

/** Zag content (panel) id for a machine id and tab value. */
export function tabsPanelId(machineId: string, value: string): string {
  return `tabs:${machineId}:content-${value}`;
}

/**
 * Map shared options to Zag machine props, flattening the Zag
 * `{ value }` / `{ focusedValue }` callback details to plain values and
 * resolving the selection against the enabled items. Adapters may pass a
 * pre-resolved `value` (for example a removal fallback); an enabled value
 * resolves to itself, so pre-resolution is preserved.
 */
export function toTabsProps(
  options: TabsOptions,
  id: string,
): TabsMachineProps & { id: string };
export function toTabsProps(
  options: TabsOptions,
  id?: string,
): OmitTabsMachinePropsId & { id?: string };
export function toTabsProps(
  options: TabsOptions,
  id?: string,
): OmitTabsMachinePropsId & { id?: string } {
  const items = normalizeTabsItems(options.items, options.disabled);
  const machineId = id ?? options.id;
  return {
    ...(machineId ? { id: machineId } : {}),
    ...(options.label ? { translations: { listLabel: options.label } } : {}),
    ...(options.dir ? { dir: options.dir } : {}),
    ...(options.orientation ? { orientation: options.orientation } : {}),
    ...(options.activationMode
      ? { activationMode: options.activationMode }
      : {}),
    ...(options.loopFocus !== undefined
      ? { loopFocus: options.loopFocus }
      : {}),
    ...(options.composite !== undefined
      ? { composite: options.composite }
      : {}),
    ...(options.deselectable !== undefined
      ? { deselectable: options.deselectable }
      : {}),
    ...(options.value !== undefined
      ? { value: resolveTabsValue(items, options.value) }
      : { defaultValue: resolveTabsValue(items, options.defaultValue) }),
    ...(options.onValueChange
      ? {
          onValueChange: (details: { value: string }) =>
            options.onValueChange?.(details.value),
        }
      : {}),
    ...(options.onFocusChange
      ? {
          onFocusChange: (details: { focusedValue: string }) =>
            options.onFocusChange?.(details.focusedValue),
        }
      : {}),
  };
}

/** Select a tab through the machine (pointer/keyboard equivalent). */
export function selectTab(service: TabsService, value: string): void {
  service.send({ type: "SET_VALUE", value });
}

/** Current selected value of a service, controlled or uncontrolled. */
export function tabsValue(service: TabsService): string | null {
  return service.context.get("value");
}

export const tabsSpecs = [
  spec({
    name: "Tabs",
    description:
      "Tab list, triggers, sliding indicator and panels on the Zag tabs machine, with horizontal or vertical orientation, automatic or manual activation, disabled tabs, controlled or uncontrolled selection, lazy panels and a segment, line or pill appearance (segment is the saved profile default). SegmentedControl remains the separate radio-based form input.",
    parts: ["root", "list", "trigger", "indicator", "content"],
    props: {
      id: "string; root/machine id; generated when omitted",
      label: "string; accessible name of the tab list (aria-label)",
      items:
        "array of {value,label,content?,disabled?}; content is the panel text (string in vanilla/HTML, ReactNode in React)",
      value:
        "string|null; controlled selected tab value (null selects nothing)",
      defaultValue:
        "string|null; uncontrolled initial selection; defaults to the first enabled tab",
      orientation:
        "'horizontal'|'vertical'; arrow-key axis (default 'horizontal')",
      activationMode:
        "'automatic'|'manual'; automatic selects on focus, manual selects on Enter/Space/click (default 'automatic')",
      appearance:
        "'segment'|'line'|'pill'; tab-list treatment mapped from the profile tabs preference (default 'segment')",
      lazy: "boolean; panels mount only after their tab has first been selected (default false)",
      loopFocus:
        "boolean; keyboard navigation wraps at the ends (default true)",
      composite: "boolean; roving tabindex composite tab list (default true)",
      deselectable:
        "boolean; clicking the active tab clears the selection (default false)",
      disabled: "boolean; disables every tab (default false)",
      dir: "'ltr'|'rtl'; direction for arrow-key behaviour; otherwise inherited from ancestors",
      className: "string; extra classes on the root",
      onValueChange:
        "function; called with the selected value string (or null) when the user selects a tab",
      onFocusChange:
        "function; called with the focused tab value string (or null) when focus moves in the list",
    },
    defaults: {
      orientation: "horizontal",
      activationMode: "automatic",
      appearance: "segment",
      lazy: false,
      loopFocus: true,
      composite: true,
      deselectable: false,
      disabled: false,
    },
    states: ["selected", "focused", "disabled"],
    events: {
      valueChange:
        "string|null; selected tab value; vanilla/HTML detail for q:valueChange matches the onValueChange payload",
      focusChange:
        "string|null; focused tab value; vanilla/HTML detail for q:focusChange matches the onFocusChange payload",
    },
    methods: ["setValue", "getValue", "focus", "reset"],
    accessibility:
      "role=tablist labelled by label, role=tab triggers linked to role=tabpanel panels by aria-controls/aria-labelledby and stable ids, roving tabindex with a single tab stop on the selected trigger, arrow/Home/End keyboard traversal (direction-aware in RTL) that skips disabled tabs, automatic or manual activation, and removal of the active tab falls back to the next enabled tab (then the previous) keeping keyboard focus on the list when it was inside it.",
    form: "none; tabs are a selection/navigation pattern, not a form control. The selected value is exposed through value/onValueChange and the imperative getValue().",
    tokens: [
      "--accent",
      "--ink",
      "--muted",
      "--line",
      "--surface",
      "--subtle",
      "--radius",
      "--gap",
      "--focus-ring",
    ],
    preferences: ["tabs"],
    example: {
      label: "Project views",
      defaultValue: "overview",
      appearance: "segment",
      orientation: "horizontal",
      activationMode: "automatic",
      lazy: false,
      items: [
        {
          value: "overview",
          label: "Overview",
          content: "Overview panel: project summary and recent activity.",
        },
        {
          value: "activity",
          label: "Activity",
          content: "Activity panel: the latest project events.",
        },
        {
          value: "settings",
          label: "Settings",
          content: "Settings panel: project preferences.",
        },
        {
          value: "archive",
          label: "Archive",
          content: "Archive panel: retired project items.",
          disabled: true,
        },
      ],
    },
    assertions: ["render", "a11y", "visual", "cleanup", "keyboard", "rtl"],
  }),
];
