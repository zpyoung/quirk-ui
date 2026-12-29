import { Children, cloneElement, isValidElement, useId, useState } from "react";
import type {
  ChangeEventHandler,
  ComponentPropsWithRef,
  CSSProperties,
  ReactElement,
  ReactNode,
} from "react";
import { ChevronDown } from "lucide-react";
import { createFieldIds, mergeDescribedBy } from "@zpyoung/quirk-core";
import type {
  FieldIds,
  FieldLabelPosition,
  SelectOption,
} from "@zpyoung/quirk-core";
import { cx } from "./cx";

export type { FieldIds, FieldLabelPosition, SelectOption };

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

/**
 * Stable, SSR-safe control/hint/error ids for a field.
 * Pass an explicit id to pin the control id; otherwise a useId-derived one is used.
 */
export function useFieldIds(id?: string): FieldIds {
  const uid = useId().replace(/[^A-Za-z0-9_-]/g, "");
  return createFieldIds(id ?? `q-field-${uid}`);
}

/** Attributes a Field injects into its control. */
export interface FieldControlProps {
  id: string;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean;
  "aria-required"?: boolean;
}

export interface FieldProps {
  label: string;
  hint?: string;
  error?: string;
  /** Control id; hint/error ids derive from it. Generated when omitted. */
  id?: string;
  /** External ids merged into aria-describedby ahead of hint/error ids. */
  describedBy?: string;
  "aria-describedby"?: string;
  required?: boolean;
  disabled?: boolean;
  /** Marks the control aria-invalid without an error message. */
  invalid?: boolean;
  labelPosition?: FieldLabelPosition;
  className?: string;
  style?: CSSProperties;
  /** Default control only (used when children are omitted). */
  type?: TextFieldType;
  name?: string;
  form?: string;
  placeholder?: string;
  value?: string;
  defaultValue?: string;
  onChange?: ChangeEventHandler<HTMLInputElement>;
  children?: ReactNode | ((props: FieldControlProps) => ReactNode);
}

type FieldShellProps = FieldProps & { componentName: string };

function FieldShell({
  componentName,
  label,
  hint,
  error,
  id,
  describedBy,
  "aria-describedby": ariaDescribedBy,
  required,
  disabled,
  invalid,
  labelPosition = "inside",
  className,
  style,
  type = "text",
  name,
  form,
  placeholder,
  value,
  defaultValue,
  onChange,
  children,
}: FieldShellProps) {
  const ids = useFieldIds(id);
  const describedByMerged = mergeDescribedBy(
    describedBy,
    ariaDescribedBy,
    hint ? ids.hintId : undefined,
    error ? ids.errorId : undefined,
  );
  const controlProps: FieldControlProps = {
    id: ids.id,
    "aria-describedby": describedByMerged,
    "aria-invalid": error || invalid ? true : undefined,
    "aria-required": required ? true : undefined,
  };

  let content: ReactNode;
  if (typeof children === "function") {
    content = children(controlProps);
  } else if (
    children != null &&
    Children.count(children) === 1 &&
    isValidElement(children)
  ) {
    const child = children as ReactElement<Record<string, unknown>>;
    content = cloneElement(child, {
      id: (child.props.id as string | undefined) ?? controlProps.id,
      "aria-describedby": mergeDescribedBy(
        child.props["aria-describedby"] as string | undefined,
        describedByMerged,
      ),
      "aria-invalid":
        controlProps["aria-invalid"] ?? child.props["aria-invalid"],
      "aria-required":
        controlProps["aria-required"] ?? child.props["aria-required"],
      disabled: (child.props.disabled as boolean | undefined) ?? disabled,
    });
  } else if (children != null) {
    content = children;
  } else {
    content = (
      <input
        {...controlProps}
        type={type}
        name={name}
        form={form}
        placeholder={placeholder}
        value={value}
        defaultValue={defaultValue}
        required={required}
        disabled={disabled}
        onChange={onChange}
        className="q-field__control"
        data-q-part="control"
      />
    );
  }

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
        `q-field--label-${labelPosition}`,
        error && "q-field--error",
        disabled && "q-field--disabled",
        required && "q-field--required",
        className,
      )}
      style={style}
      data-q-component={componentName}
      data-q-part="root"
      data-label-position={labelPosition}
      data-state={error ? "error" : "valid"}
    >
      {labelPosition !== "inside" && labelNode}
      <div className="q-field__box" data-q-part="box">
        {labelPosition === "inside" && labelNode}
        {content}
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

/**
 * Labelled field shell: associates the label with the control, merges
 * external/hint/error ids into aria-describedby, sets aria-invalid and
 * aria-required, and shows a required marker. Children may be a render
 * function receiving the control attributes, a single control element
 * (attributes are merged in), or omitted to render a default text input.
 */
export function Field(props: FieldProps) {
  return <FieldShell {...props} componentName="Field" />;
}

export interface TextFieldProps extends Omit<
  ComponentPropsWithRef<"input">,
  "type" | "aria-describedby" | "aria-invalid"
> {
  label: string;
  hint?: string;
  error?: string;
  type?: TextFieldType;
  labelPosition?: FieldLabelPosition;
  /** External ids merged into aria-describedby ahead of hint/error ids. */
  describedBy?: string;
  "aria-describedby"?: string;
}

