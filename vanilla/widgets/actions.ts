import {
  buttonClass,
  CLOSE_GLYPH_PATH,
  CLOSE_GLYPH_VIEWBOX,
  iconButtonAccessibleName,
  resolveButtonType,
  spinnerClass,
  type ButtonType,
  type ButtonVariant,
  type SpinnerSize,
} from "@zpyoung/quirk-core";
import { attrs, mount, type Context, type Handle } from "../runtime";
import type { CommonOptions, Content, StyleValue } from "./base";

export type { SpinnerSize };

function toNodes(content: Content): Node[] {
  if (content == null || typeof content === "boolean") return [];
  if (typeof content === "string" || typeof content === "number") {
    return [document.createTextNode(String(content))];
  }
  if (typeof Node !== "undefined" && content instanceof Node) return [content];
  if (Array.isArray(content)) return content.flatMap((item) => toNodes(item));
  return [document.createTextNode(String(content))];
}

function ensureChildren(el: HTMLElement, nodes: readonly Node[]): void {
  const cur = Array.from(el.childNodes);
  if (cur.length === nodes.length && cur.every((n, i) => n === nodes[i]))
    return;
  el.replaceChildren(...nodes);
}

interface ClassState {
  extra: string[] | null;
}

function computedClass(
  state: ClassState,
  initialClasses: readonly string[],
  managed: ReadonlySet<string>,
  base: readonly string[],
  opts: CommonOptions,
): string {
  if (state.extra === null)
    state.extra = initialClasses.filter((c) => !managed.has(c));
  const user = [opts.className, (opts as { class?: unknown }).class]
    .filter((v): v is string => typeof v === "string")
    .join(" ");
  const out: string[] = [];
  for (const c of [
    ...base,
    ...state.extra,
    ...user.split(/\s+/).filter(Boolean),
  ]) {
    if (c && !out.includes(c)) out.push(c);
  }
  return out.join(" ");
}

function kebab(key: string): string {
  return key.startsWith("--")
    ? key
    : key.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);
}

function applyStyle(el: HTMLElement, style: StyleValue | undefined): void {
  if (style == null) return;
  if (typeof style === "string") {
    el.style.cssText = style;
    return;
  }
  for (const [key, value] of Object.entries(style)) {
    if (value != null) el.style.setProperty(kebab(key), String(value));
  }
}

function applyGenericAttrs(
  el: HTMLElement,
  opts: CommonOptions,
  skip: ReadonlySet<string>,
): void {
  const values: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(opts)) {
    if (skip.has(key)) continue;
    if (/^on[A-Z]/.test(key)) continue;
    values[key] = value;
  }
  attrs(el, values);
  applyStyle(el, opts.style);
}

function setRoot(el: HTMLElement, name: string): void {
  el.setAttribute("data-q-component", name);
  el.setAttribute("data-q-part", "root");
}

/** Tracks element identity across tag morphs (enhance a placeholder element). */
function elementHost(el: HTMLElement) {
  let current: HTMLElement = el;
  let handleRef: Handle<Record<string, unknown>, HTMLElement> | null = null;
  const snapshot: Node[] = Array.from(el.childNodes);
  const initialClasses: string[] = Array.from(el.classList);
  const ensureTag = (tag: string): boolean => {
    if (current.tagName.toLowerCase() === tag) return false;
    const repl = document.createElement(tag) as HTMLElement;
    for (const a of Array.from(current.attributes))
      repl.setAttribute(a.name, a.value);
    repl.replaceChildren(...Array.from(current.childNodes));
    const focused = current.ownerDocument?.activeElement === current;
    if (current.parentNode) current.parentNode.replaceChild(repl, current);
    current = repl;
    if (handleRef) {
      try {
        (handleRef as { element: HTMLElement }).element = current;
      } catch {
        /* frozen handle */
      }
    }
    if (focused) {
      try {
        repl.focus();
      } catch {
        /* best effort */
      }
    }
    return true;
  };
  const sync = <O extends object>(
    handle: Handle<O, HTMLElement>,
  ): Handle<O, HTMLElement> => {
    handleRef = handle as unknown as Handle<
      Record<string, unknown>,
      HTMLElement
    >;
    try {
      (handle as { element: HTMLElement }).element = current;
    } catch {
      /* frozen handle */
    }
    const origFocus = handle.focus.bind(handle);
    handle.focus = () => {
      if (current !== el) {
        try {
          current.focus();
          return;
        } catch {
          /* fall through */
        }
      }
      origFocus();
    };
    return handle;
  };
  const cleanup = (): void => {
    if (current !== el) current.remove();
  };
  return {
    snapshot,
    initialClasses,
    get current(): HTMLElement {
      return current;
    },
    ensureTag,
    sync,
    cleanup,
  };
}

