import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { ComponentPropsWithRef, Ref } from "react";
import { mergeProps, normalizeProps, useMachine } from "@zag-js/react";
import {
  choiceLabel,
  comboboxConnect,
  comboboxMachine,
  createChoiceCollection,
  filterChoices,
  normalizeChoices,
  pruneChoiceValues,
  selectConnect,
  selectMachine,
  toComboboxProps,
  toSelectProps,
} from "@zpyoung/quirk-core";
import type {
  Choice,
  ChoiceInput,
  ComboboxOptions,
  SelectOptions,
} from "@zpyoung/quirk-core";
import { cx } from "../cx";

export type { Choice, ChoiceInput, ComboboxOptions, SelectOptions };

type DivProps = Omit<
  ComponentPropsWithRef<"div">,
  "onChange" | "defaultValue" | "onInput" | "onSelect"
>;

export interface ComboboxProps extends DivProps, Omit<ComboboxOptions, "open"> {
  open?: boolean;
  ref?: Ref<HTMLDivElement>;
}

const NO_RESULTS = "No results";
const LOADING = "Loading…";

function useChoiceField(props: {
  id?: string;
  form?: string;
  defaultValue?: string | readonly string[];
  value?: string | readonly string[];
}) {
  const generatedId = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const machineId = props.id ?? `q-choice-${generatedId}`;
  const rootRef = useRef<HTMLDivElement | null>(null);
  return { machineId, rootRef };
}

function describedById(
  external: string | undefined,
  hint: boolean,
  error: boolean,
  machineId: string,
): string | undefined {
  const ids = [
    ...(external ? external.split(/\s+/).filter(Boolean) : []),
    ...(hint ? [`${machineId}-hint`] : []),
    ...(error ? [`${machineId}-error`] : []),
  ];
  return ids.length ? ids.join(" ") : undefined;
}

