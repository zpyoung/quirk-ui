import { VanillaMachine, normalizeProps, spreadProps } from "@zag-js/vanilla";
import {
  acquireOverlay,
  dialogConnect,
  dialogMachine,
  requestDialogClose,
  resolveDrawerEdge,
  toDialogProps,
} from "@zpyoung/quirk-core";
import type {
  DialogApi,
  DialogCloseReason,
  DialogCloseRequestHandler,
  DialogDismissEvent,
  DialogMachineProps,
  DialogOptions,
  DialogOpenChangeHandler,
  DialogService,
  DrawerEdge,
} from "@zpyoung/quirk-core";
import { attrs, content, mount, uniqueId } from "../runtime";
import type { Handle } from "../runtime";

/** Vanilla dialog options: shared machine options plus DOM content. */
export interface DialogVanillaOptions extends DialogOptions {
  title?: string | Node;
  description?: string | Node | false;
  trigger?: string | Node | null;
  children?: string | Node;
  closeLabel?: string;
  className?: string;
  container?: HTMLElement | null;
  disabled?: boolean;
  onClick?: (event: MouseEvent) => void;
  onOpenChange?: DialogOpenChangeHandler;
  onCloseRequest?: DialogCloseRequestHandler;
}

/** Vanilla drawer options: dialog options plus edge and pinned footer. */
export interface DrawerVanillaOptions extends DialogVanillaOptions {
  edge?: DrawerEdge;
  footer?: string | Node | null | false;
}

export interface DialogHandle extends Handle<
  DialogVanillaOptions,
  HTMLElement
> {
  open(): DialogHandle;
  close(): DialogHandle;
  setOpen(open: boolean): DialogHandle;
  getOpen(): boolean;
}

export interface DrawerHandle extends Handle<
  DrawerVanillaOptions,
  HTMLElement
> {
  open(): DrawerHandle;
  close(): DrawerHandle;
  setOpen(open: boolean): DrawerHandle;
  getOpen(): boolean;
}

type DialogKind = "dialog" | "drawer";

/** Live handles by host element so a second create/init on the same root
 * (declarative init after a factory mount) reuses one machine instead of
 * mounting a duplicate dialog over the same parts. */
const liveDialogHandles = new WeakMap();

const PART_ID_SUFFIX = {
  trigger: "trigger",
  backdrop: "backdrop",
  positioner: "positioner",
  content: "content",
  title: "title",
  description: "description",
  close: "close",
} as const;

/** True when el belongs to host itself, not to a nested component root. */
function isOwnPart(host: HTMLElement, el: HTMLElement): boolean {
  let node: HTMLElement | null = el;
  while (node && node !== host) {
    if (node.hasAttribute("data-q-component")) return false;
    node = node.parentElement;
  }
  return node === host;
}

function findPart(host: HTMLElement, part: string): HTMLElement | null {
  const own = Array.from(host.querySelectorAll(`[data-q-part="${part}"]`)).find(
    (el) => el instanceof HTMLElement && isOwnPart(host, el),
  ) as HTMLElement | undefined;
  if (own) return own;
  // Parts rendered into the overlay slot live outside the host subtree;
  // their Zag ids are derived from the root id, so look them up directly.
  const suffix = PART_ID_SUFFIX[part as keyof typeof PART_ID_SUFFIX];
  if (!suffix || !host.id) return null;
  const byId = host.ownerDocument?.getElementById(host.id + "-" + suffix);
  return byId && byId.getAttribute("data-q-part") === part ? byId : null;
}

function isNodeValue(value: unknown): value is Node {
  return (
    typeof Node !== "undefined" &&
    value !== null &&
    typeof value === "object" &&
    value instanceof Node
  );
}