function attachHandlers<O extends object>(
  ctx: Context<O, HTMLElement>,
  current: HTMLElement,
  attached: Set<string>,
): void {
  const opts = ctx.options as Record<string, unknown>;
  for (const key of Object.keys(opts)) {
    if (!/^on[A-Z]/.test(key) || key === "onClick") continue;
    if (attached.has(key)) continue;
    attached.add(key);
    const type =
      key === "onDoubleClick" ? "dblclick" : key.slice(2).toLowerCase();
    ctx.listen(current, type, (event: unknown) => {
      const fn = (ctx.options as Record<string, unknown>)[key];
      if (typeof fn === "function") (fn as (e: unknown) => void)(event);
    });
  }
}

/** Framework-free close glyph, identical markup in every adapter. */
function closeGlyph(doc: Document): SVGSVGElement {
  const svg = doc.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", CLOSE_GLYPH_VIEWBOX);
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  const path = doc.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", CLOSE_GLYPH_PATH);
  svg.appendChild(path);
  return svg;
}

export interface IconButtonOptions extends CommonOptions {
  /** Accessible name; required and non-empty (throws otherwise). */
  label: string;
  /** Icon slot content: string, number, Node or array; ignored while close or pending. */
  icon?: Content;
  /** Render the standard framework-free close glyph instead of icon. */
  close?: boolean;
  variant?: ButtonVariant;
  type?: ButtonType;
  disabled?: boolean;
  /** Mirrors Button pending: spinner replaces the icon, one Loading prefix, activation suppressed. */
  pending?: boolean;
  onClick?: (event: MouseEvent) => void;
}

const ICON_SKIP = new Set([
  "label",
  "icon",
  "close",
  "variant",
  "type",
  "disabled",
  "pending",
  "className",
  "class",
  "style",
  "aria-label",
  "aria-busy",
  "aria-disabled",
  "data-state",
  "children",
  "key",
  "ref",
]);

const BUTTON_MANAGED = new Set([
  "q-button",
  "q-button-primary",
  "q-button-secondary",
  "q-button-quiet",
  "q-button-danger",
  "q-icon-button",
]);

