import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { ComponentPropsWithRef, CSSProperties, FormEvent } from "react";
import {
  clampAutoGrowHeight,
  createFieldIds,
  createRadioOptionIds,
  mergeDescribedBy,
  normalizeRadioOptions,
} from "@zpyoung/quirk-core";
import type {
  FieldLabelPosition,
  RadioGroupOrientation,
  RadioOption,
  TextareaResize,
} from "@zpyoung/quirk-core";
import { cx } from "../cx";
import { useFieldIds } from "../forms";

export type { RadioGroupOrientation, RadioOption, TextareaResize };

export interface TextareaProps extends Omit<
  ComponentPropsWithRef<"textarea">,
  | "aria-describedby"
  | "aria-invalid"
  | "aria-required"
  | "onResize"
  | "onResizeCapture"
> {
  label: string;
  hint?: string;
  error?: string;
  describedBy?: string;
  "aria-describedby"?: string;
  labelPosition?: FieldLabelPosition;
  resize?: TextareaResize;
  autoGrow?: boolean;
  maxRows?: number;
  onValueChange?: (value: string) => void;
}

export function Textarea({
  label,
  hint,
  error,
  id,
  describedBy,
  "aria-describedby": ariaDescribedBy,
  labelPosition = "inside",
  resize = "vertical",
  autoGrow = false,
  maxRows,
  rows = 3,
  required,
  disabled,
  readOnly,
  value,
  defaultValue,
  onValueChange,
  onChange,
  onCompositionStart,
  onCompositionEnd,
  onReset,
  className,
  style,
  ref,
  ...rest
}: TextareaProps) {
  const ids = useFieldIds(id);
  const describedByMerged = mergeDescribedBy(
    describedBy,
    ariaDescribedBy,
    hint ? ids.hintId : undefined,
    error ? ids.errorId : undefined,
  );
  const innerRef = useRef<HTMLTextAreaElement | null>(null);
  const composingRef = useRef(false);
  const [initialValue] = useState(() => String(value ?? defaultValue ?? ""));
  const setRef = useCallback(
    (node: HTMLTextAreaElement | null) => {
      innerRef.current = node;
      if (typeof ref === "function") ref(node);
      else if (ref && typeof ref === "object")
        (ref as { current: HTMLTextAreaElement | null }).current = node;
    },
    [ref],
  );

  const measure = useCallback(() => {
    const el = innerRef.current;
    if (!el || !autoGrow) return;
    const view = el.ownerDocument?.defaultView;
    if (!view) return;
    const cs = view.getComputedStyle(el);
    const lineHeight =
      parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.5 || 20;
    const extras =
      (parseFloat(cs.paddingTop) || 0) +
      (parseFloat(cs.paddingBottom) || 0) +
      (parseFloat(cs.borderTopWidth) || 0) +
      (parseFloat(cs.borderBottomWidth) || 0);
    const minH = (rows ?? 3) * lineHeight + extras;
    const maxH = maxRows != null ? maxRows * lineHeight + extras : undefined;
    el.style.height = "auto";
    el.style.height = `${clampAutoGrowHeight(el.scrollHeight, minH, maxH)}px`;
  }, [autoGrow, maxRows, rows]);

  useEffect(() => {
    if (!autoGrow) {
      const el = innerRef.current;
      if (el) el.style.height = "";
      return;
    }
    measure();
    const el = innerRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => measure());
    ro.observe(el);
    return () => ro.disconnect();
  }, [autoGrow, measure]);

  useEffect(() => {
    if (autoGrow) measure();
  }, [value, autoGrow, measure]);

  const emit = (current: string) => onValueChange?.(current);

  const labelNode = (
    <label className="q-field__label" htmlFor={ids.id} data-q-part="label">
      {label}
      {required && (
        <span className="q-field__required" aria-hidden="true">
          *
        </span>
      )}
    </label>
  );

  return (
    <div
      className={cx(
        "q-field",
        "q-textarea",
        `q-field--label-${labelPosition}`,
        error && "q-field--error",
        disabled && "q-field--disabled",
        required && "q-field--required",
        className,
      )}
      style={style}
      data-q-component="Textarea"
      data-q-part="root"
      data-label-position={labelPosition}
      data-state={error ? "error" : "valid"}
      data-resize={resize}
      data-auto-grow={autoGrow ? "true" : "false"}
      onReset={(event) => {
        onReset?.(event as unknown as FormEvent<HTMLTextAreaElement>);
        requestAnimationFrame(() => measure());
      }}
    >
      {labelPosition !== "inside" && labelNode}
      <div className="q-field__box" data-q-part="box">
        {labelPosition === "inside" && labelNode}
        <textarea
          {...rest}
          ref={setRef}
          id={ids.id}
          className="q-field__control q-textarea__control"
          data-q-part="control"
          aria-describedby={describedByMerged}
          aria-invalid={error ? true : undefined}
          aria-required={required ? true : undefined}
          rows={rows}
          required={required}
          disabled={disabled}
          readOnly={readOnly}
          value={value}
          defaultValue={
            value == null ? defaultValue : (defaultValue ?? initialValue)
          }
          onCompositionStart={(event) => {
            composingRef.current = true;
            onCompositionStart?.(event);
          }}
          onCompositionEnd={(event) => {
            composingRef.current = false;
            onCompositionEnd?.(event);
            emit(event.currentTarget.value);
            measure();
          }}
          onChange={(event) => {
            onChange?.(event);
            const native = event.nativeEvent as unknown as {
              isComposing?: unknown;
            };
            if (!composingRef.current && !native?.isComposing)
              emit(event.currentTarget.value);
            measure();
          }}
        />
      </div>
      {hint && (
        <p id={ids.hintId} className="q-field__hint" data-q-part="hint">
          {hint}
        </p>
      )}
      {error && (
        <p
          id={ids.errorId}
          role="alert"
          className="q-field__error"
          data-q-part="error"
        >
          {error}
        </p>
      )}
    </div>
  );
}

