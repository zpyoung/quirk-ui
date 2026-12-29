import { mount, type Handle } from "../runtime";
import {
  headingTag,
  normalizeProgress,
  normalizeSkeleton,
  progressDisplayText,
  resolveTone,
} from "@zpyoung/quirk-core";
import type { HeadingLevel, SkeletonShape, Tone } from "@zpyoung/quirk-core";

export type { SkeletonShape };

export type FeedbackContent =
  | boolean
  | string
  | number
  | Node
  | readonly FeedbackContent[]
  | null
  | undefined;

export interface FeedbackCommonOptions {
  id?: string;
  className?: string;
  style?: string | Record<string, string | number>;
  "aria-label"?: string;
}

export interface SkeletonOptions extends FeedbackCommonOptions {
  shape?: SkeletonShape | string;
  count?: number;
  width?: string | number;
  height?: string | number;
  busy?: boolean;
  label?: string;
  children?: FeedbackContent;
}

export interface ProgressOptions extends FeedbackCommonOptions {
  label: string;
  value?: number | null;
  max?: number;
  showValue?: boolean;
}

export interface EmptyStateOptions extends FeedbackCommonOptions {
  title: string;
  headingLevel?: HeadingLevel;
  detail?: FeedbackContent;
  icon?: FeedbackContent;
  actionLabel?: string;
  actionDisabled?: boolean;
  announce?: boolean;
  onAction?: (event: MouseEvent) => void;
  children?: FeedbackContent;
}

export interface StatusOptions extends FeedbackCommonOptions {
  label: string;
  tone?: Tone;
  pending?: boolean;
  live?: boolean;
}

function classTokens(value: string | undefined): string[] {
  return value ? value.split(/\s+/).filter(Boolean) : [];
}

function rootClassName(
  initial: readonly string[],
  managed: ReadonlySet<string>,
  base: readonly string[],
  extra: string | undefined,
): string {
  const out: string[] = [];
  const seen = new Set<string>();
  const push = (token: string) => {
    if (!seen.has(token)) {
      seen.add(token);
      out.push(token);
    }
  };
  for (const token of initial) if (!managed.has(token)) push(token);
  for (const token of base) push(token);
  for (const token of classTokens(extra)) push(token);
  return out.join(" ");
}

function kebab(key: string): string {
  return key.startsWith("--")
    ? key
    : key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
}

function applyInlineStyle(
  el: HTMLElement,
  style: FeedbackCommonOptions["style"],
  applied: Set<string>,
): void {
  for (const key of applied) el.style.removeProperty(key);
  applied.clear();
  if (typeof style === "string") {
    if (style) el.style.cssText = style;
    return;
  }
  if (!style) return;
  for (const [rawKey, value] of Object.entries(style)) {
    const key = kebab(rawKey);
    const rendered =
      typeof value === "number" && !rawKey.startsWith("--")
        ? `${value}px`
        : String(value);
    el.style.setProperty(key, rendered);
    applied.add(key);
  }
}

function setOrRemove(
  el: HTMLElement,
  name: string,
  value: string | undefined,
): void {
  if (value !== undefined && value !== "") el.setAttribute(name, value);
  else el.removeAttribute(name);
}

function toNodes(doc: Document, value: FeedbackContent): Node[] {
  if (value === null || value === undefined || typeof value === "boolean")
    return [];
  if (typeof value === "string" || typeof value === "number")
    return [doc.createTextNode(String(value))];
  if (Array.isArray(value)) return value.flatMap((item) => toNodes(doc, item));
  return [value as Node];
}

function isPresent(value: FeedbackContent): boolean {
  return (
    value !== undefined && value !== null && value !== "" && value !== false
  );
}

function makeEl<K extends keyof HTMLElementTagNameMap>(
  doc: Document,
  tag: K,
  className: string,
  part: string,
): HTMLElementTagNameMap[K] {
  const el = doc.createElement(tag);
  el.className = className;
  el.dataset.qPart = part;
  return el;
}

function setRootCommon(
  el: HTMLElement,
  opts: FeedbackCommonOptions,
  initial: readonly string[],
  managed: ReadonlySet<string>,
  base: readonly string[],
  appliedStyles: Set<string>,
): void {
  el.className = rootClassName(initial, managed, base, opts.className);
  setOrRemove(el, "id", opts.id);
  applyInlineStyle(el, opts.style, appliedStyles);
  el.dataset.qPart = "root";
}

