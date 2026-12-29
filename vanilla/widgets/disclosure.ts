import { VanillaMachine, normalizeProps, spreadProps } from "@zag-js/vanilla";
import {
  accordionConnect,
  accordionMachine,
  COLLAPSIBLE_PANEL_VALUE,
  normalizeDisclosureItems,
  toAccordionProps,
  toCollapsibleProps,
  toggleDisclosureValue,
} from "@zpyoung/quirk-core";
import type {
  AccordionApi,
  AccordionMachineProps,
  AccordionOptions,
  AccordionService,
  AccordionValueChange,
  DisclosureItem,
  DisclosureItemInput,
  CollapsibleOptions,
  CollapsibleOpenChange,
} from "@zpyoung/quirk-core";
import { content, mount, uniqueId } from "../runtime";
import type { Handle } from "../runtime";
export type {
  AccordionOptions,
  AccordionValueChange,
  CollapsibleOptions,
  CollapsibleOpenChange,
};

/** Vanilla accordion item: panel content may be a string or a live Node. */
export interface AccordionVanillaItem {
  value?: string;
  title?: string;
  label?: string;
  content?: string | Node;
  children?: string | Node;
  disabled?: boolean;
  lazy?: boolean;
}

export interface AccordionVanillaOptions extends Omit<
  AccordionOptions,
  "items"
> {
  items?: readonly AccordionVanillaItem[];
}

export interface CollapsibleVanillaOptions extends Omit<
  CollapsibleOptions,
  "children"
> {
  children?: string | Node;
}

export interface AccordionHandle extends Handle<
  AccordionVanillaOptions,
  HTMLElement
> {
  setValue(value: readonly string[]): AccordionHandle;
  toggle(value: string): AccordionHandle;
  expand(value: string): AccordionHandle;
  collapse(value: string): AccordionHandle;
  reset(): AccordionHandle;
  getValue(): string[];
}

export interface CollapsibleHandle extends Handle<
  CollapsibleVanillaOptions,
  HTMLElement
> {
  toggle(): CollapsibleHandle;
  setOpen(open: boolean): CollapsibleHandle;
  reset(): CollapsibleHandle;
  getOpen(): boolean;
}

function makeChevron(doc: Document): SVGElement {
  const svg = doc.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  const path = doc.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", "m6 9 6 6 6-6");
  svg.appendChild(path);
  return svg;
}

function makeEl<K extends keyof HTMLElementTagNameMap>(
  doc: Document,
  tag: K,
  className: string,
  part: string,
): HTMLElementTagNameMap[K] {
  const el = doc.createElement(tag);
  el.className = className;
  el.dataset.qPart = part;
  return el;
}

interface ItemRecord {
  value: string;
  itemEl: HTMLDivElement;
  triggerEl: HTMLButtonElement;
  indicatorEl: HTMLSpanElement;
  contentEl: HTMLDivElement;
  labelNode: Text;
  lastTitle: string;
  lastBody: unknown;
  mounted: boolean;
  cleanups: Array<() => void>;
}

function createRecord(
  doc: Document,
  value: string,
  prefix: "q-accordion" | "q-collapsible",
): ItemRecord {
  const itemEl = makeEl(doc, "div", `${prefix}__item`, "item");
  itemEl.dataset.qValue = value;
  const heading = makeEl(doc, "h3", `${prefix}__heading`, "heading");
  const triggerEl = makeEl(doc, "button", `${prefix}__trigger`, "trigger");
  const labelNode = doc.createTextNode("");
  const indicatorEl = makeEl(doc, "span", `${prefix}__indicator`, "indicator");
  indicatorEl.appendChild(makeChevron(doc));
  triggerEl.append(labelNode, indicatorEl);
  heading.appendChild(triggerEl);
  const contentEl = makeEl(doc, "div", `${prefix}__content`, "content");
  contentEl.dataset.qValue = value;
  itemEl.append(heading, contentEl);
  return {
    value,
    itemEl,
    triggerEl,
    indicatorEl,
    contentEl,
    labelNode,
    lastTitle: "",
    lastBody: undefined,
    mounted: false,
    cleanups: [],
  };
}

function syncBody(
  rec: ItemRecord,
  body: string | Node | undefined,
  mountIt: boolean,
): void {
  if (!mountIt) {
    if (rec.mounted) {
      content(rec.contentEl, null);
      rec.mounted = false;
      rec.lastBody = undefined;
    }
    return;
  }
  if (!rec.mounted || rec.lastBody !== body) {
    content(rec.contentEl, body ?? null);
    rec.mounted = true;
    rec.lastBody = body;
  }
}

