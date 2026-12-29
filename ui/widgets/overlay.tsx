import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import type { CSSProperties, KeyboardEvent, ReactNode, Ref } from "react";
import { createPortal } from "react-dom";
import {
  acquireOverlay,
  focusFirstOverlayElement,
  placeOverlay,
} from "@zpyoung/quirk-core";
import type {
  OverlayAlign,
  OverlayHandle,
  OverlayPlacement,
  OverlayPlacer,
} from "@zpyoung/quirk-core";
import { cx } from "../cx";

/** Imperative handle exposed through the React 19 `ref` prop. */
export interface OverlayComponentHandle {
  open(): void;
  close(): void;
  toggle(): void;
  focus(): void;
}

export interface OverlayProps {
  label?: string;
  title?: string;
  children?: ReactNode;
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
  style?: CSSProperties;
  ref?: Ref<OverlayComponentHandle>;
}

const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

const FOCUSABLE_SELECTOR =
  'button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),a[href],[tabindex]:not([tabindex="-1"])';

export function Overlay({
  label = "Details",
  title = "Details",
  children,
  open,
  defaultOpen = false,
  onOpenChange,
  modal = false,
  placement = "bottom",
  align = "start",
  offset = 8,
  container,
  id,
  className,
  style,
  ref,
}: OverlayProps) {
  const uid = useId().replace(/[^A-Za-z0-9_-]/g, "");
  const rootId = id ?? `q-overlay-${uid}`;
  const triggerId = `${rootId}-trigger`;
  const panelId = `${rootId}-panel`;
  const titleId = `${rootId}-title`;
  const [internalOpen, setInternalOpen] = useState(defaultOpen);
  const isOpen = open ?? internalOpen;
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const overlayRef = useRef<OverlayHandle | null>(null);
  const placerRef = useRef<OverlayPlacer | null>(null);
  const openRef = useRef(isOpen);
  openRef.current = isOpen;
  const onOpenChangeRef = useRef(onOpenChange);
  onOpenChangeRef.current = onOpenChange;

  const requestOpenState = (next: boolean): void => {
    if (next === openRef.current) return;
    if (
      !next &&
      panelRef.current &&
      panelRef.current.contains(document.activeElement)
    )
      triggerRef.current?.focus();
    if (open === undefined) setInternalOpen(next);
    onOpenChangeRef.current?.(next);
  };
  const requestOpenStateRef = useRef(requestOpenState);
  requestOpenStateRef.current = requestOpenState;

  useIsomorphicLayoutEffect(() => {
    if (!isOpen) {
      setSlot((previous) => (previous ? null : previous));
      return;
    }
    const trigger = triggerRef.current;
    if (!trigger) return;
    const handle = acquireOverlay(trigger, {
      container,
      modal,
      restoreFocus: true,
      onEscape: () => requestOpenStateRef.current(false),
      onOutside: () => requestOpenStateRef.current(false),
    });
    overlayRef.current = handle;
    setSlot(handle.element);
    return () => {
      handle.destroy();
      if (overlayRef.current === handle) overlayRef.current = null;
    };
  }, [isOpen, modal, container]);

  useIsomorphicLayoutEffect(() => {
    if (!isOpen || !slot || !panelRef.current) return;
    focusFirstOverlayElement(panelRef.current);
  }, [isOpen, slot]);

  useIsomorphicLayoutEffect(() => {
    if (!isOpen || !slot || !triggerRef.current || !panelRef.current) return;
    const placer = placeOverlay(triggerRef.current, slot, {
      placement,
      align,
      offset,
    });
    placerRef.current = placer;
    return () => {
      placer.destroy();
      if (placerRef.current === placer) placerRef.current = null;
    };
  }, [isOpen, slot, placement, align, offset]);

  useIsomorphicLayoutEffect(() => {
    if (!ref) return;
    const handle: OverlayComponentHandle = {
      open: () => requestOpenStateRef.current(true),
      close: () => requestOpenStateRef.current(false),
      toggle: () => requestOpenStateRef.current(!openRef.current),
      focus: () => {
        (panelRef.current ?? triggerRef.current)?.focus();
      },
    };
    if (typeof ref === "function") ref(handle);
    else if (ref) ref.current = handle;
    return () => {
      if (typeof ref === "function") ref(null);
      else if (ref) ref.current = null;
    };
  }, [ref]);

  const handlePanelKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (!modal || event.key !== "Tab") return;
    const panel = panelRef.current;
    if (!panel) return;
    const focusable = Array.from(
      panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
    ).filter((el) => !el.hasAttribute("hidden"));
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
  };

  const panel =
    isOpen && slot
      ? createPortal(
          <div
            ref={panelRef}
            id={panelId}
            className={cx(
              "q-overlay__panel",
              modal && "q-overlay__panel--modal",
            )}
            data-q-part="panel"
            role="dialog"
            aria-modal={modal || undefined}
            aria-labelledby={titleId}
            tabIndex={-1}
            data-state={modal ? "modal" : "open"}
            onKeyDown={handlePanelKeyDown}
          >
            <h2 id={titleId} className="q-overlay__title" data-q-part="title">
              {title}
            </h2>
            <button
              type="button"
              className="q-overlay__close"
              data-q-part="close"
              aria-label="Close"
              onClick={() => requestOpenState(false)}
            >
              ×
            </button>
            <div className="q-overlay__body" data-q-part="body">
              {children}
            </div>
          </div>,
          slot,
        )
      : null;

  return (
    <div
      id={rootId}
      className={cx("q-overlay", className)}
      style={style}
      data-q-component="Overlay"
      data-q-part="root"
      data-state={isOpen ? (modal ? "modal" : "open") : "closed"}
    >
      <button
        ref={triggerRef}
        id={triggerId}
        type="button"
        className="q-overlay__trigger"
        data-q-part="trigger"
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        aria-controls={panelId}
        onClick={() => requestOpenState(!openRef.current)}
      >
        {label}
      </button>
      {panel}
    </div>
  );
}
