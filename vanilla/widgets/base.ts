import {
  alertRole,
  buttonClass,
  headingTag,
  initials,
  navCurrentValue,
  resolveButtonType,
  resolveTone,
  themeTokens,
  type ButtonType,
  type ButtonVariant,
  type HeadingLevel,
  type Tone,
} from "@zpyoung/quirk-core";
import { attrs, mount, type Context, type Handle } from "../runtime";

export type { ButtonType, ButtonVariant, HeadingLevel, Tone };
export type Content =
  string | number | Node | readonly Content[] | null | undefined | boolean;
export type StyleValue = string | Record<string, string | number>;

export interface CommonOptions {
  [key: string]: unknown;
  children?: Content;
  className?: string;
  class?: string;
  id?: string;
  title?: string;
  style?: StyleValue;
  tabIndex?: number;
  lang?: string;
  dir?: string;
  hidden?: boolean;
  role?: string;
  "aria-label"?: string;
}

const TONE_CLASSES = [
  "q-info",
  "q-success",
  "q-warning",
  "q-danger",
  "q-neutral",
];
const HANDLED_KEYS = new Set([
  "children",
  "label",
  "icon",
  "name",
  "src",
  "alt",
  "tone",
  "variant",
  "level",
  "sender",
  "subject",
  "time",
  "unread",
  "current",
  "aria-current",
  "tokens",
  "className",
  "class",
  "style",
  "type",
  "disabled",
  "pending",
  "key",
  "ref",
]);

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

