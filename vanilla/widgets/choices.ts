import { VanillaMachine, normalizeProps, spreadProps } from "@zag-js/vanilla";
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
  ChoiceCollection,
  ChoiceInput,
  ComboboxApi,
  ComboboxOptions,
  ComboboxService,
  SelectApi,
  SelectOptions,
  SelectService,
} from "@zpyoung/quirk-core";
import { attrs, mount, uniqueId } from "../runtime";
import type { Handle } from "../runtime";

export type { Choice, ChoiceInput, ComboboxOptions, SelectOptions };

/**
 * Vanilla combobox options: shared core options plus DOM content controls.
 * Callbacks use the same bare names as events: `onValueChange` prop and
 * `q:valueChange` CustomEvent (via handle.on("valueChange", ...)).
 */
export interface ComboboxVanillaOptions extends ComboboxOptions {
  children?: string | Node;
  className?: string;
  "aria-describedby"?: string;
}

export interface SelectVanillaOptions extends SelectOptions {
  children?: string | Node;
  className?: string;
  "aria-describedby"?: string;
}

export interface ComboboxHandle extends Handle<
  ComboboxVanillaOptions,
  HTMLElement
> {
  clear(): ComboboxHandle;
  setValue(value: string): ComboboxHandle;
  getValue(): string;
  open(): ComboboxHandle;
  close(): ComboboxHandle;
  reset(): ComboboxHandle;
}

export interface SelectHandle extends Handle<
  SelectVanillaOptions,
  HTMLElement
> {
  clear(): SelectHandle;
  setValue(value: string | readonly string[]): SelectHandle;
  getValue(): string[];
  open(): SelectHandle;
  close(): SelectHandle;
  reset(): SelectHandle;
}

const NO_RESULTS = "No results";
const LOADING = "Loading…";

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

function createEl<K extends keyof HTMLElementTagNameMap>(
  doc: Document,
  tag: K,
  className: string,
  part: string,
): HTMLElementTagNameMap[K] {
  const el = doc.createElement(tag);
  el.className = className;
  el.setAttribute("data-q-part", part);
  return el;
}

function setText(el: Element, text: string) {
  if (el.textContent !== text) el.textContent = text;
}

function placeBefore(el: Element, before: Element | null) {
  if (before) {
    if (el.nextSibling !== before) before.before(el);
  } else if (!el.parentElement) {
    // appended by caller order
  }
}

