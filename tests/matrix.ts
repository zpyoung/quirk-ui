import { AxeBuilder } from "@axe-core/playwright";
import pixelmatch from "pixelmatch";
import { PNG } from "pngjs";
import type { Locator, Page, TestInfo } from "@playwright/test";
import { REQUIRED_ASSERTIONS } from "../core/contract";
import { allTargets, mount, type NormalizedEvent, type Target } from "./parity";

export const TARGETS: readonly Target[] = allTargets;
export type Mounted = Awaited<ReturnType<typeof mount>>;

export interface SpecLike {
  name: string;
  parts: readonly string[];
  targets: readonly Target[];
  assertions?: readonly string[];
  events?: { [key: string]: string };
  props?: { [key: string]: string };
  methods?: readonly string[];
  slots?: readonly string[];
  states?: readonly string[];
  example: Record<string, unknown>;
}

export const DEFAULT_ASSERTIONS: readonly string[] = [...REQUIRED_ASSERTIONS];
const ASSERTION_ALIASES: Record<string, string> = {
  accessibility: "a11y",
  axe: "a11y",
  screenshot: "visual",
  teardown: "cleanup",
  destroy: "cleanup",
  destroyed: "cleanup",
  reducedMotion: "reduced-motion",
  "reduced motion": "reduced-motion",
};
export const SUPPORTED_ASSERTIONS = new Set([
  "render",
  "a11y",
  "visual",
  "cleanup",
  "semantic",
  "focus",
  "keyboard",
  "viewport",
  "rtl",
  "reduced-motion",
  "motion",
]);

export function normalizeAssertions(
  input?: readonly string[] | null,
): string[] {
  const raw = input && input.length > 0 ? input : DEFAULT_ASSERTIONS;
  return [...new Set(raw.map((a) => ASSERTION_ALIASES[a] ?? a))];
}
export function assertionsFor(spec: SpecLike): string[] {
  return normalizeAssertions(spec.assertions);
}

/**
 * Parts rendered only when the registry example supplies their trigger
 * (contract descriptions: Button/NavItem icon slot, InboxRow time,
 * Field/TextField/SelectField hint+error, Metric delta, Workflow label
 * caption, Dialog/Drawer description and Drawer footer, Popover
 * title/description/field, DatePicker/Calendar hint+error). A part is
 * required when the example supplies the part itself or one of its
 * trigger keys; an optional part with no supplied trigger (e.g.
 * Overlay's `slot`, which no adapter renders as a data-q-part) is never
 * required. Cross-target parity still requires optional parts to be
 * present in every target or in none; they are merely not required when
 * absent from all targets for this example.
 */
export const OPTIONAL_PARTS: { [key: string]: readonly string[] } = {
  Button: ["icon", "spinner"],
  IconButton: ["icon"],
  NavItem: ["icon"],
  InboxRow: ["time"],
  Link: ["icon", "external"],
  EmptyState: ["icon", "action"],
  Field: ["hint", "error"],
  TextField: ["hint", "error"],
  SelectField: ["hint", "error"],
  Textarea: ["hint"],
  Checkbox: ["hint"],
  RadioGroup: ["hint"],
  NumberInput: ["hint", "error"],
  RichTextEditor: ["hint", "error"],
  TagsInput: ["hint", "error"],
  FileUpload: ["hint"],
  DatePicker: ["hint", "error"],
  Calendar: ["hint", "error"],
  Metric: ["delta"],
  Workflow: ["label"],
  Dialog: ["description"],
  Drawer: ["description", "footer"],
  Popover: ["title", "description", "field"],
  Overlay: ["slot"],
};
const OPTIONAL_TRIGGERS: {
  [key: string]: { [key: string]: readonly string[] };
} = {
  Button: { spinner: ["loading"] },
  IconButton: { icon: ["close", "icon"] },
  Link: { external: ["target", "external"] },
  EmptyState: { action: ["actionLabel"] },
  Metric: { delta: ["change"] },
  Popover: { field: ["fieldLabel"] },
};

/**
 * Hidden/lazy parts that exist only once a component is explicitly open
 * (portalled backdrop/positioner/content, menu/listbox items, calendar
 * grid, drawer navigation). They are not required by the closed generic
 * example — requiring them there would either fail every target or
 * force implementations to keep hidden markup mounted — but the open
 * pass in matrix.spec.ts mounts each contract with its override and
 * then requires every part in this list (subject to the optional
 * triggers above) on every target, with semantic, style, focus,
 * keyboard, labeling and visual parity measured in the open state.
 * `openKeys` are the example props that mark the component open;
 * `override` is merged over the registry example for the open pass
 * (uncontrolled keys, so dismissal stays user-driven); `dismiss` is the
 * keyboard gesture that must close it again.
 */