function applyAttrsFor(
  el: HTMLElement,
  opts: CommonOptions,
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

function setRoot(el: HTMLElement, name: string): void {
  el.setAttribute("data-q-component", name);
  el.setAttribute("data-q-part", "root");
}

function setText(el: HTMLElement, text: string): void {
  if (el.textContent !== text) el.textContent = text;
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

interface ContentState {
  children: unknown;
  label: unknown;
  resolved: unknown;
}

/** Label/children alias: whichever changed most recently wins; otherwise children wins. */
function resolveContent(opts: CommonOptions, state: ContentState): unknown {
  const childrenChanged = opts.children !== state.children;
  const labelChanged = opts.label !== state.label;
  if (childrenChanged && !labelChanged) {
    state.resolved = opts.children !== undefined ? opts.children : opts.label;
  } else if (labelChanged && !childrenChanged) {
    state.resolved = opts.label !== undefined ? opts.label : opts.children;
  } else if (!childrenChanged && !labelChanged) {
    // keep previous resolution
  } else {
    state.resolved = opts.children !== undefined ? opts.children : opts.label;
  }
  state.children = opts.children;
  state.label = opts.label;
  return state.resolved;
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

/** One native click -> optional onClick plus exactly one q:click emission. */
function emitClick<O extends object>(
  ctx: Context<O, HTMLElement>,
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
  const onClick = (ctx.options as { onClick?: unknown }).onClick;
  if (typeof onClick === "function")
    (onClick as (e: MouseEvent) => void)(event);
  if (!ok) event.preventDefault();
}

function containerContent(
  el: HTMLElement,
  snapshot: readonly Node[],
  resolved: unknown,
): void {
  if (resolved !== undefined) ensureChildren(el, toNodes(resolved as Content));
  else if (el.childNodes.length === 0 && snapshot.length > 0)
    ensureChildren(el, [...snapshot]);
}

export interface QuirkProviderOptions extends CommonOptions {
  tokens?: Record<string, string | number>;
}
export interface StackOptions extends CommonOptions {}
export interface InlineOptions extends CommonOptions {}
export interface CardOptions extends CommonOptions {}
export interface HeadingOptions extends CommonOptions {
  level?: HeadingLevel;
}
export interface ButtonOptions extends CommonOptions {
  label?: Content;
  icon?: Content;
  variant?: ButtonVariant;
  type?: ButtonType;
  disabled?: boolean;
  pending?: boolean;
  onClick?: (event: MouseEvent) => void;
}
export interface BadgeOptions extends CommonOptions {
  label?: Content;
  tone?: Tone;
}
export interface AlertOptions extends CommonOptions {
  label?: Content;
  tone?: Tone;
}
export interface AvatarOptions extends CommonOptions {
  children?: never;
  name: string;
  src?: string;
  alt?: string;
}
export interface SidebarOptions extends CommonOptions {
  label: string;
}
export interface NavItemOptions extends CommonOptions {
  label?: Content;
  icon?: Content;
  href: string;
  current?: boolean | string;
  onClick?: (event: MouseEvent) => void;
}
export interface InboxRowOptions extends CommonOptions {
  sender: string;
  subject: string;
  time?: string;
  unread?: boolean;
  disabled?: boolean;
  onClick?: (event: MouseEvent) => void;
}

export function createQuirkProvider(
  options: QuirkProviderOptions,
  element?: HTMLElement,
): Handle<QuirkProviderOptions> {
  const el = element ?? document.createElement("div");
  const host = elementHost(el);
  const classState: ClassState = { extra: null };
  const managed = new Set(["q-ui"]);
  const prevStyles = new Map<string, string>();
  for (const key of Object.keys(themeTokens))
    prevStyles.set(key, el.style.getPropertyValue(key));
  const handle = mount(el, options, !element, (ctx) => {
    host.ensureTag("div");
    ctx.onDestroy(() => {
      host.cleanup();
      const cur = host.current;
      for (const [key, value] of prevStyles) {
        if (value) cur.style.setProperty(key, value);
        else cur.style.removeProperty(key);
      }
    });
    const attached = new Set<string>();
    const render = () => {
      const opts = ctx.options;
      const cur = host.current;
      cur.className = computedClass(
        classState,
        host.initialClasses,
        managed,
        ["q-ui"],
        opts,
      );
      applyAttrsFor(cur, opts, new Set());
      const tokens: Record<string, string> = { ...themeTokens };
      if (opts.tokens && typeof opts.tokens === "object") {
        for (const [k, v] of Object.entries(opts.tokens))
          if (v != null) tokens[k] = String(v);
      }
      if (opts.style && typeof opts.style === "object") {
        for (const [k, v] of Object.entries(opts.style)) {
          if (k.startsWith("--") && v != null) tokens[k] = String(v);
        }
      }
      if (typeof opts.style === "string") applyStyle(cur, opts.style);
      for (const [k, v] of Object.entries(tokens)) cur.style.setProperty(k, v);
      setRoot(cur, "QuirkProvider");
      containerContent(cur, host.snapshot, opts.children);
      attachHandlers(ctx, host, attached, false);
    };
    ctx.onUpdate(render);
    render();
  });
  return host.sync(handle);
}

function createContainer(
  name: "Stack" | "Inline" | "Card",
  baseClass: string,
  options: CommonOptions,
  element?: HTMLElement,
): Handle<CommonOptions> {
  const el = element ?? document.createElement("div");
  const host = elementHost(el);
  const classState: ClassState = { extra: null };
  const managed = new Set([baseClass]);
  const handle = mount(el, options, !element, (ctx) => {
    host.ensureTag("div");
    ctx.onDestroy(() => host.cleanup());
    const attached = new Set<string>();
    const render = () => {
      const opts = ctx.options;
      const cur = host.current;
      cur.className = computedClass(
        classState,
        host.initialClasses,
        managed,
        [baseClass],
        opts,
      );
      applyAttrsFor(cur, opts, new Set());
      setRoot(cur, name);
      containerContent(cur, host.snapshot, opts.children);
      attachHandlers(ctx, host, attached, false);
    };
    ctx.onUpdate(render);
    render();
  });
  return host.sync(handle);
}

export function createStack(
  options: StackOptions,
  element?: HTMLElement,
): Handle<StackOptions> {
  return createContainer(
    "Stack",
    "q-stack",
    options,
    element,
  ) as Handle<StackOptions>;
}

export function createInline(
  options: InlineOptions,
  element?: HTMLElement,
): Handle<InlineOptions> {
  return createContainer(
    "Inline",
    "q-inline",
    options,
    element,
  ) as Handle<InlineOptions>;
}

export function createCard(
  options: CardOptions,
  element?: HTMLElement,
): Handle<CardOptions> {
  return createContainer(
    "Card",
    "q-card",
    options,
    element,
  ) as Handle<CardOptions>;
}

export function createHeading(
  options: HeadingOptions,
  element?: HTMLElement,
): Handle<HeadingOptions> {
  const el = element ?? document.createElement(headingTag(options.level));
  const host = elementHost(el);
  const classState: ClassState = { extra: null };
  const managed = new Set(["q-heading"]);
  const handle = mount(el, options, !element, (ctx) => {
    ctx.onDestroy(() => host.cleanup());
    const attached = new Set<string>();
    const render = () => {
      const opts = ctx.options;
      if (host.ensureTag(headingTag(opts.level))) attached.clear();
      const cur = host.current;
      cur.className = computedClass(
        classState,
        host.initialClasses,
        managed,
        ["q-heading"],
        opts,
      );
      applyAttrsFor(cur, opts, new Set());
      setRoot(cur, "Heading");
      if (opts.children !== undefined)
        ensureChildren(cur, toNodes(opts.children));
      attachHandlers(ctx, host, attached, false);
    };
    ctx.onUpdate(render);
    render();
  });
  return host.sync(handle);
}

interface IconSlotState {
  slot: HTMLElement | null;
  snapshotContent: Node[];
}

function adoptIconSlot(
  snapshot: readonly Node[],
  opts: { button: boolean },
): IconSlotState {
  let slot: HTMLElement | null = null;
  for (const node of snapshot) {
    if (node instanceof HTMLElement) {
      const isButtonIcon =
        opts.button && node.classList.contains("q-button-icon");
      const isNavIcon =
        !opts.button && node.getAttribute("aria-hidden") === "true";
      if ((isButtonIcon || isNavIcon) && !slot) slot = node;
    }
  }
  return { slot, snapshotContent: snapshot.filter((n) => n !== slot) };
}

function renderIconContent(
  cur: HTMLElement,
  opts: CommonOptions,
  state: IconSlotState,
  name: string,
  content: unknown,
): void {
  let iconSlot: HTMLElement | null = null;
  if (opts.icon !== undefined) {
    if (opts.icon) {
      iconSlot = state.slot;
      if (!iconSlot) {
        iconSlot = document.createElement("span");
        state.slot = iconSlot;
      }
      if (name === "Button") iconSlot.classList.add("q-button-icon");
      iconSlot.setAttribute("aria-hidden", "true");
      iconSlot.setAttribute("data-q-part", "icon");
      ensureChildren(iconSlot, toNodes(opts.icon as Content));
    }
  } else {
    iconSlot = state.slot;
  }
  if (opts.icon !== undefined || content !== undefined) {
    const body =
      content !== undefined
        ? toNodes(content as Content)
        : state.snapshotContent;
    ensureChildren(cur, [...(iconSlot ? [iconSlot] : []), ...body]);
  }
}

export function createButton(
  options: ButtonOptions,
  element?: HTMLElement,
): Handle<ButtonOptions> {
  const el = element ?? document.createElement("button");
  const host = elementHost(el);
  const classState: ClassState = { extra: null };
  const managed = new Set([
    "q-button",
    "q-button-primary",
    "q-button-secondary",
    "q-button-quiet",
    "q-button-danger",
  ]);
  const iconState = adoptIconSlot(host.snapshot, { button: true });
  // Adopt a server-rendered pending spinner / "Loading: " prefix, if any,
  // so enhancing pending HTML reuses the same single nodes React renders.
  let spinnerEl: HTMLElement | null = null;
  let loadingEl: HTMLElement | null = null;
  let pendingApplied = false;
  let prevPending = false;
  for (const node of host.snapshot) {
    if (!(node instanceof HTMLElement)) continue;
    if (
      !spinnerEl &&
      (node.getAttribute("data-q-part") === "spinner" ||
        node.classList.contains("q-spinner"))
    )
      spinnerEl = node;
    else if (
      !loadingEl &&
      node.classList.contains("q-visually-hidden") &&
      node.textContent?.trim() === "Loading:"
    )
      loadingEl = node;
  }
  if (spinnerEl || loadingEl) {
    if (iconState.slot === spinnerEl) iconState.slot = null;
    iconState.snapshotContent = iconState.snapshotContent.filter(
      (n) => n !== spinnerEl && n !== loadingEl,
    );
  }
  const contentState: ContentState = {
    children: undefined,
    label: undefined,
    resolved: undefined,
  };
  const handle = mount(el, options, !element, (ctx) => {
    host.ensureTag("button");
    ctx.onDestroy(() => host.cleanup());
    ctx.listen(host.current, "click", (event: MouseEvent) => {
      // Pending: suppress activation entirely (no onClick, no q:click, no
      // form submission), matching React — this prevents a duplicate async
      // submission while native disabled (and thus focus) stays untouched.
      if (ctx.options.pending) {
        event.preventDefault();
        return;
      }
      emitClick(ctx, host, event);
    });
    const attached = new Set<string>();
    const render = () => {
      const opts = ctx.options;
      const cur = host.current;
      const btn = cur as HTMLButtonElement;
      cur.className = computedClass(
        classState,
        host.initialClasses,
        managed,
        buttonClass(opts.variant).split(" "),
        opts,
      );
      applyAttrsFor(cur, opts, new Set());
      btn.type = resolveButtonType(opts.type);
      if (opts.disabled !== undefined) btn.disabled = Boolean(opts.disabled);
      const pending = Boolean(opts.pending);
      if (pending) {
        cur.setAttribute("aria-disabled", "true");
        cur.setAttribute("aria-busy", "true");
        cur.setAttribute("data-state", "pending");
        pendingApplied = true;
      } else if (pendingApplied) {
        pendingApplied = false;
        cur.removeAttribute("data-state");
        for (const key of ["aria-disabled", "aria-busy"] as const) {
          const value = opts[key];
          if (value == null || value === false) cur.removeAttribute(key);
          else if (value === true) cur.setAttribute(key, "true");
          else if (typeof value === "string" || typeof value === "number")
            cur.setAttribute(key, String(value));
          else cur.removeAttribute(key);
        }
      }
      setRoot(cur, "Button");
      const resolved = resolveContent(opts, contentState);
      if (pending) {
        if (!spinnerEl) spinnerEl = document.createElement("span");
        if (spinnerEl.className !== "q-button-icon q-spinner")
          spinnerEl.className = "q-button-icon q-spinner";
        spinnerEl.setAttribute("data-q-part", "spinner");
        spinnerEl.setAttribute("aria-hidden", "true");
        if (spinnerEl.childNodes.length) spinnerEl.replaceChildren();
        if (!loadingEl) {
          loadingEl = document.createElement("span");
          loadingEl.className = "q-visually-hidden";
          loadingEl.textContent = "Loading: ";
        } else if (loadingEl.textContent !== "Loading: ") {
          loadingEl.className = "q-visually-hidden";
          loadingEl.textContent = "Loading: ";
        }
        const body =
          resolved !== undefined
            ? toNodes(resolved as Content)
            : iconState.snapshotContent;
        ensureChildren(cur, [spinnerEl, loadingEl, ...body]);
      } else if (
        prevPending &&
        opts.icon === undefined &&
        resolved === undefined
      ) {
        // Pending just cleared with no icon/content props: rebuild from the
        // snapshot body so the spinner/loading prefix does not linger.
        const iconSlot =
          iconState.slot && iconState.slot !== spinnerEl
            ? iconState.slot
            : null;
        ensureChildren(cur, [
          ...(iconSlot ? [iconSlot] : []),
          ...iconState.snapshotContent,
        ]);
      } else {
        renderIconContent(cur, opts, iconState, "Button", resolved);
      }
      prevPending = pending;
      attachHandlers(ctx, host, attached, true);
    };
    ctx.onUpdate(render);
    render();
  });
  return host.sync(handle);
}

export function createBadge(
  options: BadgeOptions,
  element?: HTMLElement,
): Handle<BadgeOptions> {
  const el = element ?? document.createElement("span");
  const host = elementHost(el);
  const classState: ClassState = { extra: null };
  const managed = new Set(["q-badge", ...TONE_CLASSES]);
  const contentState: ContentState = {
    children: undefined,
    label: undefined,
    resolved: undefined,
  };
  const handle = mount(el, options, !element, (ctx) => {
    host.ensureTag("span");
    ctx.onDestroy(() => host.cleanup());
    const attached = new Set<string>();
    const render = () => {
      const opts = ctx.options;
      const cur = host.current;
      const tone = resolveTone(opts.tone, "neutral");
      cur.className = computedClass(
        classState,
        host.initialClasses,
        managed,
        ["q-badge", `q-${tone}`],
        opts,
      );
      applyAttrsFor(cur, opts, new Set());
      setRoot(cur, "Badge");
      const resolved = resolveContent(opts, contentState);
      if (resolved !== undefined)
        ensureChildren(cur, toNodes(resolved as Content));
      attachHandlers(ctx, host, attached, false);
    };
    ctx.onUpdate(render);
    render();
  });
  return host.sync(handle);
}

export function createAlert(
  options: AlertOptions,
  element?: HTMLElement,
): Handle<AlertOptions> {
  const el = element ?? document.createElement("div");
  const host = elementHost(el);
  const classState: ClassState = { extra: null };
  const managed = new Set(["q-alert", ...TONE_CLASSES]);
  const contentState: ContentState = {
    children: undefined,
    label: undefined,
    resolved: undefined,
  };
  const handle = mount(el, options, !element, (ctx) => {
    host.ensureTag("div");
    ctx.onDestroy(() => host.cleanup());
    const attached = new Set<string>();
    const render = () => {
      const opts = ctx.options;
      const cur = host.current;
      const tone = resolveTone(opts.tone, "info");
      cur.className = computedClass(
        classState,
        host.initialClasses,
        managed,
        ["q-alert", `q-${tone}`],
        opts,
      );
      applyAttrsFor(cur, opts, new Set(["role"]));
      const role =
        typeof opts.role === "string" && opts.role
          ? opts.role
          : alertRole(tone);
      cur.setAttribute("role", role);
      setRoot(cur, "Alert");
      const resolved = resolveContent(opts, contentState);
      if (resolved !== undefined)
        ensureChildren(cur, toNodes(resolved as Content));
      attachHandlers(ctx, host, attached, false);
    };
    ctx.onUpdate(render);
    render();
  });
  return host.sync(handle);
}

export function createAvatar(
  options: AvatarOptions,
  element?: HTMLElement,
): Handle<AvatarOptions> {
  const el = element ?? document.createElement("span");
  const host = elementHost(el);
  const classState: ClassState = { extra: null };
  const managed = new Set(["q-avatar"]);
  let imgEl: HTMLImageElement | null = null;
  for (const node of host.snapshot) {
    if (node instanceof HTMLImageElement) {
      imgEl = node;
      break;
    }
  }
  let textNode: Text | null = null;
  const handle = mount(el, options, !element, (ctx) => {
    host.ensureTag("span");
    ctx.onDestroy(() => host.cleanup());
    const attached = new Set<string>();
    const render = () => {
      const opts = ctx.options;
      const cur = host.current;
      cur.className = computedClass(
        classState,
        host.initialClasses,
        managed,
        ["q-avatar"],
        opts,
      );
      applyAttrsFor(cur, opts, new Set(["role"]));
      if (typeof opts.role === "string" && opts.role)
        cur.setAttribute("role", opts.role);
      else if (opts.role === undefined) cur.setAttribute("role", "img");
      if (opts["aria-label"] !== undefined) {
        if (opts["aria-label"] == null) cur.removeAttribute("aria-label");
        else cur.setAttribute("aria-label", String(opts["aria-label"]));
      } else if (opts.name !== undefined) {
        cur.setAttribute("aria-label", String(opts.name));
      }
      setRoot(cur, "Avatar");
      if (opts.src) {
        if (!imgEl) imgEl = document.createElement("img");
        if (imgEl.getAttribute("src") !== String(opts.src))
          imgEl.src = String(opts.src);
        imgEl.alt = typeof opts.alt === "string" ? opts.alt : "";
        ensureChildren(cur, [imgEl]);
      } else if (opts.name !== undefined) {
        const text = initials(String(opts.name));
        if (!textNode || textNode.data !== text)
          textNode = document.createTextNode(text);
        ensureChildren(cur, [textNode]);
      }
      attachHandlers(ctx, host, attached, false);
    };
    ctx.onUpdate(render);
    render();
  });
  return host.sync(handle);
}

export function createSidebar(
  options: SidebarOptions,
  element?: HTMLElement,
): Handle<SidebarOptions> {
  const el = element ?? document.createElement("nav");
  const host = elementHost(el);
  const classState: ClassState = { extra: null };
  const managed = new Set(["q-sidebar"]);
  const handle = mount(el, options, !element, (ctx) => {
    host.ensureTag("nav");
    ctx.onDestroy(() => host.cleanup());
    const attached = new Set<string>();
    const render = () => {
      const opts = ctx.options;
      const cur = host.current;
      cur.className = computedClass(
        classState,
        host.initialClasses,
        managed,
        ["q-sidebar"],
        opts,
      );
      applyAttrsFor(cur, opts, new Set());
      if (opts["aria-label"] === undefined && opts.label !== undefined) {
        cur.setAttribute("aria-label", String(opts.label));
      }
      setRoot(cur, "Sidebar");
      containerContent(cur, host.snapshot, opts.children);
      attachHandlers(ctx, host, attached, false);
    };
    ctx.onUpdate(render);
    render();
  });
  return host.sync(handle);
}

export function createNavItem(
  options: NavItemOptions,
  element?: HTMLElement,
): Handle<NavItemOptions> {
  const el = element ?? document.createElement("a");
  const host = elementHost(el);
  const classState: ClassState = { extra: null };
  const managed = new Set(["q-nav-item"]);
  const iconState = adoptIconSlot(host.snapshot, { button: false });
  const contentState: ContentState = {
    children: undefined,
    label: undefined,
    resolved: undefined,
  };
  let prevCurrent: unknown;
  let prevAriaCurrent: unknown;
  let resolvedCurrent: string | undefined;
  const handle = mount(el, options, !element, (ctx) => {
    host.ensureTag("a");
    ctx.onDestroy(() => host.cleanup());
    ctx.listen(host.current, "click", (event: MouseEvent) =>
      emitClick(ctx, host, event),
    );
    const attached = new Set<string>();
    const render = () => {
      const opts = ctx.options;
      const cur = host.current;
      cur.className = computedClass(
        classState,
        host.initialClasses,
        managed,
        ["q-nav-item"],
        opts,
      );
      applyAttrsFor(cur, opts, new Set(["aria-current"]));
      const currentChanged = opts.current !== prevCurrent;
      const ariaChanged = opts["aria-current"] !== prevAriaCurrent;
      if (currentChanged && !ariaChanged) {
        resolvedCurrent = navCurrentValue(
          opts.current as boolean | string | undefined,
        );
      } else if (ariaChanged && !currentChanged) {
        resolvedCurrent = navCurrentValue(
          undefined,
          opts["aria-current"] as boolean | string | undefined,
        );
      } else if (currentChanged && ariaChanged) {
        resolvedCurrent = navCurrentValue(
          undefined,
          opts["aria-current"] as boolean | string | undefined,
        );
      }
      prevCurrent = opts.current;
      prevAriaCurrent = opts["aria-current"];
      if (resolvedCurrent === undefined) cur.removeAttribute("aria-current");
      else cur.setAttribute("aria-current", resolvedCurrent);
      setRoot(cur, "NavItem");
      const resolved = resolveContent(opts, contentState);
      renderIconContent(cur, opts, iconState, "NavItem", resolved);
      attachHandlers(ctx, host, attached, true);
    };
    ctx.onUpdate(render);
    render();
  });
  return host.sync(handle);
}

export function createInboxRow(
  options: InboxRowOptions,
  element?: HTMLElement,
): Handle<InboxRowOptions> {
  const el = element ?? document.createElement("button");
  const host = elementHost(el);
  const classState: ClassState = { extra: null };
  const managed = new Set(["q-inbox-row", "q-unread"]);
  const initialUnread = host.initialClasses.includes("q-unread");
  let avatarEl: HTMLElement | null = null;
  let messageEl: HTMLElement | null = null;
  let unreadEl: HTMLElement | null = null;
  let senderEl: HTMLElement | null = null;
  let subjectEl: HTMLElement | null = null;
  let timeEl: HTMLElement | null = null;
  let avatarText: Text | null = null;
  let built = false;

  const adopt = (cur: HTMLElement): void => {
    if (!avatarEl) {
      avatarEl = cur.querySelector<HTMLElement>(".q-avatar");
      if (avatarEl) {
        for (const n of Array.from(avatarEl.childNodes)) {
          if (n instanceof Text) {
            avatarText = n;
            break;
          }
        }
      }
    }
    if (!messageEl) messageEl = cur.querySelector<HTMLElement>(".q-message");
    if (!timeEl) timeEl = cur.querySelector<HTMLElement>(".q-time");
    if (messageEl && !senderEl) {
      unreadEl = messageEl.querySelector<HTMLElement>(".q-visually-hidden");
      senderEl = messageEl.querySelector<HTMLElement>("strong");
      const spans = Array.from(
        messageEl.querySelectorAll<HTMLElement>("span"),
      ).filter((s) => !s.classList.contains("q-visually-hidden"));
      subjectEl = spans[0] ?? null;
    }
  };

  const handle = mount(el, options, !element, (ctx) => {
    host.ensureTag("button");
    ctx.onDestroy(() => host.cleanup());
    ctx.listen(host.current, "click", (event: MouseEvent) =>
      emitClick(ctx, host, event),
    );
    const attached = new Set<string>();
    const render = () => {
      const opts = ctx.options;
      const cur = host.current;
      const btn = cur as HTMLButtonElement;
      const unread =
        opts.unread !== undefined ? Boolean(opts.unread) : initialUnread;
      cur.className = computedClass(
        classState,
        host.initialClasses,
        managed,
        unread ? ["q-inbox-row", "q-unread"] : ["q-inbox-row"],
        opts,
      );
      applyAttrsFor(cur, opts, new Set());
      btn.type = "button";
      if (opts.disabled !== undefined) btn.disabled = Boolean(opts.disabled);
      setRoot(cur, "InboxRow");
      const hasRowProps =
        opts.sender !== undefined ||
        opts.subject !== undefined ||
        opts.time !== undefined ||
        opts.unread !== undefined;
      if (!hasRowProps && !built && host.snapshot.length > 0) {
        attachHandlers(ctx, host, attached, true);
        return;
      }
      built = true;
      adopt(cur);
      if (!avatarEl) {
        avatarEl = document.createElement("span");
        avatarEl.className = "q-avatar";
      }
      avatarEl.classList.add("q-avatar");
      avatarEl.setAttribute("data-q-part", "avatar");
      avatarEl.setAttribute("role", "img");
      avatarEl.setAttribute("aria-hidden", "true");
      if (opts.sender !== undefined) {
        avatarEl.setAttribute("aria-label", String(opts.sender));
        const text = initials(String(opts.sender));
        if (!avatarText || avatarText.data !== text)
          avatarText = document.createTextNode(text);
        ensureChildren(avatarEl, [avatarText]);
      }
      if (!messageEl) {
        messageEl = document.createElement("span");
        messageEl.className = "q-message";
      }
      messageEl.classList.add("q-message");
      messageEl.setAttribute("data-q-part", "message");
      if (!unreadEl) {
        unreadEl = document.createElement("span");
        unreadEl.className = "q-visually-hidden";
        unreadEl.textContent = "Unread: ";
      }
      if (!senderEl) senderEl = document.createElement("strong");
      if (opts.sender !== undefined) setText(senderEl, String(opts.sender));
      if (!subjectEl) subjectEl = document.createElement("span");
      if (opts.subject !== undefined) setText(subjectEl, String(opts.subject));
      ensureChildren(messageEl, [
        ...(unread ? [unreadEl] : []),
        senderEl,
        subjectEl,
      ]);
      const showTime =
        (typeof opts.time === "string" && opts.time !== "") ||
        typeof opts.time === "number";
      if (!timeEl) {
        timeEl = document.createElement("span");
        timeEl.className = "q-time";
      }
      timeEl.classList.add("q-time");
      timeEl.setAttribute("data-q-part", "time");
      if (showTime) setText(timeEl, String(opts.time));
      ensureChildren(cur, [avatarEl, messageEl, ...(showTime ? [timeEl] : [])]);
      attachHandlers(ctx, host, attached, true);
    };
    ctx.onUpdate(render);
    render();
  });
  return host.sync(handle);
}
