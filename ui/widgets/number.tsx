import { useEffect, useId, useMemo, useRef } from "react";
import type { CSSProperties, Ref } from "react";
import { normalizeProps, useMachine } from "@zag-js/react";
import {
  coerceNumberValue,
  createNumberInputIds,
  mergeDescribedBy,
  normalizeNumberValue,
  numberInputConnect,
  numberInputMachine,
  toNumberInputProps,
} from "@zpyoung/quirk-core";
import type {
  NumberInputMachineProps,
  NumberInputOptions,
  NumberInputValueInvalidDetails,
} from "@zpyoung/quirk-core";
import { cx } from "../cx";

export type {
  NumberInputValue,
  NumberInputOptions,
  NumberInputRoundingMode,
  NumberInputValueInvalidDetails,
} from "@zpyoung/quirk-core";

export interface NumberInputProps extends Omit<
  NumberInputOptions,
  "onValueChange" | "onChange" | "onValueInvalid" | "className"
> {
  onValueChange?: (value: number | null) => void;
  onChange?: (value: number | null) => void;
  onValueInvalid?: (details: NumberInputValueInvalidDetails) => void;
  className?: string;
  style?: CSSProperties;
  describedBy?: string;
  "aria-describedby"?: string;
  ref?: Ref<HTMLDivElement>;
}

/**
 * Locale-aware decimal number field. The visible control is a spinbutton
 * (role from the Zag machine); a hidden native input submits the normalized
 * invariant value under `name`. See `numberSpecs` for the full contract.
 */