export function createIconButton(
  options: IconButtonOptions,
  element?: HTMLElement,
): Handle<IconButtonOptions> {
  const el = element ?? document.createElement("button");
  const doc = el.ownerDocument ?? document;
  const host = elementHost(el);
  const classState: ClassState = { extra: null };

  let adoptedSlot: HTMLElement | null = null;
  for (const node of host.snapshot) {
    if (
      node instanceof HTMLElement &&
      node.classList.contains("q-button-icon") &&
      !adoptedSlot
    )
      adoptedSlot = node;
  }
  const snapshotBody = host.snapshot.filter((n) => n !== adoptedSlot);
  const iconSlot: HTMLElement = adoptedSlot ?? doc.createElement("span");
  const spinnerSlot = doc.createElement("span");
  spinnerSlot.className = "q-button-icon q-spinner";
  spinnerSlot.setAttribute("data-q-part", "spinner");
  spinnerSlot.setAttribute("aria-hidden", "true");
  const loadingSpan = doc.createElement("span");
  loadingSpan.className = "q-visually-hidden";
  loadingSpan.textContent = "Loading: ";
  const glyph = closeGlyph(doc);

  const handle = mount(el, options, !element, (ctx) => {
    host.ensureTag("button");
    ctx.onDestroy(() => host.cleanup());
    ctx.listen(host.current, "click", (event: MouseEvent) => {
      if (ctx.options.pending) {
        event.preventDefault();
        return;
      }
      let ok = ctx.emit("click", event);
      if (host.current !== ctx.el) {
        const ok2 = host.current.dispatchEvent(
          new CustomEvent("q:click", {
            bubbles: true,
            cancelable: true,
            detail: event,
          }),
        );
        ok = ok && ok2;
      }
      const onClick = ctx.options.onClick;
      if (typeof onClick === "function") onClick(event);
      if (!ok) event.preventDefault();
    });
    const attached = new Set<string>();
    const render = () => {
      const opts = ctx.options;
      const name = iconButtonAccessibleName(
        opts.label,
        opts.pending,
        opts["aria-label"] as string | undefined,
      );
      host.ensureTag("button");
      const cur = host.current;
      const btn = cur as HTMLButtonElement;
      cur.className = computedClass(
        classState,
        host.initialClasses,
        BUTTON_MANAGED,
        [...buttonClass(opts.variant).split(" "), "q-icon-button"],
        opts,
      );
      applyGenericAttrs(cur, opts, ICON_SKIP);
      btn.type = resolveButtonType(opts.type);
      if (opts.disabled !== undefined) btn.disabled = Boolean(opts.disabled);
      setRoot(cur, "IconButton");
      btn.setAttribute("aria-label", name);
      if (opts.pending) {
        cur.setAttribute("data-state", "pending");
        cur.setAttribute("aria-busy", "true");
        cur.setAttribute("aria-disabled", "true");
      } else {
        cur.removeAttribute("data-state");
        if (opts["aria-busy"] !== undefined)
          cur.setAttribute("aria-busy", String(opts["aria-busy"]));
        else cur.removeAttribute("aria-busy");
        if (opts["aria-disabled"] !== undefined)
          cur.setAttribute("aria-disabled", String(opts["aria-disabled"]));
        else cur.removeAttribute("aria-disabled");
      }
      if (opts.pending) {
        ensureChildren(cur, [spinnerSlot, loadingSpan]);
      } else {
        let iconNodes: Node[] | undefined;
        if (opts.close) iconNodes = [glyph];
        else if (opts.icon !== undefined) iconNodes = toNodes(opts.icon);
        else if (snapshotBody.length > 0) iconNodes = [...snapshotBody];
        else if (adoptedSlot) iconNodes = Array.from(adoptedSlot.childNodes);
        if (iconNodes) {
          iconSlot.classList.add("q-button-icon");
          iconSlot.setAttribute("aria-hidden", "true");
          iconSlot.setAttribute("data-q-part", "icon");
          ensureChildren(iconSlot, iconNodes);
          ensureChildren(cur, [iconSlot]);
        } else {
          ensureChildren(cur, []);
        }
      }
      attachHandlers(ctx, host.current, attached);
    };
    ctx.onUpdate(render);
    render();
  });
  return host.sync(handle);
}

export interface SpinnerOptions extends CommonOptions {
  /** Accessible name for named mode; empty selects decorative mode. */
  label?: string;
  /** Force decorative (aria-hidden, no role) mode, ignoring the label. */
  decorative?: boolean;
  size?: SpinnerSize;
}

const SPINNER_SKIP = new Set([
  "label",
  "decorative",
  "size",
  "className",
  "class",
  "style",
  "role",
  "aria-label",
  "aria-hidden",
  "children",
  "key",
  "ref",
]);

const SPINNER_MANAGED = new Set([
  "q-spinner",
  "q-spinner-sm",
  "q-spinner-md",
  "q-spinner-lg",
]);

export function createSpinner(
  options: SpinnerOptions,
  element?: HTMLElement,
): Handle<SpinnerOptions> {
  const el = element ?? document.createElement("span");
  const host = elementHost(el);
  const classState: ClassState = { extra: null };
  const handle = mount(el, options, !element, (ctx) => {
    host.ensureTag("span");
    ctx.onDestroy(() => host.cleanup());
    const render = () => {
      const opts = ctx.options;
      const rawName = opts["aria-label"] ?? opts.label ?? "";
      const name =
        typeof rawName === "string" ? rawName.trim() : String(rawName).trim();
      const named = !opts.decorative && name !== "";
      host.ensureTag("span");
      const cur = host.current;
      cur.className = computedClass(
        classState,
        host.initialClasses,
        SPINNER_MANAGED,
        spinnerClass(opts.size).split(" "),
        opts,
      );
      applyGenericAttrs(cur, opts, SPINNER_SKIP);
      setRoot(cur, "Spinner");
      if (named) {
        cur.setAttribute("role", "status");
        cur.setAttribute("aria-label", name);
        cur.removeAttribute("aria-hidden");
      } else {
        cur.removeAttribute("role");
        cur.removeAttribute("aria-label");
        cur.setAttribute("aria-hidden", "true");
      }
      ensureChildren(cur, []);
    };
    ctx.onUpdate(render);
    render();
  });
  return host.sync(handle);
}
