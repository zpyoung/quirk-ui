import { VanillaMachine, normalizeProps, spreadProps } from "@zag-js/vanilla";
import {
  acquireOverlay,
  popoverConnect,
  popoverMachine,
  popoverIsOpen,
  resolvePlacement,
  setPopoverOpen,
  setTooltipOpen,
  toPopoverProps,
  toTooltipProps,
  tooltipConnect,
  tooltipMachine,
  tooltipIsOpen,
} from "@zpyoung/quirk-core";
import type {
  PopoverApi,
  PopoverMachineProps,
  PopoverOptions,
  PopoverService,
  TooltipApi,
  TooltipMachineProps,
  TooltipOptions,
  TooltipService,
} from "@zpyoung/quirk-core";
import { attrs, content, mount, uniqueId } from "../runtime";
import type { Handle } from "../runtime";

export type {
  PopoverInitialFocus,
  PopoverOptions,
  PopoverPlacement,
  TooltipOptions,
} from "@zpyoung/quirk-core";

/** Vanilla popover options: shared core options widened to accept DOM nodes. */
export interface PopoverVanillaOptions extends Omit<
  PopoverOptions,
  "trigger" | "children" | "content"
> {
  trigger?: string | Node;
  children?: string | Node;
  content?: string | Node;
  container?: HTMLElement;
  className?: string;
}

export interface PopoverHandle extends Handle<
  PopoverVanillaOptions,
  HTMLElement
> {
  open(): PopoverHandle;
  close(): PopoverHandle;
  toggle(): PopoverHandle;
  getOpen(): boolean;
}

/** Vanilla tooltip options: shared core options widened to accept DOM nodes. */
export interface TooltipVanillaOptions extends Omit<
  TooltipOptions,
  "label" | "trigger" | "children" | "content"
> {
  label?: string | Node;
  trigger?: string | Node;
  children?: string | Node;
  content?: string | Node;
  container?: HTMLElement;
  className?: string;
}

export interface TooltipHandle extends Handle<
  TooltipVanillaOptions,
  HTMLElement
> {
  open(): TooltipHandle;
  close(): TooltipHandle;
  toggle(): TooltipHandle;
  getOpen(): boolean;
}

function directPart(host: HTMLElement, part: string): HTMLElement | null {
  for (const child of Array.from(host.children)) {
    if (
      child instanceof HTMLElement &&
      child.getAttribute("data-q-part") === part
    )
      return child;
  }
  return null;
}

function isNodeValue(value: unknown): value is Node {
  return typeof Node !== "undefined" && value instanceof Node;
}

/** Remove a node from its parent (plain `Node` has no `remove()` in lib.dom). */
function removeNode(node: Node | null | undefined): void {
  node?.parentNode?.removeChild(node);
}

