import { spec } from "../contract";

/**
 * Shared overlay host: one themed portal host per mount container in each
 * owner document, a per-instance slot element, a document-wide layer stack
 * (topmost Escape / outside-interaction dispatch, counted modal scroll
 * locks) and deterministic anchor positioning with collision handling.
 * Zag consumers render inside the slot and keep their own dismissal and
 * positioning (pass no onEscape/onOutside then); the host's single capture
 * listener pair per document serves every layer and is removed with the last.
 */
export type OverlayPlacement = "top" | "bottom" | "left" | "right";
export type OverlayAlign = "start" | "center" | "end";

export interface OverlayOptions {
  /** Mount container for the shared host; defaults to the anchor's closest `.q-ui` ancestor, then body. */
  container?: HTMLElement;
  /** Modal layers scroll-lock the document (counted across nested layers). */
  modal?: boolean;
  /** Called only when this layer is topmost and Escape is pressed. */
  onEscape?: (event: KeyboardEvent) => void;
  /** Called only when this layer is topmost and a pointer press lands outside slot and anchor. */
  onOutside?: (event: PointerEvent) => void;
  /** Restore focus to the anchor on destroy when focus is inside the slot (default true). */
  restoreFocus?: boolean;
}

export interface OverlayHandle {
  /** Per-instance slot inside the shared themed portal host; render into it. */
  element: HTMLElement;
  /** Remove the layer, restore focus/scroll as configured, clean the host. Idempotent. */
  destroy(): void;
  /** True while this is the topmost layer in its document. */
  isTop(): boolean;
}

export interface OverlayPositionOptions {
  placement?: OverlayPlacement;
  align?: OverlayAlign;
  /** Gap in px between anchor and overlay along the main axis (default 8). */
  offset?: number;
  /** Minimum viewport padding in px kept around the overlay (default 8). */
  padding?: number;
  /** Flip to the opposite side when the preferred side overflows (default true). */
  flip?: boolean;
}

export interface OverlayPosition {
  top: number;
  left: number;
  placement: OverlayPlacement;
  align: OverlayAlign;
}

export interface OverlayPlacer extends OverlayPosition {
  update(): OverlayPosition;
  destroy(): void;
}

export interface OverlayRectLike {
  top: number;
  left: number;
  width?: number;
  height?: number;
  right?: number;
  bottom?: number;
}

interface OverlayRecord {
  anchor: HTMLElement;
  element: HTMLElement;
  host: HTMLElement;
  container: HTMLElement;
  options: OverlayOptions;
  destroyed: boolean;
}

interface OverlayDocState {
  stack: OverlayRecord[];
  hosts: WeakMap<HTMLElement, HTMLElement>;
  hostRecords: WeakMap<HTMLElement, Set<OverlayRecord>>;
  seq: number;
  scrollLocks: number;
  savedOverflow: string | null;
  listening: boolean;
}

const docStates = new WeakMap<Document, OverlayDocState>();

function stateFor(doc: Document): OverlayDocState {
  let state = docStates.get(doc);
  if (!state) {
    state = {
      stack: [],
      hosts: new WeakMap(),
      hostRecords: new WeakMap(),
      seq: 0,
      scrollLocks: 0,
      savedOverflow: null,
      listening: false,
    };
    docStates.set(doc, state);
  }
  return state;
}

function topRecord(state: OverlayDocState): OverlayRecord | undefined {
  for (let i = state.stack.length - 1; i >= 0; i--) {
    if (!state.stack[i].destroyed) return state.stack[i];
  }
  return undefined;
}

function lockScroll(doc: Document, state: OverlayDocState): void {
  if (state.scrollLocks++ > 0) return;
  const scroller = (doc.scrollingElement ?? doc.documentElement) as HTMLElement;
  state.savedOverflow = scroller.style.overflow;
  scroller.style.overflow = "hidden";
}

function unlockScroll(doc: Document, state: OverlayDocState): void {
  if (state.scrollLocks === 0) return;
  state.scrollLocks--;
  if (state.scrollLocks > 0) return;
  const scroller = (doc.scrollingElement ?? doc.documentElement) as HTMLElement;
  if (scroller.style.overflow === "hidden")
    scroller.style.overflow = state.savedOverflow ?? "";
  state.savedOverflow = null;
}

