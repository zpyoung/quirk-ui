import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { CSSProperties, Ref } from "react";
import {
  mergeProps as zagMergeProps,
  normalizeProps,
  useMachine,
} from "@zag-js/react";
import type { PropTypes } from "@zag-js/react";
import type { Api as ZagDatePickerReactApi } from "@zag-js/date-picker";
import {
  datePickerConnect,
  datePickerMachine,
  fromZagDateValues,
  mergeDescribedBy,
  normalizeDateOnlyValue,
  toDatePickerProps,
  toZagDateValue,
  toZagDateValues,
  validateDateOnlyInput,
} from "@zpyoung/quirk-core";
import type { DateOnlyOptions, ZagDateValue } from "@zpyoung/quirk-core";
import { cx } from "../cx";

type ReactDatesApi = ZagDatePickerReactApi<PropTypes>;
type DatesApiActions = {
  setValue: (values: ZagDateValue[]) => void;
  setFocusedValue: (value: ZagDateValue) => void;
  setOpen: (open: boolean) => void;
  open: boolean;
  view: string;
};

export interface DatePickerProps extends DateOnlyOptions {
  style?: CSSProperties;
  ref?: Ref<HTMLDivElement>;
}

export interface CalendarProps extends DateOnlyOptions {
  style?: CSSProperties;
  ref?: Ref<HTMLDivElement>;
}

type ShellProps = DateOnlyOptions & {
  componentName: "DatePicker" | "Calendar";
  style?: CSSProperties;
  ref?: Ref<HTMLDivElement>;
};

