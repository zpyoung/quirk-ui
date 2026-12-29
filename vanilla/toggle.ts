import { VanillaMachine, normalizeProps, spreadProps } from "@zag-js/vanilla";
import {
  TOGGLE_EVENT_NAME,
  pressToggle,
  setTogglePressed,
  toggleConnect,
  toggleMachine,
  togglePressed,
  toToggleProps,
} from "@zpyoung/quirk-core";
import type {
  ToggleApi,
  ToggleMachineProps,
  ToggleOptions,
  ToggleService,
} from "@zpyoung/quirk-core";
import { attrs, content, mount, uniqueId } from "./runtime";
import type { Handle } from "./runtime";

export type { ToggleOptions } from "@zpyoung/quirk-core";

/** Vanilla toggle options: shared core options plus DOM content controls. */
export interface ToggleVanillaOptions extends ToggleOptions {
  label?: string;
  children?: string;
  indicator?: string;
  className?: string;
}

export interface ToggleHandle extends Handle<
  ToggleVanillaOptions,
  HTMLElement
> {
  toggle(): ToggleHandle;
  setPressed(pressed: boolean): ToggleHandle;
  reset(): ToggleHandle;
  getPressed(): boolean;
}

export function createToggle(
  options: ToggleVanillaOptions,
  element?: HTMLElement,
): ToggleHandle {
  const host = element ?? document.createElement("button");
  const initial: ToggleVanillaOptions = { ...options };
  let serviceRef: ToggleService | undefined;
  let currentPressed = false;

  const handle = mount(host, options, !element, (ctx) => {
    const trigger = (
      host.tagName === "BUTTON" ? host : document.createElement("button")
    ) as HTMLButtonElement;
    const createdTrigger = trigger !== host;
    if (createdTrigger) host.appendChild(trigger);
    const machineId = uniqueId(trigger, "q-toggle");
    const baseClasses = trigger.className;
    const wantsDefaultLabel = !element || createdTrigger;

    const machineProps = (): ToggleMachineProps & { id: string } => {
      const o = ctx.options;
      return toToggleProps(
        {
          pressed: o.pressed,
          defaultPressed: o.defaultPressed,
          disabled: o.disabled,
          // One Zag change fans out to the primary callback, its
          // `onChange` alias, and the single canonical DOM event
          // (`q:change`); reporters collapse all three surfaces to the
          // one normalized event per user action.
          onPressedChange: (pressed) => {
            o.onPressedChange?.(pressed);
            o.onChange?.(pressed);
            ctx.emit(TOGGLE_EVENT_NAME, pressed);
          },
        },
        machineId,
      ) as ToggleMachineProps & { id: string };
    };

    const machine = new VanillaMachine(toggleMachine, machineProps);
    let cleanupSpread: (() => void) | undefined;
    let indicatorEl: HTMLSpanElement | null = null;
    let labelNode: Text | null = null;

    const syncContent = (api: ToggleApi) => {
      const o = ctx.options;
      if (o.indicator !== undefined) {
        if (!indicatorEl) {
          indicatorEl = document.createElement("span");
          trigger.prepend(indicatorEl);
        }
        attrs(indicatorEl, {
          ...api.getIndicatorProps(),
          class: "q-toggle__indicator",
          "data-q-part": "indicator",
        });
        content(indicatorEl, o.indicator);
      } else if (indicatorEl) {
        indicatorEl.remove();
        indicatorEl = null;
      }
      const label =
        o.label ?? o.children ?? (wantsDefaultLabel ? "Toggle" : undefined);
      if (label !== undefined) {
        if (!labelNode) {
          for (const child of Array.from(trigger.childNodes)) {
            if (child !== indicatorEl) child.remove();
          }
          labelNode = document.createTextNode("");
          trigger.appendChild(labelNode);
        }
        labelNode.textContent = label;
      }
    };

    const render = (service: ToggleService) => {
      serviceRef = service;
      const api = toggleConnect(service, normalizeProps);
      currentPressed = api.pressed;
      cleanupSpread?.();
      cleanupSpread = spreadProps(
        trigger,
        {
          ...api.getRootProps(),
          id: machineId,
          class: [baseClasses, "q-toggle", ctx.options.className]
            .filter(Boolean)
            .join(" "),
          "data-q-component": "Toggle",
          "data-q-part": "root",
        },
        machineId,
      );
      syncContent(api);
    };

    const unsubscribe = machine.subscribe(render);
    machine.start();
    render(machine.service);

    ctx.onUpdate(() => {
      render(machine.service);
    });
    ctx.onDestroy(() => {
      unsubscribe();
      cleanupSpread?.();
      machine.stop();
      if (createdTrigger) trigger.remove();
    });
  });

  const enriched = Object.assign(handle, {
    toggle(): ToggleHandle {
      if (serviceRef) pressToggle(serviceRef);
      return enriched;
    },
    setPressed(pressed: boolean): ToggleHandle {
      if (serviceRef) setTogglePressed(serviceRef, pressed);
      return enriched;
    },
    reset(): ToggleHandle {
      const fallback = initial.defaultPressed ?? false;
      if (serviceRef && serviceRef.prop("pressed") !== undefined) {
        enriched.update({ pressed: fallback });
      } else if (serviceRef) {
        setTogglePressed(serviceRef, fallback);
      }
      return enriched;
    },
    getPressed(): boolean {
      return serviceRef ? togglePressed(serviceRef) : currentPressed;
    },
  }) as ToggleHandle;

  return enriched;
}
