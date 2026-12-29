import { VanillaMachine, normalizeProps, spreadProps } from "@zag-js/vanilla";
import {
  fallbackTabAfterRemoval,
  firstEnabledTab,
  normalizeTabsItems,
  resolveTabsValue,
  selectTab,
  tabsConnect,
  tabsMachine,
  tabsPanelId,
  tabsValue,
  toTabsProps,
} from "@zpyoung/quirk-core";
import type {
  TabItem,
  TabsApi,
  TabsDirection,
  TabsMachineProps,
  TabsOptions,
  TabsService,
} from "@zpyoung/quirk-core";
import { mount, uniqueId } from "../runtime";
import type { Handle } from "../runtime";

export type { TabsOptions } from "@zpyoung/quirk-core";

/** Vanilla tabs options: shared core options plus a root className. */
export interface TabsVanillaOptions extends TabsOptions {
  className?: string;
}

export interface TabsHandle extends Handle<TabsVanillaOptions, HTMLElement> {
  setValue(value: string): TabsHandle;
  getValue(): string | null;
  reset(): TabsHandle;
}

function readDir(el: HTMLElement): TabsDirection {
  let node: HTMLElement | null = el.parentElement;
  while (node) {
    const dir = node.getAttribute("dir");
    if (dir) return dir === "rtl" ? "rtl" : "ltr";
    node = node.parentElement;
  }
  const docDir = el.ownerDocument?.documentElement?.getAttribute("dir");
  return docDir === "rtl" ? "rtl" : "ltr";
}