export interface OpenContract {
  parts: readonly string[];
  openKeys: readonly string[];
  override: { [key: string]: unknown };
  dismiss: "escape" | "trigger" | "none";
  width?: number;
  height?: number;
}
export const OPEN_CONTRACTS: { [key: string]: OpenContract } = {
  Dialog: {
    parts: [
      "backdrop",
      "positioner",
      "content",
      "title",
      "description",
      "close",
    ],
    openKeys: ["open", "defaultOpen"],
    override: { defaultOpen: true },
    dismiss: "escape",
  },
  Drawer: {
    parts: [
      "backdrop",
      "positioner",
      "content",
      "header",
      "title",
      "description",
      "close",
      "body",
      "footer",
    ],
    openKeys: ["open", "defaultOpen"],
    override: { defaultOpen: true },
    dismiss: "escape",
  },
  Menu: {
    parts: [
      "positioner",
      "content",
      "item",
      "item-text",
      "item-indicator",
      "separator",
      "group",
      "group-label",
    ],
    openKeys: ["open", "defaultOpen"],
    override: { defaultOpen: true },
    dismiss: "escape",
  },
  Popover: {
    parts: [
      "positioner",
      "content",
      "arrow",
      "arrowTip",
      "title",
      "description",
      "closeTrigger",
      "field",
    ],
    openKeys: ["open", "defaultOpen"],
    override: { defaultOpen: true },
    dismiss: "escape",
  },
  Tooltip: {
    parts: ["positioner", "content", "arrow", "arrowTip"],
    openKeys: ["open", "defaultOpen"],
    override: { defaultOpen: true, disabled: false },
    dismiss: "none",
  },
  Combobox: {
    parts: [
      "positioner",
      "content",
      "list",
      "item",
      "itemText",
      "itemIndicator",
      "itemGroup",
      "itemGroupLabel",
    ],
    openKeys: ["open", "defaultOpen"],
    override: { defaultOpen: true },
    dismiss: "escape",
  },
  Select: {
    parts: [
      "positioner",
      "content",
      "list",
      "item",
      "itemText",
      "itemIndicator",
      "itemGroup",
      "itemGroupLabel",
    ],
    openKeys: ["open", "defaultOpen"],
    override: { defaultOpen: true },
    dismiss: "escape",
  },
  DatePicker: {
    parts: [
      "positioner",
      "content",
      "view-control",
      "prev",
      "next",
      "view-trigger",
      "table",
      "table-header",
      "table-body",
      "row",
      "weekday",
      "cell-wrap",
      "cell",
      "range-text",
    ],
    openKeys: ["open", "defaultOpen"],
    override: { defaultOpen: true },
    dismiss: "escape",
  },
  CommandPalette: {
    parts: [
      "backdrop",
      "positioner",
      "dialog",
      "title",
      "input",
      "close",
      "listbox",
      "group",
      "group-label",
      "option",
      "shortcut",
      "empty",
      "footer",
    ],
    openKeys: ["open", "defaultOpen"],
    override: { defaultOpen: true },
    dismiss: "escape",
  },
  Overlay: {
    parts: ["panel", "title", "body", "close"],
    openKeys: ["open", "defaultOpen"],
    override: { defaultOpen: true },
    dismiss: "escape",
  },
  Navbar: {
    parts: ["drawer-nav", "drawer-list"],
    openKeys: ["mobileOpen", "defaultMobileOpen"],
    override: { defaultMobileOpen: true },
    dismiss: "escape",
    width: 360,
    height: 800,
  },
  Collapsible: {
    parts: ["content"],
    openKeys: ["open", "defaultOpen"],
    override: { defaultOpen: true, lazy: true },
    dismiss: "trigger",
  },
  Disclosure: {
    parts: ["content"],
    openKeys: ["open", "defaultOpen"],
    override: { defaultOpen: true, lazy: true },
    dismiss: "trigger",
  },
};
export const OPEN_PARTS: { [key: string]: readonly string[] } =
  Object.fromEntries(
    Object.entries(OPEN_CONTRACTS).map(([name, contract]) => [
      name,
      contract.parts,
    ]),
  ) as { [key: string]: readonly string[] };

/** The effective example for a pass: registry example plus any override. */
export function effectiveExample(
  spec: SpecLike,
  override?: { [key: string]: unknown },
): { [key: string]: unknown } {
  return { ...(spec.example ?? {}), ...(override ?? {}) };
}

/**
 * Controlled keys of an open contract: `openKeys` that are not the
 * uncontrolled `default*` seeds (`open`/`mobileOpen` vs
 * `defaultOpen`/`defaultMobileOpen`).
 */
export function controlledKeysOf(contract: OpenContract): string[] {
  return contract.openKeys.filter((key) => !/^default/i.test(key));
}

/**
 * Effective example for the explicitly-open pass: the registry example
 * with controlled open keys removed and the contract override
 * (uncontrolled `default*` seeds) applied. A controlled `open: true`
 * inherited from an example makes Escape a mere close request — the
 * parent owns the state, so nothing closes and asserting dismissal
 * would be testing the wrong contract. Uncontrolled state is reset
 * deliberately here so the dismissal gesture is user-driven on every
 * target. (The fixture merges `spec.example` underneath mount options,
 * so `collectPass` also records the actually-mounted controlled state
 * from the mounted props for components whose example is controlled.)
 */
export function openExample(
  spec: SpecLike,
  contract: OpenContract,
): { [key: string]: unknown } {
  const example: { [key: string]: unknown } = { ...(spec.example ?? {}) };
  for (const key of controlledKeysOf(contract)) delete example[key];
  Object.assign(example, contract.override ?? {});
  for (const key of controlledKeysOf(contract)) delete example[key];
  return example;
}

/** True for a trace entry reporting the closed open state. */
function isClosedOpenEvent(entry: { name: string; detail: unknown }): boolean {
  const detail = entry.detail;
  const closedDetail =
    detail === false ||
    (detail !== null &&
      typeof detail === "object" &&
      "open" in detail &&
      detail.open === false);
  if (!closedDetail) return false;
  // Dialog/Drawer dispatch a cancelable `closeRequest` ({open:false,
  // reason}) BEFORE the actual close, followed by `openChange:false`.
  // A close *request* is not the final closed-state notification (it
  // may be vetoed), so close/request names never count here — only
  // the authoritative open-change emission does.
  if (/close|request/i.test(entry.name)) return false;
  return (
    /open/i.test(entry.name) || (detail !== null && typeof detail === "object")
  );
}

/** True when an example explicitly opens the component (contract openKeys). */
export function exampleIsOpen(
  name: string,
  example: { [key: string]: unknown } | undefined,
): boolean {
  const contract = OPEN_CONTRACTS[name];
  if (!contract || !example) return false;
  return contract.openKeys.some((key) => example[key] === true);
}

/**
 * Declared parts that must render for this spec's example (root always).
 * Optional parts require their trigger in the effective example; open
 * parts require the component to be explicitly open — inferred from the
 * example's openKeys unless `open` is passed (the open pass passes it
 * with the override merged into `example`).
 */
export function requiredPartsFor(
  spec: SpecLike,
  opts: { open?: boolean; example?: { [key: string]: unknown } } = {},
): string[] {
  const example = opts.example ?? spec.example ?? {};
  const optional = new Set(OPTIONAL_PARTS[spec.name] ?? []);
  const openParts = new Set(OPEN_PARTS[spec.name] ?? []);
  const open = opts.open ?? exampleIsOpen(spec.name, example);
  const triggers = OPTIONAL_TRIGGERS[spec.name] ?? {};
  const supplied = (v: unknown): boolean =>
    v !== undefined && v !== null && v !== false && v !== "";
  const triggered = (part: string): boolean => {
    if (supplied(example[part])) return true;
    return (triggers[part] ?? []).some((key) => {
      const v = example[key];
      return typeof v === "number" ? Number.isFinite(v) : supplied(v);
    });
  };
  return (spec.parts ?? []).filter((part) => {
    if (optional.has(part) && !triggered(part)) return false;
    if (openParts.has(part) && !open) return false;
    return true;
  });
}

export async function prepare(
  page: Page,
  opts: { width?: number; height?: number; reducedMotion?: boolean } = {},
): Promise<void> {
  await page.setViewportSize({
    width: opts.width ?? 1280,
    height: opts.height ?? 800,
  });
  await page.emulateMedia({
    reducedMotion: opts.reducedMotion ? "reduce" : "no-preference",
    colorScheme: "light",
  });
}

