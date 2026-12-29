import { useId } from "react";
import type { ComponentPropsWithRef, CSSProperties } from "react";
import { ChevronDown } from "lucide-react";
import { cx } from "./cx";

export type TextFieldType =
  | "text"
  | "email"
  | "password"
  | "search"
  | "tel"
  | "url"
  | "number"
  | "date"
  | "datetime-local"
  | "month"
  | "time"
  | "week";

export interface TextFieldProps extends Omit<
  ComponentPropsWithRef<"input">,
  "type" | "aria-describedby" | "aria-invalid"
> {
  label: string;
  hint?: string;
  error?: string;
  type?: TextFieldType;
}

export interface SelectFieldProps extends Omit<
  ComponentPropsWithRef<"select">,
  "aria-describedby" | "aria-invalid"
> {
  label: string;
  hint?: string;
  error?: string;
}

export interface SwitchProps extends Omit<
  ComponentPropsWithRef<"input">,
  "type" | "aria-checked"
> {
  label: string;
}

export interface SegmentedOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SegmentedControlProps {
  label: string;
  options: readonly SegmentedOption[];
  value: string;
  onChange: (value: string) => void;
  name?: string;
  disabled?: boolean;
  id?: string;
  className?: string;
  style?: CSSProperties;
}
type FieldProps = Pick<
  TextFieldProps,
  "label" | "error" | "hint" | "disabled" | "className" | "style" | "id"
> & {
  children: (props: {
    id: string;
    "aria-describedby"?: string;
    "aria-invalid"?: true;
  }) => React.ReactNode;
};

function Field({
  label,
  error,
  hint,
  disabled,
  id,
  className,
  style,
  children,
}: FieldProps) {
  const uid = useId();
  const controlId = id ?? `q-field-${uid}`;
  const hintId = `${controlId}-hint`;
  const errorId = `${controlId}-error`;
  const describedBy =
    [hint && hintId, error && errorId].filter(Boolean).join(" ") || undefined;
  return (
    <div
      className={cx(
        "q-field",
        error && "q-field--error",
        disabled && "q-field--disabled",
        className,
      )}
      style={style}
    >
      <div className="q-field__box">
        <label className="q-field__label" htmlFor={controlId}>
          {label}
        </label>
        {children({
          id: controlId,
          "aria-describedby": describedBy,
          "aria-invalid": error ? true : undefined,
        })}
      </div>
      {hint && (
        <p id={hintId} className="q-field__hint">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} role="alert" className="q-field__error">
          {error}
        </p>
      )}
    </div>
  );
}

export function TextField({
  label,
  hint,
  error,
  id,
  className,
  style,
  type = "text",
  ...props
}: TextFieldProps) {
  return (
    <Field
      {...{ label, hint, error, id, className, style }}
      disabled={props.disabled}
    >
      {(attributes) => (
        <input
          {...props}
          {...attributes}
          type={type}
          className="q-field__control"
        />
      )}
    </Field>
  );
}

export function SelectField({
  label,
  hint,
  error,
  id,
  className,
  style,
  ...props
}: SelectFieldProps) {
  return (
    <Field
      {...{ label, hint, error, id, className, style }}
      disabled={props.disabled}
    >
      {(attributes) => (
        <div className="q-field__select-wrap">
          <select
            {...props}
            {...attributes}
            className="q-field__control q-field__select"
          />
          {!props.multiple && (
            <ChevronDown
              className="q-field__chevron"
              size={16}
              aria-hidden="true"
            />
          )}
        </div>
      )}
    </Field>
  );
}

export function Switch({ label, className, style, ref, ...rest }: SwitchProps) {
  return (
    <label className={cx("q-switch", className)} style={style}>
      <input
        {...rest}
        ref={ref}
        type="checkbox"
        role="switch"
        className="q-switch__input"
      />
      <span className="q-switch__text">{label}</span>
    </label>
  );
}

export function SegmentedControl({
  label,
  options,
  value,
  onChange,
  name,
  disabled,
  id,
  className,
  style,
}: SegmentedControlProps) {
  const uid = useId().replace(/:/g, "");
  const labelId = `q-segmented-${uid}-label`;
  const groupName = name ?? `q-segmented-${uid}`;
  return (
    <div
      id={id}
      className={cx(
        "q-segmented",
        disabled && "q-segmented--disabled",
        className,
      )}
      style={style}
      role="radiogroup"
      aria-labelledby={labelId}
    >
      <span id={labelId} className="q-segmented__label">
        {label}
      </span>
      <div className="q-segmented__track">
        {options.map((option) => (
          <label key={option.value} className="q-segmented__option">
            <input
              type="radio"
              name={groupName}
              value={option.value}
              checked={value === option.value}
              disabled={disabled || option.disabled}
              onChange={() => onChange(option.value)}
              className="q-segmented__input"
            />
            <span className="q-segmented__text">{option.label}</span>
          </label>
        ))}
      </div>
    </div>
  );
}
