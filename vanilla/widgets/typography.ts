import {
  mergeLinkRel,
  resolveLinkExternal,
  resolveSeparatorOrientation,
  resolveTextAlign,
  resolveTextClamp,
  resolveTextLeading,
  resolveTextSize,
  resolveTextTone,
  resolveTextWeight,
  textElementTag,
} from "@zpyoung/quirk-core";
import type {
  SeparatorOrientation,
  TextAlign,
  TextElement,
  TextLeading,
  TextSize,
  TextTone,
  TextWeight,
} from "@zpyoung/quirk-core";
import { attrs, mount, type Context, type Handle } from "../runtime";

type NodeContent =
  string | number | Node | readonly NodeContent[] | null | undefined | boolean;
type StyleValue = string | Record<string, string | number>;

export interface TypographyCommonOptions {
  [key: string]: unknown;
  children?: NodeContent;
  label?: NodeContent;
  className?: string;
  class?: string;
  id?: string;
  title?: string;
  style?: StyleValue;
}

export interface TextOptions extends TypographyCommonOptions {
  as?: TextElement;
  tone?: TextTone;
  size?: TextSize;
  weight?: TextWeight;
  leading?: TextLeading;
  align?: TextAlign;
  clamp?: number;
}

export interface SeparatorOptions extends TypographyCommonOptions {
  orientation?: SeparatorOrientation;
  decorative?: boolean;
}

export interface LinkOptions extends TypographyCommonOptions {
  href?: string;
  target?: string;
  rel?: string;
  download?: boolean | string;
  icon?: NodeContent;
  trailingIcon?: NodeContent;
  external?: boolean;
  onClick?: (event: MouseEvent) => void;
}

const HANDLED_KEYS = new Set([
  "children",
  "label",
  "icon",
  "trailingIcon",
  "external",
  "as",
  "tone",
  "size",
  "weight",
  "leading",
  "align",
  "clamp",
  "orientation",
  "decorative",
  "className",
  "class",
  "style",
  "key",
  "ref",
]);

