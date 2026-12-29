import { VanillaMachine, normalizeProps, spreadProps } from "@zag-js/vanilla";
import {
  coerceNumberValue,
  createNumberInputIds,
  mergeDescribedBy,
  normalizeNumber,
  normalizeNumberValue,
  numberInputConnect,
  numberInputMachine,
  toNumberInputProps,
} from "@zpyoung/quirk-core";
import type {
  NumberInputApi,
  NumberInputMachineProps,
  NumberInputService,
  NumberInputOptions,
  NumberInputIds,
} from "@zpyoung/quirk-core";
import { content, mount, uniqueId } from "../runtime";
import type { Handle } from "../runtime";

export type {
  NumberInputValue,
  NumberInputOptions,
  NumberInputRoundingMode,
  NumberInputValueInvalidDetails,
} from "@zpyoung/quirk-core";

/** Vanilla number options: shared core options plus DOM label content. */
export interface NumberInputVanillaOptions extends Omit<
  NumberInputOptions,
  "label"
> {
  label?: string | Node;
}

export interface NumberInputHandle extends Handle<NumberInputVanillaOptions> {
  increment(): NumberInputHandle;
  decrement(): NumberInputHandle;
  setValue(value: number | null): NumberInputHandle;
  clearValue(): NumberInputHandle;
  reset(): NumberInputHandle;
  getValue(): number | null;
}
/** Strip the DOM `label` (`string | Node`) down to the core string-only options. */
function toNumberInputCoreOptions(
  options: NumberInputVanillaOptions,
): NumberInputOptions {
  const { label: _label, ...coreOptions } = options;
  return coreOptions;
}
function makeStepperIcon(doc: Document, pathD: string): SVGElement {
  const svg = doc.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("class", "q-number__icon");
  svg.setAttribute("width", "16");
  svg.setAttribute("height", "16");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("aria-hidden", "true");
  const path = doc.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", pathD);
  svg.appendChild(path);
  return svg;
}

