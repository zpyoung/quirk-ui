import { VanillaMachine, normalizeProps, spreadProps } from "@zag-js/vanilla";
import {
  normalizeTourSteps,
  toTourProps,
  tourConnect,
  tourFooterActions,
  syncTourHighlight,
  tourMachine,
  tourTargetKeys,
  tourTargetLabel,
} from "@zpyoung/quirk-core";
import type {
  TourApi,
  TourOptions,
  TourService,
  TourStatus,
} from "@zpyoung/quirk-core";
import { mount, uniqueId } from "../runtime";
import type { Handle } from "../runtime";

export type { TourOptions, TourStep } from "@zpyoung/quirk-core";

export interface TourHandle extends Handle {
  start(stepId?: string): TourHandle;
  next(): TourHandle;
  prev(): TourHandle;
  skip(): TourHandle;
  dismiss(): TourHandle;
  getStatus(): TourStatus;
}

export function createTour(
  options: TourOptions,
  element?: HTMLElement,
): TourHandle {
  const host = element ?? document.createElement("div");
  let serviceRef: TourService | undefined;
  let apiRef: TourApi | undefined;
  let status: TourStatus = "idle";

  const handle = mount(host, options, !element, (ctx) => {
    const doc = host.ownerDocument;
    const machineId = uniqueId(host, "q-tour");
    let completed = false;

    const mk = <K extends keyof HTMLElementTagNameMap>(
      tag: K,
      cls: string,
      part: string,
    ) => {
      const node = doc.createElement(tag);
      node.className = cls;
      node.setAttribute("data-q-part", part);
      return node;
    };

    const trigger = mk("button", "q-tour__trigger", "trigger");
    trigger.setAttribute("type", "button");
    const targetsBox = mk("div", "q-tour__targets", "targets");
    const backdrop = mk("div", "q-tour__backdrop", "backdrop");
    const spotlight = mk("div", "q-tour__spotlight", "spotlight");
    const positioner = mk("div", "q-tour__positioner", "positioner");
    const arrow = mk("div", "q-tour__arrow", "arrow");
    const arrowTip = mk("div", "q-tour__arrow-tip", "arrowTip");
    arrow.appendChild(arrowTip);
    const contentEl = mk("div", "q-tour__content", "content");
    const header = mk("div", "q-tour__header", "header");
    const titleEl = mk("h2", "q-tour__title", "title");
    const closeBtn = mk("button", "q-tour__close", "close");
    closeBtn.setAttribute("type", "button");
    closeBtn.textContent = "×";
    header.append(titleEl, closeBtn);
    const descEl = mk("p", "q-tour__description", "description");
    const footer = mk("div", "q-tour__footer", "footer");
    const progressEl = mk("span", "q-tour__progress", "progress");
    const actionsBox = mk("div", "q-tour__actions", "actions");
    footer.append(progressEl, actionsBox);
    contentEl.append(header, descEl, footer);
    positioner.append(arrow, contentEl);
    host.append(trigger, backdrop, spotlight, positioner);
    if (ctx.options.renderTargets !== false)
      host.insertBefore(targetsBox, backdrop);

    const syncRoot = () => {
      host.className = ["q-tour", ctx.options.className]
        .filter(Boolean)
        .join(" ");
      host.setAttribute("data-q-component", "Tour");
      host.setAttribute("data-q-part", "root");
      host.setAttribute("data-state", status);
      if (ctx.options.label) host.setAttribute("aria-label", ctx.options.label);
      else host.removeAttribute("aria-label");
    };
    syncRoot();

    let targetsSig = "";
    const syncTargets = () => {
      const wants = ctx.options.renderTargets !== false;
      if (!wants) {
        if (targetsBox.isConnected) targetsBox.remove();
        targetsSig = "";
        return;
      }
      if (!targetsBox.isConnected) host.insertBefore(targetsBox, backdrop);
      const keys = tourTargetKeys(normalizeTourSteps(ctx.options.steps));
      const sig = keys.join("|");
      if (sig === targetsSig) return;
      targetsSig = sig;
      while (targetsBox.firstChild)
        targetsBox.removeChild(targetsBox.firstChild);
      for (const key of keys) {
        const b = doc.createElement("button");
        b.setAttribute("type", "button");
        b.className = "q-tour__target";
        b.setAttribute("data-q-part", "target");
        b.setAttribute("data-q-tour-target", key);
        b.textContent = tourTargetLabel(key);
        targetsBox.appendChild(b);
      }
    };
    syncTargets();

    const machineProps = () =>
      toTourProps(
        {
          steps: ctx.options.steps,
          targetTimeout: ctx.options.targetTimeout,
          keyboardNavigation: ctx.options.keyboardNavigation,
          closeOnEscape: ctx.options.closeOnEscape,
          closeOnInteractOutside: ctx.options.closeOnInteractOutside,
          preventInteraction: ctx.options.preventInteraction,
          renderTargets: ctx.options.renderTargets,
        },
        machineId,
        () => host,
        {
          onStepChange: (d) => {
            ctx.options.onStepChange?.(d);
            ctx.emit("stepChange", d);
          },
          onStatusChange: (d) => {
            status = d.status;
            if (d.status === "started") completed = false;
            syncRoot();
            ctx.options.onStatusChange?.(d);
            ctx.emit("statusChange", d);
            if (d.status === "completed" && !completed) {
              completed = true;
              ctx.options.onComplete?.(d);
              ctx.emit("complete", d);
            }
          },
        },
      );

    const machine = new VanillaMachine(tourMachine, machineProps);
    const cleanups: (() => void)[] = [];
    let actionsSig = "";
    const spread = (el: Element, props: unknown, cls: string, part: string) => {
      cleanups.push(
        spreadProps(
          el,
          { ...(props as object), class: cls, "data-q-part": part },
          machineId,
        ),
      );
    };
    const render = (service: TourService) => {
      serviceRef = service;
      const api = tourConnect(service, normalizeProps);
      apiRef = api;
      for (const fn of cleanups) fn();
      cleanups.length = 0;
      syncRoot();
      syncTargets();
      const startLabel = ctx.options.startLabel ?? "Start tour";
      if (trigger.textContent !== startLabel) trigger.textContent = startLabel;
      trigger.disabled =
        api.open || normalizeTourSteps(ctx.options.steps).length === 0;
      const step: unknown = api.step;
      const stepObj =
        step && typeof step === "object"
          ? (step as { title?: unknown; description?: unknown; id?: unknown })
          : null;
      titleEl.textContent = stepObj ? String(stepObj.title ?? "") : "";
      descEl.textContent = stepObj ? String(stepObj.description ?? "") : "";
      progressEl.textContent = api.step ? api.getProgressText() : "";
      const normalizedSteps = normalizeTourSteps(ctx.options.steps);
      // Keep the footer actions mounted (inside the hidden card) before the
      // tour starts so the declared `action` part always exists; once a step
      // is current they reflect that step.
      const descriptors =
        normalizedSteps.length === 0
          ? []
          : api.step
            ? tourFooterActions(api.stepIndex, api.totalSteps)
            : tourFooterActions(0, normalizedSteps.length);
      syncTourHighlight(
        host,
        api.open && api.step
          ? (normalizedSteps[api.stepIndex]?.target ?? null)
          : null,
      );
      const sig =
        descriptors.map((d) => d.kind + ":" + d.label).join("|") +
        "@" +
        (stepObj ? String(stepObj.id ?? "") : "");
      if (sig !== actionsSig) {
        actionsSig = sig;
        while (actionsBox.firstChild)
          actionsBox.removeChild(actionsBox.firstChild);
        for (const d of descriptors) {
          const b = doc.createElement("button");
          b.setAttribute("type", "button");
          b.className = "q-tour__action q-tour__action--" + d.kind;
          b.setAttribute("data-q-part", "action");
          b.setAttribute("data-action", d.kind);
          b.textContent = d.label;
          actionsBox.appendChild(b);
        }
      }
      spread(backdrop, api.getBackdropProps(), "q-tour__backdrop", "backdrop");
      spread(
        spotlight,
        api.getSpotlightProps(),
        "q-tour__spotlight",
        "spotlight",
      );
      spread(
        positioner,
        api.getPositionerProps(),
        "q-tour__positioner",
        "positioner",
      );
      spread(arrow, api.getArrowProps(), "q-tour__arrow", "arrow");
      spread(arrowTip, api.getArrowTipProps(), "q-tour__arrow-tip", "arrowTip");
      spread(contentEl, api.getContentProps(), "q-tour__content", "content");
      spread(titleEl, api.getTitleProps(), "q-tour__title", "title");
      spread(closeBtn, api.getCloseTriggerProps(), "q-tour__close", "close");
      spread(
        descEl,
        api.getDescriptionProps(),
        "q-tour__description",
        "description",
      );
      spread(
        progressEl,
        api.getProgressTextProps(),
        "q-tour__progress",
        "progress",
      );
      const buttons = Array.from(actionsBox.children);
      descriptors.forEach((d, i) => {
        const btn = buttons[i];
        if (btn)
          spread(
            btn,
            api.getActionTriggerProps({ action: d.zagAction }),
            "q-tour__action q-tour__action--" + d.kind,
            "action",
          );
      });
    };

    const unsubscribe = machine.subscribe(render);
    machine.start();
    render(machine.service);
    ctx.listen(trigger, "click", () => {
      apiRef?.start();
    });
    ctx.onUpdate(() => {
      machine.updateProps(machineProps);
      syncRoot();
      render(machine.service);
    });
    ctx.onDestroy(() => {
      syncTourHighlight(host, null);
      unsubscribe();
      for (const fn of cleanups) fn();
      cleanups.length = 0;
      machine.stop();
    });
  });

  const enriched = Object.assign(handle, {
    start(stepId?: string): TourHandle {
      apiRef?.start(stepId);
      return enriched;
    },
    next(): TourHandle {
      // Zag's STEP.NEXT loops from the last step to the first; mirror the
      // Finish button instead: dismissing on the last step completes the
      // tour (single guarded complete event) and restores focus.
      if (apiRef?.open && apiRef.lastStep) {
        serviceRef?.send({ type: "DISMISS" });
      } else {
        apiRef?.next();
      }
      return enriched;
    },
    prev(): TourHandle {
      // Mirror the disabled Prev button on the first step rather than
      // letting Zag's looping prevIndex wrap to the last step.
      if (!(apiRef?.open && apiRef.firstStep)) apiRef?.prev();
      return enriched;
    },
    skip(): TourHandle {
      serviceRef?.send({ type: "SKIP" });
      return enriched;
    },
    dismiss(): TourHandle {
      serviceRef?.send({ type: "DISMISS" });
      return enriched;
    },
    getStatus(): TourStatus {
      return status;
    },
  }) as TourHandle;
  return enriched;
}