export function createCombobox(
  options: ComboboxVanillaOptions,
  element?: HTMLElement,
): ComboboxHandle {
  const host = element ?? document.createElement("div");
  let apiRef: ComboboxApi | undefined;
  let restoreRef: (() => void) | undefined;

  const handle = mount(host, options, !element, (ctx) => {
    const doc = host.ownerDocument;
    host.replaceChildren();
    const machineId = ctx.options.id ?? uniqueId(host, "q-choice");
    const baseClasses = host.className;
    let prevChoices = normalizeChoices(options.options ?? []);
    let currentInput =
      ctx.options.defaultInputValue ??
      choiceLabel(
        ctx.options.options ?? [],
        ctx.options.value ?? ctx.options.defaultValue ?? "",
      ) ??
      "";
    let lastEmitted: string | null = null;
    let cachedKey = "";
    let cachedCollection: ChoiceCollection | undefined;
    const getCollection = (): ChoiceCollection => {
      const o = ctx.options;
      const query = o.inputValue !== undefined ? o.inputValue : currentInput;
      const visible = filterChoices(o.options ?? [], query);
      const key = visible
        .map((c) =>
          [c.value, c.label, c.disabled ? 1 : 0, c.group ?? ""].join("\u0002"),
        )
        .join("\u0001");
      if (key !== cachedKey || !cachedCollection) {
        cachedKey = key;
        cachedCollection = createChoiceCollection(visible);
      }
      return cachedCollection;
    };
    const machineProps = () =>
      toComboboxProps(
        {
          ...ctx.options,
          invalid:
            ctx.options.invalid || Boolean(ctx.options.error) || undefined,
          onValueChange: (key) => {
            if (lastEmitted !== key) {
              lastEmitted = key;
              ctx.options.onValueChange?.(key);
              ctx.emit("valueChange", key);
            }
          },
          onInputValueChange: (text) => {
            if (ctx.options.inputValue === undefined) currentInput = text;
            ctx.options.onInputValueChange?.(text);
            ctx.emit("inputValueChange", text);
          },
          onOpenChange: (open) => {
            ctx.options.onOpenChange?.(open);
            ctx.emit("openChange", open);
          },
          onHighlightChange: (key) => ctx.options.onHighlightChange?.(key),
        },
        machineId,
        getCollection(),
      );
    const machine = new VanillaMachine(comboboxMachine, machineProps);
    const labelEl = createEl(doc, "label", "q-choice__label", "label");
    const controlEl = createEl(doc, "div", "q-choice__control", "control");
    const inputEl = createEl(doc, "input", "q-choice__input", "input");
    const clearEl = createEl(doc, "button", "q-choice__clear", "clearTrigger");
    clearEl.type = "button";
    clearEl.textContent = "×";
    const triggerEl = createEl(doc, "button", "q-choice__trigger", "trigger");
    triggerEl.type = "button";
    triggerEl.textContent = "▾";
    controlEl.append(inputEl, clearEl, triggerEl);
    const hintEl = createEl(doc, "div", "q-choice__hint", "hint");
    const errorEl = createEl(doc, "div", "q-choice__error", "error");
    errorEl.setAttribute("role", "alert");
    const hiddenEl = createEl(
      doc,
      "input",
      "q-choice__hidden-value",
      "hiddenValue",
    );
    hiddenEl.type = "hidden";
    const positionerEl = createEl(
      doc,
      "div",
      "q-choice__positioner",
      "positioner",
    );
    const contentEl = createEl(doc, "div", "q-choice__content", "content");
    const listEl = createEl(doc, "div", "q-choice__list", "list");
    const loadingEl = createEl(doc, "div", "q-choice__status", "loading");
    loadingEl.setAttribute("role", "status");
    const emptyEl = createEl(doc, "div", "q-choice__status", "empty");
    emptyEl.setAttribute("role", "status");
    contentEl.append(listEl);
    positionerEl.append(contentEl);
    host.append(labelEl, controlEl, hiddenEl, positionerEl);
    let cleanups: Array<() => void> = [];
    const spread = (el: Element, props: Record<string, unknown>) => {
      cleanups.push(spreadProps(el, props, machineId));
    };
    const renderItems = (api: ComboboxApi, collection: ChoiceCollection) => {
      listEl.replaceChildren();
      for (const [groupLabel, items] of collection.group()) {
        let container: Element = listEl;
        if (groupLabel) {
          const groupEl = createEl(doc, "div", "q-choice__group", "itemGroup");
          const groupProps = {
            ...api.getItemGroupProps({ id: groupLabel }),
          } as { [key: string]: unknown };
          delete groupProps["aria-labelledby"];
          groupProps["aria-label"] = groupLabel;
          spread(groupEl, {
            ...groupProps,
            class: "q-choice__group",
            "data-q-part": "itemGroup",
          } as Record<string, unknown>);
          const groupLabelEl = createEl(
            doc,
            "div",
            "q-choice__group-label",
            "itemGroupLabel",
          );
          spread(groupLabelEl, {
            ...api.getItemGroupLabelProps({ htmlFor: groupLabel }),
            "aria-hidden": "true",
            class: "q-choice__group-label",
            "data-q-part": "itemGroupLabel",
          } as Record<string, unknown>);
          groupLabelEl.textContent = groupLabel;
          groupEl.append(groupLabelEl);
          listEl.append(groupEl);
          container = groupEl;
        }
        for (const item of items) {
          const itemEl = createEl(doc, "div", "q-choice__item", "item");
          spread(itemEl, {
            ...api.getItemProps({ item }),
            class: "q-choice__item",
            "data-q-part": "item",
            "data-value": item.value,
          } as Record<string, unknown>);
          const textEl = createEl(
            doc,
            "span",
            "q-choice__item-text",
            "itemText",
          );
          spread(textEl, {
            ...api.getItemTextProps({ item }),
            class: "q-choice__item-text",
            "data-q-part": "itemText",
          } as Record<string, unknown>);
          textEl.textContent = item.label;
          const indicatorEl = createEl(
            doc,
            "span",
            "q-choice__item-indicator",
            "itemIndicator",
          );
          spread(indicatorEl, {
            ...api.getItemIndicatorProps({ item }),
            class: "q-choice__item-indicator",
            "data-q-part": "itemIndicator",
            "aria-hidden": "true",
          } as Record<string, unknown>);
          itemEl.append(textEl, indicatorEl);
          container.append(itemEl);
        }
      }
    };
    const render = (service: ComboboxService) => {
      const o = ctx.options;
      const api = comboboxConnect(service, normalizeProps);
      apiRef = api;
      for (const cleanup of cleanups) cleanup();
      cleanups = [];
      spread(host, {
        ...api.getRootProps(),
        class: [baseClasses, "q-combobox q-choice", o.className]
          .filter(Boolean)
          .join(" "),
        "data-q-component": "Combobox",
        "data-q-part": "root",
      } as Record<string, unknown>);
      attrs(host, {
        "data-state": api.open ? "open" : "closed",
        "data-disabled": o.disabled || undefined,
        "data-invalid": o.invalid || o.error ? true : undefined,
        "data-required": o.required || undefined,
        "data-readonly": o.readOnly || undefined,
        "data-loading": o.loading || undefined,
      });
      spread(labelEl, {
        ...api.getLabelProps(),
        class: "q-choice__label",
        "data-q-part": "label",
      } as Record<string, unknown>);
      labelEl.textContent = o.label ?? "";
      if (o.required) {
        const marker = doc.createElement("span");
        marker.className = "q-choice__required";
        marker.setAttribute("aria-hidden", "true");
        marker.textContent = "*";
        labelEl.append(marker);
      }
      spread(controlEl, {
        ...api.getControlProps(),
        class: "q-choice__control",
        "data-q-part": "control",
      } as Record<string, unknown>);
      const describedBy = describedById(
        o["aria-describedby"],
        Boolean(o.hint),
        Boolean(o.error),
        machineId,
      );
      spread(inputEl, {
        ...api.getInputProps(),
        class: "q-choice__input",
        "data-q-part": "input",
        "aria-describedby": describedBy,
      } as Record<string, unknown>);
      if (o.clearable !== false) {
        if (!clearEl.parentElement) controlEl.insertBefore(clearEl, triggerEl);
        spread(clearEl, {
          ...api.getClearTriggerProps(),
          class: "q-choice__clear",
          "data-q-part": "clearTrigger",
        } as Record<string, unknown>);
      } else clearEl.remove();
      spread(triggerEl, {
        ...api.getTriggerProps(),
        class: "q-choice__trigger",
        "data-q-part": "trigger",
      } as Record<string, unknown>);
      triggerEl.textContent = "▾";
      if (o.hint) {
        hintEl.id = `${machineId}-hint`;
        setText(hintEl, o.hint);
        placeBefore(hintEl, errorEl.parentElement ? errorEl : hiddenEl);
      } else hintEl.remove();
      if (o.error) {
        errorEl.id = `${machineId}-error`;
        setText(errorEl, o.error);
        placeBefore(errorEl, hiddenEl);
      } else errorEl.remove();
      const all = o.options ?? [];
      const selectedKey = api.value[0] ?? "";
      const selectedLabel = choiceLabel(all, selectedKey);
      const effectiveInput =
        o.inputValue !== undefined ? o.inputValue : currentInput;
      const submittedKey = !selectedKey
        ? o.allowCustomValue
          ? effectiveInput
          : ""
        : o.allowCustomValue
          ? selectedKey
          : effectiveInput === selectedLabel
            ? selectedKey
            : "";
      const hiddenInput = hiddenEl as HTMLInputElement;
      attrs(hiddenEl, {
        name: o.name,
        form: o.form,
        disabled: o.disabled,
        readOnly: o.readOnly,
        required: o.required,
      });
      if (hiddenInput.value !== submittedKey) hiddenInput.value = submittedKey;
      spread(positionerEl, {
        ...api.getPositionerProps(),
        hidden: !api.open,
        class: "q-choice__positioner",
        "data-q-part": "positioner",
      } as Record<string, unknown>);
      spread(contentEl, {
        ...api.getContentProps(),
        class: "q-choice__content",
        "data-q-part": "content",
      } as Record<string, unknown>);
      const listProps = {
        ...api.getListProps(),
      } as { [key: string]: unknown };
      delete listProps["aria-labelledby"];
      delete listProps["tabIndex"];
      delete listProps["tabindex"];
      spread(listEl, {
        ...listProps,
        class: "q-choice__list",
        "data-q-part": "list",
      } as Record<string, unknown>);
      const collection = getCollection();
      renderItems(api, collection);
      const showLoading = Boolean(api.open && o.loading);
      const showEmpty = Boolean(
        api.open && !o.loading && collection.size === 0,
      );
      if (showLoading) {
        setText(loadingEl, o.loadingText ?? LOADING);
        contentEl.append(loadingEl);
      } else loadingEl.remove();
      if (showEmpty) {
        setText(emptyEl, o.noResultsText ?? NO_RESULTS);
        contentEl.append(emptyEl);
      } else emptyEl.remove();
    };
    const restore = () => {
      const o = ctx.options;
      const key =
        pruneChoiceValues(
          o.defaultValue ? [o.defaultValue] : [],
          o.options ?? [],
        )[0] ?? "";
      comboboxConnect(machine.service, normalizeProps).setValue(
        key ? [key] : [],
      );
      if (o.inputValue === undefined)
        currentInput = choiceLabel(o.options ?? [], key) ?? "";
    };
    restoreRef = restore;
    ctx.listen(
      doc,
      "reset",
      (event: Event) => {
        const formEl = event.target as HTMLElement | null;
        if (!formEl || formEl.tagName !== "FORM") return;
        if (
          !formEl.contains(host) &&
          !(ctx.options.form && formEl.id === ctx.options.form)
        )
          return;
        doc.defaultView?.setTimeout(() => {
          if (host.isConnected) restore();
        }, 0);
      },
      { capture: true },
    );
    const unsubscribe = machine.subscribe(render);
    // Bind the Zag ids to the DOM before starting: Zag's open-state
    // effects resolve the root (combobox live regions) and the
    // trigger/content (select dismissable exclude/placement) by id at
    // start, and none of those elements exists until the first render
    // spreads its props. Starting first captures nulls, so initially
    // open popups dismiss on trigger focus and live regions land on
    // document.body instead of inside the root.
    render(machine.service);
    machine.start();
    render(machine.service);
    ctx.onUpdate(() => {
      if (
        ctx.options.value !== undefined &&
        ctx.options.inputValue === undefined
      ) {
        currentInput =
          choiceLabel(ctx.options.options ?? [], ctx.options.value) ?? "";
      }
      machine.updateProps(machineProps);
      const api = comboboxConnect(machine.service, normalizeProps);
      const pruned = pruneChoiceValues(api.value, ctx.options.options ?? []);
      if (pruned.length !== api.value.length) {
        // Zag's setValue replaces the input with the new selection label,
        // wiping a query typed against externally supplied results that
        // dropped the selected key. Restore that query after Zag's
        // queued selection sync (microtasks run in enqueue order),
        // unless the input is exactly the removed selection's label.
        const beforeInput = currentInput;
        const removedLabels = api.value
          .filter((key) => !pruned.includes(key))
          .map((key) => choiceLabel(prevChoices, key));
        const wasOpen = api.open;
        api.setValue(pruned);
        if (
          wasOpen &&
          ctx.options.inputValue === undefined &&
          beforeInput &&
          !removedLabels.includes(beforeInput)
        ) {
          currentInput = beforeInput;
          // Zag processes VALUE.SET on one microtask, its flush on the
          // next, and the value watcher's syncSelectedItems (which
          // rewrites the input from the pruned selection) on a third. A
          // single-deferred restore lands before that sync and is
          // overwritten by it, leaving the input empty and every new
          // result unfiltered. Defer twice so the restore send is queued
          // after the sync has run.
          queueMicrotask(() =>
            queueMicrotask(() => {
              if (!host.isConnected) return;
              comboboxConnect(machine.service, normalizeProps).setInputValue(
                beforeInput,
              );
              currentInput = beforeInput;
            }),
          );
        }
      }
      prevChoices = normalizeChoices(ctx.options.options ?? []);
      render(machine.service);
    });
    ctx.onDestroy(() => {
      unsubscribe();
      for (const cleanup of cleanups) cleanup();
      cleanups = [];
      machine.stop();
    });
  });
  const enriched = Object.assign(handle, {
    clear(): ComboboxHandle {
      apiRef?.clearValue();
      return enriched;
    },
    setValue(next: string): ComboboxHandle {
      apiRef?.setValue(next ? [next] : []);
      return enriched;
    },
    getValue(): string {
      return apiRef?.value[0] ?? "";
    },
    open(): ComboboxHandle {
      apiRef?.setOpen(true);
      return enriched;
    },
    close(): ComboboxHandle {
      apiRef?.setOpen(false);
      return enriched;
    },
    reset(): ComboboxHandle {
      restoreRef?.();
      return enriched;
    },
  }) as ComboboxHandle;
  return enriched;
}

