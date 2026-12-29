import { VanillaMachine, normalizeProps, spreadProps } from "@zag-js/vanilla";
import {
  normalizeSliderValues,
  sliderConnect,
  sliderInitialValues,
  sliderMachine,
  sliderPayload,
  sliderRootState,
  sliderThumbName,
  sliderValueText,
  toSliderProps,
} from "@zpyoung/quirk-core";
import type {
  AnySliderOptions,
  RangeSliderOptions,
  SliderMachineProps,
  SliderOptions,
  SliderService,
} from "@zpyoung/quirk-core";
import { content, mount, uniqueId } from "../runtime";

export type { RangeSliderOptions, SliderOptions } from "@zpyoung/quirk-core";

/** Vanilla slider options: shared core options plus DOM content controls. */
export interface SliderVanillaOptions extends SliderOptions {
  children?: string | Node;
}

/** Vanilla range slider options: shared core options plus DOM content controls. */
export interface RangeSliderVanillaOptions extends RangeSliderOptions {
  children?: string | Node;
}

/** Handle returned by createSlider / createRangeSlider. */
export interface SliderHandle {
  element: HTMLElement;
  update(patch: { [key: string]: unknown }): void;
  on(name: string, listener: (detail: unknown) => void): () => void;
  destroy(): void;
  focus(index?: number): SliderHandle;
  getValue(): number | number[];
  setValue(value: number | readonly number[]): SliderHandle;
  reset(): SliderHandle;
}

export type RangeSliderHandle = SliderHandle;

type SpreadCleanup = (() => void) | undefined;

interface PartRecord {
  el: HTMLElement;
  cleanup: SpreadCleanup;
}

