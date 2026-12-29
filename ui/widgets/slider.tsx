import { createElement, useEffect, useId, useMemo, useRef } from "react";
import type { CSSProperties, ReactNode, Ref } from "react";
import { mergeProps, normalizeProps, useMachine } from "@zag-js/react";
import type { PropTypes } from "@zag-js/react";
import type { Api as ZagSliderReactApi } from "@zag-js/slider";
import {
  sliderConnect,
  sliderInitialValues,
  sliderMachine,
  sliderRootState,
  sliderThumbName,
  sliderValueText,
  toSliderProps,
} from "@zpyoung/quirk-core";
import type {
  AnySliderOptions,
  RangeSliderOptions,
  SliderOptions,
} from "@zpyoung/quirk-core";
import { cx } from "../cx";

/** Slider API supplied with the React prop types `normalizeProps` produces. */
type ReactSliderApi = ZagSliderReactApi<PropTypes>;

/**
 * React props for the single-thumb Slider. The root is a div (`ref` targets
 * it) and extra native div props are forwarded to the root; the index
 * signature keeps those props open-ended alongside the typed slider options.
 */
export interface SliderProps extends SliderOptions {
  ref?: Ref<HTMLDivElement>;
  style?: CSSProperties;
  children?: ReactNode;
  [key: string]: unknown;
}

/** React props for the two-thumb RangeSlider; same root-forwarding as SliderProps. */
export interface RangeSliderProps extends RangeSliderOptions {
  ref?: Ref<HTMLDivElement>;
  style?: CSSProperties;
  children?: ReactNode;
  [key: string]: unknown;
}

type SliderImplProps = AnySliderOptions & {
  range: boolean;
  ref?: Ref<HTMLDivElement>;
  style?: CSSProperties;
  children?: ReactNode;
  [key: string]: unknown;
};