function DatesGrid({
  api,
  ariaLabel,
}: {
  api: ReactDatesApi;
  ariaLabel?: string;
}) {
  const view = api.view;
  return (
    <div
      {...api.getContentProps()}
      {...(ariaLabel !== undefined ? { "aria-label": ariaLabel } : {})}
      className="q-dates__content"
      data-q-part="content"
    >
      <div
        {...api.getViewControlProps({ view })}
        className="q-dates__view-control"
        data-q-part="view-control"
      >
        <button
          {...api.getPrevTriggerProps({ view })}
          type="button"
          className="q-dates__prev"
          data-q-part="prev"
        >
          ‹
        </button>
        <button
          {...api.getViewTriggerProps({ view })}
          type="button"
          className="q-dates__view-trigger"
          data-q-part="view-trigger"
        >
          {api.visibleRangeText.formatted}
        </button>
        <button
          {...api.getNextTriggerProps({ view })}
          type="button"
          className="q-dates__next"
          data-q-part="next"
        >
          ›
        </button>
      </div>
      <div
        {...api.getViewProps({ view: "day" })}
        className="q-dates__view"
        data-q-part="view"
      >
        <table
          {...api.getTableProps({ view: "day" })}
          className="q-dates__table"
          data-q-part="table"
        >
          <thead
            {...api.getTableHeadProps()}
            className="q-dates__table-head"
            data-q-part="table-header"
          >
            <tr
              {...api.getTableRowProps()}
              className="q-dates__row"
              data-q-part="row"
            >
              {api.weekDays.map((weekDay) => (
                <th
                  key={weekDay.value.toString()}
                  scope="col"
                  className="q-dates__weekday"
                  data-q-part="weekday"
                >
                  {weekDay.short}
                </th>
              ))}
            </tr>
          </thead>
          <tbody
            {...api.getTableBodyProps()}
            className="q-dates__table-body"
            data-q-part="table-body"
          >
            {api.weeks.map((week, weekIndex) => (
              <tr
                key={weekIndex}
                {...api.getTableRowProps()}
                className="q-dates__row"
                data-q-part="row"
              >
                {week.map((date) => (
                  <td
                    key={date.toString()}
                    {...api.getDayTableCellProps({ value: date })}
                    className="q-dates__cell-wrap"
                    data-q-part="cell-wrap"
                  >
                    <button
                      {...api.getDayTableCellTriggerProps({ value: date })}
                      type="button"
                      className="q-dates__cell"
                      data-q-part="cell"
                    >
                      {date.day}
                    </button>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div
        {...api.getViewProps({ view: "month" })}
        className="q-dates__view"
        data-q-part="view"
      >
        <table
          {...api.getTableProps({ view: "month" })}
          className="q-dates__table"
          data-q-part="table"
        >
          <tbody
            {...api.getTableBodyProps({ view: "month" })}
            className="q-dates__table-body"
            data-q-part="table-body"
          >
            {api.getMonthsGrid({ columns: 3 }).map((row, rowIndex) => (
              <tr
                key={rowIndex}
                {...api.getTableRowProps()}
                className="q-dates__row"
                data-q-part="row"
              >
                {row.map((cell) => (
                  <td
                    key={cell.value}
                    {...api.getMonthTableCellProps({ value: cell.value })}
                    className="q-dates__cell-wrap"
                    data-q-part="cell-wrap"
                  >
                    <button
                      {...api.getMonthTableCellTriggerProps({
                        value: cell.value,
                      })}
                      type="button"
                      className="q-dates__cell"
                      data-q-part="cell"
                    >
                      {cell.label}
                    </button>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div
        {...api.getViewProps({ view: "year" })}
        className="q-dates__view"
        data-q-part="view"
      >
        <table
          {...api.getTableProps({ view: "year" })}
          className="q-dates__table"
          data-q-part="table"
        >
          <tbody
            {...api.getTableBodyProps({ view: "year" })}
            className="q-dates__table-body"
            data-q-part="table-body"
          >
            {api.getYearsGrid({ columns: 4 }).map((row, rowIndex) => (
              <tr
                key={rowIndex}
                {...api.getTableRowProps()}
                className="q-dates__row"
                data-q-part="row"
              >
                {row.map((cell) => (
                  <td
                    key={cell.value}
                    {...api.getYearTableCellProps({ value: cell.value })}
                    className="q-dates__cell-wrap"
                    data-q-part="cell-wrap"
                  >
                    <button
                      {...api.getYearTableCellTriggerProps({
                        value: cell.value,
                      })}
                      type="button"
                      className="q-dates__cell"
                      data-q-part="cell"
                    >
                      {cell.label}
                    </button>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div
        {...api.getRangeTextProps()}
        className="q-visually-hidden"
        data-q-part="range-text"
      >
        {api.visibleRangeText.formatted}
      </div>
    </div>
  );
}

function DatesShell(props: ShellProps) {
  const {
    componentName,
    label,
    value,
    defaultValue,
    selectionMode = "single",
    min,
    max,
    excludeDates,
    startOfWeek,
    locale = "en-US",
    timeZone = "UTC",
    focusedValue,
    defaultFocusedValue,
    name,
    form,
    placeholder,
    hint,
    error,
    describedBy,
    disabled,
    readOnly,
    required,
    invalid,
    open,
    defaultOpen,
    className,
    style,
    id,
    ref,
  } = props;
  const inline = componentName === "Calendar";
  const generatedId = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const machineId =
    id ?? `q-${inline ? "calendar" : "date-picker"}-${generatedId}`;
  const rootRef = useRef<HTMLDivElement>(null);
  const apiRef = useRef<DatesApiActions | null>(null);
  const suppressRef = useRef(false);
  const valueChangeRef = useRef(props.onValueChange);
  valueChangeRef.current = props.onValueChange;
  const openChangeRef = useRef(props.onOpenChange);
  openChangeRef.current = props.onOpenChange;
  const [manualError, setManualError] = useState<string | null>(null);
  const errorText = error ?? manualError ?? undefined;
  const effectiveInvalid = Boolean(invalid || errorText);
  const hintId = `${machineId}-hint`;
  const errorId = `${machineId}-error`;
  const describedByIds = mergeDescribedBy(
    describedBy,
    hint ? hintId : undefined,
    errorText ? errorId : undefined,
  );
  const machineProps = useMemo(
    () =>
      toDatePickerProps(
        {
          label,
          value,
          defaultValue,
          selectionMode,
          min,
          max,
          excludeDates,
          startOfWeek,
          locale,
          timeZone,
          focusedValue,
          defaultFocusedValue,
          placeholder,
          disabled,
          readOnly,
          required,
          open,
          defaultOpen,
          invalid: effectiveInvalid,
          error: errorText,
          inline,
          onValueChange: (next) => {
            if (suppressRef.current) return;
            setManualError(null);
            valueChangeRef.current?.(next);
          },
          onOpenChange: (next) => {
            if (!suppressRef.current) openChangeRef.current?.(next);
          },
        },
        machineId,
      ),
    [
      label,
      value,
      defaultValue,
      selectionMode,
      min,
      max,
      excludeDates,
      startOfWeek,
      locale,
      timeZone,
      focusedValue,
      defaultFocusedValue,
      placeholder,
      disabled,
      readOnly,
      required,
      open,
      defaultOpen,
      effectiveInvalid,
      errorText,
      inline,
      machineId,
    ],
  );
  const service = useMachine(datePickerMachine, machineProps);
  const api = datePickerConnect(service, normalizeProps);
  apiRef.current = api;
  const selectedISO = normalizeDateOnlyValue(
    fromZagDateValues(api.value),
    selectionMode,
  );
  const controlledKey =
    value === undefined
      ? null
      : JSON.stringify(normalizeDateOnlyValue(value ?? null, selectionMode));
  const prevControlledKeyRef = useRef<string | null>(controlledKey);
  useEffect(() => {
    const previous = prevControlledKeyRef.current;
    prevControlledKeyRef.current = controlledKey;
    if (previous === controlledKey || controlledKey === null) return;
    const root = rootRef.current;
    if (!root) return;
    const active = root.ownerDocument.activeElement;
    if (!active || !root.contains(active)) return;
    const first = normalizeDateOnlyValue(value ?? null, selectionMode)[0];
    const focused = first ? toZagDateValue(first) : undefined;
    if (!focused || !first) return;
    apiRef.current?.setFocusedValue(focused);
    const parts = first.split("-");
    let frame = 0;
    let attempts = 0;
    const tryFocus = () => {
      const doc = root.ownerDocument;
      const activeNow = doc.activeElement as HTMLElement | null;
      if (activeNow && activeNow !== doc.body && !root.contains(activeNow))
        return;
      const view = apiRef.current?.view ?? "day";
      const val =
        view === "month"
          ? String(Number(parts[1]))
          : view === "year"
            ? parts[0]
            : first;
      const target = root.querySelector(
        `[data-q-part="cell"][data-view="${view}"][data-value="${val}"]`,
      ) as HTMLElement | null;
      if (target) {
        target.focus({ preventScroll: true });
        return;
      }
      if (attempts++ !== 3) frame = requestAnimationFrame(tryFocus);
    };
    frame = requestAnimationFrame(tryFocus);
    return () => cancelAnimationFrame(frame);
  }, [controlledKey, selectionMode, value]);
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const doc = root.ownerDocument;
    const onReset = (event: Event) => {
      const formEl = event.target as HTMLFormElement | null;
      if (!formEl) return;
      const inputs = Array.from(root.querySelectorAll("input"));
      const associated =
        formEl.contains(root) ||
        inputs.some((input) => (input as HTMLInputElement).form === formEl);
      if (!associated) return;
      queueMicrotask(() => {
        setManualError(null);
        if (value !== undefined) return;
        suppressRef.current = true;
        apiRef.current?.setValue(
          toZagDateValues(
            normalizeDateOnlyValue(defaultValue ?? null, selectionMode),
          ),
        );
        queueMicrotask(() => {
          suppressRef.current = false;
        });
      });
    };
    doc.addEventListener("reset", onReset, true);
    return () => doc.removeEventListener("reset", onReset, true);
  }, [value, defaultValue, selectionMode]);
  const setRootRef = (node: HTMLDivElement | null) => {
    rootRef.current = node;
    if (typeof ref === "function")
      (ref as (instance: HTMLDivElement | null) => void)(node);
    else if (ref && typeof ref === "object")
      (ref as { current: HTMLDivElement | null }).current = node;
  };
  const validateTyped = (raw: string) => {
    const result = validateDateOnlyInput(raw, {
      min,
      max,
      excludeDates,
      locale,
      timeZone,
      required,
    });
    setManualError(result.error ?? null);
  };
  const inputIndexes = selectionMode === "range" ? [0, 1] : [0];
  return (
    <div
      {...api.getRootProps()}
      ref={setRootRef}
      className={cx("q-dates", className)}
      data-q-component={componentName}
      data-q-part="root"
      style={style}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || inline) return;
        // Zag's dismissable tracker (document capture) closes on Escape
        // and schedules focus restoration to the trigger; its flushSync
        // re-render can land before this bubble handler runs, so never
        // gate on this closure's `api.open` — `defaultPrevented` plus the
        // latest apiRef say whether Zag already handled the close.
        // Route focus by origin: from the text input stay on the input
        // (Zag's restore frame then bails, focus being outside the
        // content); from the grid or trigger, return to the trigger.
        const zagHandled = event.defaultPrevented;
        if (!zagHandled && !apiRef.current?.open) return;
        if (!zagHandled) {
          event.preventDefault();
          apiRef.current?.setOpen(false);
        }
        const root = rootRef.current;
        if (!root) return;
        const target = event.target as HTMLElement | null;
        const inputEl = (target?.closest?.('[data-q-part="input"]') ??
          null) as HTMLInputElement | null;
        if (inputEl && root.contains(inputEl)) {
          inputEl.focus({ preventScroll: true });
        } else if (!zagHandled) {
          (
            root.querySelector('[data-q-part="trigger"]') as HTMLElement | null
          )?.focus({ preventScroll: true });
        }
      }}
    >
      {inline ? (
        <div
          id={`${machineId}-label`}
          className="q-dates__label"
          data-q-part="label"
        >
          {label ?? "Calendar"}
        </div>
      ) : (
        <label
          {...api.getLabelProps()}
          className="q-dates__label"
          data-q-part="label"
        >
          {label}
          {required ? (
            <span aria-hidden="true" className="q-dates__required">
              *
            </span>
          ) : null}
        </label>
      )}
      {inline ? null : (
        <div
          {...api.getControlProps()}
          className="q-dates__control"
          data-q-part="control"
        >
          {inputIndexes.map((index) => (
            <input
              key={index}
              {...zagMergeProps(api.getInputProps({ index }), {
                onFocus: () => setManualError(null),
                onBlur: (event: { currentTarget: HTMLInputElement }) =>
                  validateTyped(event.currentTarget.value),
                onKeyDown: (event: {
                  key: string;
                  currentTarget: HTMLInputElement;
                }) => {
                  if (event.key === "Enter")
                    validateTyped(event.currentTarget.value);
                },
                onInput: (event: { currentTarget: HTMLInputElement }) => {
                  if (
                    manualError &&
                    !validateDateOnlyInput(event.currentTarget.value, {
                      min,
                      max,
                      excludeDates,
                      locale,
                      timeZone,
                      required,
                    }).error
                  ) {
                    setManualError(null);
                  }
                },
              })}
              form={form}
              aria-describedby={describedByIds}
              aria-label={index === 1 ? "End date" : undefined}
              className="q-dates__input"
              data-q-part="input"
            />
          ))}
          <button
            {...api.getClearTriggerProps()}
            type="button"
            className="q-dates__clear"
            data-q-part="clear"
          >
            ×
          </button>
          <button
            {...api.getTriggerProps()}
            type="button"
            className="q-dates__trigger"
            data-q-part="trigger"
          >
            ▾
          </button>
        </div>
      )}
      {inline ? (
        <DatesGrid api={api} ariaLabel={label ?? "Calendar"} />
      ) : (
        <div
          {...api.getPositionerProps()}
          hidden={!api.open}
          className="q-dates__positioner"
          data-q-part="positioner"
        >
          <DatesGrid api={api} />
        </div>
      )}
      <p
        id={hintId}
        className="q-dates__hint"
        data-q-part="hint"
        hidden={!hint}
      >
        {hint ?? ""}
      </p>
      <p
        id={errorId}
        role="alert"
        className="q-dates__error"
        data-q-part="error"
        hidden={!errorText}
      >
        {errorText ?? ""}
      </p>
      {name
        ? selectedISO.map((iso, index) => (
            <input
              key={`${index}-${iso}`}
              type="hidden"
              name={name}
              form={form}
              defaultValue={iso}
              className="q-dates__value"
              data-q-part="value"
            />
          ))
        : null}
    </div>
  );
}

export function DatePicker({ ref, ...rest }: DatePickerProps) {
  return <DatesShell {...rest} ref={ref} componentName="DatePicker" />;
}

export function Calendar({ ref, ...rest }: CalendarProps) {
  return <DatesShell {...rest} ref={ref} componentName="Calendar" />;
}