export function createSkeleton(
  options: SkeletonOptions,
  element?: HTMLElement,
): Handle<SkeletonOptions> {
  const el = element ?? document.createElement("div");
  const initial = classTokens(el.className);
  const snapshotChildren = Array.from(el.childNodes);
  const managed = new Set(["q-skeleton"]);
  const appliedStyles = new Set<string>();
  return mount(el, options, !element, (ctx) => {
    const render = () => {
      const opts = ctx.options;
      const doc = el.ownerDocument;
      const state = normalizeSkeleton(opts);
      setRootCommon(el, opts, initial, managed, ["q-skeleton"], appliedStyles);
      el.dataset.qComponent = "Skeleton";
      el.dataset.qPart = "root";
      el.setAttribute("data-state", state.busy ? "loading" : "ready");
      if (state.busy) {
        el.setAttribute("role", "status");
        el.setAttribute("aria-label", opts["aria-label"] ?? state.label);
        el.setAttribute("aria-busy", "true");
        const placeholders: HTMLElement[] = [];
        for (let i = 0; i < state.count; i++) {
          const ph = makeEl(
            doc,
            "span",
            `q-skeleton__placeholder q-skeleton__placeholder--${state.shape}`,
            "placeholder",
          );
          ph.setAttribute("aria-hidden", "true");
          if (state.width !== undefined) ph.style.width = state.width;
          if (state.height !== undefined) ph.style.height = state.height;
          placeholders.push(ph);
        }
        el.replaceChildren(...placeholders);
      } else {
        el.removeAttribute("role");
        setOrRemove(el, "aria-label", opts["aria-label"]);
        el.setAttribute("aria-busy", "false");
        const nodes =
          opts.children !== undefined
            ? toNodes(doc, opts.children)
            : [...snapshotChildren];
        el.replaceChildren(...nodes);
      }
    };
    ctx.onUpdate(render);
    render();
  });
}

export function createProgress(
  options: ProgressOptions,
  element?: HTMLElement,
): Handle<ProgressOptions> {
  const el = element ?? document.createElement("div");
  const initial = classTokens(el.className);
  const managed = new Set(["q-progress"]);
  const appliedStyles = new Set<string>();
  return mount(el, options, !element, (ctx) => {
    const doc = el.ownerDocument;
    const header = makeEl(doc, "div", "q-progress__header", "header");
    const labelSpan = makeEl(doc, "span", "q-progress__label", "label");
    const valueSpan = makeEl(doc, "span", "q-progress__value", "value");
    const track = makeEl(doc, "progress", "q-progress__track", "track");
    const render = () => {
      const opts = ctx.options;
      const state = normalizeProgress(opts.value, opts.max);
      const text = progressDisplayText(state);
      setRootCommon(el, opts, initial, managed, ["q-progress"], appliedStyles);
      el.dataset.qComponent = "Progress";
      el.dataset.qPart = "root";
      el.setAttribute(
        "data-state",
        !state.determinate
          ? "indeterminate"
          : state.percent === 100
            ? "complete"
            : "progress",
      );
      labelSpan.textContent = opts.label ?? "";
      if (opts.showValue) {
        valueSpan.textContent = text;
        header.replaceChildren(labelSpan, valueSpan);
      } else {
        header.replaceChildren(labelSpan);
      }
      track.className = state.determinate
        ? "q-progress__track"
        : "q-progress__track q-progress__track--indeterminate";
      track.setAttribute("aria-label", opts["aria-label"] ?? opts.label ?? "");
      track.setAttribute("aria-valuemin", "0");
      track.setAttribute("aria-valuemax", String(state.max));
      track.max = state.max;
      if (state.determinate && state.value !== undefined) {
        track.setAttribute("value", String(state.value));
        track.value = state.value;
        track.setAttribute("aria-valuenow", String(state.value));
        track.setAttribute("aria-valuetext", text);
      } else {
        track.removeAttribute("value");
        track.removeAttribute("aria-valuenow");
        track.removeAttribute("aria-valuetext");
      }
      el.replaceChildren(header, track);
    };
    ctx.onUpdate(render);
    render();
  });
}