function resolveContainer(
  anchor: HTMLElement,
  options: OverlayOptions,
): HTMLElement {
  const doc = anchor.ownerDocument;
  const explicit = options.container;
  if (explicit && explicit.ownerDocument === doc) return explicit;
  const themed = anchor.closest?.(".q-ui") as HTMLElement | null;
  if (themed) return themed;
  return doc.body ?? doc.documentElement;
}

const themeTextProperties = [
  "color",
  "direction",
  "font-family",
  "font-size",
  "font-style",
  "font-weight",
  "line-height",
  "text-align",
] as const;

function bridgeTheme(
  anchor: HTMLElement,
  host: HTMLElement,
  slot: HTMLElement,
): (() => void) | undefined {
  const root = anchor.closest(".q-ui");
  if (!root) {
    slot.classList.add("q-ui");
    slot.dataset.theme = "light";
    return;
  }
  // The standard host lives inside the provider. Let CSS cascade through
  // it, including changes while the layer is open.
  const view = anchor.ownerDocument.defaultView;
  if (root === host.parentElement || !view) return;
  const mirrored = new Set<string>();
  const sync = () => {
    const source = view.getComputedStyle(root);
    const inherited = view.getComputedStyle(host);
    const sourceValue = (name: string) => source.getPropertyValue(name);

    for (const name of mirrored) {
      if (sourceValue(name) !== inherited.getPropertyValue(name)) continue;
      slot.style.removeProperty(name);
      mirrored.delete(name);
    }

    const mirror = (name: string): void => {
      const value = sourceValue(name);
      if (value === inherited.getPropertyValue(name)) return;
      // Invalidate destination-only tokens so their var() fallbacks work as
      // they do at the anchor (e.g. a light popup under a dark mount).
      const override = value || "initial";
      if (slot.style.getPropertyValue(name) !== override)
        slot.style.setProperty(name, override);
      mirrored.add(name);
    };

    mirror("color-scheme");
    for (const name of themeTextProperties) mirror(name);
    for (let i = 0; i < source.length; i++) {
      const name = source.item(i);
      if (name.startsWith("--")) mirror(name);
    }
    for (let i = 0; i < inherited.length; i++) {
      const name = inherited.item(i);
      if (name.startsWith("--") && !source.getPropertyValue(name)) mirror(name);
    }
  };

  // Only cross-scope portals need a bridge. Observe both ancestry chains
  // rather than scanning computed styles on every animation frame.
  sync();
  const observer = new view.MutationObserver(sync);
  for (const start of [root, host]) {
    for (let el: Element | null = start; el; el = el.parentElement) {
      observer.observe(el, {
        attributeFilter: ["style", "class", "data-theme", "dir"],
      });
    }
  }
  return () => observer.disconnect();
}

/**
 * Acquire a layer slot from the shared themed portal host for `anchor`'s
 * document. The slot is appended to the host (explicit `container`, else
 * the anchor's `.q-ui` root, else body) and stacked above earlier layers.
 */