export function createSelect(
  options: SelectVanillaOptions,
  element?: HTMLElement,
): SelectHandle {
  const host = element ?? document.createElement("div");
  let apiRef: SelectApi | undefined;
  let restoreRef: (() => void) | undefined;

  const handle = mount(host, options, !element, (ctx) => {
    const doc = host.ownerDocument;
    host.replaceChildren();
    const machineId = ctx.options.id ?? uniqueId(host, "q-choice");
    const baseClasses = host.className;
    let lastEmitted: string | null = null;
    let cachedKey = "";
    let cachedCollection: ChoiceCollection | undefined;
    const getCollection = (): ChoiceCollection => {
      const all = normalizeChoices(ctx.options.options ?? []);
      const key = all
        .map((c) =>
          [c.value, c.label, c.disabled ? 1 : 0, c.group ?? ""].join("\u0002"),
        )
        .join("\u0001");
      if (key !== cachedKey || !cachedCollection) {
        cachedKey = key;
        cachedCollection = createChoiceCollection(all);
      }
      return cachedCollection;
    };
    const machineProps = () =>
      toSelectProps(
        {
          ...ctx.options,
          invalid:
            ctx.options.invalid || Boolean(ctx.options.error) || undefined,
          onValueChange: (nextValue) => {
            const serialized = Array.isArray(nextValue)
              ? nextValue.join("\u0001")
              : nextValue;
            if (lastEmitted !== serialized) {
              lastEmitted = serialized;
              ctx.options.onValueChange?.(nextValue);
              ctx.emit("valueChange", nextValue);
            }
          },
          onOpenChange: (open) => {
            ctx.options.onOpenChange?.(open);
            ctx.emit("openChange", open);
          },
          onHighlightChange: (key) => ctx.options.onHighlightChange?.(key),
        },
        machineId,
        getCollection(),
      );
    const machine = new VanillaMachine(selectMachine, machineProps);
    const labelEl = createEl(doc, "label", "q-choice__label", "label");
    const controlEl = createEl(doc, "div", "q-choice__control", "control");
    const triggerEl = createEl(
      doc,
      "button",
      "q-choice__trigger q-choice__select-trigger",
      "trigger",
    );
    triggerEl.type = "button";
    const valueTextEl = createEl(
      doc,
      "span",
      "q-choice__value-text",
      "valueText",
    );
    const indicatorEl = createEl(
      doc,
      "span",
      "q-choice__indicator",
      "indicator",
    );
    indicatorEl.setAttribute("aria-hidden", "true");
    indicatorEl.textContent = "▾";
    triggerEl.append(valueTextEl, indicatorEl);
    const clearEl = createEl(doc, "button", "q-choice__clear", "clearTrigger");
    clearEl.type = "button";
    clearEl.textContent = "×";
    controlEl.append(triggerEl, clearEl);
    const hintEl = createEl(doc, "div", "q-choice__hint", "hint");
    const errorEl = createEl(doc, "div", "q-choice__error", "error");
    errorEl.setAttribute("role", "alert");
    const hiddenSelectEl = createEl(
      doc,
      "select",
      "q-choice__hidden-select",
      "hiddenSelect",
    );
    const positionerEl = createEl(
      doc,
      "div",
      "q-choice__positioner",
      "positioner",
    );
    const contentEl = createEl(doc, "div", "q-choice__content", "content");
    const listEl = createEl(doc, "div", "q-choice__list", "list");
    const loadingEl = createEl(doc, "div", "q-choice__status", "loading");
    loadingEl.setAttribute("role", "status");
    const emptyEl = createEl(doc, "div", "q-choice__status", "empty");
    emptyEl.setAttribute("role", "status");
    contentEl.append(listEl);
    positionerEl.append(contentEl);
    host.append(labelEl, controlEl, hiddenSelectEl, positionerEl);
    let cleanups: Array<() => void> = [];
    const spread = (el: Element, props: Record<string, unknown>) => {
      cleanups.push(spreadProps(el, props, machineId));
    };
    const renderItems = (api: SelectApi, collection: ChoiceCollection) => {
      listEl.replaceChildren();
      for (const [groupLabel, items] of collection.group()) {
        let container: Element = listEl;
        if (groupLabel) {
          const groupEl = createEl(doc, "div", "q-choice__group", "itemGroup");
          const groupProps = {
            ...api.getItemGroupProps({ id: groupLabel }),
          } as { [key: string]: unknown };
          delete groupProps["aria-labelledby"];
          groupProps["aria-label"] = groupLabel;
          spread(groupEl, {
            ...groupProps,
            class: "q-choice__group",
            "data-q-part": "itemGroup",
          } as Record<string, unknown>);
          const groupLabelEl = createEl(
            doc,
            "div",
            "q-choice__group-label",
            "itemGroupLabel",
          );
          spread(groupLabelEl, {
            ...api.getItemGroupLabelProps({ htmlFor: groupLabel }),
            "aria-hidden": "true",
            class: "q-choice__group-label",
            "data-q-part": "itemGroupLabel",
          } as Record<string, unknown>);
          groupLabelEl.textContent = groupLabel;
          groupEl.append(groupLabelEl);
          listEl.append(groupEl);
          container = groupEl;
        }
        for (const item of items) {
          const itemEl = createEl(doc, "div", "q-choice__item", "item");
          spread(itemEl, {
            ...api.getItemProps({ item }),
            class: "q-choice__item",
            "data-q-part": "item",
            "data-value": item.value,
          } as Record<string, unknown>);
          const textEl = createEl(
            doc,
            "span",
            "q-choice__item-text",
            "itemText",
          );
          spread(textEl, {
            ...api.getItemTextProps({ item }),
            class: "q-choice__item-text",
            "data-q-part": "itemText",
          } as Record<string, unknown>);
          textEl.textContent = item.label;
          const itemIndicatorEl = createEl(
            doc,
            "span",
            "q-choice__item-indicator",
            "itemIndicator",
          );
          spread(itemIndicatorEl, {
            ...api.getItemIndicatorProps({ item }),
            class: "q-choice__item-indicator",
            "data-q-part": "itemIndicator",
            "aria-hidden": "true",
          } as Record<string, unknown>);
          itemEl.append(textEl, itemIndicatorEl);
          container.append(itemEl);
        }
      }
    };
    const render = (service: SelectService) => {
      const o = ctx.options;
      const api = selectConnect(service, normalizeProps);
      apiRef = api;
      for (const cleanup of cleanups) cleanup();
      cleanups = [];
      spread(host, {
        ...api.getRootProps(),
        class: [baseClasses, "q-select q-choice", o.className]
          .filter(Boolean)
          .join(" "),
        "data-q-component": "Select",
        "data-q-part": "root",
      } as Record<string, unknown>);
      attrs(host, {
        "data-state": api.open ? "open" : "closed",
        "data-disabled": o.disabled || undefined,
        "data-invalid": o.invalid || o.error ? true : undefined,
        "data-required": o.required || undefined,
        "data-readonly": o.readOnly || undefined,
        "data-loading": o.loading || undefined,
      });
      spread(labelEl, {
        ...api.getLabelProps(),
        class: "q-choice__label",
        "data-q-part": "label",
      } as Record<string, unknown>);
      labelEl.textContent = o.label ?? "";
      if (o.required) {
        const marker = doc.createElement("span");
        marker.className = "q-choice__required";
        marker.setAttribute("aria-hidden", "true");
        marker.textContent = "*";
        labelEl.append(marker);
      }
      spread(controlEl, {
        ...api.getControlProps(),
        class: "q-choice__control",
        "data-q-part": "control",
      } as Record<string, unknown>);
      const describedBy = describedById(
        o["aria-describedby"],
        Boolean(o.hint),
        Boolean(o.error),
        machineId,
      );
      spread(triggerEl, {
        ...api.getTriggerProps(),
        class: "q-choice__trigger q-choice__select-trigger",
        "data-q-part": "trigger",
        "aria-describedby": describedBy,
      } as Record<string, unknown>);
      spread(valueTextEl, {
        ...api.getValueTextProps(),
        class: "q-choice__value-text",
        "data-q-part": "valueText",
      } as Record<string, unknown>);
      const selectedLabels = api.selectedItems
        .map((item) => String(item.label ?? item.value ?? ""))
        .join(", ");
      setText(valueTextEl, selectedLabels || (o.placeholder ?? ""));
      if (selectedLabels) valueTextEl.removeAttribute("data-placeholder");
      else valueTextEl.setAttribute("data-placeholder", "");
      spread(indicatorEl, {
        ...api.getIndicatorProps(),
        class: "q-choice__indicator",
        "data-q-part": "indicator",
        "aria-hidden": "true",
      } as Record<string, unknown>);
      indicatorEl.textContent = "▾";
      if (o.clearable !== false) {
        if (!clearEl.parentElement) controlEl.append(clearEl);
        spread(clearEl, {
          ...api.getClearTriggerProps(),
          class: "q-choice__clear",
          "data-q-part": "clearTrigger",
        } as Record<string, unknown>);
      } else clearEl.remove();
      if (o.hint) {
        hintEl.id = `${machineId}-hint`;
        setText(hintEl, o.hint);
        placeBefore(hintEl, errorEl.parentElement ? errorEl : hiddenSelectEl);
      } else hintEl.remove();
      if (o.error) {
        errorEl.id = `${machineId}-error`;
        setText(errorEl, o.error);
        placeBefore(errorEl, hiddenSelectEl);
      } else errorEl.remove();
      const all = normalizeChoices(o.options ?? []);
      spread(hiddenSelectEl, {
        ...api.getHiddenSelectProps(),
        class: "q-choice__hidden-select",
        "data-q-part": "hiddenSelect",
      } as Record<string, unknown>);
      hiddenSelectEl.replaceChildren();
      const selected = new Set(api.value);
      for (const item of all) {
        const optionEl = doc.createElement("option");
        optionEl.value = item.value;
        optionEl.textContent = item.label;
        optionEl.disabled = Boolean(item.disabled);
        optionEl.selected = selected.has(item.value);
        hiddenSelectEl.append(optionEl);
      }
      const selectedAfter = new Set(api.value);
      for (const optionEl of Array.from(
        hiddenSelectEl.querySelectorAll("option"),
      )) {
        (optionEl as HTMLOptionElement).selected = selectedAfter.has(
          (optionEl as HTMLOptionElement).value,
        );
      }
      spread(positionerEl, {
        ...api.getPositionerProps(),
        hidden: !api.open,
        class: "q-choice__positioner",
        "data-q-part": "positioner",
      } as Record<string, unknown>);
      spread(contentEl, {
        ...api.getContentProps(),
        class: "q-choice__content",
        "data-q-part": "content",
        "aria-busy": o.loading || undefined,
      } as Record<string, unknown>);
      const listProps = {
        ...api.getListProps(),
      } as { [key: string]: unknown };
      delete listProps["aria-labelledby"];
      delete listProps["tabIndex"];
      delete listProps["tabindex"];
      spread(listEl, {
        ...listProps,
        class: "q-choice__list",
        "data-q-part": "list",
      } as Record<string, unknown>);
      const collection = getCollection();
      renderItems(api, collection);
      if (api.open && o.loading) {
        setText(loadingEl, o.loadingText ?? LOADING);
        contentEl.append(loadingEl);
      } else loadingEl.remove();
      if (api.open && !o.loading && all.length === 0) {
        setText(emptyEl, o.noResultsText ?? NO_RESULTS);
        contentEl.append(emptyEl);
      } else emptyEl.remove();
    };
    const restore = () => {
      const o = ctx.options;
      const initial =
        o.defaultValue === undefined
          ? []
          : pruneChoiceValues(
              Array.isArray(o.defaultValue) ? o.defaultValue : [o.defaultValue],
              o.options ?? [],
            );
      selectConnect(machine.service, normalizeProps).setValue(initial);
    };
    restoreRef = restore;
    ctx.listen(
      doc,
      "reset",
      (event: Event) => {
        const formEl = event.target as HTMLElement | null;
        if (!formEl || formEl.tagName !== "FORM") return;
        if (
          !formEl.contains(host) &&
          !(ctx.options.form && formEl.id === ctx.options.form)
        )
          return;
        doc.defaultView?.setTimeout(() => {
          if (host.isConnected) restore();
        }, 0);
      },
      { capture: true },
    );
    const unsubscribe = machine.subscribe(render);
    // Bind the Zag ids to the DOM before starting: Zag's open-state
    // effects resolve the root (combobox live regions) and the
    // trigger/content (select dismissable exclude/placement) by id at
    // start, and none of those elements exists until the first render
    // spreads its props. Starting first captures nulls, so initially
    // open popups dismiss on trigger focus and live regions land on
    // document.body instead of inside the root.
    render(machine.service);
    machine.start();
    render(machine.service);
    ctx.onUpdate(() => {
      machine.updateProps(machineProps);
      const api = selectConnect(machine.service, normalizeProps);
      const pruned = pruneChoiceValues(api.value, ctx.options.options ?? []);
      if (pruned.length !== api.value.length) api.setValue(pruned);
      render(machine.service);
    });
    ctx.onDestroy(() => {
      unsubscribe();
      for (const cleanup of cleanups) cleanup();
      cleanups = [];
      machine.stop();
    });
  });
  const enriched = Object.assign(handle, {
    clear(): SelectHandle {
      apiRef?.clearValue();
      return enriched;
    },
    setValue(next: string | readonly string[]): SelectHandle {
      const values = Array.isArray(next) ? [...next] : [next];
      apiRef?.setValue(pruneChoiceValues(values, options.options ?? []));
      return enriched;
    },
    getValue(): string[] {
      return apiRef ? [...apiRef.value] : [];
    },
    open(): SelectHandle {
      apiRef?.setOpen(true);
      return enriched;
    },
    close(): SelectHandle {
      apiRef?.setOpen(false);
      return enriched;
    },
    reset(): SelectHandle {
      restoreRef?.();
      return enriched;
    },
  }) as SelectHandle;
  return enriched;
}