export interface CheckboxProps extends Omit<
  ComponentPropsWithRef<"input">,
  | "type"
  | "aria-describedby"
  | "aria-invalid"
  | "aria-required"
  | "aria-checked"
> {
  label: string;
  hint?: string;
  error?: string;
  describedBy?: string;
  "aria-describedby"?: string;
  indeterminate?: boolean;
  onValueChange?: (checked: boolean) => void;
}

export function Checkbox({
  label,
  hint,
  error,
  id,
  describedBy,
  "aria-describedby": ariaDescribedBy,
  indeterminate,
  required,
  disabled,
  checked,
  defaultChecked,
  onValueChange,
  onChange,
  className,
  style,
  ref,
  ...rest
}: CheckboxProps) {
  const ids = useFieldIds(id);
  const describedByMerged = mergeDescribedBy(
    describedBy,
    ariaDescribedBy,
    hint ? ids.hintId : undefined,
    error ? ids.errorId : undefined,
  );
  const innerRef = useRef<HTMLInputElement | null>(null);
  const [initialChecked] = useState(() => Boolean(checked ?? defaultChecked));
  const setRef = useCallback(
    (node: HTMLInputElement | null) => {
      innerRef.current = node;
      if (node) node.indeterminate = Boolean(indeterminate);
      if (typeof ref === "function") ref(node);
      else if (ref && typeof ref === "object")
        (ref as { current: HTMLInputElement | null }).current = node;
    },
    [ref, indeterminate],
  );
  useEffect(() => {
    if (innerRef.current)
      innerRef.current.indeterminate = Boolean(indeterminate);
  }, [indeterminate]);
  const inputProps = { ...rest };
  if (inputProps.value == null) delete inputProps.value;
  return (
    <div
      className={cx(
        "q-checkbox",
        error && "q-checkbox--error",
        disabled && "q-checkbox--disabled",
        required && "q-checkbox--required",
        className,
      )}
      style={style}
      data-q-component="Checkbox"
      data-q-part="root"
      data-state={error ? "error" : disabled ? "disabled" : "valid"}
      data-indeterminate={indeterminate ? "true" : undefined}
    >
      <label className="q-checkbox__label" htmlFor={ids.id} data-q-part="label">
        <input
          {...inputProps}
          ref={setRef}
          id={ids.id}
          type="checkbox"
          className="q-checkbox__control"
          data-q-part="control"
          aria-describedby={describedByMerged}
          aria-invalid={error ? true : undefined}
          aria-required={required ? true : undefined}
          checked={checked}
          defaultChecked={
            checked == null
              ? defaultChecked
              : (defaultChecked ?? initialChecked)
          }
          required={required}
          disabled={disabled}
          onChange={(event) => {
            onChange?.(event);
            onValueChange?.(event.currentTarget.checked);
          }}
        />
        <span className="q-checkbox__text" data-q-part="text">
          {label}
          {required && (
            <span className="q-checkbox__required" aria-hidden="true">
              *
            </span>
          )}
        </span>
      </label>
      {hint && (
        <p id={ids.hintId} className="q-checkbox__hint" data-q-part="hint">
          {hint}
        </p>
      )}
      {error && (
        <p
          id={ids.errorId}
          role="alert"
          className="q-checkbox__error"
          data-q-part="error"
        >
          {error}
        </p>
      )}
    </div>
  );
}