export function createAccordion(
  options: AccordionVanillaOptions,
  element?: HTMLElement,
): AccordionHandle {
  const host = element ?? document.createElement("div");
  const doc = host.ownerDocument;
  const initial: AccordionVanillaOptions = { ...options };
  const records = new Map<string, ItemRecord>();
  const seen = new Set<string>(options.value ?? options.defaultValue ?? []);
  let apiRef: AccordionApi | undefined;
  let lastOrderKey: string | null = null;
  let focusedInside: string | null = null;
  let prevExpanded: string[] | null = null;
  let lastEmittedKey: string | null = null;
  let prevApiKey: string | null = null;

  const handle = mount(host, options, !element, (ctx) => {
    const machineId = uniqueId(host, "q-accordion");
    const baseClasses = host.className;
    const machineProps = (): AccordionMachineProps & { id: string } => {
      const o = ctx.options;
      return toAccordionProps(
        {
          value: o.value,
          defaultValue: o.defaultValue,
          multiple: o.multiple,
          collapsible: o.collapsible,
          disabled: o.disabled,
          onValueChange: (value) => {
            const key = JSON.stringify(value);
            if (key === lastEmittedKey) return;
            lastEmittedKey = key;
            o.onValueChange?.(value);
            o.onChange?.(value);
            ctx.emit("valueChange", [...value]);
          },
        },
        machineId,
      ) as AccordionMachineProps & { id: string };
    };
    const machine = new VanillaMachine(accordionMachine, machineProps());
    let rootCleanup: (() => void) | undefined;

    const syncItems = (): DisclosureItem[] => {
      const o = ctx.options;
      const normalized = normalizeDisclosureItems(
        o.items?.map((item): DisclosureItemInput => ({
          value: item.value,
          title: item.title,
          label: item.label,
          disabled: item.disabled,
          lazy: item.lazy,
        })),
        o.lazy ?? false,
      );
      const keep = new Set<string>();
      normalized.forEach((item, index) => {
        keep.add(item.value);
        let rec = records.get(item.value);
        if (!rec) {
          rec = createRecord(doc, item.value, "q-accordion");
          records.set(item.value, rec);
        }
        if (rec.lastTitle !== item.title) {
          rec.labelNode.textContent = item.title;
          rec.lastTitle = item.title;
        }
        const body = o.items?.[index]?.content ?? o.items?.[index]?.children;
        syncBody(rec, body, !item.lazy || seen.has(item.value));
      });
      for (const [value, rec] of Array.from(records)) {
        if (!keep.has(value)) {
          rec.cleanups.forEach((fn) => fn());
          rec.itemEl.remove();
          records.delete(value);
        }
      }
      // Re-append items only when the list order actually changes.
      // Moving a node that contains focus blurs it and Zag queued
      // TRIGGER.CLICK / GOTO events then land in idle and are dropped,
      // so an unchanged order must not touch the DOM.
      let orderKey = "";
      for (const item of normalized) {
        orderKey += item.value + "\u0001";
      }
      if (orderKey !== lastOrderKey) {
        const hadOrder = lastOrderKey !== null;
        lastOrderKey = orderKey;
        let restoreFocusEl: HTMLElement | null = null;
        if (hadOrder) {
          const active = doc.activeElement;
          if (active instanceof HTMLElement) {
            if (host.contains(active)) {
              restoreFocusEl = active;
            }
          }
        }
        const fragment = doc.createDocumentFragment();
        for (const item of normalized) {
          const rec = records.get(item.value);
          if (rec) {
            fragment.appendChild(rec.itemEl);
          }
        }
        host.appendChild(fragment);
        if (restoreFocusEl) {
          if (doc.activeElement !== restoreFocusEl) {
            if (restoreFocusEl.isConnected) {
              restoreFocusEl.focus();
            }
          }
        }
      }
      return normalized;
    };

    const render = (service: AccordionService) => {
      const api = accordionConnect(service, normalizeProps);
      apiRef = api;
      const key = JSON.stringify(api.value);
      if (prevApiKey !== null && prevApiKey !== key) lastEmittedKey = key;
      prevApiKey = key;
      for (const v of api.value) seen.add(v);
      const normalized = syncItems();
      const restoreTo: string[] = [];
      if (prevExpanded) {
        for (const v of prevExpanded) {
          if (!api.value.includes(v) && focusedInside === v) restoreTo.push(v);
        }
      }
      rootCleanup = spreadProps(
        host,
        {
          ...api.getRootProps(),
          class: [baseClasses, "q-accordion", ctx.options.className]
            .filter(Boolean)
            .join(" "),
          "data-q-component": "Accordion",
          "data-q-part": "root",
          ...(ctx.options.disabled ? { "data-disabled": true } : {}),
        },
        machineId,
      );
      for (const item of normalized) {
        const rec = records.get(item.value);
        if (!rec) continue;
        const itemProps = { value: item.value, disabled: item.disabled };
        rec.cleanups = [
          spreadProps(
            rec.itemEl,
            {
              ...api.getItemProps(itemProps),
              class: "q-accordion__item",
              "data-q-part": "item",
              "data-q-value": item.value,
            },
            machineId,
          ),
          spreadProps(
            rec.triggerEl,
            {
              ...api.getItemTriggerProps(itemProps),
              class: "q-accordion__trigger",
              "data-q-part": "trigger",
            },
            machineId,
          ),
          spreadProps(
            rec.indicatorEl,
            {
              ...api.getItemIndicatorProps(itemProps),
              class: "q-accordion__indicator",
              "data-q-part": "indicator",
            },
            machineId,
          ),
          spreadProps(
            rec.contentEl,
            {
              ...api.getItemContentProps(itemProps),
              class: "q-accordion__content",
              "data-q-part": "content",
              "data-q-value": item.value,
            },
            machineId,
          ),
        ];
      }
      for (const v of restoreTo) {
        records.get(v)?.triggerEl.focus();
        if (focusedInside === v) focusedInside = null;
      }
      prevExpanded = [...api.value];
    };

    ctx.listen(host, "focusin", (event: FocusEvent) => {
      const target = event.target as Element | null;
      const contentEl = target?.closest?.("[data-q-part='content']");
      focusedInside = contentEl?.getAttribute("data-q-value") ?? null;
    });
    ctx.onUpdate(() => {
      machine.updateProps(machineProps());
      render(machine.service);
    });
    const unsubscribe = machine.subscribe(render);
    machine.start();
    render(machine.service);
    ctx.onDestroy(() => {
      unsubscribe();
      rootCleanup?.();
      for (const rec of records.values()) rec.cleanups.forEach((fn) => fn());
      records.clear();
      apiRef = undefined;
      machine.stop();
    });
  });

  const enriched = Object.assign(handle, {
    setValue(value: readonly string[]): AccordionHandle {
      apiRef?.setValue([...value]);
      return enriched;
    },
    toggle(value: string): AccordionHandle {
      if (apiRef) {
        apiRef.setValue(
          toggleDisclosureValue(
            apiRef.value,
            value,
            Boolean(options.multiple),
            options.collapsible ?? true,
          ),
        );
      }
      return enriched;
    },
    expand(value: string): AccordionHandle {
      if (apiRef && !apiRef.value.includes(value)) {
        apiRef.setValue(options.multiple ? [...apiRef.value, value] : [value]);
      }
      return enriched;
    },
    collapse(value: string): AccordionHandle {
      apiRef?.setValue(apiRef.value.filter((v) => v !== value));
      return enriched;
    },
    reset(): AccordionHandle {
      const fallback = [...(initial.defaultValue ?? [])];
      if (options.value !== undefined) enriched.update({ value: fallback });
      else apiRef?.setValue(fallback);
      return enriched;
    },
    getValue(): string[] {
      return apiRef ? [...apiRef.value] : [];
    },
  }) as AccordionHandle;
  return enriched;
}