export function NumberInput({
  label,
  hint,
  error,
  describedBy,
  "aria-describedby": ariaDescribedBy,
  id,
  value,
  defaultValue,
  name,
  form,
  min,
  max,
  step,
  largeStep,
  smallStep,
  locale = "en-US",
  minimumFractionDigits,
  maximumFractionDigits,
  roundingMode,
  useGrouping,
  clampOnBlur,
  allowOverflow,
  steppers = true,
  spinOnPress,
  placeholder,
  required = false,
  disabled = false,
  readOnly = false,
  invalid,
  incrementLabel,
  decrementLabel,
  className,
  style,
  onValueChange,
  onChange,
  onValueInvalid,
  ref,
}: NumberInputProps) {
  const generatedId = useId().replace(/[^A-Za-z0-9_-]/g, "");
  const rootId = id ?? `q-number-${generatedId}`;
  const ids = useMemo(() => createNumberInputIds(rootId), [rootId]);
  const changeRef = useRef(onValueChange);
  changeRef.current = onValueChange;
  const plainChangeRef = useRef(onChange);
  plainChangeRef.current = onChange;
  const invalidRef = useRef(onValueInvalid);
  invalidRef.current = onValueInvalid;
  const initialRef = useRef<{
    value: NumberInputProps["value"];
    defaultValue: NumberInputProps["defaultValue"];
  } | null>(null);
  initialRef.current = { value, defaultValue };
  const lastNumericRef = useRef(
    coerceNumberValue(value !== undefined ? value : defaultValue, locale),
  );
  const syncedValueRef = useRef(
    value === undefined ? null : coerceNumberValue(value, locale),
  );
  const syncedLocaleRef = useRef(locale);
  const machineProps = useMemo(
    () =>
      toNumberInputProps(
        {
          value,
          defaultValue,
          min,
          max,
          step,
          largeStep,
          smallStep,
          locale,
          minimumFractionDigits,
          maximumFractionDigits,
          roundingMode,
          useGrouping,
          clampOnBlur,
          allowOverflow,
          spinOnPress,
          required,
          disabled,
          readOnly,
          invalid,
          error,
          incrementLabel,
          decrementLabel,
          onValueChange: (next) => {
            lastNumericRef.current = next;
            changeRef.current?.(next);
          },
          onChange: (next) => plainChangeRef.current?.(next),
          onValueInvalid: (details) => invalidRef.current?.(details),
        },
        ids,
      ) as NumberInputMachineProps & { id: string },
    [
      value,
      defaultValue,
      min,
      max,
      step,
      largeStep,
      smallStep,
      locale,
      minimumFractionDigits,
      maximumFractionDigits,
      roundingMode,
      useGrouping,
      clampOnBlur,
      allowOverflow,
      spinOnPress,
      required,
      disabled,
      readOnly,
      invalid,
      error,
      incrementLabel,
      decrementLabel,
      ids,
    ],
  );
  const service = useMachine(numberInputMachine, machineProps);
  const api = numberInputConnect(service, normalizeProps);
  const apiRef = useRef(api);
  apiRef.current = api;
  useEffect(() => {
    const rootEl = document.getElementById(ids.root);
    const hiddenEl = document.getElementById(
      ids.value,
    ) as HTMLInputElement | null;
    const inputEl = document.getElementById(
      ids.input,
    ) as HTMLInputElement | null;
    const formEl = hiddenEl?.form ?? inputEl?.form ?? rootEl?.closest("form");
    if (!formEl) return;
    const onReset = () => {
      queueMicrotask(() => {
        const initial = initialRef.current;
        const target =
          initial?.value !== undefined ? initial.value : initial?.defaultValue;
        const numeric = coerceNumberValue(target, locale);
        if (numeric === null) apiRef.current.clearValue();
        else apiRef.current.setValue(numeric);
      });
    };
    formEl.addEventListener("reset", onReset);
    return () => formEl.removeEventListener("reset", onReset);
  }, [form, ids.root, ids.value, ids.input, locale]);

  // Apply external `value` changes and locale switches to the uncontrolled
  // machine. A locale switch must re-set the numeric value formatted in the
  // new locale: otherwise the machine re-parses the old display string
  // ("1.50") with the new parser (de-DE reads "." as grouping -> 150).
  useEffect(() => {
    const localeChanged = syncedLocaleRef.current !== locale;
    syncedLocaleRef.current = locale;
    if (value !== undefined) {
      const nextValue = coerceNumberValue(value, locale);
      if (!Object.is(nextValue, syncedValueRef.current)) {
        syncedValueRef.current = nextValue;
        lastNumericRef.current = nextValue;
        if (nextValue === null) apiRef.current.clearValue();
        else apiRef.current.setValue(nextValue);
        return;
      }
      syncedValueRef.current = nextValue;
    }
    if (localeChanged) {
      const numeric = lastNumericRef.current;
      if (numeric === null) apiRef.current.clearValue();
      else apiRef.current.setValue(numeric);
    }
  }, [value, locale]);

  const labelText = label ?? "Number input";
  const describedByMerged = mergeDescribedBy(
    describedBy,
    ariaDescribedBy,
    hint ? ids.hint : undefined,
    error ? ids.error : undefined,
  );
  const hiddenValue = normalizeNumberValue(api.valueAsNumber, {
    locale,
    step,
    min,
    max,
    minimumFractionDigits,
    maximumFractionDigits,
    roundingMode,
    useGrouping,
  });
  const state =
    error || invalid || api.invalid ? "error" : disabled ? "disabled" : "valid";
  const stepperIcon = (pathD: string) => (
    <svg
      className="q-number__icon"
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d={pathD} />
    </svg>
  );
  return (
    <div
      {...api.getRootProps()}
      id={ids.root}
      ref={ref}
      className={cx(
        "q-number",
        state === "error" && "q-number--error",
        disabled && "q-number--disabled",
        required && "q-number--required",
        className,
      )}
      style={style}
      data-q-component="NumberInput"
      data-q-part="root"
      data-state={state}
    >
      <label
        {...api.getLabelProps()}
        className="q-number__label"
        data-q-part="label"
      >
        {labelText}
        {required && (
          <span className="q-number__required" aria-hidden="true">
            *
          </span>
        )}
      </label>
      <div
        {...api.getControlProps()}
        className="q-number__control"
        data-q-part="control"
      >
        {steppers && (
          <button
            {...api.getDecrementTriggerProps()}
            className="q-number__stepper"
            data-q-part="decrementTrigger"
          >
            {stepperIcon("M5 12h14")}
          </button>
        )}
        <input
          {...api.getInputProps()}
          className="q-number__input"
          data-q-part="input"
          placeholder={placeholder}
          aria-describedby={describedByMerged}
          aria-required={required || undefined}
          required={required || undefined}
          onBeforeInput={undefined}
        />
        {steppers && (
          <button
            {...api.getIncrementTriggerProps()}
            className="q-number__stepper"
            data-q-part="incrementTrigger"
          >
            {stepperIcon("M12 5v14M5 12h14")}
          </button>
        )}
      </div>
      <input
        type="hidden"
        id={ids.value}
        data-q-part="value"
        name={name}
        form={form}
        value={hiddenValue}
        disabled={disabled}
        readOnly
      />
      {hint && (
        <p id={ids.hint} className="q-number__hint" data-q-part="hint">
          {hint}
        </p>
      )}
      {error && (
        <p
          id={ids.error}
          role="alert"
          className="q-number__error"
          data-q-part="error"
        >
          {error}
        </p>
      )}
    </div>
  );
}