function SliderImpl(props: SliderImplProps) {
  const {
    label,
    thumbLabels,
    name,
    names,
    form,
    value,
    defaultValue,
    min,
    max,
    step,
    largeStep,
    minStepsBetweenThumbs,
    orientation,
    dir,
    disabled,
    readOnly,
    invalid,
    origin,
    thumbAlignment,
    thumbCollisionBehavior,
    valueSuffix,
    showValue = true,
    getAriaValueText,
    onValueChange,
    onValueChangeEnd,
    className,
    style,
    id,
    range,
    ref,
    children,
    ...rest
  } = props;

  const generatedId = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const machineId = id ?? `q-slider-${generatedId}`;

  const handlersRef = useRef({ onValueChange, onValueChangeEnd });
  handlersRef.current = { onValueChange, onValueChangeEnd };

  const coreOptions: AnySliderOptions = {
    label,
    thumbLabels,
    name,
    names,
    form,
    value,
    defaultValue,
    min,
    max,
    step,
    largeStep,
    minStepsBetweenThumbs,
    orientation,
    dir,
    disabled,
    readOnly,
    invalid,
    origin,
    thumbAlignment,
    thumbCollisionBehavior,
    valueSuffix,
    showValue,
    getAriaValueText,
  };

  const valueKey = JSON.stringify([value ?? null, defaultValue ?? null]);
  const machineProps = useMemo(
    () =>
      toSliderProps(
        {
          ...coreOptions,
          onValueChange: (next: number) =>
            handlersRef.current.onValueChange?.(next as never),
          onValueChangeEnd: (next: number) =>
            handlersRef.current.onValueChangeEnd?.(next as never),
        } as AnySliderOptions,
        machineId,
        range,
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      machineId,
      range,
      valueKey,
      label,
      thumbLabels,
      name,
      names,
      form,
      min,
      max,
      step,
      largeStep,
      minStepsBetweenThumbs,
      orientation,
      dir,
      disabled,
      readOnly,
      invalid,
      origin,
      thumbAlignment,
      thumbCollisionBehavior,
      valueSuffix,
      showValue,
      getAriaValueText,
    ],
  );

  const service = useMachine(sliderMachine, machineProps);
  const api = sliderConnect(service, normalizeProps);

  const thumbNames = api.value.map((_, index) =>
    sliderThumbName(coreOptions, index),
  );
  const thumbProps = api.value.map((_, index) =>
    api.getThumbProps({ index, name: thumbNames[index] }),
  );
  const firstThumbAriaDisabled = thumbProps[0]?.["aria-disabled"];
  const isDisabled =
    Boolean(disabled) ||
    firstThumbAriaDisabled === true ||
    firstThumbAriaDisabled === "true";

  const resetRef = useRef({
    api: undefined as ReactSliderApi | undefined,
    form: undefined as string | undefined,
    initial: undefined as number[] | undefined,
    machineId: "",
  });
  resetRef.current.api = api;
  resetRef.current.form = form;
  resetRef.current.machineId = machineId;
  if (resetRef.current.initial === undefined) {
    resetRef.current.initial = sliderInitialValues(coreOptions, range);
  }
  useEffect(() => {
    const onReset = (event: Event) => {
      if (event.defaultPrevented) return;
      const state = resetRef.current;
      if (!state.api || !state.initial) return;
      const target = event.target as Element | null;
      const rootEl = document.getElementById(`slider:${state.machineId}`);
      const formEl = state.form ? document.getElementById(state.form) : null;
      if (
        (rootEl !== null && rootEl.closest("form") === target) ||
        (formEl !== null && formEl === target)
      ) {
        state.api.setValue([...state.initial]);
      }
    };
    document.addEventListener("reset", onReset);
    return () => document.removeEventListener("reset", onReset);
  }, []);

  const rootProps = mergeProps(api.getRootProps(), { ...rest, style });

  return createElement(
    "div",
    {
      ...rootProps,
      ref,
      className: cx(
        "q-slider",
        range ? "q-slider--range" : "q-slider--single",
        className,
      ),
      "data-q-component": range ? "RangeSlider" : "Slider",
      "data-q-part": "root",
      "data-state": sliderRootState({
        disabled: isDisabled,
        readOnly,
        dragging: api.dragging,
        focused: api.focused,
      }),
    },
    label !== undefined
      ? createElement(
          "label",
          {
            ...api.getLabelProps(),
            className: "q-slider__label",
            "data-q-part": "label",
          },
          label,
        )
      : null,
    showValue
      ? createElement(
          "span",
          {
            ...api.getValueTextProps(),
            className: "q-slider__value-text",
            "data-q-part": "valueText",
          },
          sliderValueText(api.value, valueSuffix),
        )
      : null,
    createElement(
      "div",
      {
        ...api.getControlProps(),
        className: "q-slider__control",
        "data-q-part": "control",
      },
      createElement(
        "div",
        {
          ...api.getTrackProps(),
          className: "q-slider__track",
          "data-q-part": "track",
        },
        createElement("div", {
          ...api.getRangeProps(),
          className: "q-slider__range",
          "data-q-part": "range",
        }),
      ),
      thumbProps.map((thumbPropsForIndex, index) =>
        createElement("div", {
          key: index,
          ...thumbPropsForIndex,
          className: "q-slider__thumb",
          "data-q-part": "thumb",
        }),
      ),
    ),
    api.value.map((_, index) =>
      createElement("input", {
        key: index,
        ...api.getHiddenInputProps({ index, name: thumbNames[index] }),
        className: "q-slider__hidden-input",
        "data-q-part": "hiddenInput",
        disabled: isDisabled,
      }),
    ),
    children,
  );
}

/** Single-thumb slider; see SliderProps. The root div carries data-q-component="Slider". */
export function Slider(props: SliderProps) {
  return createElement(SliderImpl, { ...props, range: false });
}

/** Two-thumb range slider; see RangeSliderProps. The root div carries data-q-component="RangeSlider". */
export function RangeSlider(props: RangeSliderProps) {
  return createElement(SliderImpl, { ...props, range: true });
}