export function createCollapsible(
  options: CollapsibleVanillaOptions,
  element?: HTMLElement,
): CollapsibleHandle {
  const host = element ?? document.createElement("div");
  const doc = host.ownerDocument;
  const initial: CollapsibleVanillaOptions = { ...options };
  let apiRef: AccordionApi | undefined;
  let focusedInside = false;
  let prevOpen: boolean | null = null;
  let lastEmitted: boolean | null = null;

  const handle = mount(host, options, !element, (ctx) => {
    const machineId = uniqueId(host, "q-collapsible");
    const baseClasses = host.className;
    const machineProps = (): AccordionMachineProps & { id: string } => {
      const o = ctx.options;
      return toCollapsibleProps(
        {
          open: o.open,
          defaultOpen: o.defaultOpen,
          disabled: o.disabled,
          onOpenChange: (open) => {
            if (open === lastEmitted) return;
            lastEmitted = open;
            o.onOpenChange?.(open);
            ctx.emit("openChange", open);
          },
        },
        machineId,
      ) as AccordionMachineProps & { id: string };
    };
    const machine = new VanillaMachine(accordionMachine, machineProps());
    const trigger = makeEl(doc, "button", "q-collapsible__trigger", "trigger");
    const labelNode = doc.createTextNode("");
    const indicatorEl = makeEl(
      doc,
      "span",
      "q-collapsible__indicator",
      "indicator",
    );
    indicatorEl.appendChild(makeChevron(doc));
    trigger.append(labelNode, indicatorEl);
    const panel = makeEl(doc, "div", "q-collapsible__content", "content");
    panel.dataset.qValue = COLLAPSIBLE_PANEL_VALUE;
    host.append(trigger, panel);
    let lastLabel: string | undefined;
    let lastBody: string | Node | undefined;
    let mounted = false;
    let seenOpen = Boolean(options.open ?? options.defaultOpen ?? false);
    let rootCleanup: (() => void) | undefined;
    let triggerCleanup: (() => void) | undefined;
    let indicatorCleanup: (() => void) | undefined;
    let contentCleanup: (() => void) | undefined;
    const itemProps = () => ({
      value: COLLAPSIBLE_PANEL_VALUE,
      disabled: Boolean(ctx.options.disabled),
    });

    const render = (service: AccordionService) => {
      const api = accordionConnect(service, normalizeProps);
      apiRef = api;
      const isOpen = api.value.includes(COLLAPSIBLE_PANEL_VALUE);
      const wasOpen = prevOpen;
      if (wasOpen !== null && wasOpen !== isOpen) lastEmitted = isOpen;
      if (isOpen) seenOpen = true;
      const o = ctx.options;
      const labelText = o.label ?? "Collapsible";
      if (labelText !== lastLabel) {
        labelNode.textContent = labelText;
        lastLabel = labelText;
      }
      const body = o.children;
      const mountIt = !(o.lazy ?? false) || seenOpen;
      if (!mountIt) {
        if (mounted) {
          content(panel, null);
          mounted = false;
          lastBody = undefined;
        }
      } else if (!mounted || lastBody !== body) {
        content(panel, body ?? null);
        mounted = true;
        lastBody = body;
      }
      const restoreFocus = wasOpen === true && !isOpen && focusedInside;
      rootCleanup = spreadProps(
        host,
        {
          ...api.getRootProps(),
          class: [baseClasses, "q-collapsible", o.className]
            .filter(Boolean)
            .join(" "),
          "data-q-component": "Collapsible",
          "data-q-part": "root",
          "data-state": isOpen ? "open" : "closed",
          ...(o.disabled ? { "data-disabled": true } : {}),
        },
        machineId,
      );
      triggerCleanup = spreadProps(
        trigger,
        {
          ...api.getItemTriggerProps(itemProps()),
          class: "q-collapsible__trigger",
          "data-q-part": "trigger",
        },
        machineId,
      );
      indicatorCleanup = spreadProps(
        indicatorEl,
        {
          ...api.getItemIndicatorProps(itemProps()),
          class: "q-collapsible__indicator",
          "data-q-part": "indicator",
        },
        machineId,
      );
      contentCleanup = spreadProps(
        panel,
        {
          ...api.getItemContentProps(itemProps()),
          class: "q-collapsible__content",
          "data-q-part": "content",
          "data-q-value": COLLAPSIBLE_PANEL_VALUE,
        },
        machineId,
      );
      if (restoreFocus) {
        trigger.focus();
        focusedInside = false;
      }
      prevOpen = isOpen;
    };

    ctx.listen(host, "focusin", (event: FocusEvent) => {
      const target = event.target as Element | null;
      focusedInside = Boolean(target?.closest?.("[data-q-part='content']"));
    });
    ctx.onUpdate(() => {
      machine.updateProps(machineProps());
      render(machine.service);
    });
    const unsubscribe = machine.subscribe(render);
    machine.start();
    render(machine.service);
    ctx.onDestroy(() => {
      unsubscribe();
      rootCleanup?.();
      triggerCleanup?.();
      indicatorCleanup?.();
      contentCleanup?.();
      apiRef = undefined;
      machine.stop();
    });
  });

  const enriched = Object.assign(handle, {
    toggle(): CollapsibleHandle {
      if (apiRef) {
        const open = apiRef.value.includes(COLLAPSIBLE_PANEL_VALUE);
        apiRef.setValue(open ? [] : [COLLAPSIBLE_PANEL_VALUE]);
      }
      return enriched;
    },
    setOpen(open: boolean): CollapsibleHandle {
      apiRef?.setValue(open ? [COLLAPSIBLE_PANEL_VALUE] : []);
      return enriched;
    },
    reset(): CollapsibleHandle {
      const fallback = Boolean(initial.defaultOpen ?? false);
      if (options.open !== undefined) enriched.update({ open: fallback });
      else apiRef?.setValue(fallback ? [COLLAPSIBLE_PANEL_VALUE] : []);
      return enriched;
    },
    getOpen(): boolean {
      return apiRef
        ? apiRef.value.includes(COLLAPSIBLE_PANEL_VALUE)
        : Boolean(options.open ?? options.defaultOpen ?? false);
    },
  }) as CollapsibleHandle;
  return enriched;
}
