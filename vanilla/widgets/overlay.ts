import { mount, content, uniqueId } from "../runtime";
import type { Handle } from "../runtime";
import {
  acquireOverlay,
  focusFirstOverlayElement,
  placeOverlay,
} from "@zpyoung/quirk-core";
import type {
  OverlayAlign,
  OverlayHandle as OverlayHostHandle,
  OverlayPlacement,
  OverlayPlacer,
} from "@zpyoung/quirk-core";

export interface OverlayOptions {
  label?: string;
  title?: string;
  children?: string | Node;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  modal?: boolean;
  placement?: OverlayPlacement;
  align?: OverlayAlign;
  offset?: number;
  container?: HTMLElement;
  id?: string;
  className?: string;
}

export interface OverlayVanillaHandle extends Handle<OverlayOptions> {
  open(): void;
  close(): void;
  toggle(): void;
}

const FOCUSABLE_SELECTOR =
  'button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),a[href],[tabindex]:not([tabindex="-1"])';

export function createOverlay(
  options: OverlayOptions,
  element?: HTMLElement,
): OverlayVanillaHandle {
  const rootEl: HTMLElement = element ?? document.createElement("div");
  const doc = rootEl.ownerDocument;
  let requestState: (next: boolean) => void = () => undefined;
  let isOpenNow = (): boolean => false;
  let panelEl: HTMLElement | null = null;
  let triggerEl: HTMLElement | null = null;

  const handle = mount(rootEl, options, !element, (ctx) => {
    const baseId = options.id ?? uniqueId(rootEl, "q-overlay");
    const triggerId = `${baseId}-trigger`;
    const panelId = `${baseId}-panel`;
    const titleId = `${baseId}-title`;

    rootEl.textContent = "";
    const trigger = doc.createElement("button");
    trigger.type = "button";
    trigger.className = "q-overlay__trigger";
    trigger.dataset.qPart = "trigger";
    rootEl.appendChild(trigger);

    const panel = doc.createElement("div");
    panel.className = "q-overlay__panel";
    panel.dataset.qPart = "panel";
    panel.setAttribute("role", "dialog");
    panel.tabIndex = -1;
    const titleEl = doc.createElement("h2");
    titleEl.className = "q-overlay__title";
    titleEl.dataset.qPart = "title";
    const closeButton = doc.createElement("button");
    closeButton.type = "button";
    closeButton.className = "q-overlay__close";
    closeButton.dataset.qPart = "close";
    closeButton.setAttribute("aria-label", "Close");
    closeButton.textContent = "×";
    const bodyEl = doc.createElement("div");
    bodyEl.className = "q-overlay__body";
    bodyEl.dataset.qPart = "body";
    panel.append(titleEl, closeButton, bodyEl);

    let isOpen = options.open ?? options.defaultOpen ?? false;
    let appliedChildren: string | Node | undefined;
    let hasAppliedChildren = false;
    isOpenNow = () => isOpen;
    panelEl = panel;
    triggerEl = trigger;
    let overlayHandle: OverlayHostHandle | null = null;
    let placer: OverlayPlacer | null = null;

    const placePanel = (): void => {
      placer?.destroy();
      placer = null;
      if (!overlayHandle) return;
      placer = placeOverlay(trigger, overlayHandle.element, {
        placement: options.placement ?? "bottom",
        align: options.align ?? "start",
        offset: options.offset ?? 8,
      });
    };

    const openPanel = (refocus: boolean): void => {
      if (overlayHandle) return;
      overlayHandle = acquireOverlay(trigger, {
        container: options.container,
        modal: options.modal ?? false,
        restoreFocus: true,
        onEscape: () => requestState(false),
        onOutside: () => requestState(false),
      });
      overlayHandle.element.appendChild(panel);
      placePanel();
      if (refocus) focusFirstOverlayElement(panel);
    };

    const closePanel = (): void => {
      placer?.destroy();
      placer = null;
      if (overlayHandle) {
        overlayHandle.destroy();
        overlayHandle = null;
      }
      panel.remove();
    };

    const applyAttributes = (): void => {
      rootEl.className =
        "q-overlay" + (options.className ? ` ${options.className}` : "");
      rootEl.dataset.qComponent = "Overlay";
      rootEl.dataset.qPart = "root";
      rootEl.id = options.id ?? baseId;
      rootEl.dataset.state = isOpen
        ? options.modal
          ? "modal"
          : "open"
        : "closed";
      trigger.id = triggerId;
      trigger.textContent = options.label ?? "Details";
      trigger.setAttribute("aria-haspopup", "dialog");
      trigger.setAttribute("aria-expanded", String(isOpen));
      trigger.setAttribute("aria-controls", panelId);
      panel.id = panelId;
      panel.className =
        "q-overlay__panel" + (options.modal ? " q-overlay__panel--modal" : "");
      if (options.modal) panel.setAttribute("aria-modal", "true");
      else panel.removeAttribute("aria-modal");
      panel.setAttribute("aria-labelledby", titleId);
      panel.dataset.state = options.modal ? "modal" : "open";
      titleEl.id = titleId;
      titleEl.textContent = options.title ?? "Details";
      // Only replace body content when `children` actually changed:
      // re-setting it on every attribute sync would destroy DOM consumers
      // mounted inside the body (e.g. a nested overlay's anchor, which a
      // first Escape has just restored focus to) before close can
      // restore focus to this overlay's trigger.
      if (!hasAppliedChildren || options.children !== appliedChildren) {
        hasAppliedChildren = true;
        appliedChildren = options.children;
        content(bodyEl, options.children ?? null);
      }
    };

    const request = (next: boolean): void => {
      if (next === isOpen) return;
      // Restore focus before any mutation below: when this request will
      // actually close the panel, focus may sit on content that the
      // attribute sync or panel removal is about to detach (the core
      // host can only restore focus while it is still inside the slot).
      if (
        !next &&
        options.open === undefined &&
        panel.contains(doc.activeElement as Node | null)
      )
        trigger.focus();
      if (options.open === undefined) isOpen = next;
      options.onOpenChange?.(next);
      ctx.emit("openChange", next);
      applyAttributes();
      if (isOpen) openPanel(true);
      else closePanel();
    };
    requestState = request;

    ctx.listen(trigger, "click", () => request(!isOpen));
    ctx.listen(closeButton, "click", () => request(false));
    ctx.listen(panel, "keydown", (event: KeyboardEvent) => {
      if (!options.modal || event.key !== "Tab") return;
      const focusable = Array.from(
        panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
      );
      if (focusable.length === 0) {
        event.preventDefault();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && event.target === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && event.target === last) {
        event.preventDefault();
        first.focus();
      }
    });

    applyAttributes();
    if (isOpen) openPanel(true);

    ctx.onUpdate((patch) => {
      const wasOpen = isOpen;
      if ("open" in patch && options.open !== undefined) isOpen = options.open;
      if (
        wasOpen &&
        !isOpen &&
        panel.contains(doc.activeElement as Node | null)
      )
        trigger.focus();
      applyAttributes();
      if (isOpen && !wasOpen) openPanel(true);
      else if (!isOpen && wasOpen) closePanel();
      else if (isOpen && ("modal" in patch || "container" in patch)) {
        closePanel();
        openPanel(false);
      } else if (
        isOpen &&
        ("placement" in patch || "align" in patch || "offset" in patch)
      )
        placePanel();
    });

    ctx.onDestroy(() => {
      closePanel();
    });
  });

  return Object.assign(handle, {
    open: () => requestState(true),
    close: () => requestState(false),
    toggle: () => requestState(!isOpenNow()),
    focus: () => {
      const target = panelEl && panelEl.isConnected ? panelEl : triggerEl;
      target?.focus?.();
    },
  });
}