function createSliderImpl(
  options: AnySliderOptions,
  element: HTMLElement | undefined,
  range: boolean,
): SliderHandle {
  const host = element ?? document.createElement("div");
  const doc = host.ownerDocument;
  const initialValues = sliderInitialValues(options, range);
  let apiRef: ReturnType<typeof sliderConnect> | undefined;
  let currentValues: number[] = [...initialValues];

  const handle = mount(
    host,
    options as unknown as SliderOptions,
    !element,
    (ctx) => {
      const machineId = uniqueId(host, range ? "q-range-slider" : "q-slider");
      const baseClass = host.className;

      const machineProps = (): SliderMachineProps =>
        toSliderProps(
          {
            ...(ctx.options as AnySliderOptions),
            onValueChange: (value: number) => {
              const payload = value;
              const callback = ctx.options.onValueChange as unknown as
                ((next: number | number[]) => void) | undefined;
              callback?.(payload);
              ctx.emit("valueChange", payload);
            },
            onValueChangeEnd: (value: number) => {
              const payload = value;
              const callback = ctx.options.onValueChangeEnd as unknown as
                ((next: number | number[]) => void) | undefined;
              callback?.(payload);
              ctx.emit("valueChangeEnd", payload);
            },
          } as AnySliderOptions,
          machineId,
          range,
        );

      const machine = new VanillaMachine(sliderMachine, machineProps());

      const controlEl = doc.createElement("div");
      const trackEl = doc.createElement("div");
      const rangeEl = doc.createElement("div");
      trackEl.appendChild(rangeEl);
      controlEl.appendChild(trackEl);
      host.appendChild(controlEl);

      let labelRecord: PartRecord | null = null;
      let valueTextRecord: PartRecord | null = null;
      let controlCleanup: SpreadCleanup;
      let trackCleanup: SpreadCleanup;
      let rangeCleanup: SpreadCleanup;
      let rootCleanup: SpreadCleanup;
      let thumbRecords: PartRecord[] = [];
      let inputRecords: PartRecord[] = [];
      let childNode: Node | null = null;
      let lastChildren: unknown;

      const syncParts = (count: number) => {
        while (thumbRecords.length !== count) {
          if (thumbRecords.length > count) {
            const removed = thumbRecords.pop();
            removed?.cleanup?.();
            removed?.el.remove();
          } else {
            const el = doc.createElement("div");
            controlEl.appendChild(el);
            thumbRecords.push({ el, cleanup: undefined });
          }
        }
        while (inputRecords.length !== count) {
          if (inputRecords.length > count) {
            const removed = inputRecords.pop();
            removed?.cleanup?.();
            removed?.el.remove();
          } else {
            const el = doc.createElement("input");
            host.appendChild(el);
            inputRecords.push({ el, cleanup: undefined });
          }
        }
      };

      const render = (service: SliderService) => {
        const api = sliderConnect(service, normalizeProps);
        apiRef = api;
        currentValues = [...api.value];
        const o = ctx.options as AnySliderOptions;
        const count = api.value.length;
        syncParts(count);

        const thumbPropsList = api.value.map((_, index) =>
          api.getThumbProps({ index, name: sliderThumbName(o, index) }),
        );
        const firstThumbAriaDisabled = thumbPropsList[0]?.["aria-disabled"];
        const isDisabled =
          Boolean(o.disabled) ||
          firstThumbAriaDisabled === true ||
          firstThumbAriaDisabled === "true";

        if (o.label !== undefined) {
          if (!labelRecord) {
            labelRecord = {
              el: doc.createElement("label"),
              cleanup: undefined,
            };
          }
          if (!labelRecord.el.isConnected) {
            host.insertBefore(
              labelRecord.el,
              valueTextRecord?.el.isConnected ? valueTextRecord.el : controlEl,
            );
          }
          labelRecord.cleanup = spreadProps(
            labelRecord.el,
            {
              ...api.getLabelProps(),
              class: "q-slider__label",
              "data-q-part": "label",
            },
            machineId,
          );
          content(labelRecord.el, o.label);
        } else if (labelRecord?.el.isConnected) {
          labelRecord.el.remove();
        }

        if (o.showValue !== false) {
          if (!valueTextRecord) {
            valueTextRecord = {
              el: doc.createElement("span"),
              cleanup: undefined,
            };
          }
          if (!valueTextRecord.el.isConnected) {
            host.insertBefore(valueTextRecord.el, controlEl);
          }
          valueTextRecord.cleanup = spreadProps(
            valueTextRecord.el,
            {
              ...api.getValueTextProps(),
              class: "q-slider__value-text",
              "data-q-part": "valueText",
            },
            machineId,
          );
          content(
            valueTextRecord.el,
            sliderValueText(api.value, o.valueSuffix),
          );
        } else if (valueTextRecord?.el.isConnected) {
          valueTextRecord.el.remove();
        }

        controlCleanup = spreadProps(
          controlEl,
          {
            ...api.getControlProps(),
            class: "q-slider__control",
            "data-q-part": "control",
          },
          machineId,
        );
        trackCleanup = spreadProps(
          trackEl,
          {
            ...api.getTrackProps(),
            class: "q-slider__track",
            "data-q-part": "track",
          },
          machineId,
        );
        rangeCleanup = spreadProps(
          rangeEl,
          {
            ...api.getRangeProps(),
            class: "q-slider__range",
            "data-q-part": "range",
          },
          machineId,
        );

        thumbRecords.forEach((record, index) => {
          record.cleanup = spreadProps(
            record.el,
            {
              ...thumbPropsList[index],
              class: "q-slider__thumb",
              "data-q-part": "thumb",
            },
            machineId,
          );
        });

        inputRecords.forEach((record, index) => {
          record.cleanup = spreadProps(
            record.el,
            {
              ...api.getHiddenInputProps({
                index,
                name: sliderThumbName(o, index),
              }),
              class: "q-slider__hidden-input",
              "data-q-part": "hiddenInput",
              disabled: isDisabled ? true : undefined,
            },
            machineId,
          );
        });

        const kids = (o as { children?: string | Node }).children;
        if (kids !== lastChildren) {
          if (childNode) {
            childNode.parentNode?.removeChild(childNode);
            childNode = null;
          }
          if (typeof kids === "string") {
            childNode = doc.createTextNode(kids);
            host.appendChild(childNode);
          } else if (kids) {
            childNode = kids;
            host.appendChild(childNode);
          }
          lastChildren = kids;
        }

        rootCleanup = spreadProps(
          host,
          {
            ...api.getRootProps(),
            class: [
              baseClass,
              "q-slider",
              range ? "q-slider--range" : "q-slider--single",
              o.className,
            ]
              .filter(Boolean)
              .join(" "),
            "data-q-component": range ? "RangeSlider" : "Slider",
            "data-q-part": "root",
            "data-state": sliderRootState({
              disabled: isDisabled,
              readOnly: o.readOnly,
              dragging: api.dragging,
              focused: api.focused,
            }),
          },
          machineId,
        );
      };

      const unsubscribe = machine.subscribe(render);
      // Render before starting: the machine's start effects measure the
      // thumbs (trackThumbSize) and locate the root (trackFormControlState)
      // in the DOM, as they do under React where commit precedes effects.
      // Starting first leaves visibility:hidden thumbs that cannot focus.
      render(machine.service);
      machine.start();
      render(machine.service);

      ctx.listen(doc, "reset", (event) => {
        if (event.defaultPrevented) return;
        const target = event.target as Element | null;
        const o = ctx.options as AnySliderOptions;
        const formEl = o.form ? doc.getElementById(o.form) : null;
        if (
          host.closest("form") === target ||
          (formEl !== null && formEl === target)
        ) {
          apiRef?.setValue([...initialValues]);
        }
      });

      ctx.onUpdate(() => {
        machine.updateProps(machineProps());
        render(machine.service);
      });
      ctx.onDestroy(() => {
        unsubscribe();
        labelRecord?.cleanup?.();
        valueTextRecord?.cleanup?.();
        controlCleanup?.();
        trackCleanup?.();
        rangeCleanup?.();
        rootCleanup?.();
        thumbRecords.forEach((record) => record.cleanup?.());
        inputRecords.forEach((record) => record.cleanup?.());
        machine.stop();
      });
    },
  );

  const enriched = Object.assign(handle, {
    getValue(): number | number[] {
      return sliderPayload(currentValues, range);
    },
    setValue(value: number | readonly number[]): SliderHandle {
      const min = typeof options.min === "number" ? options.min : 0;
      const max = typeof options.max === "number" ? options.max : 100;
      const next = normalizeSliderValues(
        value,
        sliderThumbCountFor(range, currentValues.length),
        currentValues,
        min,
        max,
      );
      apiRef?.setValue(next);
      return enriched;
    },
    reset(): SliderHandle {
      if (options.value !== undefined) {
        (handle.update as (patch: { [key: string]: unknown }) => void)({
          value: [...initialValues],
        });
      } else {
        apiRef?.setValue([...initialValues]);
      }
      return enriched;
    },
    focus(index?: number): SliderHandle {
      const targetIndex = index ?? 0;
      const thumbs = host.querySelectorAll('[data-q-part="thumb"]');
      const el = thumbs[targetIndex] as HTMLElement | undefined;
      if (el) el.focus();
      else apiRef?.focus();
      return enriched;
    },
  }) as unknown as SliderHandle;

  return enriched;
}

function sliderThumbCountFor(range: boolean, current: number): number {
  return range ? 2 : Math.max(1, current);
}

/** Create a single-thumb slider in (or as) an element; see SliderVanillaOptions. */
export function createSlider(
  options: SliderVanillaOptions,
  element?: HTMLElement,
): SliderHandle {
  return createSliderImpl(options, element, false);
}

/** Create a two-thumb range slider in (or as) an element; see RangeSliderVanillaOptions. */
export function createRangeSlider(
  options: RangeSliderVanillaOptions,
  element?: HTMLElement,
): SliderHandle {
  return createSliderImpl(options, element, true);
}