function createDialogLike<T extends DialogVanillaOptions>(
  kind: DialogKind,
  options: T,
  element?: HTMLElement,
): Handle<T, HTMLElement> {
  if (element) {
    const existing = liveDialogHandles.get(element) as DialogHandle | undefined;
    if (existing) {
      if (options && Object.keys(options).length > 0) {
        existing.update(options);
      }
      return existing as never;
    }
  }
  const host = element ?? document.createElement("div");
  const doc = host.ownerDocument;
  const componentName = kind === "drawer" ? "Drawer" : "Dialog";
  const defaultTriggerLabel = kind === "drawer" ? "Open drawer" : "Open dialog";
  const rootClass = kind === "drawer" ? "q-dialog q-drawer" : "q-dialog";

  // Adopt pre-rendered parts (declarative composition in existing markup);
  // anything missing is created in canonical order.
  const adoptedTrigger = findPart(host, "trigger");
  const adoptedBackdrop = findPart(host, "backdrop");
  const adoptedPositioner = findPart(host, "positioner");
  const adoptedContent = findPart(host, "content");
  const adoptedTitle = findPart(host, "title");
  const adoptedDescription = findPart(host, "description");
  const adoptedClose = findPart(host, "close");
  const adoptedHeader = kind === "drawer" ? findPart(host, "header") : null;
  const adoptedBody = kind === "drawer" ? findPart(host, "body") : null;
  const adoptedFooter = kind === "drawer" ? findPart(host, "footer") : null;

  const triggerOptionEl =
    isNodeValue(options.trigger) && (options.trigger as Node).nodeType === 1
      ? (options.trigger as HTMLElement)
      : null;
  let triggerEl: HTMLButtonElement | null = (adoptedTrigger ??
    triggerOptionEl) as HTMLButtonElement | null;
  const createdTrigger = !triggerEl;
  if (!triggerEl && options.trigger === null) {
    triggerEl = null;
  } else if (!triggerEl) {
    triggerEl = doc.createElement("button");
    host.appendChild(triggerEl);
  } else if (triggerEl.parentNode !== host) {
    host.appendChild(triggerEl);
  }

  const backdropEl = adoptedBackdrop ?? doc.createElement("div");
  const positionerEl = adoptedPositioner ?? doc.createElement("div");
  const contentEl = adoptedContent ?? doc.createElement("div");
  if (adoptedContent && !adoptedPositioner) {
    adoptedContent.parentNode?.insertBefore(positionerEl, adoptedContent);
    positionerEl.appendChild(contentEl);
  } else if (contentEl.parentNode !== positionerEl) {
    positionerEl.appendChild(contentEl);
  }

  const titleEl = (adoptedTitle ?? doc.createElement("h2")) as HTMLElement;
  if (!adoptedTitle) contentEl.prepend(titleEl);
  let descriptionEl: HTMLElement | null = adoptedDescription;
  const closeEl = (adoptedClose ??
    doc.createElement("button")) as HTMLButtonElement;
  if (!adoptedClose) closeEl.textContent = "×";

  // Drawer header wraps title/description/close; body holds the children.
  let headerEl: HTMLElement | null = adoptedHeader;
  let headerWrapEl: HTMLElement | null = null;
  if (kind === "drawer") {
    headerEl ??= doc.createElement("div");
    if (!adoptedHeader) contentEl.prepend(headerEl);
    headerWrapEl = doc.createElement("div");
    headerEl.appendChild(headerWrapEl);
    if (titleEl.parentNode !== headerWrapEl) headerWrapEl.appendChild(titleEl);
    if (descriptionEl && descriptionEl.parentNode !== headerWrapEl) {
      headerWrapEl.appendChild(descriptionEl);
    }
    if (closeEl.parentNode !== headerEl) headerEl.appendChild(closeEl);
  } else {
    if (!descriptionEl) descriptionEl = null;
    if (!adoptedDescription) descriptionEl = null;
    if (closeEl.parentNode !== contentEl) contentEl.appendChild(closeEl);
  }

  const bodyEl = (adoptedBody ?? doc.createElement("div")) as HTMLElement;
  if (kind === "drawer") {
    if (bodyEl.parentNode !== contentEl) contentEl.appendChild(bodyEl);
  } else if (bodyEl.parentNode !== contentEl) {
    const anchor = closeEl.parentNode === contentEl ? closeEl : null;
    contentEl.insertBefore(bodyEl, anchor);
  }
  let footerEl: HTMLElement | null = adoptedFooter;
  if (footerEl && footerEl.parentNode !== contentEl)
    contentEl.appendChild(footerEl);

  const strayNodes = Array.from(host.childNodes).filter(
    (node) =>
      node !== triggerEl &&
      !(node instanceof Element && node.hasAttribute("data-q-part")),
  );
  let strayMoved = false;

  let serviceRef: DialogService | undefined;
  let apiRef: DialogApi | null = null;
  let lastOpen = false;
  const reasonRef: { current: DialogCloseReason | null } = { current: null };
  let requestCloseNow: (reason: DialogCloseReason) => boolean = () => true;

  const handle = mount(host, options, !element, (ctx) => {
    const machineId =
      (ctx.options.id as string | undefined) ?? uniqueId(host, `q-${kind}`);
    const edgeOf = () =>
      resolveDrawerEdge((ctx.options as DrawerVanillaOptions).edge);

    requestCloseNow = (reason) => {
      reasonRef.current = reason;
      const allowed = requestDialogClose(
        host,
        reason,
        ctx.options.onCloseRequest,
      );
      if (!allowed) reasonRef.current = null;
      return allowed;
    };

    const gatedTriggerClick = (event: MouseEvent) => {
      ctx.options.onClick?.(event);
      if (event.defaultPrevented) return;
      const api = apiRef;
      if (!api) return;
      const value = ctx.options.triggerValue;
      if (value !== undefined && value !== null && api.open) {
        const zagProps = api.getTriggerProps({ value }) as {
          onClick?: (e: MouseEvent) => void;
        };
        zagProps.onClick?.(event);
        return;
      }
      if (api.open) {
        if (requestCloseNow("trigger")) api.setOpen(false);
      } else {
        api.setOpen(true);
      }
    };

    const gatedCloseClick = (event: MouseEvent) => {
      if (event.defaultPrevented) return;
      event.stopPropagation();
      if (requestCloseNow("close-trigger")) apiRef?.setOpen(false);
    };

    // Vanilla `open` is update-driven state, not Zag controlled state: map it
    // to defaultOpen for the initial render and sync transitions from
    // onUpdate with notifications suppressed. This keeps handle.open()/close()
    // working after update({ open }) and emits nothing for external updates.
    // Zag's vanilla `send` is microtask-queued, so the pending external
    // target must stay set until the queued onOpenChange is consumed —
    // a flag cleared right after setOpen() leaks the external event.
    let pendingExternalOpen: boolean | null = null;
    const mappedOptions = (): DialogOptions => {
      const { open: openOption, ...sharedOptions } = ctx.options;
      return {
        ...sharedOptions,
        ...(openOption !== undefined && sharedOptions.defaultOpen === undefined
          ? { defaultOpen: openOption }
          : {}),
      };
    };

    const machineProps = (): DialogMachineProps & { id: string } =>
      toDialogProps(mappedOptions(), machineId, {
        onOpenChange: ({ open: next }) => {
          const reason = next ? ("open" as const) : reasonRef.current;
          reasonRef.current = null;
          if (pendingExternalOpen !== null) {
            pendingExternalOpen = null;
            // A newer external update may have landed while this
            // transition was queued; re-issue it (still suppressed).
            const want = ctx.options.open;
            if (want !== undefined && want !== next && apiRef) {
              pendingExternalOpen = want;
              apiRef.setOpen(want);
            }
            return;
          }
          if (ctx.options.open !== undefined) ctx.options.open = next;
          ctx.options.onOpenChange?.(next, { reason });
          ctx.emit("openChange", next);
        },
        onEscapeKeyDown: (event: DialogDismissEvent) => {
          ctx.options.onEscapeKeyDown?.(event);
          if (event.defaultPrevented) return;
          if (!requestCloseNow("escape")) event.preventDefault();
        },
        onInteractOutside: (event: DialogDismissEvent) => {
          ctx.options.onInteractOutside?.(event);
          if (event.defaultPrevented) return;
          if (!requestCloseNow("interact-outside")) event.preventDefault();
        },
        onPointerDownOutside: (event: DialogDismissEvent) => {
          ctx.options.onPointerDownOutside?.(event);
        },
        onFocusOutside: (event: DialogDismissEvent) => {
          ctx.options.onFocusOutside?.(event);
        },
        onRequestDismiss: (event: DialogDismissEvent) => {
          ctx.options.onRequestDismiss?.(event);
        },
      });

    const machine = new VanillaMachine(dialogMachine, machineProps);
    let cleanups: Array<() => void> = [];
    let lastTitle: unknown = Symbol("dialog-title-init");
    let lastDescription: unknown = Symbol("dialog-description-init");
    let lastTriggerContent: unknown = Symbol("dialog-trigger-init");
    let lastChildren: unknown = Symbol("dialog-children-init");
    let lastFooter: unknown = Symbol("dialog-footer-init");
    // Zag preventScroll already locks scroll while open (modal default);
    // the overlay layer must not lock for the root lifetime or closing
    // would leave the page locked until destroy.
    let overlay = acquireOverlay(host, {
      container:
        ctx.options.container instanceof HTMLElement
          ? ctx.options.container
          : undefined,
    });
    overlay.element.append(backdropEl, positionerEl);
    let lastOverlayContainer: unknown = ctx.options.container ?? null;

    const syncOverlay = () => {
      const container = ctx.options.container ?? null;
      if (container === lastOverlayContainer) return;
      lastOverlayContainer = container;
      overlay.destroy();
      overlay = acquireOverlay(host, {
        container: container instanceof HTMLElement ? container : undefined,
      });
      overlay.element.append(backdropEl, positionerEl);
    };

    const syncContent = () => {
      const o = ctx.options as DialogVanillaOptions & DrawerVanillaOptions;
      if (o.title !== undefined && o.title !== lastTitle) {
        lastTitle = o.title;
        content(titleEl, o.title);
      }
      const description = o.description;
      const hasDescription =
        description !== undefined &&
        description !== null &&
        description !== false &&
        description !== "";
      if (hasDescription) {
        if (!descriptionEl) {
          descriptionEl = doc.createElement("p");
          const parent = titleEl.parentNode ?? contentEl;
          parent.insertBefore(descriptionEl, titleEl.nextSibling);
        }
        if (description !== lastDescription) {
          lastDescription = description;
          content(descriptionEl, description as string | Node);
        }
      } else if (descriptionEl) {
        descriptionEl.remove();
        descriptionEl = null;
        lastDescription = description;
      }
      if (
        triggerEl &&
        o.trigger !== triggerEl &&
        o.trigger !== lastTriggerContent
      ) {
        lastTriggerContent = o.trigger;
        if (o.trigger !== undefined && o.trigger !== null) {
          content(triggerEl, o.trigger as string | Node);
        } else if (createdTrigger) {
          content(triggerEl, defaultTriggerLabel);
        }
      }
      if (!strayMoved) {
        strayMoved = true;
        if (o.children === undefined) {
          for (const node of strayNodes) bodyEl.appendChild(node);
        }
      }
      if (o.children !== undefined && o.children !== lastChildren) {
        lastChildren = o.children;
        content(bodyEl, o.children as string | Node);
      }
      if (kind === "drawer") {
        const footer = o.footer;
        if (footer !== undefined && footer !== null && footer !== false) {
          if (!footerEl) {
            footerEl = doc.createElement("div");
            contentEl.appendChild(footerEl);
          }
          if (footer !== lastFooter) {
            lastFooter = footer;
            content(footerEl, footer as string | Node);
          }
        } else if (footerEl) {
          footerEl.remove();
          footerEl = null;
          lastFooter = footer;
        }
      }
      if (triggerEl) {
        (triggerEl as HTMLButtonElement).disabled = Boolean(o.disabled);
      }
    };

    const render = (service: DialogService) => {
      serviceRef = service;
      const api = dialogConnect(service, normalizeProps) as DialogApi;
      apiRef = api;
      lastOpen = api.open;
      const o = ctx.options;
      syncContent();
      for (const cleanup of cleanups) cleanup();
      cleanups = [];
      const apply = (el: HTMLElement, props: Record<string, unknown>) => {
        cleanups.push(spreadProps(el, props, machineId));
      };
      attrs(host, {
        id: machineId,
        class: [rootClass, o.className].filter(Boolean).join(" "),
        "data-q-component": componentName,
        "data-q-part": "root",
        "data-state": api.open ? "open" : "closed",
        ...(kind === "drawer" ? { "data-edge": edgeOf() } : {}),
      });
      if (triggerEl) {
        apply(triggerEl, {
          ...api.getTriggerProps(
            o.triggerValue !== undefined && o.triggerValue !== null
              ? { value: o.triggerValue }
              : undefined,
          ),
          onClick: gatedTriggerClick,
          class: "q-dialog__trigger",
          "data-q-part": "trigger",
        });
      }
      apply(backdropEl, {
        ...api.getBackdropProps(),
        class: "q-dialog__backdrop",
        "data-q-part": "backdrop",
        "data-state": api.open ? "open" : "closed",
      });
      apply(positionerEl, {
        ...api.getPositionerProps(),
        class:
          kind === "drawer"
            ? "q-dialog__positioner q-drawer__positioner"
            : "q-dialog__positioner",
        "data-q-part": "positioner",
        hidden: !api.open,
      });
      apply(contentEl, {
        ...api.getContentProps(),
        class:
          kind === "drawer"
            ? "q-dialog__content q-drawer__content"
            : "q-dialog__content",
        "data-q-part": "content",
        "data-state": api.open ? "open" : "closed",
        ...(kind === "drawer" ? { "data-edge": edgeOf() } : {}),
      });
      // spreadProps cleanup only drops its prev-attrs record, so an
      // attribute Zag stops emitting (aria-describedby once the
      // description part is gone, incl. description-less dialogs whose
      // rendered tracking lags) would survive every re-render. Enforce
      // centrally after applying content props.
      if (!descriptionEl) contentEl.removeAttribute("aria-describedby");
      apply(titleEl, {
        ...api.getTitleProps(),
        class: "q-dialog__title",
        "data-q-part": "title",
      });
      if (descriptionEl) {
        apply(descriptionEl, {
          ...api.getDescriptionProps(),
          class: "q-dialog__description",
          "data-q-part": "description",
        });
      }
      if (headerEl) {
        attrs(headerEl, {
          class: "q-drawer__header",
          "data-q-part": "header",
        });
      }
      attrs(bodyEl, {
        class: kind === "drawer" ? "q-drawer__body" : "q-dialog__children",
        ...(kind === "drawer" ? { "data-q-part": "body" } : {}),
      });
      if (footerEl) {
        attrs(footerEl, {
          class: "q-drawer__footer",
          "data-q-part": "footer",
        });
      }
      apply(closeEl, {
        ...api.getCloseTriggerProps(),
        onClick: gatedCloseClick,
        class: "q-dialog__close",
        "data-q-part": "close",
        "aria-label":
          o.closeLabel ?? closeEl.getAttribute("aria-label") ?? "Close dialog",
      });
    };

    const unsubscribe = machine.subscribe(render);
    machine.start();
    render(machine.service);

    ctx.onUpdate(() => {
      syncOverlay();
      machine.updateProps({});
      render(machine.service);
      const want = ctx.options.open;
      if (want !== undefined && apiRef && apiRef.open !== want) {
        pendingExternalOpen = want;
        apiRef.setOpen(want);
      }
    });
    ctx.onDestroy(() => {
      unsubscribe();
      for (const cleanup of cleanups) cleanup();
      cleanups = [];
      machine.stop();
      overlay.destroy();
    });
  });

  const destroyHandle = handle.destroy;
  const enriched = /* @__PURE__ */ Object.assign(handle, {
    open(): DialogHandle {
      if (apiRef && !apiRef.open) apiRef.setOpen(true);
      return enriched as DialogHandle;
    },
    close(): DialogHandle {
      if (apiRef && apiRef.open && requestCloseNow("programmatic")) {
        apiRef.setOpen(false);
      }
      return enriched as DialogHandle;
    },
    setOpen(next: boolean): DialogHandle {
      if (next) enriched.open();
      else enriched.close();
      return enriched as DialogHandle;
    },
    getOpen(): boolean {
      return apiRef ? apiRef.open : lastOpen;
    },
    destroy(): void {
      liveDialogHandles.delete(host);
      destroyHandle.call(handle);
    },
  });
  liveDialogHandles.set(host, enriched as DialogHandle);
  return enriched as Handle<T, HTMLElement>;
}

export function createDialog(
  options: DialogVanillaOptions,
  element?: HTMLElement,
): DialogHandle {
  return createDialogLike("dialog", options, element) as DialogHandle;
}

export function createDrawer(
  options: DrawerVanillaOptions,
  element?: HTMLElement,
): DrawerHandle {
  return createDialogLike(
    "drawer",
    options as DialogVanillaOptions,
    element,
  ) as DrawerHandle;
}