export interface RadioGroupProps {
  label: string;
  options: readonly RadioOption[];
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  name?: string;
  form?: string;
  disabled?: boolean;
  required?: boolean;
  hint?: string;
  error?: string;
  describedBy?: string;
  "aria-describedby"?: string;
  id?: string;
  orientation?: RadioGroupOrientation;
  className?: string;
  style?: CSSProperties;
}

export function RadioGroup({
  label,
  options,
  value,
  defaultValue,
  onValueChange,
  name,
  form,
  disabled,
  required,
  hint,
  error,
  describedBy,
  "aria-describedby": ariaDescribedBy,
  id,
  orientation = "vertical",
  className,
  style,
}: RadioGroupProps) {
  const uid = useId().replace(/[^A-Za-z0-9_-]/g, "");
  const baseId = id ?? `q-radio-group-${uid}`;
  const fieldIds = createFieldIds(baseId);
  const groupName = name ?? `${baseId}-group`;
  const normalized = normalizeRadioOptions(options);
  const [internalValue, setInternalValue] = useState(defaultValue);
  const [initialValue] = useState(value ?? defaultValue);
  const currentValue = value ?? internalValue;
  const requiredIndex = normalized.findIndex(
    (option) => !disabled && !option.disabled,
  );
  return (
    <fieldset
      id={baseId}
      className={cx(
        "q-radio-group",
        disabled && "q-radio-group--disabled",
        error && "q-radio-group--error",
        required && "q-radio-group--required",
        orientation === "inline" && "q-radio-group--inline",
        className,
      )}
      style={style}
      disabled={disabled}
      data-q-component="RadioGroup"
      data-q-part="root"
      data-state={disabled ? "disabled" : error ? "error" : "valid"}
      data-orientation={orientation}
    >
      <legend
        id={fieldIds.labelId}
        className="q-radio-group__label"
        data-q-part="label"
      >
        {label}
        {required && (
          <span className="q-radio-group__required" aria-hidden="true">
            *
          </span>
        )}
      </legend>
      <div className="q-radio-group__options" data-q-part="options">
        {normalized.map((option, index) => {
          const optionIds = createRadioOptionIds(baseId, option.value);
          const optionDisabled = Boolean(disabled || option.disabled);
          const describedByMerged = mergeDescribedBy(
            describedBy,
            ariaDescribedBy,
            option.description ? optionIds.descriptionId : undefined,
            hint ? fieldIds.hintId : undefined,
            error ? fieldIds.errorId : undefined,
          );
          return (
            <div
              key={option.value}
              className={cx(
                "q-radio-group__option",
                optionDisabled && "q-radio-group__option--disabled",
              )}
              data-q-part="option"
              data-disabled={optionDisabled ? "true" : undefined}
            >
              <label
                className="q-radio-group__option-label"
                htmlFor={optionIds.id}
              >
                <input
                  id={optionIds.id}
                  type="radio"
                  name={groupName}
                  form={form}
                  value={option.value}
                  checked={currentValue === option.value}
                  defaultChecked={initialValue === option.value}
                  disabled={optionDisabled}
                  required={required && index === requiredIndex}
                  aria-describedby={describedByMerged}
                  onChange={() => {
                    if (value == null) setInternalValue(option.value);
                    onValueChange?.(option.value);
                  }}
                  className="q-radio-group__control"
                  data-q-part="control"
                />
                <span
                  className="q-radio-group__text-wrap"
                  data-q-part="text-wrap"
                >
                  <span className="q-radio-group__text" data-q-part="text">
                    {option.label}
                  </span>
                </span>
              </label>
              {option.description && (
                <span
                  id={optionIds.descriptionId}
                  className="q-radio-group__description"
                  data-q-part="description"
                >
                  {option.description}
                </span>
              )}
            </div>
          );
        })}
      </div>
      {hint && (
        <p
          id={fieldIds.hintId}
          className="q-radio-group__hint"
          data-q-part="hint"
        >
          {hint}
        </p>
      )}
      {error && (
        <p
          id={fieldIds.errorId}
          role="alert"
          className="q-radio-group__error"
          data-q-part="error"
        >
          {error}
        </p>
      )}
    </fieldset>
  );
}