export async function settle(page: Page, root: Locator): Promise<void> {
  await page.evaluate(() => document.fonts.ready);
  await root.evaluate((el: HTMLElement) => {
    const doc = el.ownerDocument;
    if (!doc.getElementById("q-parity-motion-off")) {
      const style = doc.createElement("style");
      style.id = "q-parity-motion-off";
      style.textContent =
        "*,*::before,*::after{animation-duration:0.001ms!important;animation-delay:0s!important;transition-duration:0.001ms!important;transition-delay:0s!important;scroll-behavior:auto!important}";
      doc.head.appendChild(style);
    }
  });
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      }),
  );
}

export interface SemanticEntry {
  part: string;
  tag: string;
  role: string;
  type: string;
  name: string;
  text: string;
  state: string;
  disabled: boolean;
  checked: boolean | null;
  selected: boolean | null;
  expanded: boolean | null;
  pressed: boolean | null;
  value: string | null;
  tabIndex: number;
}

export async function semanticSnapshot(
  root: Locator,
): Promise<SemanticEntry[]> {
  return root.evaluate((rootEl: HTMLElement) => {
    const doc = rootEl.ownerDocument;
    const ids = new Map<string, string>();
    // Scope = fixture root plus scoped portal hosts outside it
    // (`.q-overlay-host`); a host inside the root is already covered by
    // the root queries. Root-then-host preserves document order.
    const scopeRoots: HTMLElement[] = [
      rootEl,
      ...(Array.from(doc.querySelectorAll(".q-overlay-host")).filter(
        (host) => !rootEl.contains(host),
      ) as HTMLElement[]),
    ];
    let idSeq = 0;
    for (const scopeRoot of scopeRoots) {
      if (scopeRoot.id) ids.set(scopeRoot.id, `#${++idSeq}`);
      scopeRoot
        .querySelectorAll("[id]")
        .forEach((node) => ids.set((node as HTMLElement).id, `#${++idSeq}`));
    }
    const resolve = (v: string | null): string =>
      !v
        ? ""
        : v
            .split(/\s+/)
            .filter(Boolean)
            .map((t) => ids.get(t) ?? t)
            .join(" ");
    const text = (el: Element): string =>
      (el.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 160);
    const accessibleName = (el: HTMLElement): string => {
      const ariaLabel = el.getAttribute("aria-label");
      if (ariaLabel) return ariaLabel.replace(/\s+/g, " ").trim();
      const labelledBy = el.getAttribute("aria-labelledby");
      if (labelledBy) {
        return labelledBy
          .split(/\s+/)
          .filter(Boolean)
          .map((id) => text(doc.getElementById(id) ?? el))
          .filter(Boolean)
          .join(" ");
      }
      const labels = (el as HTMLInputElement).labels;
      if (labels && labels.length > 0) return text(labels[0]);
      if (
        el instanceof HTMLInputElement &&
        /^(button|submit|reset)$/.test(el.type)
      )
        return el.value;
      if (el instanceof HTMLImageElement) return el.alt;
      if (/^(BUTTON|A|OPTION)$/.test(el.tagName) || el.hasAttribute("role"))
        return text(el);
      return "";
    };
    const boolAttr = (el: HTMLElement, attr: string): boolean | null => {
      const v = el.getAttribute(attr);
      return v === null ? null : v !== "false";
    };
    const selector =
      "[data-q-component],[data-q-part],button,a[href],input,select,textarea,[role],[tabindex],img";
    const elements: HTMLElement[] = scopeRoots.flatMap((scopeRoot) => [
      ...(scopeRoot.matches(selector) ? [scopeRoot] : []),
      ...(Array.from(scopeRoot.querySelectorAll(selector)) as HTMLElement[]),
    ]);
    return elements.map((el) => {
      const form = el as HTMLInputElement;
      return {
        part:
          el.getAttribute("data-q-part") ??
          el.getAttribute("data-q-component") ??
          el.tagName.toLowerCase(),
        tag: el.tagName.toLowerCase(),
        role: el.getAttribute("role") ?? "",
        type:
          el instanceof HTMLInputElement || el instanceof HTMLButtonElement
            ? (form.type ?? "")
            : "",
        name: accessibleName(el),
        text: text(el),
        state: resolve(el.getAttribute("data-state")),
        disabled:
          Boolean(form.disabled) || el.getAttribute("aria-disabled") === "true",
        checked:
          "checked" in form
            ? Boolean(form.checked)
            : boolAttr(el, "aria-checked"),
        selected:
          el instanceof HTMLOptionElement
            ? el.selected
            : boolAttr(el, "aria-selected"),
        expanded: boolAttr(el, "aria-expanded"),
        pressed: boolAttr(el, "aria-pressed"),
        value: "value" in form ? String(form.value ?? "") : null,
        tabIndex: el.tabIndex,
      } satisfies SemanticEntry;
    });
  });
}

export interface StyleEntry {
  part: string;
  width: number;
  height: number;
  styles: Record<string, string>;
}
export const VISUAL_PROPS = [
  "display",
  "direction",
  "position",
  "color",
  "background-color",
  "border-color",
  "border-width",
  "border-style",
  "border-radius",
  "font-family",
  "font-size",
  "font-weight",
  "font-style",
  "line-height",
  "letter-spacing",
  "text-align",
  "padding-top",
  "padding-right",
  "padding-bottom",
  "padding-left",
  "margin-top",
  "margin-right",
  "margin-bottom",
  "margin-left",
  "gap",
  "opacity",
  "visibility",
  "box-sizing",
  "flex-direction",
  "align-items",
  "justify-content",
  "overflow",
] as const;

export async function styleSnapshot(root: Locator): Promise<StyleEntry[]> {
  return root.evaluate(
    (rootEl: HTMLElement, props: readonly string[]) => {
      const scopeRoots: HTMLElement[] = [
        rootEl,
        ...(Array.from(
          rootEl.ownerDocument.querySelectorAll(".q-overlay-host"),
        ).filter((host) => !rootEl.contains(host)) as HTMLElement[]),
      ];
      const elements: HTMLElement[] = scopeRoots.flatMap((scopeRoot) => [
        ...(scopeRoot.matches("[data-q-component],[data-q-part]")
          ? [scopeRoot]
          : []),
        ...(Array.from(
          scopeRoot.querySelectorAll("[data-q-component],[data-q-part]"),
        ) as HTMLElement[]),
      ]);
      return elements.map((el) => {
        const cs = getComputedStyle(el);
        const rect = el.getBoundingClientRect();
        const styles: Record<string, string> = {};
        for (const prop of props)
          styles[prop] = cs.getPropertyValue(prop).replace(/\s+/g, " ").trim();
        return {
          part:
            el.getAttribute("data-q-part") ??
            el.getAttribute("data-q-component") ??
            el.tagName.toLowerCase(),
          width: Math.round(rect.width),
          height: Math.round(rect.height),
          styles,
        } satisfies StyleEntry;
      });
    },
    [...VISUAL_PROPS],
  );
}