export function createNumberInput(
  options: NumberInputVanillaOptions,
  element?: HTMLElement,
): NumberInputHandle {
  const host = element ?? document.createElement("div");
  let apiRef: ReturnType<typeof numberInputConnect> | undefined;
  let resetRef: (() => void) | undefined;

  const handle = mount(host, options, !element, (ctx) => {
    const doc = host.ownerDocument;
    for (const child of Array.from(host.childNodes)) child.remove();
    const baseRootId = options.id ?? uniqueId(host, "q-number");
    const currentIds = (): NumberInputIds =>
      createNumberInputIds(ctx.options.id ?? baseRootId);
    const labelEl = doc.createElement("label");
    const controlEl = doc.createElement("div");
    const decrementEl = doc.createElement("button");
    decrementEl.appendChild(makeStepperIcon(doc, "M5 12h14"));
    const inputEl = doc.createElement("input");
    const incrementEl = doc.createElement("button");
    incrementEl.appendChild(makeStepperIcon(doc, "M12 5v14M5 12h14"));
    const hiddenEl = doc.createElement("input");
    hiddenEl.type = "hidden";
    hiddenEl.readOnly = true;
    controlEl.append(decrementEl, inputEl, incrementEl);
    host.append(labelEl, controlEl, hiddenEl);
    let hintEl: HTMLParagraphElement | null = null;
    let errorEl: HTMLParagraphElement | null = null;
    // Numeric value last reported by the machine, plus the external
    // `value`/`locale` last synced into it. External changes are applied
    // with `setValue` (see onUpdate) so user edits are never reverted by
    // an unchanged prop and a locale switch re-formats numerically.
    let lastNumeric: number | null = coerceNumberValue(
      options.value !== undefined ? options.value : options.defaultValue,
      options.locale ?? "en-US",
    );
    let syncedValue: number | null = coerceNumberValue(
      options.value,
      options.locale ?? "en-US",
    );
    let syncedLocale = options.locale ?? "en-US";
    let renderedInputValue = false;
    let lastLabelContent: string | Node | undefined;
    let lastLabelRequired = false;
    let labelRendered = false;
    const initialIds = currentIds();
    labelEl.id = initialIds.label;
    inputEl.id = initialIds.input;
    incrementEl.id = initialIds.incrementTrigger;
    decrementEl.id = initialIds.decrementTrigger;
    hiddenEl.id = initialIds.value;
    const machineProps = (): NumberInputMachineProps & { id: string } => {
      const o = ctx.options;
      return toNumberInputProps(
        {
          value: o.value,
          defaultValue: o.defaultValue,
          min: o.min,
          max: o.max,
          step: o.step,
          largeStep: o.largeStep,
          smallStep: o.smallStep,
          locale: o.locale,
          minimumFractionDigits: o.minimumFractionDigits,
          maximumFractionDigits: o.maximumFractionDigits,
          roundingMode: o.roundingMode,
          useGrouping: o.useGrouping,
          clampOnBlur: o.clampOnBlur,
          allowOverflow: o.allowOverflow,
          spinOnPress: o.spinOnPress,
          required: o.required,
          disabled: o.disabled,
          readOnly: o.readOnly,
          invalid: o.invalid,
          error: o.error,
          incrementLabel: o.incrementLabel,
          decrementLabel: o.decrementLabel,
          onValueChange: (value) => {
            lastNumeric = value;
            o.onValueChange?.(value);
            o.onChange?.(value);
            ctx.emit("valueChange", value);
          },
          onValueInvalid: (details) => {
            o.onValueInvalid?.(details);
            ctx.emit("valueInvalid", details);
          },
        },
        currentIds(),
      ) as NumberInputMachineProps & { id: string };
    };
    const machine = new VanillaMachine(numberInputMachine, machineProps);
    const cleanups: (() => void)[] = [];
    const render = (service: NumberInputService) => {
      const api = numberInputConnect(service, normalizeProps);
      apiRef = api;
      const o = ctx.options;
      const ids = currentIds();
      const state =
        o.error || o.invalid || api.invalid
          ? "error"
          : o.disabled
            ? "disabled"
            : "valid";
      for (const cleanup of cleanups.splice(0)) cleanup();
      cleanups.push(
        spreadProps(
          host,
          {
            ...api.getRootProps(),
            id: ids.root,
            class: [
              "q-number",
              state === "error" ? "q-number--error" : undefined,
              o.disabled ? "q-number--disabled" : undefined,
              o.required ? "q-number--required" : undefined,
              o.className || undefined,
            ]
              .filter(Boolean)
              .join(" "),
            "data-q-component": "NumberInput",
            "data-q-part": "root",
          },
          ids.root,
        ),
      );
      host.dataset.state = state;
      cleanups.push(
        spreadProps(
          labelEl,
          {
            ...api.getLabelProps(),
            id: ids.label,
            class: "q-number__label",
            "data-q-part": "label",
          },
          ids.root,
        ),
      );
      // Only rebuild label content on change: replacing children on every
      // render would disturb a click on the label mid-gesture.
      const labelContent = o.label ?? "Number input";
      if (
        !labelRendered ||
        lastLabelContent !== labelContent ||
        lastLabelRequired !== !!o.required
      ) {
        labelRendered = true;
        lastLabelContent = labelContent;
        lastLabelRequired = !!o.required;
        labelEl.replaceChildren();
        content(labelEl, labelContent);
        if (o.required) {
          const marker = doc.createElement("span");
          marker.className = "q-number__required";
          marker.setAttribute("aria-hidden", "true");
          marker.textContent = "*";
          labelEl.appendChild(marker);
        }
      }
      cleanups.push(
        spreadProps(
          controlEl,
          {
            ...api.getControlProps(),
            class: "q-number__control",
            "data-q-part": "control",
          },
          ids.root,
        ),
      );
      if (o.steppers === false) {
        decrementEl.remove();
        incrementEl.remove();
      } else {
        // Only insert when detached: re-appending on every render moves
        // DOM nodes and would blur a focused field or pressed stepper.
        if (decrementEl.parentNode !== controlEl)
          controlEl.insertBefore(decrementEl, inputEl);
        if (incrementEl.parentNode !== controlEl)
          controlEl.appendChild(incrementEl);
        cleanups.push(
          spreadProps(
            decrementEl,
            {
              ...api.getDecrementTriggerProps(),
              id: ids.decrementTrigger,
              class: "q-number__stepper",
              "data-q-part": "decrementTrigger",
            },
            ids.root,
          ),
        );
        cleanups.push(
          spreadProps(
            incrementEl,
            {
              ...api.getIncrementTriggerProps(),
              id: ids.incrementTrigger,
              class: "q-number__stepper",
              "data-q-part": "incrementTrigger",
            },
            ids.root,
          ),
        );
      }
      // Zag's normalized input props carry `value` (its formatted value)
      // and an `onbeforeinput` guard that rejects invalid partial text.
      // Spreading `value` on every render would overwrite transient edits
      // ("abc", "-") with the formatted value, and the guard would block
      // them outright; the machine syncs the DOM value itself (raw text
      // while editing, formatted on commit/step), so drop both keys and
      // seed the initial value once.
      const zagInputProps = api.getInputProps() as unknown as {
        [key: string]: unknown;
      };
      const {
        value: _zagValue,
        onbeforeinput: _zagBeforeInput,
        ...inputProps
      } = zagInputProps;
      void _zagValue;
      void _zagBeforeInput;
      cleanups.push(
        spreadProps(
          inputEl,
          {
            ...inputProps,
            id: ids.input,
            class: "q-number__input",
            "data-q-part": "input",
          },
          ids.root,
        ),
      );
      if (!renderedInputValue) {
        renderedInputValue = true;
        inputEl.value = api.value;
      }
      inputEl.required = !!o.required;
      if (o.placeholder) inputEl.setAttribute("placeholder", o.placeholder);
      else inputEl.removeAttribute("placeholder");
      const mergedDescribedBy = mergeDescribedBy(
        o.describedBy,
        o.hint ? ids.hint : undefined,
        o.error ? ids.error : undefined,
      );
      if (mergedDescribedBy)
        inputEl.setAttribute("aria-describedby", mergedDescribedBy);
      else inputEl.removeAttribute("aria-describedby");
      if (o.required) inputEl.setAttribute("aria-required", "true");
      else inputEl.removeAttribute("aria-required");
      hiddenEl.id = ids.value;
      hiddenEl.dataset.qPart = "value";
      if (o.name) hiddenEl.setAttribute("name", o.name);
      else hiddenEl.removeAttribute("name");
      if (o.form) hiddenEl.setAttribute("form", o.form);
      else hiddenEl.removeAttribute("form");
      hiddenEl.disabled = !!o.disabled;
      hiddenEl.value = normalizeNumberValue(
        api.valueAsNumber,
        toNumberInputCoreOptions(o),
      );
      if (o.hint) {
        if (!hintEl) {
          hintEl = doc.createElement("p");
          hintEl.className = "q-number__hint";
          hintEl.dataset.qPart = "hint";
        }
        hintEl.id = ids.hint;
        hintEl.textContent = o.hint;
      } else if (hintEl) {
        hintEl.remove();
        hintEl = null;
      }
      if (o.error) {
        if (!errorEl) {
          errorEl = doc.createElement("p");
          errorEl.className = "q-number__error";
          errorEl.dataset.qPart = "error";
          errorEl.setAttribute("role", "alert");
        }
        errorEl.id = ids.error;
        errorEl.textContent = o.error;
      } else if (errorEl) {
        errorEl.remove();
        errorEl = null;
      }
      // Append only detached parts: re-appending connected nodes on every
      // render moves them in the DOM and blurs a focused input.
      for (const part of [labelEl, controlEl, hiddenEl, hintEl, errorEl]) {
        if (part && part.parentNode !== host) host.appendChild(part);
      }
    };

    const syncReset = () => {
      const o = ctx.options;
      const target = o.value !== undefined ? o.value : o.defaultValue;
      const numeric = coerceNumberValue(target, o.locale ?? "en-US");
      if (!apiRef) return;
      lastNumeric = numeric;
      if (numeric === null) apiRef.clearValue();
      else apiRef.setValue(numeric);
    };
    resetRef = syncReset;
    ctx.listen(doc, "reset", (event: Event) => {
      const formEl = hiddenEl.form ?? inputEl.form ?? host.closest("form");
      if (!formEl || event.target !== formEl) return;
      queueMicrotask(syncReset);
    });
    const unsubscribe = machine.subscribe(render);
    machine.start();
    render(machine.service);
    ctx.onUpdate((patch) => {
      const o = ctx.options;
      const nextLocale = o.locale ?? "en-US";
      const localeChanged =
        !!patch && "locale" in patch && nextLocale !== syncedLocale;
      syncedLocale = nextLocale;
      let valueChanged = false;
      let nextNumeric: number | null = null;
      if (patch && "value" in patch && o.value !== undefined) {
        nextNumeric = coerceNumberValue(o.value, nextLocale);
        valueChanged = !Object.is(nextNumeric, syncedValue);
        syncedValue = nextNumeric;
      }
      // Re-set the numeric value (formatted for the current locale) rather
      // than letting the machine re-parse the old display string under a
      // new locale, where "1.50" in de-DE would read as 150.
      if (valueChanged) {
        lastNumeric = nextNumeric;
        if (nextNumeric === null) apiRef?.clearValue();
        else apiRef?.setValue(nextNumeric);
      } else if (localeChanged) {
        if (lastNumeric === null) apiRef?.clearValue();
        else apiRef?.setValue(lastNumeric);
      }
      render(machine.service);
    });
    ctx.onDestroy(() => {
      unsubscribe();
      for (const cleanup of cleanups.splice(0)) cleanup();
      machine.stop();
      labelEl.remove();
      controlEl.remove();
      hiddenEl.remove();
      hintEl?.remove();
      errorEl?.remove();
    });
  });
  const enriched = Object.assign(handle, {
    increment(): NumberInputHandle {
      apiRef?.increment();
      return enriched;
    },
    decrement(): NumberInputHandle {
      apiRef?.decrement();
      return enriched;
    },
    setValue(value: number | null): NumberInputHandle {
      if (value === null) apiRef?.clearValue();
      else apiRef?.setValue(value);
      return enriched;
    },
    clearValue(): NumberInputHandle {
      apiRef?.clearValue();
      return enriched;
    },
    reset(): NumberInputHandle {
      resetRef?.();
      return enriched;
    },
    getValue(): number | null {
      if (!apiRef) return null;
      return normalizeNumber(
        apiRef.valueAsNumber,
        toNumberInputCoreOptions(options),
      );
    },
  }) as NumberInputHandle;
  return enriched;
}
