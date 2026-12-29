import {
  boxVars,
  containerVars,
  flexVars,
  gridSpanStyle,
  gridVars,
  normalizeLayoutTag,
} from "@zpyoung/quirk-core";
import type {
  BoxBackground,
  BoxRadius,
  Breakpoint,
  ContainerSize,
  FlexAlign,
  FlexDirection,
  FlexJustify,
  FlexWrap,
  LayoutTag,
  Space,
} from "@zpyoung/quirk-core";
import { attrs, mount } from "../runtime";
import type { Context, Handle } from "../runtime";
export type {
  BoxBackground,
  BoxRadius,
  ContainerSize,
  FlexAlign,
  FlexDirection,
  FlexJustify,
  FlexWrap,
  LayoutTag,
  Space,
};
export type LayoutContent =
  | string
  | number
  | Node
  | readonly LayoutContent[]
  | null
  | undefined
  | boolean;
export interface LayoutOptions {
  children?: LayoutContent;
  className?: string;
  class?: string;
  id?: string;
  style?: string | { [key: string]: string | number };
  title?: string;
  lang?: string;
  dir?: string;
  hidden?: boolean;
  role?: string;
  "aria-label"?: string;
  [key: string]: unknown;
}
export interface BoxOptions extends LayoutOptions {
  as?: LayoutTag;
  padding?: Space;
  background?: BoxBackground;
  border?: boolean;
  radius?: BoxRadius;
}
export interface FlexOptions extends LayoutOptions {
  as?: LayoutTag;
  direction?: FlexDirection | { [key in Breakpoint]?: FlexDirection };
  wrap?: FlexWrap;
  align?: FlexAlign;
  justify?: FlexJustify;
  gap?: Space | { [key in Breakpoint]?: Space };
  inline?: boolean;
}
export interface GridOptions extends LayoutOptions {
  as?: LayoutTag;
  tracks?: string;
  columns?: number | { [key in Breakpoint]?: number | null } | null;
  minItemWidth?: Space | string | number;
  gap?: Space | { [key in Breakpoint]?: Space };
  span?: number | "full";
}
export interface ContainerOptions extends LayoutOptions {
  as?: LayoutTag;
  maxWidth?: ContainerSize | string;
  size?: ContainerSize | string;
  fluid?: boolean;
  gutter?: Space | { [key in Breakpoint]?: Space };
  nested?: boolean;
}
type Vars = { [key: string]: string };
interface ResolvedLayout {
  vars: Vars;
  tag: string;
  extraAttrs: Vars;
  extraStyle: Vars;
}
type LayoutResolver = (opts: { [key: string]: unknown }) => ResolvedLayout;
const CONTROLLED: { [key: string]: boolean } = {
  as: true,
  padding: true,
  background: true,
  border: true,
  radius: true,
  direction: true,
  wrap: true,
  align: true,
  justify: true,
  gap: true,
  inline: true,
  tracks: true,
  columns: true,
  minItemWidth: true,
  span: true,
  maxWidth: true,
  size: true,
  fluid: true,
  gutter: true,
  nested: true,
  children: true,
  className: true,
  class: true,
  style: true,
};
const MANAGED_VARS: readonly string[] = [
  "--q-box-padding",
  "--q-box-background",
  "--q-box-border",
  "--q-box-radius",
  "--q-flex-direction",
  "--q-flex-direction-sm",
  "--q-flex-direction-md",
  "--q-flex-direction-lg",
  "--q-flex-gap",
  "--q-flex-gap-sm",
  "--q-flex-gap-md",
  "--q-flex-gap-lg",
  "--q-flex-wrap",
  "--q-flex-align",
  "--q-flex-justify",
  "--q-flex-display",
  "--q-grid-gap",
  "--q-grid-gap-sm",
  "--q-grid-gap-md",
  "--q-grid-gap-lg",
  "--q-grid-columns",
  "--q-grid-columns-sm",
  "--q-grid-columns-md",
  "--q-grid-columns-lg",
  "--q-grid-tracks",
  "--q-grid-min",
  "--q-container-max",
  "--q-container-gutter",
  "--q-container-gutter-sm",
  "--q-container-gutter-md",
  "--q-container-gutter-lg",
];
function toNodes(content: LayoutContent, doc: Document): Node[] {
  if (content === null || content === undefined || typeof content === "boolean")
    return [];
  if (typeof content === "string" || typeof content === "number")
    return [doc.createTextNode(String(content))];
  if (Array.isArray(content))
    return content.flatMap((item) => toNodes(item, doc));
  const node = content as Node;
  if (node && typeof node === "object" && "nodeType" in node) return [node];
  return [doc.createTextNode(String(content))];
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
function createHost(el: HTMLElement) {
  let current: HTMLElement = el;
  let handleRef: Handle | null = null;
  const snapshot: Node[] = Array.from(el.childNodes);
  const initialClasses: string[] = Array.from(el.classList);
  const ensureTag = (tag: string): boolean => {
    if (current.tagName.toLowerCase() === tag) return false;
    const doc = current.ownerDocument;
    const repl = doc.createElement(tag);
    for (const a of Array.from(current.attributes))
      repl.setAttribute(a.name, a.value);
    repl.replaceChildren(...Array.from(current.childNodes));
    const focused = doc.activeElement === current;
    if (current.parentNode) current.parentNode.replaceChild(repl, current);
    current = repl;
    if (handleRef) {
      try {
        handleRef.element = current;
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
  const sync = (handle: Handle): Handle => {
    handleRef = handle;
    try {
      handle.element = current;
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
  return {
    snapshot,
    initialClasses,
    ensureTag,
    sync,
    get current(): HTMLElement {
      return current;
    },
    get original(): HTMLElement {
      return el;
    },
  };
}
function createLayout(
  component: string,
  baseClass: string,
  resolve: LayoutResolver,
  options: LayoutOptions,
  element?: HTMLElement,
): Handle {
  const initialTag = resolve(options).tag;
  const el = element ?? document.createElement(initialTag);
  const host = createHost(el);
  const attached = new Set();
  let appliedAttrs: string[] = [];
  let appliedStyleProps: string[] = [];
  const handle = mount(el, options, !element, (ctx) => {
    ctx.onDestroy(() => {
      if (host.current !== el) host.current.remove();
    });
    const render = () => {
      const opts: { [key: string]: unknown } = ctx.options;
      const resolved = resolve(opts);
      if (host.ensureTag(resolved.tag)) attached.clear();
      const cur = host.current;
      const doc = cur.ownerDocument;
      const userClass = [opts.className, opts.class]
        .filter((v) => typeof v === "string")
        .join(" ");
      const classes: string[] = [];
      for (const c of [
        baseClass,
        ...host.initialClasses.filter((c) => c !== baseClass),
        ...userClass.split(/\s+/),
      ])
        if (c && !classes.includes(c)) classes.push(c);
      cur.className = classes.join(" ");
      cur.setAttribute("data-q-component", component);
      cur.setAttribute("data-q-part", "root");
      for (const name of appliedAttrs) cur.removeAttribute(name);
      const values: { [key: string]: unknown } = {};
      for (const [key, value] of Object.entries(opts)) {
        if (CONTROLLED[key] === true || /^on[A-Z]/.test(key)) continue;
        values[key] = value;
      }
      attrs(cur, values);
      appliedAttrs = Object.keys(values).filter(
        (k) => k !== "className" && k !== "class",
      );
      for (const name of MANAGED_VARS) cur.style.removeProperty(name);
      for (const prop of appliedStyleProps) cur.style.removeProperty(prop);
      appliedStyleProps = [];
      for (const [name, value] of Object.entries(resolved.extraAttrs))
        cur.setAttribute(name, value);
      if (!("data-q-grid-mode" in resolved.extraAttrs))
        cur.removeAttribute("data-q-grid-mode");
      for (const [key, value] of Object.entries(resolved.vars))
        cur.style.setProperty(key, value);
      for (const [key, value] of Object.entries(resolved.extraStyle)) {
        const prop = kebab(key);
        cur.style.setProperty(prop, value);
        appliedStyleProps.push(prop);
      }
      applyUserStyle(cur, opts.style, appliedStyleProps, doc);
      if (opts.children !== undefined)
        ensureChildren(cur, toNodes(opts.children as LayoutContent, doc));
      else if (cur.childNodes.length === 0 && host.snapshot.length > 0)
        ensureChildren(cur, [...host.snapshot]);
      attachHandlers(ctx, host.current, attached);
    };
    ctx.onUpdate(render);
    render();
  }) as unknown as Handle;
  return host.sync(handle);
}
function applyUserStyle(
  el: HTMLElement,
  style: unknown,
  applied: string[],
  doc: Document,
): void {
  if (typeof style === "string") {
    const tmp = doc.createElement("div");
    tmp.style.cssText = style;
    for (let i = 0; i !== tmp.style.length; i += 1) {
      const prop = tmp.style[i] as string;
      el.style.setProperty(
        prop,
        tmp.style.getPropertyValue(prop),
        tmp.style.getPropertyPriority(prop),
      );
      applied.push(prop);
    }
    return;
  }
  if (style !== null && typeof style === "object") {
    const styleObj = style as { [key: string]: string | number };
    for (const [key, value] of Object.entries(styleObj)) {
      if (value === null || value === undefined) continue;
      const prop = kebab(key);
      el.style.setProperty(prop, String(value));
      applied.push(prop);
    }
  }
}
function attachHandlers(
  ctx: Context,
  el: HTMLElement,
  attached: { has(key: string): boolean; add(key: string): void },
): void {
  const opts: { [key: string]: unknown } = ctx.options;
  for (const key of Object.keys(opts)) {
    if (!/^on[A-Z]/.test(key) || attached.has(key)) continue;
    attached.add(key);
    const type =
      key === "onDoubleClick" ? "dblclick" : key.slice(2).toLowerCase();
    ctx.listen(el, type, (event: unknown) => {
      const fn = opts[key];
      if (typeof fn === "function") (fn as (e: unknown) => void)(event);
    });
  }
}
export function createBox(options: BoxOptions, element?: HTMLElement): Handle {
  const resolve: LayoutResolver = (opts) => ({
    vars: boxVars(opts),
    tag: normalizeLayoutTag(opts.as),
    extraAttrs: {},
    extraStyle: {},
  });
  return createLayout("Box", "q-box", resolve, options, element);
}
export function createFlex(
  options: FlexOptions,
  element?: HTMLElement,
): Handle {
  const resolve: LayoutResolver = (opts) => ({
    vars: flexVars(opts),
    tag: normalizeLayoutTag(opts.as),
    extraAttrs: {},
    extraStyle: {},
  });
  return createLayout("Flex", "q-flex", resolve, options, element);
}
export function createGrid(
  options: GridOptions,
  element?: HTMLElement,
): Handle {
  const resolve: LayoutResolver = (opts) => {
    const resolved = gridVars(opts);
    const spanStyle = gridSpanStyle(opts.span);
    const extraStyle: Vars = spanStyle ? { "grid-column": spanStyle } : {};
    return {
      vars: resolved.vars,
      tag: normalizeLayoutTag(opts.as),
      extraAttrs: { "data-q-grid-mode": resolved.mode },
      extraStyle,
    };
  };
  return createLayout("Grid", "q-grid", resolve, options, element);
}
export function createContainer(
  options: ContainerOptions,
  element?: HTMLElement,
): Handle {
  const resolve: LayoutResolver = (opts) => ({
    vars: containerVars(opts),
    tag: normalizeLayoutTag(opts.as),
    extraAttrs: {},
    extraStyle: {},
  });
  return createLayout("Container", "q-container", resolve, options, element);
}