export const FOCUSABLE_SELECTOR =
  'button:not([disabled]),[href],input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

export function focusableLocator(root: Locator): Locator {
  return root.locator(FOCUSABLE_SELECTOR);
}

export interface FocusEntry {
  part: string;
  tag: string;
  role: string;
  type: string;
  name: string;
  tabIndex: number;
}
export interface FocusSnapshot {
  order: FocusEntry[];
  first: FocusEntry | null;
  afterTab: FocusEntry | null;
}

async function describeActive(
  page: Page,
  root: Locator,
): Promise<FocusEntry | null> {
  const info = await page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    if (!el || el === document.body) return null;
    return {
      part:
        el.getAttribute("data-q-part") ??
        el.getAttribute("data-q-component") ??
        el.tagName.toLowerCase(),
      tag: el.tagName.toLowerCase(),
      role: el.getAttribute("role") ?? "",
      type: (el as HTMLInputElement).type ?? "",
      name: (
        el.getAttribute("aria-label") ??
        (el.textContent ?? "").replace(/\s+/g, " ").trim()
      ).slice(0, 160),
      tabIndex: el.tabIndex,
    } satisfies FocusEntry;
  });
  if (!info) return null;
  const inside = await root.evaluate((rootEl: HTMLElement) => {
    const active = rootEl.ownerDocument.activeElement as HTMLElement | null;
    return Boolean(
      active &&
      (rootEl.contains(active) || active.closest(".q-overlay-host") !== null),
    );
  });
  return inside ? info : null;
}

export async function focusSnapshot(
  page: Page,
  root: Locator,
): Promise<FocusSnapshot> {
  const order = await root.evaluate((rootEl: HTMLElement, selector: string) => {
    // Real sequential focus order: positive tabindex ascending first,
    // then tabindex=0/native controls in DOM order (stable for ties).
    const describe = (el: HTMLElement): FocusEntry => ({
      part:
        el.getAttribute("data-q-part") ??
        el.getAttribute("data-q-component") ??
        el.tagName.toLowerCase(),
      tag: el.tagName.toLowerCase(),
      role: el.getAttribute("role") ?? "",
      type: (el as HTMLInputElement).type ?? "",
      name: (
        el.getAttribute("aria-label") ??
        (el.textContent ?? "").replace(/\s+/g, " ").trim()
      ).slice(0, 160),
      tabIndex: el.tabIndex,
    });
    const scopeRoots: HTMLElement[] = [
      rootEl,
      ...(Array.from(
        rootEl.ownerDocument.querySelectorAll(".q-overlay-host"),
      ).filter((host) => !rootEl.contains(host)) as HTMLElement[]),
    ];
    return scopeRoots
      .flatMap((scopeRoot) => [
        ...(scopeRoot.matches(selector) ? [scopeRoot] : []),
        ...(Array.from(scopeRoot.querySelectorAll(selector)) as HTMLElement[]),
      ])
      .filter(
        (el) =>
          el.tabIndex >= 0 &&
          getComputedStyle(el).display !== "none" &&
          getComputedStyle(el).visibility !== "hidden",
      )
      .map(describe);
  }, FOCUSABLE_SELECTOR);
  // Real sequential focus order: positive tabindex ascending first, then
  // tabindex=0/native controls in DOM order (Array.sort is stable for ties;
  // the in-page query above already dropped tabindex=-1/hidden elements).
  const focusKey = (t: number): number => (t ? t : Number.MAX_SAFE_INTEGER);
  order.sort((a, b) => focusKey(a.tabIndex) - focusKey(b.tabIndex));
  let first: FocusEntry | null = null;
  let afterTab: FocusEntry | null = null;
  if (order.length > 0) {
    await page.evaluate(() =>
      (document.activeElement as HTMLElement | null)?.blur?.(),
    );
    await page.keyboard.press("Tab");
    first = await describeActive(page, root);
    await page.keyboard.press("Tab");
    afterTab = await describeActive(page, root);
    await page.evaluate(() =>
      (document.activeElement as HTMLElement | null)?.blur?.(),
    );
  }
  return { order, first, afterTab };
}

export interface AxeIssue {
  id: string;
  impact: string;
  help: string;
  targets: string[];
}

export async function axeViolations(
  page: Page,
  root: Locator,
): Promise<AxeIssue[]> {
  await root.evaluate((el: HTMLElement) =>
    el.setAttribute("data-q-parity-root", ""),
  );
  const builder = new AxeBuilder({ page }).include("[data-q-parity-root]");
  // Portal hosts outside the root (scoped `.q-overlay-host` elements)
  // belong to the current mount between destroy calls, so open portal
  // content is scanned with the same strictness as in-root content.
  const hostCount = await page.evaluate(
    () => document.querySelectorAll(".q-overlay-host").length,
  );
  if (hostCount > 0) builder.include(".q-overlay-host");
  const results = await builder.analyze();
  return results.violations.map((v) => ({
    id: v.id,
    impact: v.impact ?? "unknown",
    help: v.help,
    targets: v.nodes.flatMap((n) =>
      n.target.map((t) => (Array.isArray(t) ? t.join(" ") : String(t))),
    ),
  }));
}

export async function assertAxeClean(
  page: Page,
  root: Locator,
  label: string,
): Promise<void> {
  const violations = await axeViolations(page, root);
  if (violations.length > 0) {
    const detail = violations
      .map(
        (v) => `  - [${v.impact}] ${v.id}: ${v.help} (${v.targets.join(", ")})`,
      )
      .join("\n");
    throw new Error(`axe violations for ${label}:\n${detail}`);
  }
}

