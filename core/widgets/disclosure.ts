import * as accordion from "@zag-js/accordion";
import { spec } from "../contract";

/** The Zag accordion machine, shared by the React and vanilla adapters. */
export const accordionMachine: typeof accordion.machine = accordion.machine;
/** Connect fn producing root/item/trigger/content/indicator props. */
export const accordionConnect = accordion.connect;
export type AccordionMachineProps = accordion.Props;
export type AccordionService = accordion.Service;
export type AccordionApi = accordion.Api;
export type AccordionMachine = accordion.Machine;

/** Expanded-values callback; fired once per actual transition. */
export type AccordionValueChange = (value: string[]) => void;
/** Open-state callback for Collapsible; fired once per actual transition. */
export type CollapsibleOpenChange = (open: boolean) => void;

/** Zag item value backing the single Collapsible panel. */
export const COLLAPSIBLE_PANEL_VALUE = "panel";

/** One accordion entry as supplied by consumers (JSON-safe strings). */
export interface DisclosureItemInput {
  /** Stable key; derived from `title` when omitted. Never positional. */
  value?: string;
  /** Trigger text and accessible name of the heading button. */
  title?: string;
  /** Alias for `title` when supplied. */
  label?: string;
  /** Panel text content (React/vanilla adapters also accept nodes). */
  content?: string;
  /** Alias for `content` when supplied. */
  children?: string;
  disabled?: boolean;
  /** Mount panel content on first expansion only; retained afterwards. */
  lazy?: boolean;
}

/** A disclosure item after normalization: stable value, resolved flags. */
export interface DisclosureItem {
  value: string;
  title: string;
  disabled: boolean;
  lazy: boolean;
}