export function acquireOverlay(
  anchor: HTMLElement,
  options: OverlayOptions = {},
): OverlayHandle {
  if (!anchor || typeof anchor !== "object")
    throw new TypeError("acquireOverlay: anchor must be an HTMLElement");
  const doc = anchor.ownerDocument;
  if (!doc) throw new TypeError("acquireOverlay: anchor has no ownerDocument");
  const state = stateFor(doc);
  const container = resolveContainer(anchor, options);
  let host = state.hosts.get(container);
  if (!host || !container.contains(host)) {
    host = doc.createElement("div");
    host.className = "q-ui q-overlay-host";
    container.appendChild(host);
    state.hosts.set(container, host);
  }
  let records = state.hostRecords.get(host);
  if (!records) {
    records = new Set();
    state.hostRecords.set(host, records);
  }
  const slot = doc.createElement("div");
  slot.className = "q-overlay-slot";
  slot.dataset.qPart = "slot";
  host.appendChild(slot);
  const stopThemeBridge = bridgeTheme(anchor, host, slot);
  const record: OverlayRecord = {
    anchor,
    element: slot,
    host,
    container,
    options,
    destroyed: false,
  };
  records.add(record);
  state.stack.push(record);
  ensureDocListeners(doc, state);
  if (options.modal) lockScroll(doc, state);
  slot.style.zIndex = String(1000 + ++state.seq * 10);

  const destroy = (): void => {
    if (record.destroyed) return;
    record.destroyed = true;
    const index = state.stack.indexOf(record);
    if (index >= 0) state.stack.splice(index, 1);
    records.delete(record);
    if (options.restoreFocus !== false) {
      const active = doc.activeElement as HTMLElement | null;
      if (
        active &&
        slot.contains(active) &&
        anchor.isConnected &&
        typeof anchor.focus === "function"
      ) {
        try {
          anchor.focus({ preventScroll: true });
        } catch {
          anchor.focus();
        }
      }
    }
    stopThemeBridge?.();
    slot.remove();
    if (options.modal) unlockScroll(doc, state);
    if (records.size === 0) {
      host.remove();
      if (state.hosts.get(container) === host) state.hosts.delete(container);
    }
    if (state.stack.length === 0) removeDocListeners(doc, state);
  };

  return {
    element: slot,
    destroy,
    isTop: () => !record.destroyed && topRecord(state) === record,
  };
}

const docHandlers = new WeakMap<
  Document,
  { keydown: (e: Event) => void; pointerdown: (e: Event) => void }
>();

function ensureDocListeners(doc: Document, state: OverlayDocState): void {
  if (state.listening) return;
  state.listening = true;
  const keydown = (event: Event): void => {
    const keyEvent = event as KeyboardEvent;
    if (keyEvent.key !== "Escape" && keyEvent.key !== "Esc") return;
    topRecord(state)?.options.onEscape?.(keyEvent);
  };
  const pointerdown = (event: Event): void => {
    const top = topRecord(state);
    if (!top?.options.onOutside) return;
    const pointerEvent = event as PointerEvent;
    const target = pointerEvent.target as Node | null;
    if (
      target &&
      (top.element.contains(target) ||
        target === top.anchor ||
        top.anchor.contains(target))
    )
      return;
    top.options.onOutside(pointerEvent);
  };
  docHandlers.set(doc, { keydown, pointerdown });
  doc.addEventListener("keydown", keydown, true);
  doc.addEventListener("pointerdown", pointerdown, true);
}

function removeDocListeners(doc: Document, state: OverlayDocState): void {
  const handlers = docHandlers.get(doc);
  if (handlers) {
    doc.removeEventListener("keydown", handlers.keydown, true);
    doc.removeEventListener("pointerdown", handlers.pointerdown, true);
    docHandlers.delete(doc);
  }
  state.listening = false;
}

/** Pure positioning: place `size` beside `anchorRect` in a `viewport`, flipping and clamping. */
export function computeOverlayPosition(
  anchorRect: OverlayRectLike,
  size: { width: number; height: number },
  viewport: { width: number; height: number },
  options: OverlayPositionOptions = {},
): OverlayPosition {
  const placement0 = options.placement ?? "bottom";
  const align = options.align ?? "start";
  const offset = options.offset ?? 8;
  const padding = options.padding ?? 8;
  const flip = options.flip ?? true;
  const aLeft = anchorRect.left;
  const aTop = anchorRect.top;
  const aWidth = anchorRect.width ?? (anchorRect.right ?? aLeft) - aLeft;
  const aHeight = anchorRect.height ?? (anchorRect.bottom ?? aTop) - aTop;
  const aRight = aLeft + aWidth;
  const aBottom = aTop + aHeight;
  const clamp = (value: number, max: number): number =>
    Math.max(padding, Math.min(value, Math.max(padding, max)));

  let placement = placement0;
  if (placement === "bottom" || placement === "top") {
    const spaceBelow = viewport.height - padding - (aBottom + offset);
    const spaceAbove = aTop - offset - padding;
    if (
      flip &&
      placement === "bottom" &&
      size.height > spaceBelow &&
      spaceAbove > spaceBelow
    )
      placement = "top";
    else if (
      flip &&
      placement === "top" &&
      size.height > spaceAbove &&
      spaceBelow > spaceAbove
    )
      placement = "bottom";
    const top =
      placement === "bottom" ? aBottom + offset : aTop - offset - size.height;
    const wanted =
      align === "center"
        ? aLeft + aWidth / 2 - size.width / 2
        : align === "end"
          ? aRight - size.width
          : aLeft;
    return {
      top: clamp(top, viewport.height - padding - size.height),
      left: clamp(wanted, viewport.width - padding - size.width),
      placement,
      align,
    };
  }
  const spaceRight = viewport.width - padding - (aRight + offset);
  const spaceLeft = aLeft - offset - padding;
  if (
    flip &&
    placement === "right" &&
    size.width > spaceRight &&
    spaceLeft > spaceRight
  )
    placement = "left";
  else if (
    flip &&
    placement === "left" &&
    size.width > spaceLeft &&
    spaceRight > spaceLeft
  )
    placement = "right";
  const left =
    placement === "right" ? aRight + offset : aLeft - offset - size.width;
  const wanted =
    align === "center"
      ? aTop + aHeight / 2 - size.height / 2
      : align === "end"
        ? aBottom - size.height
        : aTop;
  return {
    top: clamp(wanted, viewport.height - padding - size.height),
    left: clamp(left, viewport.width - padding - size.width),
    placement,
    align,
  };
}

