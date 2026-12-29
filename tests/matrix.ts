import { AxeBuilder } from "@axe-core/playwright";
import pixelmatch from "pixelmatch";
import { PNG } from "pngjs";
import type { Locator, Page, TestInfo } from "@playwright/test";
import { REQUIRED_ASSERTIONS } from "../core/contract";
import { allTargets, mount, type Target } from "./parity";

export const TARGETS: readonly Target[] = allTargets;
export type Mounted = Awaited<ReturnType<typeof mount>>;

export interface SpecLike {
  name: string;
  parts: readonly string[];
  targets: readonly Target[];
  assertions?: readonly string[];
  events?: { [key: string]: string };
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
 * caption). Cross-target parity still requires these parts to be present
 * in every target or in none; they are merely not required when absent
 * from all targets for this example.
 */
export const OPTIONAL_PARTS: { [key: string]: readonly string[] } = {
  Button: ["icon"],
  NavItem: ["icon"],
  InboxRow: ["time"],
  Field: ["hint", "error"],
  TextField: ["hint", "error"],
  SelectField: ["hint", "error"],
  Metric: ["delta"],
  Workflow: ["label"],
};
const OPTIONAL_TRIGGERS: {
  [key: string]: { [key: string]: readonly string[] };
} = {
  Metric: { delta: ["change"] },
};

/** Declared parts that must render for this spec's example (root always). */
export function requiredPartsFor(spec: SpecLike): string[] {
  const optional = new Set(OPTIONAL_PARTS[spec.name] ?? []);
  const triggers = OPTIONAL_TRIGGERS[spec.name] ?? {};
  const supplied = (v: unknown): boolean =>
    v !== undefined && v !== null && v !== false && v !== "";
  return (spec.parts ?? []).filter((part) => {
    if (!optional.has(part)) return true;
    if (supplied(spec.example?.[part])) return true;
    return (triggers[part] ?? []).some((key) => {
      const v = spec.example?.[key];
      return typeof v === "number" ? Number.isFinite(v) : supplied(v);
    });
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
    rootEl
      .querySelectorAll("[id]")
      .forEach((node, i) => ids.set((node as HTMLElement).id, `#${i + 1}`));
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
    const found = Array.from(rootEl.querySelectorAll(selector));
    const elements: HTMLElement[] = [
      ...(rootEl.matches(selector) ? [rootEl] : []),
      ...(found as HTMLElement[]),
    ];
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
      const parts = Array.from(
        rootEl.querySelectorAll("[data-q-component],[data-q-part]"),
      ) as HTMLElement[];
      const elements: HTMLElement[] = [
        ...(rootEl.matches("[data-q-component],[data-q-part]") ? [rootEl] : []),
        ...parts,
      ];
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
    return Boolean(active && rootEl.contains(active));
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
    return Array.from(
      rootEl.querySelectorAll(selector) as NodeListOf<HTMLElement>,
    )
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
  const results = await new AxeBuilder({ page })
    .include("[data-q-parity-root]")
    .analyze();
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
}

export interface CollectOptions {
  width?: number;
  height?: number;
  rtl?: boolean;
  lang?: string;
  reducedMotion?: boolean;
  includeAxe?: boolean;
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
}

export async function collectPass(
  page: Page,
  spec: SpecLike,
  target: Target,
  opts: CollectOptions = {},
): Promise<TargetPass> {
  await prepare(page, {
    width: opts.width,
    height: opts.height,
    reducedMotion: opts.reducedMotion,
  });
  const mounted = await mount(page, target, spec.name, { ...spec.example });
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
    const semantic = await semanticSnapshot(mounted.root);
    const styles = await styleSnapshot(mounted.root);
    const partsPresent = await mounted.root.evaluate((el: HTMLElement) => [
      ...new Set(
        Array.from(el.querySelectorAll("[data-q-part]")).map(
          (n) => n.getAttribute("data-q-part") ?? "",
        ),
      ),
    ]);
    const screenshot = await captureScreenshot(page, mounted.root);
    const violations =
      opts.includeAxe === false ? [] : await axeViolations(page, mounted.root);
    const focus = await focusSnapshot(page, mounted.root);
    let events: unknown[] = [];
    try {
      events = await mounted.events();
    } catch {
      throw new Error(label + " events() failed");
    }
    return {
      target,
      semantic,
      styles,
      focus,
      violations,
      screenshot,
      events,
      partsPresent,
      dir: rtlDir,
      lang: rtlLang,
    };
  } finally {
    await destroyAndAssertCleanup(mounted, label);
  }
}