export function Combobox(props: ComboboxProps) {
  const {
    label,
    options,
    value,
    defaultValue,
    inputValue,
    defaultInputValue,
    name,
    form,
    hint,
    error,
    placeholder,
    disabled,
    readOnly,
    required,
    invalid,
    loading,
    open,
    defaultOpen,
    clearable = true,
    allowCustomValue = false,
    noResultsText = NO_RESULTS,
    loadingText = LOADING,
    onValueChange,
    onInputValueChange,
    onOpenChange,
    onHighlightChange,
    id,
    className,
    ref,
    "aria-describedby": ariaDescribedBy,
    children: _children,
    ...rest
  } = props;
  const { machineId, rootRef } = useChoiceField({ id, form });
  const allChoices = useMemo(() => normalizeChoices(options ?? []), [options]);
  const allKey = useMemo(
    () => allChoices.map((c) => c.value).join("\u0001"),
    [allChoices],
  );
  const [internalInput, setInternalInput] = useState<string>(
    () =>
      defaultInputValue ??
      choiceLabel(options ?? [], value ?? defaultValue ?? "") ??
      "",
  );
  const effectiveInput = inputValue !== undefined ? inputValue : internalInput;
  const inputMirrorRef = useRef(effectiveInput);
  inputMirrorRef.current = effectiveInput;
  const visible = useMemo(
    () => filterChoices(options ?? [], effectiveInput),
    [options, effectiveInput],
  );
  const visibleKey = useMemo(
    () =>
      visible
        .map((c) =>
          [c.value, c.label, c.disabled ? 1 : 0, c.group ?? ""].join("\u0002"),
        )
        .join("\u0001"),
    [visible],
  );
  const collection = useMemo(
    () => createChoiceCollection(visible),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [visibleKey],
  );
  const valueChangeRef = useRef(onValueChange);
  valueChangeRef.current = onValueChange;
  const inputValueChangeRef = useRef(onInputValueChange);
  inputValueChangeRef.current = onInputValueChange;
  const openChangeRef = useRef(onOpenChange);
  openChangeRef.current = onOpenChange;
  const highlightChangeRef = useRef(onHighlightChange);
  highlightChangeRef.current = onHighlightChange;
  const lastEmittedRef = useRef<string | null>(null);
  const machineProps = useMemo(
    () =>
      toComboboxProps(
        {
          label,
          options: options ?? [],
          value,
          defaultValue,
          inputValue,
          defaultInputValue,
          name,
          form,
          hint,
          error,
          placeholder,
          disabled,
          readOnly,
          required,
          invalid: invalid || Boolean(error) || undefined,
          loading,
          open,
          defaultOpen,
          clearable,
          allowCustomValue,
          noResultsText,
          loadingText,
          onValueChange: (key) => {
            if (lastEmittedRef.current !== key) {
              lastEmittedRef.current = key;
              valueChangeRef.current?.(key);
            }
          },
          onInputValueChange: (text) => {
            if (inputValue === undefined) setInternalInput(text);
            inputValueChangeRef.current?.(text);
          },
          onOpenChange: (nextOpen) => openChangeRef.current?.(nextOpen),
          onHighlightChange: (key) => highlightChangeRef.current?.(key),
        },
        machineId,
        collection,
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      collection,
      label,
      value,
      defaultValue,
      inputValue,
      defaultInputValue,
      placeholder,
      disabled,
      readOnly,
      required,
      invalid,
      error,
      loading,
      open,
      defaultOpen,
      allowCustomValue,
      machineId,
    ],
  );
  const service = useMachine(comboboxMachine, machineProps);
  const api = comboboxConnect(service, normalizeProps);
  const apiRef = useRef(api);
  apiRef.current = api;

  useEffect(() => {
    if (value !== undefined && inputValue === undefined) {
      const label = choiceLabel(allChoices, value) ?? "";
      setInternalInput(label);
      // Zag's value watcher syncs the input from the collection it
      // receives, which on this render is still filtered by the
      // pre-update input text (e.g. a query matching nothing), so it
      // can resolve the new key to "" and never re-runs. Drive the
      // machine input directly so an external value always shows
      // its label.
      apiRef.current.setInputValue(label);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, allKey]);

  const prevChoicesRef = useRef(allChoices);
  useEffect(() => {
    const current = api.value;
    const pruned = pruneChoiceValues(current, allChoices);
    if (pruned.length !== current.length) {
      // Zag's setValue replaces the input with the new selection label
      // (selectionBehavior "replace"), which would wipe a query the user
      // is typing when externally supplied results drop the selected key.
      // Preserve that in-progress query (unless the input is exactly the
      // removed selection's label) once Zag's queued selection sync has
      // run: a microtask queued after setValue runs after that sync.
      const beforeInput = api.inputValue;
      const removedLabels = current
        .filter((key) => !pruned.includes(key))
        .map((key) => choiceLabel(prevChoicesRef.current, key));
      const wasOpen = api.open;
      api.setValue(pruned);
      if (
        inputValue === undefined &&
        wasOpen &&
        beforeInput &&
        !removedLabels.includes(beforeInput)
      ) {
        // Zag's value watcher (syncSelectedItems) rewrites the input from
        // the pruned selection after VALUE.SET settles: in React that runs
        // from a passive effect, a macrotask after the flush that applies
        // the prune. A microtask-deferred restore lands before that sync
        // and is overwritten by it, leaving the input empty and every new
        // result unfiltered. Retry on macrotasks (bounded) until the
        // restored query sticks; abort if the user has typed something
        // else in the meantime.
        const view = rootRef.current?.ownerDocument.defaultView;
        const restoreQuery = (attempt: number) => {
          if (rootRef.current && !rootRef.current.isConnected) return;
          const current = inputMirrorRef.current;
          if (current !== beforeInput && current !== "") return;
          apiRef.current.setInputValue(beforeInput);
          setInternalInput(beforeInput);
          if (attempt === 4 || !view) return;
          view.setTimeout(() => restoreQuery(attempt + 1), 0);
        };
        if (view) view.setTimeout(() => restoreQuery(0), 0);
        else queueMicrotask(() => restoreQuery(0));
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allKey]);
  useEffect(() => {
    prevChoicesRef.current = allChoices;
  });

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const doc = root.ownerDocument;
    const onReset = (event: Event) => {
      const formEl = event.target as HTMLElement | null;
      if (!formEl || formEl.tagName !== "FORM") return;
      if (!formEl.contains(root) && !(form && formEl.id === form)) return;
      doc.defaultView?.setTimeout(() => {
        if (!root.isConnected) return;
        const key = pruneChoiceValues(
          defaultValue ? [defaultValue] : [],
          allChoices,
        )[0];
        apiRef.current.setValue(key ? [key] : []);
        if (inputValue === undefined) {
          setInternalInput(choiceLabel(allChoices, key) ?? "");
        }
      }, 0);
    };
    doc.addEventListener("reset", onReset, true);
    return () => doc.removeEventListener("reset", onReset, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form, defaultValue, inputValue, allKey]);

  const selectedKey = api.value[0] ?? "";
  const selectedLabel = choiceLabel(allChoices, selectedKey);
  const submittedKey = !selectedKey
    ? allowCustomValue
      ? effectiveInput
      : ""
    : allowCustomValue
      ? selectedKey
      : effectiveInput === selectedLabel
        ? selectedKey
        : "";
  const describedBy = describedById(
    ariaDescribedBy,
    Boolean(hint),
    Boolean(error),
    machineId,
  );
  const objectRef =
    ref && typeof ref === "object"
      ? (ref as { current: HTMLDivElement | null })
      : null;
  const setRootRef = (node: HTMLDivElement | null) => {
    rootRef.current = node;
    if (typeof ref === "function") ref(node);
    else if (objectRef) objectRef.current = node;
  };
  const groups = collection.group();
  const renderItem = (item: Choice) => (
    <div
      key={item.value}
      {...api.getItemProps({ item })}
      className="q-choice__item"
      data-q-part="item"
      data-value={item.value}
    >
      <span
        {...api.getItemTextProps({ item })}
        className="q-choice__item-text"
        data-q-part="itemText"
      >
        {item.label}
      </span>
      <span
        {...api.getItemIndicatorProps({ item })}
        className="q-choice__item-indicator"
        data-q-part="itemIndicator"
        aria-hidden="true"
      ></span>
    </div>
  );
  return (
    <div
      {...mergeProps(api.getRootProps(), rest)}
      ref={setRootRef}
      className={cx("q-combobox q-choice", className)}
      data-q-component="Combobox"
      data-q-part="root"
      data-state={api.open ? "open" : "closed"}
      data-disabled={disabled || undefined}
      data-invalid={invalid || error ? true : undefined}
      data-required={required || undefined}
      data-readonly={readOnly || undefined}
      data-loading={loading || undefined}
    >
      <label
        {...api.getLabelProps()}
        className="q-choice__label"
        data-q-part="label"
      >
        {label}
        {required ? (
          <span className="q-choice__required" aria-hidden="true">
            *
          </span>
        ) : null}
      </label>
      <div
        {...api.getControlProps()}
        className="q-choice__control"
        data-q-part="control"
      >
        <input
          {...api.getInputProps()}
          className="q-choice__input"
          data-q-part="input"
          aria-describedby={describedBy}
        />
        {clearable ? (
          <button
            {...api.getClearTriggerProps()}
            className="q-choice__clear"
            data-q-part="clearTrigger"
          >
            ×
          </button>
        ) : null}
        <button
          {...api.getTriggerProps()}
          className="q-choice__trigger"
          data-q-part="trigger"
        >
          ▾
        </button>
      </div>
      {hint ? (
        <div
          id={`${machineId}-hint`}
          className="q-choice__hint"
          data-q-part="hint"
        >
          {hint}
        </div>
      ) : null}
      {error ? (
        <div
          id={`${machineId}-error`}
          className="q-choice__error"
          data-q-part="error"
          role="alert"
        >
          {error}
        </div>
      ) : null}
      <input
        type="hidden"
        className="q-choice__hidden-value"
        data-q-part="hiddenValue"
        name={name}
        form={form}
        value={submittedKey}
        disabled={disabled}
        readOnly={readOnly}
        required={required}
        onChange={() => undefined}
      />
      <div
        {...api.getPositionerProps()}
        hidden={!api.open}
        className="q-choice__positioner"
        data-q-part="positioner"
      >
        <div
          {...api.getContentProps()}
          className="q-choice__content"
          data-q-part="content"
        >
          <div
            {...api.getListProps()}
            aria-labelledby={undefined}
            tabIndex={undefined}
            className="q-choice__list"
            data-q-part="list"
          >
            {groups.map(([groupLabel, items]) =>
              groupLabel ? (
                <div
                  key={groupLabel}
                  {...api.getItemGroupProps({ id: groupLabel })}
                  aria-label={groupLabel}
                  aria-labelledby={undefined}
                  className="q-choice__group"
                  data-q-part="itemGroup"
                >
                  <div
                    {...api.getItemGroupLabelProps({ htmlFor: groupLabel })}
                    aria-hidden="true"
                    className="q-choice__group-label"
                    data-q-part="itemGroupLabel"
                  >
                    {groupLabel}
                  </div>
                  {items.map(renderItem)}
                </div>
              ) : (
                items.map(renderItem)
              ),
            )}
          </div>
          {api.open && loading ? (
            <div
              className="q-choice__status"
              data-q-part="loading"
              role="status"
            >
              {loadingText}
            </div>
          ) : null}
          {api.open && !loading && visible.length === 0 ? (
            <div className="q-choice__status" data-q-part="empty" role="status">
              {noResultsText}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export interface SelectProps extends DivProps, Omit<SelectOptions, "open"> {
  open?: boolean;
  ref?: Ref<HTMLDivElement>;
}

export function Select(props: SelectProps) {
  const {
    label,
    options,
    value,
    defaultValue,
    multiple = false,
    name,
    form,
    hint,
    error,
    placeholder = "",
    disabled,
    readOnly,
    required,
    invalid,
    loading,
    open,
    defaultOpen,
    closeOnSelect,
    clearable = true,
    noResultsText = NO_RESULTS,
    loadingText = LOADING,
    onValueChange,
    onOpenChange,
    onHighlightChange,
    id,
    className,
    ref,
    "aria-describedby": ariaDescribedBy,
    children: _children,
    ...rest
  } = props;
  const { machineId, rootRef } = useChoiceField({ id, form });
  const allChoices = useMemo(() => normalizeChoices(options ?? []), [options]);
  const allKey = useMemo(
    () => allChoices.map((c) => c.value).join("\u0001"),
    [allChoices],
  );
  const collection = useMemo(
    () => createChoiceCollection(allChoices),
    [allChoices],
  );
  const valueChangeRef = useRef(onValueChange);
  valueChangeRef.current = onValueChange;
  const openChangeRef = useRef(onOpenChange);
  openChangeRef.current = onOpenChange;
  const highlightChangeRef = useRef(onHighlightChange);
  highlightChangeRef.current = onHighlightChange;
  const lastEmittedRef = useRef<string | null>(null);
  const hiddenSelectRef = useRef<HTMLSelectElement | null>(null);
  const machineProps = useMemo(
    () =>
      toSelectProps(
        {
          label,
          options: options ?? [],
          value,
          defaultValue,
          multiple,
          name,
          form,
          hint,
          error,
          placeholder,
          disabled,
          readOnly,
          required,
          invalid: invalid || Boolean(error) || undefined,
          loading,
          open,
          defaultOpen,
          closeOnSelect,
          clearable,
          noResultsText,
          loadingText,
          onValueChange: (nextValue) => {
            const serialized = Array.isArray(nextValue)
              ? nextValue.join("\u0001")
              : nextValue;
            if (lastEmittedRef.current !== serialized) {
              lastEmittedRef.current = serialized;
              valueChangeRef.current?.(nextValue);
            }
          },
          onOpenChange: (nextOpen) => openChangeRef.current?.(nextOpen),
          onHighlightChange: (key) => highlightChangeRef.current?.(key),
        },
        machineId,
        collection,
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      collection,
      label,
      value,
      defaultValue,
      multiple,
      name,
      form,
      placeholder,
      disabled,
      readOnly,
      required,
      invalid,
      error,
      open,
      defaultOpen,
      closeOnSelect,
      machineId,
    ],
  );
  const service = useMachine(selectMachine, machineProps);
  const api = selectConnect(service, normalizeProps);
  const apiRef = useRef(api);
  apiRef.current = api;

  useEffect(() => {
    const current = api.value;
    const pruned = pruneChoiceValues(current, allChoices);
    if (pruned.length !== current.length) api.setValue(pruned);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allKey]);

  useEffect(() => {
    const selectEl = hiddenSelectRef.current;
    if (!selectEl) return;
    const selected = new Set(api.value);
    for (const option of Array.from(selectEl.options)) {
      option.selected = selected.has(option.value);
    }
  });

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const doc = root.ownerDocument;
    const onReset = (event: Event) => {
      const formEl = event.target as HTMLElement | null;
      if (!formEl || formEl.tagName !== "FORM") return;
      if (!formEl.contains(root) && !(form && formEl.id === form)) return;
      doc.defaultView?.setTimeout(() => {
        if (!root.isConnected) return;
        const initial =
          defaultValue === undefined
            ? []
            : pruneChoiceValues(
                Array.isArray(defaultValue) ? defaultValue : [defaultValue],
                allChoices,
              );
        apiRef.current.setValue(initial);
      }, 0);
    };
    doc.addEventListener("reset", onReset, true);
    return () => doc.removeEventListener("reset", onReset, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form, defaultValue, allKey]);

  const selectedLabels = api.selectedItems
    .map((item) => String(item.label ?? item.value ?? ""))
    .join(", ");
  const valueText = selectedLabels || placeholder;
  const describedBy = describedById(
    ariaDescribedBy,
    Boolean(hint),
    Boolean(error),
    machineId,
  );
  const objectRef =
    ref && typeof ref === "object"
      ? (ref as { current: HTMLDivElement | null })
      : null;
  const setRootRef = (node: HTMLDivElement | null) => {
    rootRef.current = node;
    if (typeof ref === "function") ref(node);
    else if (objectRef) objectRef.current = node;
  };
  const groups = collection.group();
  const renderItem = (item: Choice) => (
    <div
      key={item.value}
      {...api.getItemProps({ item })}
      className="q-choice__item"
      data-q-part="item"
      data-value={item.value}
    >
      <span
        {...api.getItemTextProps({ item })}
        className="q-choice__item-text"
        data-q-part="itemText"
      >
        {item.label}
      </span>
      <span
        {...api.getItemIndicatorProps({ item })}
        className="q-choice__item-indicator"
        data-q-part="itemIndicator"
        aria-hidden="true"
      ></span>
    </div>
  );
  return (
    <div
      {...mergeProps(api.getRootProps(), rest)}
      ref={setRootRef}
      className={cx("q-select q-choice", className)}
      data-q-component="Select"
      data-q-part="root"
      data-state={api.open ? "open" : "closed"}
      data-disabled={disabled || undefined}
      data-invalid={invalid || error ? true : undefined}
      data-required={required || undefined}
      data-readonly={readOnly || undefined}
      data-loading={loading || undefined}
    >
      <label
        {...api.getLabelProps()}
        className="q-choice__label"
        data-q-part="label"
      >
        {label}
        {required ? (
          <span className="q-choice__required" aria-hidden="true">
            *
          </span>
        ) : null}
      </label>
      <div
        {...api.getControlProps()}
        className="q-choice__control"
        data-q-part="control"
      >
        <button
          {...api.getTriggerProps()}
          className="q-choice__trigger q-choice__select-trigger"
          data-q-part="trigger"
          aria-describedby={describedBy}
        >
          <span
            {...api.getValueTextProps()}
            className="q-choice__value-text"
            data-q-part="valueText"
            data-placeholder={selectedLabels ? undefined : ""}
          >
            {valueText}
          </span>
          <span
            {...api.getIndicatorProps()}
            className="q-choice__indicator"
            data-q-part="indicator"
            aria-hidden="true"
          >
            ▾
          </span>
        </button>
        {clearable ? (
          <button
            {...api.getClearTriggerProps()}
            className="q-choice__clear"
            data-q-part="clearTrigger"
          >
            ×
          </button>
        ) : null}
      </div>
      {hint ? (
        <div
          id={`${machineId}-hint`}
          className="q-choice__hint"
          data-q-part="hint"
        >
          {hint}
        </div>
      ) : null}
      {error ? (
        <div
          id={`${machineId}-error`}
          className="q-choice__error"
          data-q-part="error"
          role="alert"
        >
          {error}
        </div>
      ) : null}
      <select
        {...api.getHiddenSelectProps()}
        ref={hiddenSelectRef}
        className="q-choice__hidden-select"
        data-q-part="hiddenSelect"
      >
        {allChoices.map((item) => (
          <option key={item.value} value={item.value} disabled={item.disabled}>
            {item.label}
          </option>
        ))}
      </select>
      <div
        {...api.getPositionerProps()}
        hidden={!api.open}
        className="q-choice__positioner"
        data-q-part="positioner"
      >
        <div
          {...api.getContentProps()}
          className="q-choice__content"
          data-q-part="content"
          aria-busy={loading || undefined}
        >
          <div
            {...api.getListProps()}
            aria-labelledby={undefined}
            tabIndex={undefined}
            className="q-choice__list"
            data-q-part="list"
          >
            {groups.map(([groupLabel, items]) =>
              groupLabel ? (
                <div
                  key={groupLabel}
                  {...api.getItemGroupProps({ id: groupLabel })}
                  aria-label={groupLabel}
                  aria-labelledby={undefined}
                  className="q-choice__group"
                  data-q-part="itemGroup"
                >
                  <div
                    {...api.getItemGroupLabelProps({ htmlFor: groupLabel })}
                    aria-hidden="true"
                    className="q-choice__group-label"
                    data-q-part="itemGroupLabel"
                  >
                    {groupLabel}
                  </div>
                  {items.map(renderItem)}
                </div>
              ) : (
                items.map(renderItem)
              ),
            )}
          </div>
          {api.open && loading ? (
            <div
              className="q-choice__status"
              data-q-part="loading"
              role="status"
            >
              {loadingText}
            </div>
          ) : null}
          {api.open && !loading && allChoices.length === 0 ? (
            <div className="q-choice__status" data-q-part="empty" role="status">
              {noResultsText}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