/**
 * Position `element` beside `anchor` (fixed, viewport coordinates) and keep
 * it there across scroll, resize and anchor/element size changes. The
 * element is hidden until the first placement is applied. `destroy()`
 * removes every listener and observer.
 */
export function placeOverlay(
  anchor: HTMLElement,
  element: HTMLElement,
  options: OverlayPositionOptions = {},
): OverlayPlacer {
  const doc = element.ownerDocument;
  const view = doc.defaultView;
  let destroyed = false;
  let raf = 0;
  const update = (): OverlayPosition => {
    const anchorRect = anchor.getBoundingClientRect();
    const sizeRect = element.getBoundingClientRect();
    const viewport = {
      width: doc.documentElement.clientWidth || view?.innerWidth || 0,
      height: doc.documentElement.clientHeight || view?.innerHeight || 0,
    };
    const pos = computeOverlayPosition(
      anchorRect,
      { width: sizeRect.width, height: sizeRect.height },
      viewport,
      options,
    );
    const left = `${pos.left}px`;
    const top = `${pos.top}px`;
    if (element.style.left !== left) element.style.left = left;
    if (element.style.top !== top) element.style.top = top;
    element.dataset.placement = pos.placement;
    element.dataset.align = pos.align;
    return pos;
  };
  const schedule = (): void => {
    if (destroyed || raf) return;
    if (view && typeof view.requestAnimationFrame === "function") {
      raf = view.requestAnimationFrame(() => {
        raf = 0;
        if (!destroyed) update();
      });
    } else update();
  };
  const previousVisibility = element.style.visibility;
  element.style.visibility = "hidden";
  const initial = update();
  element.style.visibility = previousVisibility;
  doc.addEventListener("scroll", schedule, true);
  view?.addEventListener("resize", schedule);
  let observer: ResizeObserver | null = null;
  if (typeof ResizeObserver !== "undefined") {
    observer = new ResizeObserver(schedule);
    observer.observe(anchor);
    observer.observe(element);
  }
  // Anchor movement without a size change (e.g. a dir flip on an ancestor
  // moving the anchor to the opposite edge) fires no ResizeObserver, so
  // watch layout-affecting attributes on the anchor and its ancestors.
  let attrObserver: MutationObserver | null = null;
  if (typeof MutationObserver !== "undefined") {
    attrObserver = new MutationObserver((records) => {
      if (destroyed) return;
      for (const record of records) {
        if (record.target !== element) {
          schedule();
          return;
        }
      }
    });
    const attrInit: MutationObserverInit = {
      attributes: true,
      attributeFilter: ["dir", "lang", "class", "style"],
    };
    const seen = new Set();
    let ancestor: HTMLElement | null = anchor;
    while (ancestor && !seen.has(ancestor)) {
      seen.add(ancestor);
      attrObserver.observe(ancestor, attrInit);
      ancestor = ancestor.parentElement;
    }
  }
  return {
    ...initial,
    update,
    destroy() {
      if (destroyed) return;
      destroyed = true;
      if (raf && view) view.cancelAnimationFrame(raf);
      raf = 0;
      doc.removeEventListener("scroll", schedule, true);
      view?.removeEventListener("resize", schedule);
      observer?.disconnect();
      observer = null;
      attrObserver?.disconnect();
      attrObserver = null;
    },
  };
}