export function createTabs(
  options: TabsVanillaOptions,
  element?: HTMLElement,
): TabsHandle {
  const initial: TabsVanillaOptions = { ...options };
  const baseDoc = element ? element.ownerDocument : document;
  const isSnippetRoot = Boolean(
    element && element.dataset.qComponent === "Tabs",
  );
  let rootEl: HTMLElement;
  let host: HTMLElement;
  let owned: boolean;
  if (element && isSnippetRoot) {
    rootEl = element;
    host = element;
    owned = false;
  } else if (element) {
    rootEl = baseDoc.createElement("div");
    element.appendChild(rootEl);
    host = element;
    owned = false;
  } else {
    rootEl = baseDoc.createElement("div");
    host = rootEl;
    owned = true;
  }
  const machineId = options.id ?? uniqueId(rootEl, "q-tabs");

  let serviceRef: TabsService | undefined;
  let currentValue: string | null = null;
  let lastItems: TabItem[] = [];
  let lastMountedKey = "";
  let lastTriggerKey = "";
  const visited = new Set();
  let focusedValue: string | null = null;
  let focusInside = false;
  let notifiedMissing = "";
  let autoDir: TabsDirection = readDir(rootEl);
  const missingCache = { key: "", value: null as string | null };
  let machineLive = false;

  const effectiveItems = (): TabItem[] =>
    normalizeTabsItems(options.items, options.disabled);

  const handle = mount(host, options, owned, (ctx) => {
    const doc = rootEl.ownerDocument;
    if (isSnippetRoot) rootEl.textContent = "";

    const listEl = doc.createElement("div");
    const indicatorEl = doc.createElement("span");
    listEl.appendChild(indicatorEl);
    rootEl.appendChild(listEl);

    const triggerByValue = new Map();
    const panelByValue = new Map();
    const cleanups = new Map();
    const panelTextByValue = new Map();
    const triggerTextByValue = new Map();

    const applySpread = (el: HTMLElement, props: Record<string, unknown>) => {
      const prev = cleanups.get(el);
      if (prev) prev();
      cleanups.set(el, spreadProps(el, props, machineId));
    };

    const resolveDir = (): TabsDirection => ctx.options.dir ?? autoDir;

    const controlledFallback = (
      items: TabItem[],
      requested: string,
    ): string | null => {
      const key = `${requested}|${items
        .map((item) => `${item.value}:${item.disabled ? 1 : 0}`)
        .join(",")}`;
      if (missingCache.key === key) return missingCache.value;
      const value = fallbackTabAfterRemoval(lastItems, requested, items);
      missingCache.key = key;
      missingCache.value = value;
      return value;
    };

    const machineProps = (): TabsMachineProps & { id: string } => {
      const o = ctx.options;
      const items = effectiveItems();
      const enabled = items
        .filter((item) => !item.disabled)
        .map((item) => item.value);
      let value: string | null | undefined;
      if (o.value !== undefined) {
        if (o.value === null) value = null;
        else if (enabled.includes(o.value)) value = o.value;
        else value = controlledFallback(items, o.value);
      }
      return toTabsProps(
        {
          label: o.label,
          items,
          value,
          defaultValue: o.defaultValue,
          orientation: o.orientation,
          activationMode: o.activationMode,
          loopFocus: o.loopFocus,
          composite: o.composite,
          deselectable: o.deselectable,
          disabled: o.disabled,
          dir: resolveDir(),
          onValueChange: (next) => {
            if (next) visited.add(next);
            if (!machineLive) return;
            o.onValueChange?.(next);
            ctx.emit("valueChange", next);
          },
          onFocusChange: (next) => {
            if (!machineLive) return;
            o.onFocusChange?.(next);
            ctx.emit("focusChange", next);
          },
        },
        machineId,
      ) as TabsMachineProps & { id: string };
    };

    const machine = new VanillaMachine(tabsMachine, () => machineProps());

    const notifyControlledMissing = (api: TabsApi) => {
      const o = ctx.options;
      if (o.value === undefined || o.value === null) {
        notifiedMissing = "";
        return;
      }
      const enabled = effectiveItems()
        .filter((item) => !item.disabled)
        .map((item) => item.value);
      if (enabled.includes(o.value)) {
        notifiedMissing = "";
        return;
      }
      const fallback = api.value;
      const key = `${o.value}->${fallback ?? ""}`;
      if (notifiedMissing !== key) {
        notifiedMissing = key;
        if (fallback) visited.add(fallback);
        o.onValueChange?.(fallback);
        ctx.emit("valueChange", fallback);
      }
    };

    const render = (service: TabsService) => {
      serviceRef = service;
      const api = tabsConnect(service, normalizeProps);
      currentValue = api.value;
      const o = ctx.options;
      const items = effectiveItems();
      const appearance =
        o.appearance === "line" || o.appearance === "pill"
          ? o.appearance
          : "segment";
      const orientation =
        o.orientation === "vertical" ? "vertical" : "horizontal";
      const mounted = items.filter(
        (item) =>
          !o.lazy || visited.has(item.value) || api.value === item.value,
      );

      const wantedTriggers = new Set(items.map((item) => item.value));
      for (const [value, el] of Array.from(triggerByValue)) {
        if (!wantedTriggers.has(value)) {
          cleanups.get(el)?.();
          cleanups.delete(el);
          el.remove();
          triggerByValue.delete(value);
          triggerTextByValue.delete(value);
        }
      }
      for (const item of items) {
        let btn = triggerByValue.get(item.value);
        if (!btn) {
          btn = doc.createElement("button") as HTMLElement;
          triggerByValue.set(item.value, btn);
        }
        if (triggerTextByValue.get(item.value) !== item.label) {
          btn.textContent = item.label;
          triggerTextByValue.set(item.value, item.label);
        }
      }
      const triggerKey = items.map((item) => item.value).join("|");
      if (triggerKey !== lastTriggerKey) {
        lastTriggerKey = triggerKey;
        for (const item of items) {
          const btn = triggerByValue.get(item.value);
          if (btn) listEl.insertBefore(btn, indicatorEl);
        }
        if (api.value) api.setIndicatorRect(api.value);
      }

      const wantedPanels = new Set(mounted.map((item) => item.value));
      for (const [value, el] of Array.from(panelByValue)) {
        if (!wantedPanels.has(value)) {
          cleanups.get(el)?.();
          cleanups.delete(el);
          el.remove();
          panelByValue.delete(value);
          panelTextByValue.delete(value);
        }
      }
      for (const item of mounted) {
        let panel = panelByValue.get(item.value);
        if (!panel) {
          panel = doc.createElement("div");
          panelByValue.set(item.value, panel);
        }
        const text = item.content ?? "";
        if (panelTextByValue.get(item.value) !== text) {
          panel.textContent = text;
          panelTextByValue.set(item.value, text);
        }
      }
      const mountedKey = mounted.map((item) => item.value).join("|");
      if (mountedKey !== lastMountedKey) {
        lastMountedKey = mountedKey;
        for (const item of mounted) {
          const panel = panelByValue.get(item.value);
          if (panel) rootEl.appendChild(panel);
        }
      }

      applySpread(rootEl, {
        ...api.getRootProps(),
        class: [
          (api.getRootProps() as unknown as Record<string, unknown>).class,
          "q-tabs",
          `q-tabs--${appearance}`,
          orientation === "vertical" ? "q-tabs--vertical" : "",
          o.className ?? "",
        ]
          .filter(Boolean)
          .join(" "),
        "data-q-component": "Tabs",
        "data-q-part": "root",
        "data-appearance": appearance,
        "data-orientation": orientation,
        "data-value": api.value ?? undefined,
        dir: resolveDir(),
      });
      applySpread(listEl, {
        ...api.getListProps(),
        class: [
          (api.getListProps() as unknown as Record<string, unknown>).class,
          "q-tabs__list",
        ]
          .filter(Boolean)
          .join(" "),
        "data-q-part": "list",
      });
      for (const item of items) {
        const btn = triggerByValue.get(item.value);
        if (!btn) continue;
        const triggerProps = api.getTriggerProps({
          value: item.value,
          disabled: item.disabled,
        }) as unknown as Record<string, unknown>;
        applySpread(btn, {
          ...triggerProps,
          class: [triggerProps.class, "q-tabs__trigger"]
            .filter(Boolean)
            .join(" "),
          "data-q-part": "trigger",
          "aria-controls": tabsPanelId(machineId, item.value),
        });
      }
      const indicatorProps = api.getIndicatorProps() as unknown as Record<
        string,
        unknown
      >;
      applySpread(indicatorEl, {
        ...indicatorProps,
        class: [indicatorProps.class, "q-tabs__indicator"]
          .filter(Boolean)
          .join(" "),
        "data-q-part": "indicator",
        "aria-hidden": "true",
      });
      for (const item of mounted) {
        const panel = panelByValue.get(item.value);
        if (!panel) continue;
        const contentProps = api.getContentProps({
          value: item.value,
        }) as unknown as Record<string, unknown>;
        applySpread(panel, {
          ...contentProps,
          class: [contentProps.class, "q-tabs__content"]
            .filter(Boolean)
            .join(" "),
          "data-q-part": "content",
          "data-value": item.value,
        });
      }
      lastItems = items;
    };

    ctx.listen(rootEl, "focusin", (event: Event) => {
      const target = event.target as HTMLElement | null;
      const trigger = target?.closest?.('[role="tab"]') as HTMLElement | null;
      if (trigger && rootEl.contains(trigger)) {
        focusInside = true;
        focusedValue = trigger.dataset.value ?? null;
      }
    });
    ctx.listen(rootEl, "focusout", (event: Event) => {
      const related = (event as FocusEvent).relatedTarget as HTMLElement | null;
      if (!related || !rootEl.contains(related)) {
        focusInside = false;
        focusedValue = null;
      }
    });

    const unsubscribe = machine.subscribe(render);
    machine.start();
    render(machine.service);
    machineLive = true;
    notifyControlledMissing(tabsConnect(machine.service, normalizeProps));

    let observer: MutationObserver | undefined;
    if (typeof MutationObserver !== "undefined") {
      observer = new MutationObserver(() => {
        const next = readDir(rootEl);
        if (next !== autoDir) {
          autoDir = next;
          render(machine.service);
        }
      });
      observer.observe(doc.documentElement, {
        attributes: true,
        subtree: true,
        attributeFilter: ["dir"],
      });
    }

    ctx.onUpdate(() => {
      const prevItems = lastItems;
      const prevValue = currentValue;
      const wasFocused = focusInside ? focusedValue : null;
      render(machine.service);
      const api = tabsConnect(machine.service, normalizeProps);
      notifyControlledMissing(api);
      const o = ctx.options;
      const items = effectiveItems();
      const enabled = items
        .filter((item) => !item.disabled)
        .map((item) => item.value);
      let focusFallback: string | null = null;
      if (o.value !== undefined) {
        if (api.value && wasFocused && !enabled.includes(wasFocused)) {
          focusFallback = api.value;
        }
      } else if (prevValue && !enabled.includes(prevValue)) {
        const fallback = fallbackTabAfterRemoval(prevItems, prevValue, items);
        if (fallback) {
          visited.add(fallback);
          api.setValue(fallback);
        } else {
          api.clearValue();
        }
        if (fallback && wasFocused && !enabled.includes(wasFocused)) {
          focusFallback = fallback;
        }
      } else if (!prevValue && prevItems && enabled.length > 0) {
        const hadEnabled = prevItems.some((item) => !item.disabled);
        if (!hadEnabled) {
          const fallback = firstEnabledTab(items);
          if (fallback) {
            visited.add(fallback);
            api.setValue(fallback);
          }
        }
      }
      if (focusFallback) {
        focusedValue = focusFallback;
        focusInside = true;
        triggerByValue.get(focusFallback)?.focus();
      }
    });

    ctx.onDestroy(() => {
      unsubscribe();
      observer?.disconnect();
      for (const cleanup of cleanups.values()) cleanup();
      cleanups.clear();
      machine.stop();
    });
  });

  const enriched = Object.assign(handle, {
    setValue(value: string): TabsHandle {
      const items = effectiveItems();
      const enabled = items
        .filter((item) => !item.disabled)
        .map((item) => item.value);
      const target = enabled.includes(value)
        ? value
        : resolveTabsValue(items, value);
      if (target) visited.add(target);
      if (options.value !== undefined) {
        enriched.update({ value: target } as Partial<TabsVanillaOptions>);
      } else if (serviceRef && target) {
        selectTab(serviceRef, target);
      } else if (serviceRef) {
        tabsConnect(serviceRef, normalizeProps).clearValue();
      }
      return enriched;
    },
    getValue(): string | null {
      return serviceRef ? tabsValue(serviceRef) : currentValue;
    },
    focus(): TabsHandle {
      if (serviceRef) tabsConnect(serviceRef, normalizeProps).focus();
      else handle.focus();
      return enriched;
    },
    reset(): TabsHandle {
      const items = effectiveItems();
      const target = resolveTabsValue(items, initial.defaultValue);
      if (target) visited.add(target);
      if (options.value !== undefined) {
        enriched.update({ value: target } as Partial<TabsVanillaOptions>);
      } else if (serviceRef && target) {
        selectTab(serviceRef, target);
      } else if (serviceRef) {
        tabsConnect(serviceRef, normalizeProps).clearValue();
      }
      return enriched;
    },
  }) as TabsHandle;

  return enriched;
}