export function TextField({
  label,
  hint,
  error,
  id,
  className,
  style,
  type = "text",
  labelPosition,
  describedBy,
  "aria-describedby": ariaDescribedBy,
  ...props
}: TextFieldProps) {
  return (
    <FieldShell
      componentName="TextField"
      {...{ label, hint, error, id, className, style, labelPosition }}
      describedBy={describedBy}
      aria-describedby={ariaDescribedBy}
      disabled={props.disabled}
      required={props.required}
    >
      {(attributes) => (
        <input
          {...props}
          {...attributes}
          type={type}
          className="q-field__control"
          data-q-part="control"
        />
      )}
    </FieldShell>
  );
}

export interface SelectFieldProps extends Omit<
  ComponentPropsWithRef<"select">,
  "aria-describedby" | "aria-invalid"
> {
  label: string;
  hint?: string;
  error?: string;
  labelPosition?: FieldLabelPosition;
  /** External ids merged into aria-describedby ahead of hint/error ids. */
  describedBy?: string;
  "aria-describedby"?: string;
  /** JSON-safe options rendered as option elements; children, when also given, follow them. */
  options?: readonly SelectOption[];
}

export function SelectField({
  label,
  hint,
  error,
  id,
  className,
  style,
  labelPosition,
  describedBy,
  "aria-describedby": ariaDescribedBy,
  options,
  children,
  ...props
}: SelectFieldProps) {
  const selectProps = { ...props };
  if (selectProps.value == null) delete selectProps.value;
  return (
    <FieldShell
      componentName="SelectField"
      {...{ label, hint, error, id, className, style, labelPosition }}
      describedBy={describedBy}
      aria-describedby={ariaDescribedBy}
      disabled={props.disabled}
      required={props.required}
    >
      {(attributes) => (
        <div className="q-field__select-wrap" data-q-part="control-wrap">
          <select
            {...selectProps}
            {...attributes}
            className="q-field__control q-field__select"
            data-q-part="control"
          >
            {options?.map((option, index) =>
              typeof option === "string" ? (
                <option key={index} value={option}>
                  {option}
                </option>
              ) : (
                <option
                  key={option.value ?? option.label}
                  value={option.value}
                  disabled={option.disabled}
                  hidden={option.hidden}
                >
                  {option.label}
                </option>
              ),
            )}
            {children}
          </select>
          {!props.multiple && (
            <ChevronDown
              className="q-field__chevron"
              size={16}
              aria-hidden="true"
            />
          )}
        </div>
      )}
    </FieldShell>
  );
}

export interface SwitchProps extends Omit<
  ComponentPropsWithRef<"input">,
  "type" | "aria-checked"
> {
  label: string;
}

export function Switch({ label, className, style, ref, ...rest }: SwitchProps) {
  const inputProps = { ...rest };
  if (inputProps.checked == null) delete inputProps.checked;
  return (
    <label
      className={cx("q-switch", className)}
      style={style}
      data-q-component="Switch"
      data-q-part="root"
    >
      <input
        {...inputProps}
        ref={ref}
        type="checkbox"
        role="switch"
        className="q-switch__input"
        data-q-part="control"
      />
      <span className="q-switch__text" data-q-part="text">
        {label}
      </span>
    </label>
  );
}

export interface SegmentedOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SegmentedControlProps {
  label: string;
  options: readonly SegmentedOption[];
  /** Controlled selected value. Omit for uncontrolled use with defaultValue. */
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  name?: string;
  form?: string;
  disabled?: boolean;
  id?: string;
  className?: string;
  style?: CSSProperties;
}

export function SegmentedControl({
  label,
  options,
  value,
  defaultValue,
  onChange,
  name,
  form,
  disabled,
  id,
  className,
  style,
}: SegmentedControlProps) {
  const uid = useId().replace(/[^A-Za-z0-9_-]/g, "");
  const labelId = id
    ? createFieldIds(id).labelId
    : createFieldIds(`q-segmented-${uid}`).labelId;
  const groupName = name ?? `q-segmented-${uid}`;
  const [internalValue, setInternalValue] = useState(defaultValue);
  const [initialValue] = useState(value ?? defaultValue);
  const currentValue = value ?? internalValue;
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
      aria-disabled={disabled || undefined}
      data-q-component="SegmentedControl"
      data-q-part="root"
      data-state={disabled ? "disabled" : "valid"}
    >
      <span id={labelId} className="q-segmented__label" data-q-part="label">
        {label}
      </span>
      <div className="q-segmented__track" data-q-part="track">
        {options.map((option) => (
          <label
            key={option.value}
            className="q-segmented__option"
            data-q-part="option"
          >
            <input
              type="radio"
              name={groupName}
              form={form}
              value={option.value}
              checked={currentValue === option.value}
              defaultChecked={initialValue === option.value}
              disabled={disabled || option.disabled}
              onChange={() => {
                if (value == null) setInternalValue(option.value);
                onChange?.(option.value);
              }}
              className="q-segmented__input"
              data-q-part="control"
            />
            <span className="q-segmented__text" data-q-part="text">
              {option.label}
            </span>
          </label>
        ))}
      </div>
    </div>
  );
}