function diffRecords(
  label: string,
  a: unknown,
  b: unknown,
  path = "",
): string[] {
  const lines: string[] = [];
  if (a === b) return lines;
  if (
    typeof a !== "object" ||
    typeof b !== "object" ||
    a === null ||
    b === null ||
    Array.isArray(a) !== Array.isArray(b)
  ) {
    lines.push(
      `${label}${path} ${JSON.stringify(path ? a : a)} !== ${JSON.stringify(b)}`,
    );
    return lines;
  }
  const keys = [
    ...new Set([...Object.keys(a as object), ...Object.keys(b as object)]),
  ];
  for (const key of keys) {
    const av = (a as Record<string, unknown>)[key];
    const bv = (b as Record<string, unknown>)[key];
    if (av !== bv)
      lines.push(...diffRecords(label, av, bv, path ? `${path}.${key}` : key));
  }
  if (lines.length === 0 && JSON.stringify(a) !== JSON.stringify(b))
    lines.push(`${label}${path} differs`);
  return lines;
}

export function assertSemanticParity(
  a: SemanticEntry[],
  b: SemanticEntry[],
  label: string,
): void {
  const lines: string[] = [];
  if (a.length !== b.length)
    lines.push(`semantic entry count ${a.length} !== ${b.length}`);
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    for (const line of diffRecords(
      `semantic[${i}] (${a[i].part}/${a[i].tag})`,
      a[i],
      b[i],
    ))
      lines.push(line);
  }
  if (lines.length > 0)
    throw new Error(`semantic mismatch for ${label}:\n${lines.join("\n")}`);
}

export function assertStyleParity(
  a: StyleEntry[],
  b: StyleEntry[],
  label: string,
): void {
  const lines: string[] = [];
  if (a.length !== b.length)
    lines.push(`styled part count ${a.length} !== ${b.length}`);
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    if (Math.abs(a[i].width - b[i].width) > 1)
      lines.push(`${a[i].part} width ${a[i].width}px !== ${b[i].width}px`);
    if (Math.abs(a[i].height - b[i].height) > 1)
      lines.push(`${a[i].part} height ${a[i].height}px !== ${b[i].height}px`);
    for (const line of diffRecords(
      `computed style ${a[i].part}`,
      a[i].styles,
      b[i].styles,
    ))
      lines.push(line);
  }
  if (lines.length > 0)
    throw new Error(
      `computed style mismatch for ${label}:\n${lines.join("\n")}`,
    );
}

export function assertFocusParity(
  a: FocusSnapshot,
  b: FocusSnapshot,
  label: string,
): void {
  const lines = diffRecords("focus order", a.order, b.order).concat(
    diffRecords("focus first", a.first, b.first),
    diffRecords("focus after Tab", a.afterTab, b.afterTab),
  );
  if (lines.length > 0)
    throw new Error(`focus mismatch for ${label}:\n${lines.join("\n")}`);
}

export async function captureScreenshot(
  page: Page,
  root: Locator,
): Promise<Buffer> {
  await settle(page, root);
  return root.screenshot({ animations: "disabled", caret: "hide" });
}

export interface VisualDiff {
  mismatches: number;
  allowed: number;
  width: number;
  height: number;
  diffPng: Buffer;
}

export function compareScreenshots(
  actual: Buffer,
  expected: Buffer,
  opts: { threshold?: number; allowed?: number } = {},
): VisualDiff {
  const a = PNG.sync.read(actual);
  const b = PNG.sync.read(expected);
  if (a.width !== b.width || a.height !== b.height) {
    throw new Error(
      `screenshot size mismatch ${a.width}x${a.height} !== ${b.width}x${b.height} (normalized component capture)`,
    );
  }
  const diff = new PNG({ width: a.width, height: a.height });
  const mismatches = pixelmatch(a.data, b.data, diff.data, a.width, a.height, {
    threshold: opts.threshold ?? 0.15,
    includeAA: false,
    alpha: 0.15,
  });
  const allowed =
    opts.allowed ?? Math.max(8, Math.floor(a.width * a.height * 0.001));
  return {
    mismatches,
    allowed,
    width: a.width,
    height: a.height,
    diffPng: PNG.sync.write(diff),
  };
}

export async function assertVisualParity(
  actual: Buffer,
  expected: Buffer,
  label: string,
  testInfo?: Pick<TestInfo, "attach">,
): Promise<void> {
  const result = compareScreenshots(actual, expected);
  if (result.mismatches > result.allowed) {
    if (testInfo) {
      await testInfo.attach(`${label} diff`, {
        body: result.diffPng,
        contentType: "image/png",
      });
      await testInfo.attach(`${label} actual`, {
        body: actual,
        contentType: "image/png",
      });
      await testInfo.attach(`${label} expected`, {
        body: expected,
        contentType: "image/png",
      });
    }
    throw new Error(
      `screenshot pixel mismatch for ${label}: ${result.mismatches} mismatched pixels > allowed ${result.allowed} (${result.width}x${result.height}, threshold 0.15)`,
    );
  }
}

export async function destroyAndAssertCleanup(
  mounted: Mounted,
  label: string,
): Promise<void> {
  await mounted.destroy();
  await mounted.destroy();
  const remaining = await mounted.page.evaluate(
    () => document.querySelectorAll("[data-q-component]").length,
  );
  if (remaining !== 0) {
    throw new Error(
      `cleanup failed for ${label}: ${remaining} [data-q-component] element(s) remain after repeated destroy()`,
    );
  }
  const wrapperChildren = await mounted.page.evaluate(
    () => document.querySelectorAll(".q-ui [data-q-component]").length,
  );
  if (wrapperChildren !== 0) {
    throw new Error(
      `cleanup failed for ${label}: component markup remains inside .q-ui wrapper after destroy()`,
    );
  }
  const portalHosts = await mounted.page.evaluate(
    () => document.querySelectorAll(".q-overlay-host").length,
  );
  if (portalHosts !== 0) {
    throw new Error(
      `cleanup failed for ${label}: ${portalHosts} scoped portal host(s) remain after repeated destroy()`,
    );
  }
}

export interface CollectOptions {
  width?: number;
  height?: number;
  rtl?: boolean;
  lang?: string;
  reducedMotion?: boolean;
  includeAxe?: boolean;
  /** Mount the spec's OPEN_CONTRACTS override and verify the open state. */
  open?: boolean;
}

export interface TargetPass {
  target: Target;
  semantic: SemanticEntry[];
  styles: StyleEntry[];
  focus: FocusSnapshot;
  violations: AxeIssue[];
  screenshot: Buffer;
  events: unknown[];
  partsPresent: string[];
  dir: string | null;
  lang: string | null;
  /** Open pass only: unresolved/empty labeling references in scope. */
  labelingProblems?: string[];
  /** Open pass only: a keyboard/focus surface exists inside the open content. */
  openFocus?: boolean;
  /** Open pass only: keyboard dismissal closed the component (null when not dismissible). */
  dismissed?: boolean | null;
  /** Open pass only: events emitted by the dismissal gesture. */
  dismissEvents?: unknown[];
  /** Open pass only: trace entries emitted by the dismissal gesture. */
  dismissTrace?: NormalizedEvent[];
  /** Open pass only: actually mounted with a controlled open prop. */
  controlledOpen?: boolean;
  /** Open pass only: the gesture emitted a closed open-change event. */
  dismissEmitted?: boolean;
  /** Open pass only: count of closed open-change events from the gesture. */
  dismissClosedEvents?: number;
  /** Open pass only: still open after the gesture (controlled state). */
  stillOpenAfterDismiss?: boolean;
}