function joinClasses(...parts: Array<string | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

export function createPopover(
  options: PopoverVanillaOptions,
  element?: HTMLElement,
): PopoverHandle {
  const host = element ?? document.createElement("div");
  let serviceRef: PopoverService | undefined;
  let currentOpen = false;
  let nestedHandle: PopoverHandle | null = null;
  let nestedHost: HTMLElement | null = null;

  const handle = mount(host, options, !element, (ctx) => {
    const doc = host.ownerDocument;
    const existingTrigger = directPart(host, "trigger");
    const trigger = (
      existingTrigger && existingTrigger.tagName === "BUTTON"
        ? existingTrigger
        : doc.createElement("button")
    ) as HTMLButtonElement;
    const createdTrigger = trigger !== existingTrigger;
    if (createdTrigger) host.appendChild(trigger);
    const baseHostClass = host.className;
    const baseTriggerClass = createdTrigger ? "" : trigger.className;
    const machineId = options.id || host.id || uniqueId(trigger, "q-popover");

    // Reuse authored positioner/content (hand-written no-build markup) when present.
    let authoredContent: HTMLElement | null = null;
    let authoredPositioner: HTMLElement | null = directPart(host, "positioner");
    if (authoredPositioner) {
      authoredContent = directPart(authoredPositioner, "content");
    } else {
      authoredContent = directPart(host, "content");
    }
    const authoredNodes: Node[] = authoredContent
      ? Array.from(authoredContent.childNodes)
      : [];
    const takePart = (part: string): HTMLElement | null => {
      const index = authoredNodes.findIndex(
        (node) =>
          node.nodeType === 1 &&
          (node as Element).getAttribute("data-q-part") === part,
      );
      if (index === -1) return null;
      return authoredNodes.splice(index, 1)[0] as HTMLElement;
    };
    const authoredTitle = takePart("title");
    const authoredDescription = takePart("description");
    const authoredClose = takePart("closeTrigger");
    const authoredArrow = takePart("arrow");
    const authoredArrowTip = takePart("arrowTip");
    const authoredField = takePart("field");
    const titleEl = authoredTitle ?? doc.createElement("div");
    const descriptionEl = authoredDescription ?? doc.createElement("div");
    const closeBtn = (
      authoredClose && authoredClose.tagName === "BUTTON"
        ? authoredClose
        : doc.createElement("button")
    ) as HTMLButtonElement;
    const createdClose = closeBtn !== authoredClose;
    if (createdClose) closeBtn.textContent = "×";
    const arrowEl = authoredArrow ?? doc.createElement("div");
    const arrowTipEl = authoredArrowTip ?? doc.createElement("div");
    if (arrowTipEl.parentElement !== arrowEl) arrowEl.appendChild(arrowTipEl);
    const fieldInput = (
      authoredField && authoredField.tagName === "INPUT"
        ? authoredField
        : doc.createElement("input")
    ) as HTMLInputElement;
    const fieldWrap = doc.createElement("label");
    const fieldLabelEl = doc.createElement("span");
    fieldLabelEl.className = "q-popover__field-label";
    fieldWrap.appendChild(fieldLabelEl);
    fieldWrap.appendChild(fieldInput);
    const positioner = authoredPositioner ?? doc.createElement("div");
    const contentEl = authoredContent ?? doc.createElement("div");
    const baseContentClass = authoredContent ? contentEl.className : "";

    const overlay = acquireOverlay(trigger, {
      container: ctx.options.container,
      modal: ctx.options.modal ?? false,
      restoreFocus: ctx.options.restoreFocus ?? true,
    });
    overlay.element.appendChild(positioner);
    if (contentEl.parentElement !== positioner)
      positioner.appendChild(contentEl);

    const fieldId = `${machineId}-field`;
    let triggerSynced = false;
    let lastTriggerValue: unknown;
    let lastBodyValue: unknown;
    let bodyAuthored = true;
    let bodyTextNode: Text | null = null;
    let bodyNode: Node | null = null;
    let fieldInitialized = false;
    let lastFieldLabel: unknown;
    let lastNestedKey = "";
    let structureKey = "";
    // External controlled updates sync through updateProps (whose queued
    // transition may still surface an onOpenChange); suppress that echo so
    // only user gestures emit, matching the React controlled contract.
    let suppressOpenChange = false;
    let lastEmittedOpen: boolean | null = null;
    let prevApiOpen: boolean | null = null;

    const machineProps = (): PopoverMachineProps & { id: string } => {
      const o = ctx.options;
      const base = toPopoverProps(
        {
          open: o.open,
          defaultOpen: o.defaultOpen,
          disabled: o.disabled,
          modal: o.modal,
          autoFocus: o.autoFocus,
          restoreFocus: o.restoreFocus,
          closeOnEscape: o.closeOnEscape,
          closeOnInteractOutside: o.closeOnInteractOutside,
          placement: resolvePlacement(o.placement),
          offset: o.offset,
          collisionPadding: o.collisionPadding,
          flip: o.flip,
          sameWidth: o.sameWidth,
          onOpenChange: (open) => {
            if (suppressOpenChange) return;
            if (open === lastEmittedOpen) return;
            lastEmittedOpen = open;
            o.onOpenChange?.(open);
            o.onChange?.(open);
            ctx.emit("openChange", open);
          },
        },
        machineId,
      ) as PopoverMachineProps & { id: string };
      if (o.initialFocus === "content")
        return { ...base, initialFocusEl: () => contentEl };
      if (o.initialFocus === "trigger")
        return { ...base, initialFocusEl: () => trigger };
      if (o.initialFocus === "none")
        return { ...base, initialFocusEl: () => false };
      return base;
    };

    const machine = new VanillaMachine(popoverMachine, machineProps);
    let cleanTrigger: (() => void) | undefined;
    let cleanPositioner: (() => void) | undefined;
    let cleanContent: (() => void) | undefined;
    let cleanClose: (() => void) | undefined;
    let cleanArrow: (() => void) | undefined;
    let cleanArrowTip: (() => void) | undefined;
    let cleanTitle: (() => void) | undefined;
    let cleanDescription: (() => void) | undefined;

    const syncBody = (o: PopoverVanillaOptions) => {
      const value = o.children ?? o.content;
      if (value === undefined) {
        if (!bodyAuthored) {
          removeNode(bodyNode);
          if (bodyTextNode) bodyTextNode.remove();
          bodyNode = null;
          bodyTextNode = null;
          bodyAuthored = true;
          lastBodyValue = undefined;
        }
        for (const node of authoredNodes) contentEl.appendChild(node);
        return;
      }
      if (bodyAuthored) {
        for (const node of authoredNodes) removeNode(node);
        bodyAuthored = false;
      }
      if (value === lastBodyValue) return;
      lastBodyValue = value;
      if (isNodeValue(value)) {
        if (bodyTextNode) bodyTextNode.remove();
        bodyTextNode = null;
        bodyNode = value;
        contentEl.appendChild(value);
      } else {
        removeNode(bodyNode);
        bodyNode = null;
        if (!bodyTextNode) bodyTextNode = doc.createTextNode("");
        bodyTextNode.textContent = String(value);
        contentEl.appendChild(bodyTextNode);
      }
    };

    const syncNested = (o: PopoverVanillaOptions) => {
      const show = o.nestedTrigger != null;
      if (!show) {
        if (nestedHandle) {
          nestedHandle.destroy();
          nestedHandle = null;
          if (nestedHost) nestedHost.remove();
          nestedHost = null;
          lastNestedKey = "";
        }
        return;
      }
      const key = [
        String(o.nestedTrigger),
        String(o.nestedTitle ?? ""),
        String(o.nestedContent ?? ""),
        String(o.nestedDescription ?? ""),
        String(o.nestedFieldLabel ?? ""),
      ].join("\u0000");
      if (!nestedHandle) {
        nestedHost = doc.createElement("div");
        contentEl.appendChild(nestedHost);
        nestedHandle = createPopover(
          {
            trigger: o.nestedTrigger,
            title: o.nestedTitle,
            description: o.nestedDescription,
            children: o.nestedContent,
            fieldLabel: o.nestedFieldLabel,
            offset: o.offset,
            collisionPadding: o.collisionPadding,
            flip: o.flip,
            sameWidth: o.sameWidth,
            container: o.container,
          },
          nestedHost,
        );
        lastNestedKey = key;
      } else if (key !== lastNestedKey) {
        lastNestedKey = key;
        nestedHandle.update({
          trigger: o.nestedTrigger,
          title: o.nestedTitle,
          description: o.nestedDescription,
          children: o.nestedContent,
          fieldLabel: o.nestedFieldLabel,
        });
      }
    };

    const render = (service: PopoverService) => {
      serviceRef = service;
      const o = ctx.options;
      const api: PopoverApi = popoverConnect(service, normalizeProps);
      currentOpen = api.open;
      // An api flip driven by an external prop sync is not an emission;
      // remember its value so a queued duplicate invoke stays silent.
      if (prevApiOpen !== null && prevApiOpen !== api.open)
        lastEmittedOpen = api.open;
      prevApiOpen = api.open;

      attrs(host, {
        "data-q-component": "Popover",
        "data-q-part": "root",
        "data-state": api.open ? "open" : "closed",
        class: joinClasses(baseHostClass, "q-popover", o.className),
      });

      cleanTrigger = spreadProps(
        trigger,
        {
          ...api.getTriggerProps(),
          class: joinClasses(baseTriggerClass, "q-popover__trigger"),
          "data-q-part": "trigger",
          disabled: o.disabled || undefined,
        },
        machineId,
      );

      const triggerValue = o.trigger ?? o.label;
      if (createdTrigger || triggerValue !== undefined) {
        if (!triggerSynced || triggerValue !== lastTriggerValue) {
          content(trigger, triggerValue ?? "Popover");
          lastTriggerValue = triggerValue;
          triggerSynced = true;
        }
      } else {
        triggerSynced = true;
      }

      cleanPositioner = spreadProps(
        positioner,
        {
          ...api.getPositionerProps(),
          class: "q-popover__positioner",
          "data-q-part": "positioner",
          hidden: !api.open,
        },
        machineId,
      );
      cleanContent = spreadProps(
        contentEl,
        {
          ...api.getContentProps(),
          class: joinClasses(baseContentClass, "q-popover__content"),
          "data-q-part": "content",
        },
        machineId,
      );
      cleanArrow = spreadProps(
        arrowEl,
        {
          ...api.getArrowProps(),
          class: "q-popover__arrow",
          "data-q-part": "arrow",
          "aria-hidden": "true",
        },
        machineId,
      );
      cleanArrowTip = spreadProps(
        arrowTipEl,
        {
          ...api.getArrowTipProps(),
          class: "q-popover__arrow-tip",
          "data-q-part": "arrowTip",
        },
        machineId,
      );
      cleanClose = spreadProps(
        closeBtn,
        {
          ...api.getCloseTriggerProps(),
          class: "q-popover__close",
          "data-q-part": "closeTrigger",
        },
        machineId,
      );
      cleanTitle = spreadProps(
        titleEl,
        {
          ...api.getTitleProps(),
          class: "q-popover__title",
          "data-q-part": "title",
        },
        machineId,
      );
      cleanDescription = spreadProps(
        descriptionEl,
        {
          ...api.getDescriptionProps(),
          class: "q-popover__description",
          "data-q-part": "description",
        },
        machineId,
      );

      const showTitle = o.title != null || Boolean(authoredTitle);
      const showDescription =
        o.description != null || Boolean(authoredDescription);
      if (o.title != null && titleEl.textContent !== String(o.title))
        titleEl.textContent = String(o.title);
      if (
        o.description != null &&
        descriptionEl.textContent !== String(o.description)
      )
        descriptionEl.textContent = String(o.description);

      const showField = o.fieldLabel != null;
      const nextStructure = [
        showTitle ? "t" : "-",
        showDescription ? "d" : "-",
        (o.children ?? o.content) === undefined ? "a" : "b",
        showField ? "f" : "-",
        o.nestedTrigger != null ? "n" : "-",
      ].join("");
      const needsOrder = nextStructure !== structureKey;
      structureKey = nextStructure;
      if (needsOrder) {
        contentEl.appendChild(arrowEl);
        contentEl.appendChild(closeBtn);
        if (showTitle) contentEl.appendChild(titleEl);
        else titleEl.remove();
        if (showDescription) contentEl.appendChild(descriptionEl);
        else descriptionEl.remove();
      }
      syncBody(o);
      if (needsOrder) {
        if (showField) contentEl.appendChild(fieldWrap);
        else fieldWrap.remove();
      }
      if (showField) {
        if (o.fieldLabel !== lastFieldLabel) {
          lastFieldLabel = o.fieldLabel;
          if (isNodeValue(o.fieldLabel)) content(fieldLabelEl, o.fieldLabel);
          else content(fieldLabelEl, String(o.fieldLabel));
        }
        attrs(fieldWrap, { class: "q-popover__field", for: fieldId });
        attrs(fieldInput, {
          id: fieldId,
          class: "q-popover__field-control",
          "data-q-part": "field",
          type: "text",
          name: o.fieldName || undefined,
          placeholder: o.fieldPlaceholder || undefined,
        });
        if (o.fieldValue !== undefined) {
          if (fieldInput.value !== o.fieldValue)
            fieldInput.value = o.fieldValue;
        } else if (!fieldInitialized) {
          if (!authoredField) fieldInput.value = o.defaultFieldValue ?? "";
        }
        fieldInitialized = true;
        if (fieldWrap.parentElement !== contentEl)
          contentEl.appendChild(fieldWrap);
      } else {
        fieldWrap.remove();
      }
      syncNested(o);
    };

    const unsubscribe = machine.subscribe(render);
    // Render before start(): Zag's open-state effects resolve the trigger
    // eagerly (the dismissable layer's `exclude` list and proxyTabFocus),
    // so starting an initially-open popover first would bind an empty
    // exclude list and treat focus on the trigger as an outside
    // interaction, closing the popover (and emitting openChange:false)
    // before Escape is ever observable. Spreading the trigger/content ids
    // first binds those lookups, matching the React adapter (DOM commits
    // before the machine starts there).
    render(machine.service);
    machine.start();
    render(machine.service);

    ctx.onUpdate(() => {
      // Zag vanilla sends are microtask-queued: keep suppression set until
      // the queued sync transition has been consumed (cleared after it).
      suppressOpenChange = true;
      machine.updateProps(machineProps());
      render(machine.service);
      queueMicrotask(() => {
        suppressOpenChange = false;
      });
    });
    ctx.onDestroy(() => {
      unsubscribe();
      cleanTrigger?.();
      cleanPositioner?.();
      cleanContent?.();
      cleanClose?.();
      cleanArrow?.();
      cleanArrowTip?.();
      cleanTitle?.();
      cleanDescription?.();
      if (nestedHandle) nestedHandle.destroy();
      machine.stop();
      overlay.destroy();
      if (createdTrigger) trigger.remove();
    });
  });

  const enriched = Object.assign(handle, {
    open(): PopoverHandle {
      if (serviceRef && !options.disabled) setPopoverOpen(serviceRef, true);
      return enriched;
    },
    close(): PopoverHandle {
      if (serviceRef) setPopoverOpen(serviceRef, false);
      return enriched;
    },
    toggle(): PopoverHandle {
      if (serviceRef && !options.disabled)
        setPopoverOpen(serviceRef, !currentOpen);
      return enriched;
    },
    getOpen(): boolean {
      return serviceRef ? popoverIsOpen(serviceRef) : currentOpen;
    },
  }) as PopoverHandle;

  return enriched;
}

export function createTooltip(
  options: TooltipVanillaOptions,
  element?: HTMLElement,
): TooltipHandle {
  const host = element ?? document.createElement("div");
  let serviceRef: TooltipService | undefined;
  let currentOpen = false;

  const handle = mount(host, options, !element, (ctx) => {
    const doc = host.ownerDocument;
    const existingTrigger = directPart(host, "trigger");
    const trigger = (
      existingTrigger && existingTrigger.tagName === "BUTTON"
        ? existingTrigger
        : doc.createElement("button")
    ) as HTMLButtonElement;
    const createdTrigger = trigger !== existingTrigger;
    if (createdTrigger) host.appendChild(trigger);
    const baseHostClass = host.className;
    const baseTriggerClass = createdTrigger ? "" : trigger.className;
    const machineId = options.id || host.id || uniqueId(trigger, "q-tooltip");
    let wrapperEl: HTMLSpanElement | null = null;
    const existingWrapper = directPart(host, "wrapper");
    if (existingWrapper && existingWrapper.tagName === "SPAN") {
      wrapperEl = existingWrapper;
      if (trigger.parentElement !== wrapperEl) wrapperEl.appendChild(trigger);
    }

    let authoredContent: HTMLElement | null = null;
    let authoredPositioner: HTMLElement | null = directPart(host, "positioner");
    if (authoredPositioner) {
      authoredContent = directPart(authoredPositioner, "content");
    } else {
      authoredContent = directPart(host, "content");
    }
    const authoredNodes: Node[] = authoredContent
      ? Array.from(authoredContent.childNodes)
      : [];
    const arrowIndex = authoredNodes.findIndex(
      (node) =>
        node.nodeType === 1 &&
        (node as Element).getAttribute("data-q-part") === "arrow",
    );
    const authoredArrow =
      arrowIndex === -1
        ? null
        : (authoredNodes.splice(arrowIndex, 1)[0] as HTMLElement);
    const arrowEl = authoredArrow ?? doc.createElement("div");
    let arrowTipEl = authoredArrow
      ? (directPart(arrowEl, "arrowTip") ?? doc.createElement("div"))
      : doc.createElement("div");
    if (arrowTipEl.parentElement !== arrowEl) arrowEl.appendChild(arrowTipEl);
    const positioner = authoredPositioner ?? doc.createElement("div");
    const contentEl = authoredContent ?? doc.createElement("div");
    const baseContentClass = authoredContent ? contentEl.className : "";
    let authoredCleared = false;

    const overlay = acquireOverlay(trigger, {
      container: ctx.options.container,
      modal: false,
      restoreFocus: false,
    });
    overlay.element.appendChild(positioner);
    if (contentEl.parentElement !== positioner)
      positioner.appendChild(contentEl);

    let triggerSynced = false;
    let lastTriggerValue: unknown;
    let lastContentValue: unknown;
    let contentTextNode: Text | null = null;
    let contentNode: Node | null = null;

    const machineProps = (): TooltipMachineProps & { id: string } => {
      const o = ctx.options;
      return toTooltipProps(
        {
          open: o.open,
          defaultOpen: o.defaultOpen,
          disabled: o.disabled,
          focusableWrapper: o.focusableWrapper,
          openDelay: o.openDelay,
          closeDelay: o.closeDelay,
          closeOnEscape: o.closeOnEscape,
          closeOnClick: o.closeOnClick,
          closeOnPointerDown: o.closeOnPointerDown,
          closeOnScroll: o.closeOnScroll,
          interactive: o.interactive,
          placement: resolvePlacement(o.placement),
          offset: o.offset,
          collisionPadding: o.collisionPadding,
          flip: o.flip,
          onOpenChange: (open) => {
            o.onOpenChange?.(open);
            o.onChange?.(open);
            ctx.emit("openChange", open);
          },
        },
        machineId,
      ) as TooltipMachineProps & { id: string };
    };

    const machine = new VanillaMachine(tooltipMachine, machineProps);
    let cleanTrigger: (() => void) | undefined;
    let triggerOnWrapper = false;
    let cleanPositioner: (() => void) | undefined;
    let cleanContent: (() => void) | undefined;
    let cleanArrow: (() => void) | undefined;
    let cleanArrowTip: (() => void) | undefined;

    const render = (service: TooltipService) => {
      serviceRef = service;
      const o = ctx.options;
      const api: TooltipApi = tooltipConnect(service, normalizeProps);
      currentOpen = api.open;

      attrs(host, {
        "data-q-component": "Tooltip",
        "data-q-part": "root",
        "data-state": api.open ? "open" : "closed",
        class: joinClasses(baseHostClass, "q-tooltip", o.className),
      });

      if (o.focusableWrapper) {
        if (!wrapperEl) wrapperEl = doc.createElement("span");
        if (trigger.parentElement !== wrapperEl) wrapperEl.appendChild(trigger);
        if (wrapperEl.parentElement !== host) host.appendChild(wrapperEl);
      } else {
        if (trigger.parentElement !== host) host.appendChild(trigger);
        if (wrapperEl) {
          wrapperEl.remove();
          if (triggerOnWrapper) {
            cleanTrigger?.();
            cleanTrigger = undefined;
            triggerOnWrapper = false;
          }
        }
      }

      if (o.focusableWrapper && wrapperEl) {
        triggerOnWrapper = true;
        cleanTrigger = spreadProps(
          wrapperEl,
          {
            ...api.getTriggerProps(),
            class: "q-tooltip__wrapper",
            "data-q-part": "wrapper",
            tabIndex: 0,
          },
          machineId,
        );
        attrs(trigger, {
          type: "button",
          class: joinClasses(baseTriggerClass, "q-tooltip__trigger"),
          "data-q-part": "trigger",
          disabled: o.disabled || undefined,
        });
      } else {
        triggerOnWrapper = false;
        cleanTrigger = spreadProps(
          trigger,
          {
            ...api.getTriggerProps(),
            class: joinClasses(baseTriggerClass, "q-tooltip__trigger"),
            "data-q-part": "trigger",
            disabled: o.disabled || undefined,
          },
          machineId,
        );
      }

      const triggerValue = o.children ?? o.label ?? o.trigger;
      if (createdTrigger || triggerValue !== undefined) {
        if (!triggerSynced || triggerValue !== lastTriggerValue) {
          content(trigger, triggerValue ?? "Tooltip");
          lastTriggerValue = triggerValue;
          triggerSynced = true;
        }
      } else {
        triggerSynced = true;
      }

      cleanPositioner = spreadProps(
        positioner,
        {
          ...api.getPositionerProps(),
          class: "q-tooltip__positioner",
          "data-q-part": "positioner",
          hidden: !api.open,
        },
        machineId,
      );
      cleanContent = spreadProps(
        contentEl,
        {
          ...api.getContentProps(),
          class: joinClasses(baseContentClass, "q-tooltip__content"),
          "data-q-part": "content",
        },
        machineId,
      );
      cleanArrow = spreadProps(
        arrowEl,
        {
          ...api.getArrowProps(),
          class: "q-tooltip__arrow",
          "data-q-part": "arrow",
          "aria-hidden": "true",
        },
        machineId,
      );
      cleanArrowTip = spreadProps(
        arrowTipEl,
        {
          ...api.getArrowTipProps(),
          class: "q-tooltip__arrow-tip",
          "data-q-part": "arrowTip",
        },
        machineId,
      );

      contentEl.insertBefore(arrowEl, contentEl.firstChild);
      const textValue = o.content;
      if (textValue === undefined) {
        for (const node of authoredNodes) contentEl.appendChild(node);
      } else if (!authoredCleared) {
        authoredCleared = true;
        for (const node of authoredNodes) removeNode(node);
      }
      if (textValue !== undefined && textValue !== lastContentValue) {
        lastContentValue = textValue;
        if (isNodeValue(textValue)) {
          if (contentTextNode) contentTextNode.remove();
          contentTextNode = null;
          contentNode = textValue;
          contentEl.appendChild(textValue);
        } else {
          removeNode(contentNode);
          contentNode = null;
          if (!contentTextNode) contentTextNode = doc.createTextNode("");
          contentTextNode.textContent = String(textValue);
          contentEl.appendChild(contentTextNode);
        }
      }
      if (arrowEl.parentElement !== contentEl) contentEl.appendChild(arrowEl);
      if (contentTextNode && contentTextNode.parentElement !== contentEl)
        contentEl.appendChild(contentTextNode);
      if (contentNode && contentNode.parentElement !== contentEl)
        contentEl.appendChild(contentNode);
    };

    const unsubscribe = machine.subscribe(render);
    machine.start();
    render(machine.service);

    ctx.onUpdate(() => {
      machine.updateProps(machineProps());
      render(machine.service);
    });
    ctx.onDestroy(() => {
      unsubscribe();
      cleanTrigger?.();
      cleanPositioner?.();
      cleanContent?.();
      cleanArrow?.();
      cleanArrowTip?.();
      machine.stop();
      overlay.destroy();
      if (createdTrigger) trigger.remove();
    });
  });

  const enriched = Object.assign(handle, {
    open(): TooltipHandle {
      if (serviceRef && (!options.disabled || options.focusableWrapper))
        setTooltipOpen(serviceRef, true);
      return enriched;
    },
    close(): TooltipHandle {
      if (serviceRef) setTooltipOpen(serviceRef, false);
      return enriched;
    },
    toggle(): TooltipHandle {
      if (serviceRef && (!options.disabled || options.focusableWrapper))
        setTooltipOpen(serviceRef, !currentOpen);
      return enriched;
    },
    getOpen(): boolean {
      return serviceRef ? tooltipIsOpen(serviceRef) : currentOpen;
    },
  }) as TooltipHandle;

  return enriched;
}
