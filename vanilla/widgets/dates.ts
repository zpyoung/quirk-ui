import { VanillaMachine, normalizeProps, spreadProps } from "@zag-js/vanilla";
import {
  dateOnlyPayload,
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
import type {
  DateOnlyOptions,
  DateOnlyValueChange,
  ZagDatePickerMachineProps,
  ZagDatePickerService,
  ZagDateValue,
} from "@zpyoung/quirk-core";

type DatesApiActions = {
  open: boolean;
  setOpen: (open: boolean) => void;
  setValue: (values: ZagDateValue[]) => void;
  setFocusedValue: (value: ZagDateValue) => void;
  clearValue: () => void;
};
import { mount, uniqueId } from "../runtime";
import type { Handle } from "../runtime";

export type DatePickerOptions = DateOnlyOptions;
export type CalendarOptions = DateOnlyOptions;

export interface DatesHandle extends Handle<DateOnlyOptions, HTMLElement> {
  open(): DatesHandle;
  close(): DatesHandle;
  clear(): DatesHandle;
  setValue(value: string | readonly string[] | null): DatesHandle;
  reset(): DatesHandle;
  getValue(): DateOnlyValueChange;
}

type CellRow = {
  tr: HTMLTableRowElement;
  cells: { td: HTMLTableCellElement; btn: HTMLButtonElement }[];
};

function make<K extends keyof HTMLElementTagNameMap>(
  doc: Document,
  tag: K,
  className?: string,
  part?: string,
): HTMLElementTagNameMap[K] {
  const elm = doc.createElement(tag);
  if (className) elm.className = className;
  if (part) elm.dataset.qPart = part;
  return elm;
}

function mountDates(
  options: DateOnlyOptions,
  element: HTMLElement | undefined,
  componentName: "DatePicker" | "Calendar",
): DatesHandle {
  const inline = componentName === "Calendar";
  const doc = element ? element.ownerDocument : document;
  let hostEl: HTMLElement;
  let rootEl: HTMLElement;
  if (element && element.dataset.qComponent === componentName) {
    rootEl = element;
    hostEl = element;
  } else if (element) {
    hostEl = element;
    rootEl = make(doc, "div");
    hostEl.appendChild(rootEl);
  } else {
    rootEl = make(doc, "div");
    hostEl = rootEl;
  }
  const machineId =
    options.id ?? uniqueId(rootEl, inline ? "q-calendar" : "q-date-picker");
  let apiOuter: DatesApiActions | null = null;
  let manualError: string | null = null;
  let suppressEvents = false;
  let lastSelectedISO: string[] = [];
  let enriched: DatesHandle;

  const handle = mount(hostEl, options, !element, (ctx) => {
    rootEl.replaceChildren();
    const currentError = () => ctx.options.error ?? manualError ?? undefined;
    const modeNow = () => ctx.options.selectionMode ?? "single";
    // Static skeleton, created once; Zag props are re-spread onto these nodes.
    const labelEl = inline
      ? make(doc, "div", "q-dates__label", "label")
      : make(doc, "label", "q-dates__label", "label");
    const labelText = doc.createTextNode("");
    labelEl.appendChild(labelText);
    let requiredMarker: HTMLSpanElement | null = null;
    if (!inline) {
      requiredMarker = make(doc, "span", "q-dates__required");
      requiredMarker.setAttribute("aria-hidden", "true");
      requiredMarker.textContent = "*";
      labelEl.appendChild(requiredMarker);
    }
    rootEl.appendChild(labelEl);
    let controlEl: HTMLDivElement | null = null;
    let clearBtn: HTMLButtonElement | null = null;
    let triggerBtn: HTMLButtonElement | null = null;
    const inputEls: HTMLInputElement[] = [];
    if (!inline) {
      controlEl = make(doc, "div", "q-dates__control", "control");
      clearBtn = make(doc, "button", "q-dates__clear", "clear");
      clearBtn.type = "button";
      clearBtn.textContent = "×";
      triggerBtn = make(doc, "button", "q-dates__trigger", "trigger");
      triggerBtn.type = "button";
      triggerBtn.textContent = "▾";
      controlEl.append(clearBtn, triggerBtn);
      rootEl.appendChild(controlEl);
    }
    const ensureInput = (index: number): HTMLInputElement => {
      const existing = inputEls[index];
      if (existing) return existing;
      const input = make(doc, "input");
      const validate = () => validateTyped(input.value);
      const validateTyped = (raw: string) => {
        manualError =
          validateDateOnlyInput(raw, {
            min: ctx.options.min,
            max: ctx.options.max,
            excludeDates: ctx.options.excludeDates,
            locale: ctx.options.locale ?? "en-US",
            timeZone: ctx.options.timeZone ?? "UTC",
            required: ctx.options.required,
          }).error ?? null;
      };
      ctx.listen(input, "blur", () => validate());
      ctx.listen(input, "focus", () => {
        manualError = null;
      });
      ctx.listen(input, "keydown", (event: KeyboardEvent) => {
        if (event.key === "Enter") validate();
      });
      ctx.listen(input, "input", () => {
        if (
          manualError &&
          !validateDateOnlyInput(input.value, {
            min: ctx.options.min,
            max: ctx.options.max,
            excludeDates: ctx.options.excludeDates,
            locale: ctx.options.locale ?? "en-US",
            timeZone: ctx.options.timeZone ?? "UTC",
            required: ctx.options.required,
          }).error
        )
          manualError = null;
      });
      if (index === 0) controlEl?.prepend(input);
      else if (clearBtn) controlEl?.insertBefore(input, clearBtn);
      else controlEl?.appendChild(input);
      inputEls[index] = input;
      return input;
    };
    let positionerEl: HTMLDivElement | null = null;
    if (!inline) {
      positionerEl = make(doc, "div", "q-dates__positioner", "positioner");
      rootEl.appendChild(positionerEl);
    }
    const contentEl = make(doc, "div", "q-dates__content", "content");
    if (positionerEl) positionerEl.appendChild(contentEl);
    else rootEl.appendChild(contentEl);
    const viewControlEl = make(
      doc,
      "div",
      "q-dates__view-control",
      "view-control",
    );
    const prevBtn = make(doc, "button", "q-dates__prev", "prev");
    prevBtn.type = "button";
    prevBtn.textContent = "‹";
    const viewTriggerBtn = make(
      doc,
      "button",
      "q-dates__view-trigger",
      "view-trigger",
    );
    viewTriggerBtn.type = "button";
    const nextBtn = make(doc, "button", "q-dates__next", "next");
    nextBtn.type = "button";
    nextBtn.textContent = "›";
    viewControlEl.append(prevBtn, viewTriggerBtn, nextBtn);
    contentEl.appendChild(viewControlEl);
    const makeTable = (viewClass: string) => {
      const wrap = make(doc, "div", "q-dates__view", "view");
      const table = make(doc, "table", "q-dates__table", "table");
      const body = make(doc, "tbody", "q-dates__table-body", "table-body");
      table.appendChild(body);
      wrap.appendChild(table);
      contentEl.appendChild(wrap);
      return { wrap, table, body };
    };
    const dayParts = makeTable("day");
    const dayHead = make(doc, "thead", "q-dates__table-head", "table-header");
    const headRow = make(doc, "tr", "q-dates__row", "row");
    const weekdayEls: HTMLTableCellElement[] = [];
    for (let i = 0; i < 7; i++) {
      const th = make(doc, "th", "q-dates__weekday", "weekday");
      th.setAttribute("scope", "col");
      weekdayEls.push(th);
      headRow.appendChild(th);
    }
    dayHead.appendChild(headRow);
    dayParts.table.prepend(dayHead);
    const monthParts = makeTable("month");
    const yearParts = makeTable("year");
    const rangeTextEl = make(doc, "div", "q-visually-hidden", "range-text");
    contentEl.appendChild(rangeTextEl);
    const hintEl = make(doc, "p", "q-dates__hint", "hint");
    const errorEl = make(doc, "p", "q-dates__error", "error");
    errorEl.setAttribute("role", "alert");
    rootEl.append(hintEl, errorEl);
    const hintId = `${machineId}-hint`;
    const errorId = `${machineId}-error`;
    hintEl.id = hintId;
    errorEl.id = errorId;
    const dayRows: CellRow[] = [];
    const monthRows: CellRow[] = [];
    const yearRows: CellRow[] = [];
    const ensureRow = (
      rows: CellRow[],
      body: HTMLElement,
      rowIndex: number,
      colIndex: number,
    ): CellRow => {
      let row = rows[rowIndex];
      if (!row) {
        const tr = make(doc, "tr", "q-dates__row", "row");
        row = { tr, cells: [] };
        rows[rowIndex] = row;
        body.appendChild(tr);
      } else if (row.tr.parentNode !== body) body.appendChild(row.tr);
      while (row.cells.length < colIndex) {
        const td = make(doc, "td", "q-dates__cell-wrap", "cell-wrap");
        const btn = make(doc, "button", "q-dates__cell", "cell");
        btn.type = "button";
        td.appendChild(btn);
        row.tr.appendChild(td);
        row.cells.push({ td, btn });
      }
      return row;
    };
    const hiddenInputs: HTMLInputElement[] = [];
    const cleanups = new Map<HTMLElement, () => void>();
    const machineProps = (): ZagDatePickerMachineProps & { id: string } =>
      toDatePickerProps(
        {
          ...ctx.options,
          inline,
          invalid: Boolean(ctx.options.invalid || currentError()),
          error: currentError(),
          onValueChange: (value) => {
            if (suppressEvents) return;
            manualError = null;
            ctx.options.onValueChange?.(value);
            ctx.emit("valueChange", value);
          },
          onOpenChange: (open) => {
            if (suppressEvents) return;
            ctx.options.onOpenChange?.(open);
            ctx.emit("openChange", open);
          },
        },
        machineId,
      ) as ZagDatePickerMachineProps & { id: string };
    const machine = new VanillaMachine(datePickerMachine, machineProps);
    const render = (service: ZagDatePickerService) => {
      const api = datePickerConnect(service, normalizeProps);
      apiOuter = api;
      const o = ctx.options;
      const mode = modeNow();
      const err = currentError();
      const activeBefore = doc.activeElement as HTMLElement | null;
      const hadCellFocus = Boolean(
        activeBefore &&
        rootEl.contains(activeBefore) &&
        activeBefore.dataset?.qPart === "cell",
      );
      const apply = (el: HTMLElement, props: Record<string, unknown>) => {
        // Do not run the previous cleanup before re-spreading: it forgets
        // the prior attrs, so spreadProps cannot remove stale attributes
        // (e.g. data-focus) that disappear from the new props. Zag queries
        // [data-focus] to move keyboard focus, so a stale marker strands
        // focus on the previous cell.
        cleanups.set(el, spreadProps(el, props, machineId));
      };
      apply(rootEl, {
        ...api.getRootProps(),
        class: ["q-dates", o.className].filter(Boolean).join(" "),
        "data-q-component": componentName,
        "data-q-part": "root",
      });
      if (inline) {
        labelEl.id = `${machineId}-label`;
        labelEl.className = "q-dates__label";
        labelEl.dataset.qPart = "label";
      } else {
        apply(labelEl, {
          ...api.getLabelProps(),
          class: "q-dates__label",
          "data-q-part": "label",
        });
      }
      labelText.nodeValue = inline ? (o.label ?? "Calendar") : (o.label ?? "");
      if (requiredMarker) {
        if (o.required) {
          if (!requiredMarker.isConnected) labelEl.appendChild(requiredMarker);
        } else {
          requiredMarker.remove();
        }
      }
      const describedBy = mergeDescribedBy(
        o.describedBy,
        o.hint ? hintId : undefined,
        err ? errorId : undefined,
      );
      if (controlEl && clearBtn && triggerBtn) {
        apply(controlEl, {
          ...api.getControlProps(),
          class: "q-dates__control",
          "data-q-part": "control",
        });
        const count = mode === "range" ? 2 : 1;
        while (inputEls.length > count) {
          const removed = inputEls.pop() as HTMLInputElement;
          removed.remove();
        }
        for (let index = 0; index < count; index++) {
          const input = ensureInput(index);
          apply(input, {
            ...api.getInputProps({ index }),
            form: o.form,
            "aria-describedby": describedBy,
            ...(index === 1 ? { "aria-label": "End date" } : {}),
            class: "q-dates__input",
            "data-q-part": "input",
          });
        }
        apply(clearBtn, {
          ...api.getClearTriggerProps(),
          type: "button",
          class: "q-dates__clear",
          "data-q-part": "clear",
        });
        apply(triggerBtn, {
          ...api.getTriggerProps(),
          type: "button",
          class: "q-dates__trigger",
          "data-q-part": "trigger",
        });
      }
      if (positionerEl)
        apply(positionerEl, {
          ...api.getPositionerProps(),
          hidden: !api.open,
          class: "q-dates__positioner",
          "data-q-part": "positioner",
        });
      apply(contentEl, {
        ...api.getContentProps(),
        ...(inline ? { "aria-label": o.label ?? "Calendar" } : {}),
        class: "q-dates__content",
        "data-q-part": "content",
      });
      const view = api.view;
      apply(viewControlEl, {
        ...api.getViewControlProps({ view }),
        class: "q-dates__view-control",
        "data-q-part": "view-control",
      });
      apply(prevBtn, {
        ...api.getPrevTriggerProps({ view }),
        type: "button",
        class: "q-dates__prev",
        "data-q-part": "prev",
      });
      apply(viewTriggerBtn, {
        ...api.getViewTriggerProps({ view }),
        type: "button",
        class: "q-dates__view-trigger",
        "data-q-part": "view-trigger",
      });
      viewTriggerBtn.textContent = api.visibleRangeText.formatted;
      apply(nextBtn, {
        ...api.getNextTriggerProps({ view }),
        type: "button",
        class: "q-dates__next",
        "data-q-part": "next",
      });
      apply(dayParts.wrap, {
        ...api.getViewProps({ view: "day" }),
        class: "q-dates__view",
        "data-q-part": "view",
      });
      apply(monthParts.wrap, {
        ...api.getViewProps({ view: "month" }),
        class: "q-dates__view",
        "data-q-part": "view",
      });
      apply(yearParts.wrap, {
        ...api.getViewProps({ view: "year" }),
        class: "q-dates__view",
        "data-q-part": "view",
      });
      apply(dayParts.table, {
        ...api.getTableProps({ view: "day" }),
        class: "q-dates__table",
        "data-q-part": "table",
      });
      apply(monthParts.table, {
        ...api.getTableProps({ view: "month" }),
        class: "q-dates__table",
        "data-q-part": "table",
      });
      apply(yearParts.table, {
        ...api.getTableProps({ view: "year" }),
        class: "q-dates__table",
        "data-q-part": "table",
      });
      apply(dayHead, {
        ...api.getTableHeadProps(),
        class: "q-dates__table-head",
        "data-q-part": "table-header",
      });
      apply(headRow, {
        ...api.getTableRowProps(),
        class: "q-dates__row",
        "data-q-part": "row",
      });
      api.weekDays.forEach((weekDay, i) => {
        weekdayEls[i].textContent = weekDay.short;
      });
      apply(dayParts.body, {
        ...api.getTableBodyProps(),
        class: "q-dates__table-body",
        "data-q-part": "table-body",
      });
      apply(monthParts.body, {
        ...api.getTableBodyProps({ view: "month" }),
        class: "q-dates__table-body",
        "data-q-part": "table-body",
      });
      apply(yearParts.body, {
        ...api.getTableBodyProps({ view: "year" }),
        class: "q-dates__table-body",
        "data-q-part": "table-body",
      });
      for (let r = 0; r < api.weeks.length; r++) {
        const secured = ensureRow(dayRows, dayParts.body, r, 7);
        apply(secured.tr, {
          ...api.getTableRowProps(),
          class: "q-dates__row",
          "data-q-part": "row",
        });
        api.weeks[r].forEach((date, c) => {
          const cell = secured.cells[c];
          apply(cell.td, {
            ...api.getDayTableCellProps({ value: date }),
            class: "q-dates__cell-wrap",
            "data-q-part": "cell-wrap",
          });
          apply(cell.btn, {
            ...api.getDayTableCellTriggerProps({ value: date }),
            type: "button",
            class: "q-dates__cell",
            "data-q-part": "cell",
          });
          cell.btn.textContent = String(date.day);
        });
      }
      for (let r = api.weeks.length; r < dayRows.length; r++)
        dayRows[r].tr.remove();
      const months = api.getMonthsGrid({ columns: 3 });
      for (let r = 0; r < months.length; r++) {
        const secured = ensureRow(
          monthRows,
          monthParts.body,
          r,
          months[r].length,
        );
        secured.tr.hidden = false;
        apply(secured.tr, {
          ...api.getTableRowProps(),
          class: "q-dates__row",
          "data-q-part": "row",
        });
        months[r].forEach((cellInfo, c) => {
          const cell = ensureRow(monthRows, monthParts.body, r, c + 1).cells[c];
          apply(cell.td, {
            ...api.getMonthTableCellProps({ value: cellInfo.value }),
            class: "q-dates__cell-wrap",
            "data-q-part": "cell-wrap",
          });
          apply(cell.btn, {
            ...api.getMonthTableCellTriggerProps({ value: cellInfo.value }),
            type: "button",
            class: "q-dates__cell",
            "data-q-part": "cell",
          });
          cell.btn.textContent = cellInfo.label;
        });
      }
      for (let r = months.length; r < monthRows.length; r++)
        monthRows[r].tr.hidden = true;
      const years = api.getYearsGrid({ columns: 4 });
      for (let r = 0; r < years.length; r++) {
        const secured = ensureRow(yearRows, yearParts.body, r, years[r].length);
        secured.tr.hidden = false;
        apply(secured.tr, {
          ...api.getTableRowProps(),
          class: "q-dates__row",
          "data-q-part": "row",
        });
        years[r].forEach((cellInfo, c) => {
          const cell = ensureRow(yearRows, yearParts.body, r, c + 1).cells[c];
          apply(cell.td, {
            ...api.getYearTableCellProps({ value: cellInfo.value }),
            class: "q-dates__cell-wrap",
            "data-q-part": "cell-wrap",
          });
          apply(cell.btn, {
            ...api.getYearTableCellTriggerProps({ value: cellInfo.value }),
            type: "button",
            class: "q-dates__cell",
            "data-q-part": "cell",
          });
          cell.btn.textContent = cellInfo.label;
        });
      }
      for (let r = years.length; r < yearRows.length; r++)
        yearRows[r].tr.hidden = true;
      apply(rangeTextEl, {
        ...api.getRangeTextProps(),
        class: "q-visually-hidden",
        "data-q-part": "range-text",
      });
      rangeTextEl.textContent = api.visibleRangeText.formatted;
      hintEl.textContent = o.hint ?? "";
      hintEl.hidden = !o.hint;
      errorEl.textContent = err ?? "";
      errorEl.hidden = !err;
      lastSelectedISO = normalizeDateOnlyValue(
        fromZagDateValues(api.value),
        mode,
      );
      const desiredHidden = o.name ? lastSelectedISO.length : 0;
      while (hiddenInputs.length < desiredHidden) {
        const hidden = make(doc, "input", "q-dates__value", "value");
        hidden.type = "hidden";
        hiddenInputs.push(hidden);
        rootEl.appendChild(hidden);
      }
      while (hiddenInputs.length > desiredHidden)
        (hiddenInputs.pop() as HTMLInputElement).remove();
      hiddenInputs.forEach((hidden, i) => {
        const iso = lastSelectedISO[i] ?? "";
        hidden.setAttribute("name", o.name as string);
        if (o.form) hidden.setAttribute("form", o.form);
        else hidden.removeAttribute("form");
        hidden.className = "q-dates__value";
        hidden.dataset.qPart = "value";
        if (hidden.value !== iso) hidden.value = iso;
        hidden.defaultValue = iso;
      });
      if (hadCellFocus) {
        const container =
          view === "day"
            ? dayParts.wrap
            : view === "month"
              ? monthParts.wrap
              : yearParts.wrap;
        const val =
          view === "day"
            ? api.focusedValue.toString()
            : view === "month"
              ? String(api.focusedValue.month)
              : String(api.focusedValue.year);
        const target = container.querySelector(
          `[data-q-part="cell"][data-value="${val}"]`,
        ) as HTMLElement | null;
        if (target && doc.activeElement !== target) target.focus();
      }
    };
    // Bind ids/props before start(): with `defaultOpen`/`open`, Zag runs
    // `trackDismissableElement` on entry and captures its exclusion list
    // (`getInputEls`/`getTriggerEl`/...) at that moment. If the trigger
    // and inputs have no ids yet, focusing the input counts as an
    // outside interaction and spuriously closes (emitting
    // `openChange:false`) before any dismissal gesture.
    render(machine.service);
    machine.start();
    const unsubscribe = machine.subscribe((service: ZagDatePickerService) =>
      render(service),
    );
    render(machine.service);
    ctx.listen(rootEl, "keydown", (event: KeyboardEvent) => {
      if (event.key !== "Escape" || inline) return;
      // Route focus by origin: from the text input stay on the input
      // (Zag's restore-to-trigger frame then bails, focus being outside
      // the content); from the grid or trigger, return to the trigger.
      // When Zag's capture-phase dismissable tracker already handled
      // the close, it performs that restoration itself.
      const zagHandled = event.defaultPrevented;
      if (!zagHandled && !apiOuter?.open) return;
      if (!zagHandled) {
        event.preventDefault();
        apiOuter?.setOpen(false);
      }
      const target = event.target as HTMLElement | null;
      const inputEl = target?.closest?.('[data-q-part="input"]') as
        HTMLInputElement | null | undefined;
      if (inputEl && rootEl.contains(inputEl)) {
        inputEl.focus({ preventScroll: true });
      } else if (!zagHandled) {
        triggerBtn?.focus({ preventScroll: true });
      }
    });
    ctx.onUpdate((patch) => {
      const hasValue = Boolean(
        patch && Object.prototype.hasOwnProperty.call(patch, "value"),
      );
      if (hasValue) manualError = null;
      machine.updateProps(machineProps());
      if (hasValue) {
        const active = doc.activeElement as HTMLElement | null;
        if (
          active &&
          rootEl.contains(active) &&
          active.dataset?.qPart === "cell"
        ) {
          const first = normalizeDateOnlyValue(
            ctx.options.value ?? null,
            modeNow(),
          )[0];
          const focused = first ? toZagDateValue(first) : undefined;
          if (focused) apiOuter?.setFocusedValue(focused);
        }
      }
    });
    ctx.listen(
      doc,
      "reset",
      (event: Event) => {
        const formEl = event.target as HTMLFormElement | null;
        if (!formEl) return;
        const associated =
          formEl.contains(rootEl) ||
          inputEls.some((input) => input.form === formEl) ||
          hiddenInputs.some((input) => input.form === formEl);
        if (!associated) return;
        queueMicrotask(() => {
          manualError = null;
          if (ctx.options.value !== undefined) return;
          suppressEvents = true;
          apiOuter?.setValue(
            toZagDateValues(
              normalizeDateOnlyValue(
                ctx.options.defaultValue ?? null,
                modeNow(),
              ),
            ),
          );
          queueMicrotask(() => {
            suppressEvents = false;
          });
        });
      },
      { capture: true },
    );
    ctx.onDestroy(() => {
      unsubscribe();
      for (const fn of cleanups.values()) {
        try {
          fn();
        } catch {
          /* detached */
        }
      }
      cleanups.clear();
      machine.stop();
    });
  });

  enriched = Object.assign(handle, {
    open(): DatesHandle {
      apiOuter?.setOpen(true);
      return enriched;
    },
    close(): DatesHandle {
      apiOuter?.setOpen(false);
      return enriched;
    },
    clear(): DatesHandle {
      manualError = null;
      apiOuter?.clearValue();
      return enriched;
    },
    setValue(value: string | readonly string[] | null): DatesHandle {
      suppressEvents = true;
      apiOuter?.setValue(
        toZagDateValues(
          normalizeDateOnlyValue(value, options.selectionMode ?? "single"),
        ),
      );
      queueMicrotask(() => {
        suppressEvents = false;
      });
      return enriched;
    },
    reset(): DatesHandle {
      manualError = null;
      if (options.value !== undefined)
        enriched.update({
          value: normalizeDateOnlyValue(
            options.defaultValue ?? null,
            options.selectionMode ?? "single",
          ),
        });
      else enriched.setValue(options.defaultValue ?? null);
      return enriched;
    },
    getValue(): DateOnlyValueChange {
      return dateOnlyPayload(
        lastSelectedISO,
        options.selectionMode ?? "single",
      );
    },
  }) as DatesHandle;
  return enriched;
}

export function createDatePicker(
  options: DatePickerOptions,
  element?: HTMLElement,
): DatesHandle {
  return mountDates(options, element, "DatePicker");
}

export function createCalendar(
  options: CalendarOptions,
  element?: HTMLElement,
): DatesHandle {
  return mountDates(options, element, "Calendar");
}