export function createEmptyState(
  options: EmptyStateOptions,
  element?: HTMLElement,
): Handle<EmptyStateOptions> {
  const el = element ?? document.createElement("div");
  const initial = classTokens(el.className);
  const managed = new Set(["q-empty-state"]);
  const appliedStyles = new Set<string>();
  return mount(el, options, !element, (ctx) => {
    const doc = el.ownerDocument;
    const iconSpan = makeEl(doc, "span", "q-empty-state__icon", "icon");
    iconSpan.setAttribute("aria-hidden", "true");
    const detailP = makeEl(doc, "p", "q-empty-state__detail", "detail");
    const actionBtn = makeEl(
      doc,
      "button",
      "q-button q-button-secondary q-empty-state__action",
      "action",
    );
    actionBtn.type = "button";
    let titleEl: HTMLElement | null = null;
    ctx.listen(actionBtn, "click", (event: MouseEvent) => {
      ctx.options.onAction?.(event);
      ctx.emit("action", event);
    });
    const render = () => {
      const opts = ctx.options;
      setRootCommon(
        el,
        opts,
        initial,
        managed,
        ["q-empty-state"],
        appliedStyles,
      );
      el.dataset.qComponent = "EmptyState";
      el.dataset.qPart = "root";
      el.setAttribute("data-state", "empty");
      if (opts.announce) {
        el.setAttribute("role", "status");
        el.setAttribute("aria-live", "polite");
      } else {
        el.removeAttribute("role");
        el.removeAttribute("aria-live");
      }
      const wantedTag = headingTag(opts.headingLevel);
      if (!titleEl || titleEl.tagName.toLowerCase() !== wantedTag) {
        titleEl = makeEl(doc, wantedTag, "q-empty-state__title", "title");
      }
      titleEl.textContent = opts.title ?? "";
      const nodes: Node[] = [];
      if (isPresent(opts.icon)) {
        iconSpan.replaceChildren(...toNodes(doc, opts.icon));
        nodes.push(iconSpan);
      }
      nodes.push(titleEl);
      if (isPresent(opts.detail)) {
        detailP.replaceChildren(...toNodes(doc, opts.detail));
        nodes.push(detailP);
      }
      nodes.push(...toNodes(doc, opts.children));
      if (opts.actionLabel) {
        actionBtn.textContent = opts.actionLabel;
        actionBtn.disabled = Boolean(opts.actionDisabled);
        nodes.push(actionBtn);
      }
      el.replaceChildren(...nodes);
    };
    ctx.onUpdate(render);
    render();
  });
}

export function createStatus(
  options: StatusOptions,
  element?: HTMLElement,
): Handle<StatusOptions> {
  const el = element ?? document.createElement("div");
  const initial = classTokens(el.className);
  const managed = new Set([
    "q-status",
    "q-info",
    "q-success",
    "q-warning",
    "q-danger",
    "q-neutral",
  ]);
  const appliedStyles = new Set<string>();
  return mount(el, options, !element, (ctx) => {
    const doc = el.ownerDocument;
    const marker = makeEl(doc, "span", "q-status__marker", "marker");
    marker.setAttribute("aria-hidden", "true");
    const labelSpan = makeEl(doc, "span", "q-status__label", "label");
    const render = () => {
      const opts = ctx.options;
      const tone = resolveTone(opts.tone, "neutral");
      setRootCommon(
        el,
        opts,
        initial,
        managed,
        ["q-status", `q-${tone}`],
        appliedStyles,
      );
      el.dataset.qComponent = "Status";
      el.dataset.qPart = "root";
      el.setAttribute("data-state", opts.pending ? "pending" : "ready");
      if (opts.live) {
        el.setAttribute("role", "status");
        el.setAttribute("aria-live", "polite");
        el.setAttribute("aria-atomic", "true");
      } else {
        el.removeAttribute("role");
        el.removeAttribute("aria-live");
        el.removeAttribute("aria-atomic");
      }
      if (opts.pending) el.setAttribute("aria-busy", "true");
      else el.removeAttribute("aria-busy");
      labelSpan.textContent = opts.label ?? "";
      el.replaceChildren(marker, labelSpan);
    };
    ctx.onUpdate(render);
    render();
  });
}