/**
 * Focus `[data-autofocus]`, else the first focusable descendant, else the
 * element itself (give it `tabindex="-1"`). Returns whether focus landed.
 */
export function focusFirstOverlayElement(element: HTMLElement): boolean {
  const candidate =
    (element.querySelector("[data-autofocus]") as HTMLElement | null) ??
    (element.querySelector(
      'button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),a[href],[tabindex]:not([tabindex="-1"])',
    ) as HTMLElement | null) ??
    element;
  if (typeof candidate.focus !== "function") return false;
  try {
    candidate.focus();
  } catch {
    return false;
  }
  return element.ownerDocument.activeElement === candidate;
}

export const overlaySpecs = [
  spec({
    name: "Overlay",
    description:
      "Anchored overlay panel rendered into the shared themed portal host from core acquireOverlay: trigger button plus a dialog panel with title, close button and body, topmost-only Escape and outside dismissal, optional modal scroll lock and focus trap, and collision-aware anchor positioning. This component is also the public surface of the host contract (acquireOverlay, placeOverlay, computeOverlayPosition) used by Dialog, Popover, Menu and Tour.",
    parts: ["root", "trigger", "slot", "panel", "title", "body", "close"],
    props: {
      label: "string; trigger button text and accessible name",
      title: "string; panel heading text, referenced by aria-labelledby",
      children: "panel body content (string in JSON examples)",
      open: "boolean; controlled open state",
      defaultOpen:
        "boolean; initial open state when uncontrolled (default false)",
      onOpenChange:
        "(open:boolean)=>void; called on user-driven open/close requests only",
      modal:
        "boolean; aria-modal panel, document scroll lock and Tab focus trap (default false)",
      placement:
        "'top'|'bottom'|'left'|'right'; panel side of the trigger (default 'bottom')",
      align:
        "'start'|'center'|'end'; alignment along the trigger (default 'start')",
      offset: "number; gap in px between trigger and panel (default 8)",
      container:
        "HTMLElement; explicit portal host container (defaults to the closest .q-ui ancestor, then body)",
      id: "string; root id from which trigger and panel ids derive; generated when omitted",
      className: "string; extra classes on the root",
    },
    defaults: {
      placement: "bottom",
      align: "start",
      offset: 8,
      modal: false,
      defaultOpen: false,
      label: "Details",
      title: "Details",
    },
    slots: ["children"],
    states: ["open", "closed", "modal"],
    events: {
      openChange:
        "Boolean open state requested by trigger click, close button, Escape or outside press; never emitted for external open/defaultOpen updates.",
    },
    methods: ["open", "close", "toggle", "focus"],
    accessibility:
      "Trigger is a native button with aria-haspopup=dialog, aria-expanded and aria-controls pointing at the panel. The panel has role=dialog, aria-modal matching the modal prop and aria-labelledby its title. Opening moves focus into the panel (autofocus target, first focusable, else the panel); closing restores focus to the trigger while it is connected. Modal panels trap Tab; non-modal panels do not trap focus. Escape closes only the topmost layer.",
    form: "none; no form participation. The trigger is type=button so it never submits a surrounding form.",
    tokens: [
      "--surface",
      "--ink",
      "--muted",
      "--line",
      "--accent",
      "--radius",
      "--border",
      "--shadow",
      "--font",
      "--tracking",
      "--leading",
      "--button-bg",
      "--button-ink",
      "--button-height",
      "--button-radius",
      "--q-overlay-width",
    ],
    preferences: ["placement", "overlay"],
    example: {
      label: "Details",
      title: "Details panel",
      children: "Extra context about this item.",
      defaultOpen: true,
      placement: "bottom",
      align: "start",
    },
  }),
];