export async function collectPass(
  page: Page,
  spec: SpecLike,
  target: Target,
  opts: CollectOptions = {},
): Promise<TargetPass> {
  const contract = opts.open ? OPEN_CONTRACTS[spec.name] : undefined;
  if (opts.open && !contract) {
    throw new Error(
      `${spec.name} (${target}): open pass requested but no OPEN_CONTRACTS entry exists for this component`,
    );
  }
  await prepare(page, {
    width: opts.width ?? contract?.width,
    height: opts.height ?? contract?.height,
    reducedMotion: opts.reducedMotion,
  });
  const mounted = await mount(
    page,
    target,
    spec.name,
    contract ? openExample(spec, contract) : { ...spec.example },
  );
  const label = `${spec.name} (${target})`;
  try {
    if (opts.rtl) {
      await mounted.root.evaluate((el: HTMLElement, lang: string) => {
        el.setAttribute("dir", "rtl");
        el.setAttribute("lang", lang);
      }, opts.lang ?? "ar");
    }
    // parity.mount has no dir/lang parameter, so RTL/lang are applied to
    // the isolated root above and verified here before any snapshot.
    let rtlDir: string | null = null;
    let rtlLang: string | null = null;
    if (opts.rtl) {
      const attrs = await mounted.root.evaluate((el: HTMLElement) => ({
        dir: el.getAttribute("dir"),
        lang: el.getAttribute("lang"),
      }));
      rtlDir = attrs.dir;
      rtlLang = attrs.lang;
    }
    await settle(page, mounted.root);
    const rendered = await mounted.root.evaluate(
      (el: HTMLElement, name: string) =>
        name === "QuirkProvider"
          ? el.childElementCount > 0 || (el.textContent ?? "").trim().length > 0
          : Boolean(
              el.querySelector("[data-q-component]") ||
              el.matches("[data-q-component]"),
            ),
      spec.name,
    );
    if (!rendered)
      throw new Error(
        `${label} did not render a [data-q-component] inside the isolated .q-ui root`,
      );
    // Open transitions and portal mounts are asynchronous (Zag/React
    // state, positioning, portal host creation): wait until an open
    // part is actually visible in the root or a scoped portal host
    // before snapshotting, instead of sampling once after settle.
    // Shared with the fresh-mount focus probe for Escape contracts.
    // "Visible" below requires a non-zero client rect: Zag positioners
    // are zero-area anchor wrappers around absolutely-positioned
    // content, so getClientRects().length > 0 alone counted an
    // invisible wrapper as a visible open part (even after dismissal).
    // Structural wrappers (positioner/backdrop) never count as open
    // content on their own: genuinely rendered content must be visible
    // before dismissal and gone after it.
    const waitForOpenParts = async (): Promise<void> => {
      if (!contract) return;
      await page
        .waitForFunction(
          (openParts: readonly string[]) => {
            const rootEl = document.querySelector("#q-fixture-root");
            if (!rootEl) return false;
            const scopeRoots: HTMLElement[] = [
              rootEl as HTMLElement,
              ...(Array.from(
                document.querySelectorAll(".q-overlay-host"),
              ).filter((host) => !rootEl.contains(host)) as HTMLElement[]),
            ];
            const visible = (el: Element): boolean => {
              const cs = getComputedStyle(el);
              return (
                Array.from(el.getClientRects()).some(
                  (rect) => rect.width > 0 && rect.height > 0,
                ) &&
                cs.display !== "none" &&
                cs.visibility !== "hidden"
              );
            };
            const contentParts = openParts.filter(
              (part) => part !== "positioner" && part !== "backdrop",
            );
            return scopeRoots.some((scopeRoot) =>
              contentParts.some((part) =>
                Array.from(
                  scopeRoot.querySelectorAll(`[data-q-part="${part}"]`),
                ).some(visible),
              ),
            );
          },
          contract.parts,
          { timeout: 5_000 },
        )
        .catch(() => undefined);
    };
    await waitForOpenParts();
    const semantic = await semanticSnapshot(mounted.root);
    const styles = await styleSnapshot(mounted.root);
    if (contract) {
      const openState = await mounted.root.evaluate(
        (rootEl: HTMLElement, openParts: readonly string[]) => {
          const scopeRoots: HTMLElement[] = [
            rootEl,
            ...(Array.from(
              rootEl.ownerDocument.querySelectorAll(".q-overlay-host"),
            ).filter((host) => !rootEl.contains(host)) as HTMLElement[]),
          ];
          const contentParts = openParts.filter(
            (part) => part !== "positioner" && part !== "backdrop",
          );
          const anyVisibleOpenPart = scopeRoots.some((scopeRoot) =>
            contentParts.some((part) =>
              Array.from(
                scopeRoot.querySelectorAll(`[data-q-part="${part}"]`),
              ).some(
                (el) =>
                  Array.from(el.getClientRects()).some(
                    (rect) => rect.width > 0 && rect.height > 0,
                  ) &&
                  getComputedStyle(el).display !== "none" &&
                  getComputedStyle(el).visibility !== "hidden",
              ),
            ),
          );
          return { anyVisibleOpenPart };
        },
        contract.parts,
      );
      if (!openState.anyVisibleOpenPart) {
        throw new Error(
          `${label} did not reach the explicitly open state (no visible open part of [${contract.parts.join(", ")}] in the root or its scoped portal hosts)`,
        );
      }
    }
    const partsPresent = await mounted.root.evaluate((el: HTMLElement) => {
      const scopeRoots: HTMLElement[] = [
        el,
        ...(Array.from(
          el.ownerDocument.querySelectorAll(".q-overlay-host"),
        ).filter((host) => !el.contains(host)) as HTMLElement[]),
      ];
      return [
        ...new Set(
          scopeRoots.flatMap((scopeRoot) =>
            Array.from(scopeRoot.querySelectorAll("[data-q-part]")).map(
              (n) => n.getAttribute("data-q-part") ?? "",
            ),
          ),
        ),
      ];
    });
    // Open portal content can live outside the root box, so the open
    // pass compares full-viewport captures (same size on every target).
    const screenshot = contract
      ? await page.screenshot({ animations: "disabled", caret: "hide" })
      : await captureScreenshot(page, mounted.root);
    const violations =
      opts.includeAxe === false ? [] : await axeViolations(page, mounted.root);
    // True initial emissions: capture BEFORE the focus probe. Probing
    // focus is a real interaction (Tab into Tabs/TreeView emits
    // value/focusedValue changes on react); those are probe effects,
    // not initial-render emissions, and must not be treated as such.
    let initialEvents: unknown[];
    try {
      initialEvents = await mounted.events();
    } catch {
      throw new Error(label + " events() failed");
    }
    const events = initialEvents;
    // Escape-dismissed layers (Dialog/Drawer/Menu/Popover/Combobox/
    // Select/DatePicker/CommandPalette/Overlay/Navbar) close on
    // focus-out: the Tab/blur focus probe would dismiss them BEFORE
    // the Escape assertion runs, exercising the gesture against an
    // already-closed layer (production `defaultOpen` + Escape works;
    // the probe itself was the bug). For those contracts, verify
    // dismissal from this pristine open mount first — initial events
    // above were captured before any Tab/focus probe — and run the
    // real Tab probe afterwards on a fresh open mount (below), so
    // keyboard focusability in the open state is still measured.
    let focus: FocusSnapshot | undefined;
    if (contract?.dismiss !== "escape") {
      focus = await focusSnapshot(page, mounted.root);
    }
    let labelingProblems: string[] | undefined;
    let openFocus: boolean | undefined;
    let dismissed: boolean | null | undefined;
    let dismissEvents: unknown[] | undefined;
    let dismissTrace: NormalizedEvent[] | undefined;
    let controlledOpen: boolean | undefined;
    let dismissEmitted: boolean | undefined;
    let dismissClosedEvents: number | undefined;
    let stillOpenAfterDismiss: boolean | undefined;
    if (contract) {
      const openChecks = await mounted.root.evaluate(
        (rootEl: HTMLElement, focusableSel: string) => {
          const doc = rootEl.ownerDocument;
          const scopeRoots: HTMLElement[] = [
            rootEl,
            ...(Array.from(doc.querySelectorAll(".q-overlay-host")).filter(
              (host) => !rootEl.contains(host),
            ) as HTMLElement[]),
          ];
          const visible = (el: Element): boolean => {
            const cs = getComputedStyle(el);
            return (
              Array.from(el.getClientRects()).some(
                (rect) => rect.width > 0 && rect.height > 0,
              ) &&
              cs.display !== "none" &&
              cs.visibility !== "hidden"
            );
          };
          const inScope: Element[] = scopeRoots.flatMap((scopeRoot) => [
            scopeRoot,
            ...Array.from(scopeRoot.querySelectorAll("*")),
          ]);
          const problems: string[] = [];
          for (const el of inScope) {
            if (!visible(el)) continue;
            const part =
              el.getAttribute("data-q-part") ?? el.tagName.toLowerCase();
            const refs: [string, boolean][] = [
              ["aria-labelledby", true],
              ["aria-describedby", false],
              ["aria-controls", false],
              ["aria-activedescendant", false],
            ];
            for (const [attr, needsText] of refs) {
              const value = el.getAttribute(attr);
              if (!value) continue;
              for (const id of value.split(/\s+/).filter(Boolean)) {
                const targetEl = doc.getElementById(id);
                if (!targetEl) {
                  problems.push(`${part} ${attr} -> #${id} does not resolve`);
                } else if (needsText && !(targetEl.textContent ?? "").trim()) {
                  problems.push(`${part} ${attr} -> #${id} is empty`);
                }
              }
            }
          }
          const containerParts = [
            "content",
            "dialog",
            "panel",
            "list",
            "positioner",
            "body",
            "drawer-nav",
          ];
          const containers = inScope.filter(
            (el) =>
              visible(el) &&
              containerParts.includes(el.getAttribute("data-q-part") ?? ""),
          );
          const hasVisibleMatch = (container: Element, selector: string) =>
            Array.from(container.querySelectorAll(selector)).some((el) =>
              visible(el),
            );
          const hasOpenFocus = containers.some(
            (container) =>
              visible(container) &&
              (container.matches(focusableSel) ||
                (container as HTMLElement).tabIndex === -1 ||
                container.matches("[aria-activedescendant]") ||
                hasVisibleMatch(container, focusableSel) ||
                hasVisibleMatch(container, '[tabindex="-1"]') ||
                hasVisibleMatch(container, "[aria-activedescendant]")),
          );
          const activeDescendant = inScope.some(
            (el) => visible(el) && el.hasAttribute("aria-activedescendant"),
          );
          const triggerFocusable = inScope.some(
            (el) =>
              visible(el) &&
              el.getAttribute("data-q-part") === "trigger" &&
              el.matches(focusableSel),
          );
          return {
            problems,
            hasOpenFocus: hasOpenFocus || activeDescendant || triggerFocusable,
          };
        },
        FOCUSABLE_SELECTOR,
      );
      labelingProblems = openChecks.problems;
      openFocus = openChecks.hasOpenFocus;
      if (contract.dismiss !== "none") {
        const focused = await mounted.root.evaluate(
          (
            rootEl: HTMLElement,
            args: {
              dismiss: string;
              focusableSel: string;
              containerParts: readonly string[];
            },
          ) => {
            const scopeRoots: HTMLElement[] = [
              rootEl,
              ...(Array.from(
                rootEl.ownerDocument.querySelectorAll(".q-overlay-host"),
              ).filter((host) => !rootEl.contains(host)) as HTMLElement[]),
            ];
            const visible = (el: Element): boolean => {
              const cs = getComputedStyle(el);
              return (
                Array.from(el.getClientRects()).some(
                  (rect) => rect.width > 0 && rect.height > 0,
                ) &&
                cs.display !== "none" &&
                cs.visibility !== "hidden"
              );
            };
            const inScope: HTMLElement[] = scopeRoots.flatMap((scopeRoot) => [
              scopeRoot,
              ...(Array.from(scopeRoot.querySelectorAll("*")) as HTMLElement[]),
            ]);
            const byPart = (part: string): HTMLElement | undefined =>
              inScope.find(
                (el) => el.getAttribute("data-q-part") === part && visible(el),
              );
            const focusEl = (el: HTMLElement | undefined): boolean => {
              if (!el) return false;
              el.focus();
              return rootEl.ownerDocument.activeElement === el;
            };
            if (args.dismiss === "trigger" && focusEl(byPart("trigger")))
              return true;
            const textInput = inScope.find(
              (el) =>
                visible(el) &&
                (el.getAttribute("role") === "combobox" ||
                  el.getAttribute("data-q-part") === "input") &&
                el.matches(args.focusableSel),
            );
            if (focusEl(textInput)) return true;
            const containers = inScope.filter(
              (el) =>
                visible(el) &&
                args.containerParts.includes(
                  el.getAttribute("data-q-part") ?? "",
                ),
            );
            for (const container of containers) {
              const inside = container.querySelector(
                `${args.focusableSel}, [tabindex="-1"]`,
              ) as HTMLElement | null;
              if (inside && visible(inside) && focusEl(inside)) return true;
            }
            if (focusEl(byPart("trigger"))) return true;
            const first = inScope.find(
              (el) => visible(el) && el.matches(args.focusableSel),
            );
            return focusEl(first);
          },
          {
            dismiss: contract.dismiss,
            focusableSel: FOCUSABLE_SELECTOR,
            containerParts: [
              "content",
              "dialog",
              "panel",
              "list",
              "positioner",
              "body",
              "drawer-nav",
            ],
          },
        );
        if (!focused) {
          throw new Error(
            `${label} open state has no focusable element to dismiss from`,
          );
        }
        // Slice dismissal emissions from the count taken immediately
        // before the gesture (after refocusing the dismissal target):
        // focus-probe and refocus events are not dismissal emissions.
        await settle(page, mounted.root);
        const preDismissTrace = await mounted.trace();
        const preDismissCount = preDismissTrace.length;
        await page.keyboard.press(
          contract.dismiss === "trigger" ? "Enter" : "Escape",
        );
        // Close transitions and portal unmounts are asynchronous on
        // some targets (React/Zag state): poll until the open parts,
        // expanded state, and open data-state have all cleared in the
        // root and scoped portal hosts, instead of sampling once.
        await page
          .waitForFunction(
            (openParts: readonly string[]) => {
              const rootEl = document.querySelector("#q-fixture-root");
              if (!rootEl) return false;
              const scopeRoots: HTMLElement[] = [
                rootEl as HTMLElement,
                ...(Array.from(
                  document.querySelectorAll(".q-overlay-host"),
                ).filter((host) => !rootEl.contains(host)) as HTMLElement[]),
              ];
              const inScope: Element[] = scopeRoots.flatMap((scopeRoot) => [
                scopeRoot,
                ...Array.from(scopeRoot.querySelectorAll("*")),
              ]);
              const anyVisibleOpenPart = inScope.some((el) => {
                const part = el.getAttribute("data-q-part") ?? "";
                return (
                  openParts.includes(part) &&
                  part !== "positioner" &&
                  part !== "backdrop" &&
                  Array.from(el.getClientRects()).some(
                    (rect) => rect.width > 0 && rect.height > 0,
                  ) &&
                  getComputedStyle(el).display !== "none" &&
                  getComputedStyle(el).visibility !== "hidden"
                );
              });
              const expandedTrue = inScope.some(
                (el) => el.getAttribute("aria-expanded") === "true",
              );
              const stateOpen = inScope.some((el) => {
                const state = el.getAttribute("data-state") ?? "";
                return state === "open" || state === "modal";
              });
              return !anyVisibleOpenPart && !expandedTrue && !stateOpen;
            },
            contract.parts,
            { timeout: 5_000 },
          )
          .catch(() => undefined);
        await settle(page, mounted.root);
        const after = await mounted.root.evaluate(
          (rootEl: HTMLElement, openParts: readonly string[]) => {
            const scopeRoots: HTMLElement[] = [
              rootEl,
              ...(Array.from(
                rootEl.ownerDocument.querySelectorAll(".q-overlay-host"),
              ).filter((host) => !rootEl.contains(host)) as HTMLElement[]),
            ];
            const inScope: Element[] = scopeRoots.flatMap((scopeRoot) => [
              scopeRoot,
              ...Array.from(scopeRoot.querySelectorAll("*")),
            ]);
            const anyVisibleOpenPart = inScope.some((el) => {
              const part = el.getAttribute("data-q-part") ?? "";
              return (
                openParts.includes(part) &&
                part !== "positioner" &&
                part !== "backdrop" &&
                Array.from(el.getClientRects()).some(
                  (rect) => rect.width > 0 && rect.height > 0,
                ) &&
                getComputedStyle(el).display !== "none" &&
                getComputedStyle(el).visibility !== "hidden"
              );
            });
            const expandedTrue = inScope.some(
              (el) => el.getAttribute("aria-expanded") === "true",
            );
            const stateOpen = inScope.some((el) => {
              const state = el.getAttribute("data-state") ?? "";
              return state === "open" || state === "modal";
            });
            return {
              closed: !anyVisibleOpenPart && !expandedTrue && !stateOpen,
            };
          },
          contract.parts,
        );
        const allTrace = await mounted.trace();
        dismissTrace = allTrace.slice(preDismissCount);
        dismissEvents = dismissTrace.map((entry) => entry.detail);
        dismissClosedEvents = dismissTrace.filter(isClosedOpenEvent).length;
        dismissEmitted = dismissClosedEvents > 0;
        controlledOpen = controlledKeysOf(contract).some(
          (key) => mounted.props[key] === true,
        );
        stillOpenAfterDismiss = !after.closed;
        dismissed = after.closed && dismissEmitted;
      }
    }
    if (!focus && contract && contract.dismiss === "escape") {
      // Fresh open mount for the deferred Tab/blur probe (see above):
      // dismissal was already verified on the pristine mount, so the
      // probe may Tab out of / blur the layer here without masking
      // the Escape result. The fixture mount destroys the previous
      // instance and resets its trace; safe because every dismissal
      // result above was already captured from the first mount, and
      // the `finally` cleanup destroys this second mount.
      const fresh = await mount(
        page,
        target,
        spec.name,
        openExample(spec, contract),
      );
      await settle(page, fresh.root);
      await waitForOpenParts();
      focus = await focusSnapshot(page, fresh.root);
    }
    return {
      target,
      semantic,
      styles,
      focus: focus ?? (await focusSnapshot(page, mounted.root)),
      violations,
      screenshot,
      events,
      partsPresent,
      dir: rtlDir,
      lang: rtlLang,
      labelingProblems,
      openFocus,
      dismissed,
      dismissEvents,
      dismissTrace,
      controlledOpen,
      dismissEmitted,
      dismissClosedEvents,
      stillOpenAfterDismiss,
    };
  } finally {
    await destroyAndAssertCleanup(mounted, label);
  }
}