/** Slugify a title into a stable item value; falls back when empty. */
export function disclosureItemValue(
  title: string | undefined,
  fallback: string,
): string {
  const slug = (title ?? "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || fallback;
}

/**
 * Normalize consumer items in order: each entry gets a stable, unique
 * `value` (supplied value, else slugified title, else `item-
 * N`). Duplicate values gain a numeric suffix so keys stay unique and
 * rendering order follows the input order across list edits.
 */
export function normalizeDisclosureItems(
  items: readonly DisclosureItemInput[] | undefined,
  defaultLazy = false,
): DisclosureItem[] {
  const seen = new Set<string>();
  const out: DisclosureItem[] = [];
  (items ?? []).forEach((raw, index) => {
    const item = raw ?? {};
    const title = item.title ?? item.label ?? "";
    let value =
      item.value ||
      disclosureItemValue(title || item.label, `item-${index + 1}`);
    if (seen.has(value)) {
      let n = 2;
      while (seen.has(`${value}-${n}`)) n += 1;
      value = `${value}-${n}`;
    }
    seen.add(value);
    out.push({
      value,
      title: title || value,
      disabled: Boolean(item.disabled),
      lazy: item.lazy ?? defaultLazy,
    });
  });
  return out;
}

/** Shared accordion options for the React, vanilla and HTML renderers. */
export interface AccordionOptions {
  id?: string;
  items?: readonly DisclosureItemInput[];
  /** Controlled expanded values; external updates never fire the callback. */
  value?: readonly string[];
  /** Initial expanded values when uncontrolled. */
  defaultValue?: readonly string[];
  /** Allow several items open at once (default false). */
  multiple?: boolean;
  /** Allow collapsing the open item in single mode (default true). */
  collapsible?: boolean;
  disabled?: boolean;
  /** Default lazy mounting for items without their own `lazy` flag. */
  lazy?: boolean;
  onValueChange?: AccordionValueChange;
  /** Alias invoked with the same payload as `onValueChange`. */
  onChange?: AccordionValueChange;
  className?: string;
}

/** Shared collapsible options: one trigger controlling one panel. */
export interface CollapsibleOptions {
  id?: string;
  /** Trigger text; also the accessible name of the trigger button. */
  label?: string;
  /** Controlled open state; external updates never fire the callback. */
  open?: boolean;
  /** Initial open state when uncontrolled (default false). */
  defaultOpen?: boolean;
  disabled?: boolean;
  /**
   * Mount panel content on first open only; content is retained (hidden,
   * never unmounted) after that, including across rapid open/close cycles.
   */
  lazy?: boolean;
  /** Panel content (React/vanilla adapters also accept nodes). */
  children?: string;
  onOpenChange?: CollapsibleOpenChange;
  className?: string;
}

/**
 * Map shared accordion options to Zag machine props, composing the change
 * callbacks so adapters hand Zag a single `onValueChange`. A supplied
 * machine `id` is carried through so both adapters scope ids identically.
 * External `value` changes sync silently and never fire the callback.
 */
export function toAccordionProps(
  options: AccordionOptions,
  id?: string,
): Omit<AccordionMachineProps, "id"> & { id?: string } {
  const onValueChange: AccordionValueChange | undefined =
    options.onValueChange || options.onChange
      ? (value) => {
          const next = [...value];
          options.onValueChange?.(next);
          options.onChange?.(next);
        }
      : undefined;
  return {
    ...((id ?? options.id) ? { id: id ?? options.id } : {}),
    multiple: Boolean(options.multiple),
    collapsible: options.collapsible ?? true,
    ...(options.value !== undefined ? { value: [...options.value] } : {}),
    ...(options.defaultValue !== undefined
      ? { defaultValue: [...options.defaultValue] }
      : {}),
    ...(options.disabled !== undefined ? { disabled: options.disabled } : {}),
    ...(onValueChange ? { onValueChange: (d) => onValueChange(d.value) } : {}),
  };
}

/** Map shared collapsible options onto the accordion machine (one item). */
export function toCollapsibleProps(
  options: CollapsibleOptions,
  id?: string,
): Omit<AccordionMachineProps, "id"> & { id?: string } {
  const onOpenChange: CollapsibleOpenChange | undefined = options.onOpenChange
    ? (open) => {
        options.onOpenChange?.(open);
      }
    : undefined;
  return {
    ...((id ?? options.id) ? { id: id ?? options.id } : {}),
    multiple: false,
    collapsible: true,
    ...(options.open !== undefined
      ? { value: options.open ? [COLLAPSIBLE_PANEL_VALUE] : [] }
      : {}),
    ...(options.defaultOpen !== undefined
      ? { defaultValue: options.defaultOpen ? [COLLAPSIBLE_PANEL_VALUE] : [] }
      : {}),
    ...(options.disabled !== undefined ? { disabled: options.disabled } : {}),
    ...(onOpenChange
      ? {
          onValueChange: (d: { value: string[] }) =>
            onOpenChange(d.value.includes(COLLAPSIBLE_PANEL_VALUE)),
        }
      : {}),
  };
}

/** Next expanded values after toggling one item (single/multiple aware). */
export function toggleDisclosureValue(
  current: readonly string[],
  value: string,
  multiple: boolean,
  collapsible: boolean,
): string[] {
  const open = current.includes(value);
  if (!multiple) {
    if (open) return collapsible ? [] : [...current];
    return [value];
  }
  return open ? current.filter((v) => v !== value) : [...current, value];
}

const disclosureTokens = [
  "--accent",
  "--ink",
  "--muted",
  "--line",
  "--surface",
  "--subtle",
  "--radius",
  "--focus-ring",
  "--gap",
] as const;

export const disclosureSpecs = [
  spec({
    name: "Accordion",
    description:
      "A group of heading-button sections expanding one (or, with multiple, several) region at a time, bound to the Zag accordion machine. Arrow/Home/End move between enabled triggers; Enter/Space toggle through native button activation. Item values are stable keys across dynamic list edits, disabled items are skipped and cannot toggle, and closed content stays mounted but hidden (or lazy-mounts on first expansion and is then retained). Closing a panel that contains focus returns focus to its trigger.",
    parts: ["root", "item", "heading", "trigger", "indicator", "content"],
    props: {
      id: "string; machine scope id; generated when omitted",
      items:
        "array of {value?:string stable key, title:string trigger label, content?:string panel content, disabled?:boolean, lazy?:boolean}; value derives from title when omitted",
      value: "string[]; controlled expanded item values",
      defaultValue:
        "string[]; initial expanded values when uncontrolled (default [])",
      multiple: "boolean; allow several items open at once (default false)",
      collapsible:
        "boolean; allow collapsing the open item in single mode (default true)",
      disabled: "boolean; disables every trigger and blocks toggling",
      lazy: "boolean; default lazy mounting for items without their own lazy flag (default false)",
      onValueChange:
        "function; called with the expanded string[] once per transition",
      onChange: "function; alias for onValueChange with the same payload",
      className: "string; extra classes on the root element",
    },
    defaults: {
      multiple: false,
      collapsible: true,
      disabled: false,
      lazy: false,
    },
    slots: ["items[].content (panel content per item)"],
    states: ["open", "closed"],
    events: {
      valueChange:
        "string[]; expanded item values, fired once per user or programmatic transition, never for external controlled updates",
    },
    methods: ["setValue", "toggle", "expand", "collapse", "reset", "getValue"],
    accessibility:
      "Each trigger is a native button inside an h3 heading with aria-expanded and aria-controls referencing its region; each content region has role=region and aria-labelledby pointing at its trigger. ArrowDown/ArrowUp/Home/End move focus between enabled triggers, Enter/Space toggle natively, disabled triggers use the native disabled attribute and are skipped. Collapsing a panel holding focus moves focus back to its trigger.",
    form: "none",
    tokens: [...disclosureTokens],
    preferences: [],
    example: {
      items: [
        {
          value: "shipping",
          title: "Shipping",
          content: "Orders ship within two business days.",
        },
        {
          value: "returns",
          title: "Returns",
          content: "Returns are accepted within 30 days.",
        },
      ],
      defaultValue: ["shipping"],
      multiple: false,
      collapsible: true,
      disabled: false,
    },
    assertions: [
      "render",
      "a11y",
      "visual",
      "cleanup",
      "keyboard",
      "focus",
      "reduced-motion",
    ],
  }),
  spec({
    name: "Collapsible",
    description:
      "One trigger button connected to a single panel, bound to the shared Zag accordion machine as a single collapsible item. Controlled via open or uncontrolled via defaultOpen; panel content is retained hidden when closed, or lazy-mounted on first open when lazy is set (then retained). Closing while focus is inside the panel returns focus to the trigger, rapid toggles emit exactly one openChange per transition, and external open updates never emit.",
    parts: ["root", "trigger", "indicator", "content"],
    props: {
      id: "string; machine scope id; generated when omitted",
      label: "string; trigger text and its accessible name",
      open: "boolean; controlled open state",
      defaultOpen:
        "boolean; initial open state when uncontrolled (default false)",
      disabled: "boolean; disables the trigger and blocks toggling",
      lazy: "boolean; mount panel content on first open only, then retain it (default false)",
      children: "string | Node; panel content (ReactNode in React)",
      onOpenChange:
        "function; called with the open boolean once per transition",
      className: "string; extra classes on the root element",
    },
    defaults: { defaultOpen: false, disabled: false, lazy: false },
    slots: ["children (panel content)"],
    states: ["open", "closed"],
    events: {
      openChange:
        "boolean; open state, fired once per user or programmatic transition, never for external controlled updates",
    },
    methods: ["toggle", "setOpen", "reset", "getOpen"],
    accessibility:
      "Native button trigger with aria-expanded and aria-controls referencing the panel region (role=region, aria-labelledby the trigger). Enter/Space toggle through native activation. When the panel closes while focus is inside it, focus returns to the trigger instead of being lost to the hidden panel. Closed hidden content is removed from the accessibility tree by the hidden attribute.",
    form: "none",
    tokens: [...disclosureTokens],
    preferences: [],
    example: {
      label: "Delivery details",
      children: "Orders ship within two business days, tracked by email.",
      defaultOpen: false,
      disabled: false,
    },
    assertions: [
      "render",
      "a11y",
      "visual",
      "cleanup",
      "keyboard",
      "focus",
      "reduced-motion",
    ],
  }),
];