function toNodes(content: NodeContent): Node[] {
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

interface ClassState {
  extra: string[] | null;
}

function computedClass(
  state: ClassState,
  initialClasses: readonly string[],
  managed: ReadonlySet<string>,
  base: readonly string[],
  opts: TypographyCommonOptions,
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

/** Tracks element identity across tag morphs (enhance a placeholder element). */
function elementHost<E extends HTMLElement>(el: E) {
  let current: E = el;
  let handleRef: Handle<Record<string, unknown>, HTMLElement> | null = null;
  const snapshot: Node[] = Array.from(el.childNodes);
  const initialClasses: string[] = Array.from(el.classList);
  const ensureTag = (tag: string): boolean => {
    if (current.tagName.toLowerCase() === tag) return false;
    const repl = document.createElement(tag) as E;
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
  const sync = <O extends object>(handle: Handle<O, E>): Handle<O, E> => {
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
    get current(): E {
      return current;
    },
    ensureTag,
    sync,
    cleanup,
  };
}

function setRoot(el: HTMLElement, name: string): void {
  el.setAttribute("data-q-component", name);
  el.setAttribute("data-q-part", "root");
}

function applyCommonAttrs(
  el: HTMLElement,
  opts: TypographyCommonOptions,
  extraSkip: ReadonlySet<string>,
): void {
  const values: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(opts)) {
    if (HANDLED_KEYS.has(key) || extraSkip.has(key)) continue;
    if (/^on[A-Z]/.test(key)) continue;
    values[key] = value;
  }
  attrs(el, values);
  applyStyle(el, opts.style);
}

function eventTypeFor(key: string): string {
  if (key === "onDoubleClick") return "dblclick";
  return key.slice(2).toLowerCase();
}

function attachHandlers<O extends object>(
  ctx: Context<O, HTMLElement>,
  host: ReturnType<typeof elementHost>,
  attached: Set<string>,
  skipClick: boolean,
): void {
  const opts = ctx.options as Record<string, unknown>;
  for (const key of Object.keys(opts)) {
    if (!/^on[A-Z]/.test(key)) continue;
    if (skipClick && key === "onClick") continue;
    if (attached.has(key)) continue;
    attached.add(key);
    const type = eventTypeFor(key);
    ctx.listen(host.current, type, (event: unknown) => {
      const fn = (ctx.options as Record<string, unknown>)[key];
      if (typeof fn === "function") (fn as (e: unknown) => void)(event);
    });
  }
}

/** Reuse one text node for unchanged string content so selection survives updates. */
function contentNodes(
  cache: { text: Text | null },
  content: NodeContent,
): Node[] {
  if (typeof content === "string" || typeof content === "number") {
    const text = String(content);
    if (!cache.text || cache.text.data !== text)
      cache.text = document.createTextNode(text);
    return [cache.text];
  }
  return toNodes(content);
}

export function createText(
  options: TextOptions,
  element?: HTMLElement,
): Handle<TextOptions> {
  const el = element ?? document.createElement(textElementTag(options.as));
  const host = elementHost(el);
  const classState: ClassState = { extra: null };
  const managed = new Set(["q-text"]);
  const cache: { text: Text | null } = { text: null };
  const handle = mount(el, options, !element, (ctx) => {
    ctx.onDestroy(() => host.cleanup());
    const attached = new Set<string>();
    const render = () => {
      const opts = ctx.options;
      if (host.ensureTag(textElementTag(opts.as))) attached.clear();
      const cur = host.current;
      cur.className = computedClass(
        classState,
        host.initialClasses,
        managed,
        ["q-text"],
        opts,
      );
      applyCommonAttrs(cur, opts, new Set());
      const lines = resolveTextClamp(opts.clamp);
      cur.setAttribute("data-tone", resolveTextTone(opts.tone));
      cur.setAttribute("data-size", resolveTextSize(opts.size));
      cur.setAttribute("data-weight", resolveTextWeight(opts.weight));
      cur.setAttribute("data-leading", resolveTextLeading(opts.leading));
      cur.setAttribute("data-align", resolveTextAlign(opts.align));
      cur.setAttribute("data-clamp", String(lines));
      if (lines > 0) cur.style.setProperty("--q-text-clamp", String(lines));
      else cur.style.removeProperty("--q-text-clamp");
      setRoot(cur, "Text");
      const resolved = opts.children ?? opts.label;
      if (resolved !== undefined && resolved !== null)
        ensureChildren(cur, contentNodes(cache, resolved));
      else if (
        opts.children === undefined &&
        opts.label === undefined &&
        host.snapshot.length > 0
      )
        ensureChildren(cur, [...host.snapshot]);
      else ensureChildren(cur, []);
      attachHandlers(ctx, host, attached, false);
    };
    ctx.onUpdate(render);
    render();
  });
  return host.sync(handle);
}

export function createSeparator(
  options: SeparatorOptions,
  element?: HTMLElement,
): Handle<SeparatorOptions> {
  const el = element ?? document.createElement("hr");
  const host = elementHost(el);
  const classState: ClassState = { extra: null };
  const managed = new Set(["q-separator"]);
  const handle = mount(el, options, !element, (ctx) => {
    ctx.onDestroy(() => host.cleanup());
    const attached = new Set<string>();
    const render = () => {
      const opts = ctx.options;
      if (host.ensureTag("hr")) attached.clear();
      const cur = host.current;
      cur.className = computedClass(
        classState,
        host.initialClasses,
        managed,
        ["q-separator"],
        opts,
      );
      applyCommonAttrs(
        cur,
        opts,
        new Set(["role", "aria-orientation", "aria-hidden"]),
      );
      const orientation = resolveSeparatorOrientation(opts.orientation);
      cur.setAttribute("data-orientation", orientation);
      if (opts.decorative === true) {
        cur.setAttribute("aria-hidden", "true");
        cur.removeAttribute("role");
        cur.removeAttribute("aria-orientation");
      } else {
        cur.removeAttribute("aria-hidden");
        const role =
          typeof opts.role === "string" && opts.role ? opts.role : "separator";
        cur.setAttribute("role", role);
        cur.setAttribute("aria-orientation", orientation);
      }
      setRoot(cur, "Separator");
      ensureChildren(cur, []);
      attachHandlers(ctx, host, attached, false);
    };
    ctx.onUpdate(render);
    render();
  });
  return host.sync(handle);
}

/** One native click -> optional onClick plus exactly one q:click emission. */
function emitLinkClick(
  ctx: Context<LinkOptions, HTMLElement>,
  host: ReturnType<typeof elementHost>,
  event: MouseEvent,
): void {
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
}

export function createLink(
  options: LinkOptions,
  element?: HTMLElement,
): Handle<LinkOptions> {
  const el = element ?? document.createElement("a");
  const host = elementHost(el);
  const classState: ClassState = { extra: null };
  const managed = new Set(["q-link"]);
  const cache: { text: Text | null } = { text: null };
  let iconSpan: HTMLElement | null = null;
  let trailingSpan: HTMLElement | null = null;
  let externalSpan: HTMLElement | null = null;
  const handle = mount(el, options, !element, (ctx) => {
    host.ensureTag("a");
    ctx.onDestroy(() => host.cleanup());
    ctx.listen(host.current, "click", (event: MouseEvent) =>
      emitLinkClick(ctx, host, event),
    );
    const attached = new Set<string>();
    const render = () => {
      const opts = ctx.options;
      if (host.ensureTag("a")) attached.clear();
      const cur = host.current;
      const doc = cur.ownerDocument ?? document;
      cur.className = computedClass(
        classState,
        host.initialClasses,
        managed,
        ["q-link"],
        opts,
      );
      applyCommonAttrs(cur, opts, new Set(["target", "rel"]));
      const targetProvided = Object.prototype.hasOwnProperty.call(
        opts,
        "target",
      );
      const effectiveTarget =
        typeof opts.target === "string" && opts.target
          ? opts.target
          : (cur.getAttribute("target") ?? undefined);
      if (typeof opts.target === "string" && opts.target)
        cur.setAttribute("target", opts.target);
      else if (targetProvided) cur.removeAttribute("target");
      const mergedRel = mergeLinkRel(
        opts.rel ?? cur.getAttribute("rel"),
        effectiveTarget,
      );
      if (mergedRel !== undefined) cur.setAttribute("rel", mergedRel);
      else cur.removeAttribute("rel");
      const showExternal = resolveLinkExternal(opts.external, effectiveTarget);
      cur.setAttribute("data-external", String(showExternal));
      setRoot(cur, "Link");

      const optionsDriven =
        opts.children !== undefined ||
        opts.label !== undefined ||
        opts.icon !== undefined ||
        opts.trailingIcon !== undefined ||
        opts.external !== undefined;
      if (!optionsDriven && host.snapshot.length > 0) {
        ensureChildren(cur, [...host.snapshot]);
      } else {
        const nodes: Node[] = [];
        if (opts.icon !== undefined && opts.icon !== null) {
          if (!iconSpan) {
            iconSpan = doc.createElement("span");
            iconSpan.className = "q-link-icon";
            iconSpan.setAttribute("data-q-part", "icon");
            iconSpan.setAttribute("aria-hidden", "true");
          }
          ensureChildren(iconSpan, toNodes(opts.icon));
          nodes.push(iconSpan);
        }
        const resolved = opts.children ?? opts.label;
        if (resolved !== undefined && resolved !== null)
          nodes.push(...contentNodes(cache, resolved));
        if (showExternal) {
          if (!externalSpan) {
            externalSpan = doc.createElement("span");
            externalSpan.className = "q-link-external";
            externalSpan.setAttribute("data-q-part", "external");
            const glyph = doc.createElement("span");
            glyph.className = "q-link-external-icon";
            glyph.setAttribute("aria-hidden", "true");
            glyph.textContent = "↗";
            const srText = doc.createElement("span");
            srText.className = "q-visually-hidden";
            srText.textContent = " (opens in a new tab)";
            externalSpan.append(glyph, srText);
          }
          nodes.push(externalSpan);
        }
        if (opts.trailingIcon !== undefined && opts.trailingIcon !== null) {
          if (!trailingSpan) {
            trailingSpan = doc.createElement("span");
            trailingSpan.className = "q-link-icon q-link-trailing-icon";
            trailingSpan.setAttribute("data-q-part", "trailing-icon");
            trailingSpan.setAttribute("aria-hidden", "true");
          }
          ensureChildren(trailingSpan, toNodes(opts.trailingIcon));
          nodes.push(trailingSpan);
        }
        ensureChildren(cur, nodes);
      }
      attachHandlers(ctx, host, attached, true);
    };
    ctx.onUpdate(render);
    render();
  });
  return host.sync(handle);
}
