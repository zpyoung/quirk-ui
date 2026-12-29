import { VanillaMachine, normalizeProps, spreadProps } from "@zag-js/vanilla";
import {
  normalizeSplitterPanels,
  normalizeSplitterSizes,
  roundSplitterSizes,
  splitterConnect,
  splitterHandleLabel,
  splitterMachine,
  splitterTriggerId,
  toSplitterProps,
} from "@zpyoung/quirk-core";
import type {
  SplitterApi,
  SplitterOptions,
  SplitterPanel,
  SplitterService,
} from "@zpyoung/quirk-core";
import { content, mount, uniqueId } from "../runtime";
import type { Handle } from "../runtime";

/** A pane for vanilla use: `content` may be a string or a DOM Node. */
export interface SplitterVanillaPanel extends Omit<SplitterPanel, "content"> {
  content?: string | Node;
}

export interface SplitterVanillaOptions extends Omit<
  SplitterOptions,
  "panels"
> {
  panels?: readonly SplitterVanillaPanel[];
  className?: string;
  style?: string | Record<string, string>;
  title?: string;
}

export interface SplitterHandle extends Handle<
  SplitterVanillaOptions,
  HTMLElement
> {
  getSizes(): number[];
  setSizes(
    sizes: readonly (number | string | null | undefined)[],
  ): SplitterHandle;
  resetSizes(): SplitterHandle;
  collapsePanel(id: string): SplitterHandle;
  expandPanel(id: string): SplitterHandle;
  resizePanel(id: string, size: number): SplitterHandle;
}

function styleRecord(
  style: string | Record<string, string> | undefined,
): Record<string, string> {
  if (!style) return {};
  if (typeof style !== "string") return { ...style };
  const out: Record<string, string> = {};
  for (const declaration of style.split(";")) {
    const separator = declaration.indexOf(":");
    if (separator > 0) {
      out[declaration.slice(0, separator).trim()] = declaration
        .slice(separator + 1)
        .trim();
    }
  }
  return out;
}

export function createSplitter(
  options: SplitterVanillaOptions,
  element?: HTMLElement,
): SplitterHandle {
  const doc = element ? element.ownerDocument : document;
  let rootEl: HTMLElement;
  let host: HTMLElement;
  let owned: boolean;
  if (element && element.dataset.qComponent === "Splitter") {
    rootEl = element;
    host = element;
    owned = false;
  } else if (element) {
    rootEl = doc.createElement("div");
    host = element;
    owned = false;
  } else {
    rootEl = doc.createElement("div");
    host = rootEl;
    owned = true;
  }
  if (options.id) rootEl.id = options.id;
  const machineId = options.id ?? uniqueId(rootEl, "q-splitter");
  const baseClass = rootEl.className;

  let apiRef: SplitterApi | undefined;
  let alive = true;
  const panelEls = new Map<string, HTMLElement>();
  const triggerEls = new Map<string, HTMLElement>();
  const indicatorEls = new Map<string, HTMLElement>();
  const cleanups = new Map<HTMLElement, () => void>();
  const lastContent = new Map<string, unknown>();
  let structureKey = "";
  const styleCache = new WeakMap();

  const spread = (el: HTMLElement, props: Record<string, unknown>) => {
    // Reuse the previous style object when unchanged so spreadProps treats
    // it as a no-op. A fresh object each render would make it re-apply
    // Zag's root width/height on every resize-triggered render, clobbering
    // a host-set inline width (React diffing preserves it instead).
    const style = props.style;
    if (style && typeof style === "object") {
      const key = JSON.stringify(style);
      const hit = styleCache.get(el);
      if (hit && hit.key === key) props = { ...props, style: hit.style };
      else styleCache.set(el, { key: key, style: style });
    }
    cleanups.set(el, spreadProps(el, props, machineId));
  };

  const dropStale = (
    map: Map<string, HTMLElement>,
    alive: ReadonlySet<string>,
  ) => {
    for (const [key, el] of Array.from(map)) {
      if (!alive.has(key)) {
        cleanups.get(el)?.();
        cleanups.delete(el);
        map.delete(key);
      }
    }
  };

  const ensureStructure = (panels: readonly SplitterPanel[]) => {
    const key = panels.map((panel) => panel.id).join(":");
    if (key === structureKey) return;
    structureKey = key;
    rootEl.textContent = "";
    lastContent.clear();

    const alivePanels = new Set(panels.map((panel) => panel.id as string));
    const aliveTriggers = new Set<string>();
    panels.forEach((panel, index) => {
      const next = panels[index + 1];
      if (next) {
        aliveTriggers.add(
          splitterTriggerId(panel.id as string, next.id as string),
        );
      }
    });
    dropStale(panelEls, alivePanels);
    dropStale(triggerEls, aliveTriggers);
    dropStale(indicatorEls, aliveTriggers);
    for (const id of Array.from(lastContent.keys())) {
      if (!alivePanels.has(id)) lastContent.delete(id);
    }

    panels.forEach((panel, index) => {
      const panelId = panel.id as string;
      let panelEl = panelEls.get(panelId);
      if (!panelEl) {
        panelEl = doc.createElement("div");
        panelEls.set(panelId, panelEl);
      }
      rootEl.appendChild(panelEl);

      const next = panels[index + 1];
      if (!next) return;
      const triggerId = splitterTriggerId(panelId, next.id as string);
      let triggerEl = triggerEls.get(triggerId);
      let indicatorEl = indicatorEls.get(triggerId);
      if (!triggerEl) {
        triggerEl = doc.createElement("div");
        triggerEls.set(triggerId, triggerEl);
      }
      if (!indicatorEl) {
        indicatorEl = doc.createElement("span");
        indicatorEls.set(triggerId, indicatorEl);
        triggerEl.appendChild(indicatorEl);
      }
      rootEl.appendChild(triggerEl);
    });
  };

  const handle = mount(host, options, owned, (ctx) => {
    if (rootEl !== host && rootEl.parentNode !== host) host.appendChild(rootEl);

    const machineProps = () =>
      toSplitterProps(
        {
          ...ctx.options,
          onResize: (sizes: number[]) => {
            if (!alive) return;
            ctx.options.onResize?.(sizes);
            ctx.emit("resize", sizes);
          },
          onResizeStart: (sizes: number[]) => {
            if (!alive) return;
            ctx.options.onResizeStart?.(sizes);
            ctx.emit("resizeStart", sizes);
          },
          onResizeEnd: (sizes: number[]) => {
            if (!alive) return;
            ctx.options.onResizeEnd?.(sizes);
            ctx.emit("resizeEnd", sizes);
          },
          onCollapse: (details) => {
            if (!alive) return;
            ctx.options.onCollapse?.(details);
            ctx.emit("collapse", details);
          },
          onExpand: (details) => {
            if (!alive) return;
            ctx.options.onExpand?.(details);
            ctx.emit("expand", details);
          },
        },
        machineId,
        () => (apiRef ? roundSplitterSizes(apiRef.getSizes()) : []),
      );

    const machine = new VanillaMachine(splitterMachine, machineProps);
    const render = (service: SplitterService) => {
      const api = splitterConnect(service, normalizeProps);
      apiRef = api;
      const o = ctx.options;
      const panels = normalizeSplitterPanels(o.panels);
      ensureStructure(panels);

      for (const panel of panels) {
        const panelId = panel.id as string;
        const panelEl = panelEls.get(panelId);
        if (panelEl && !lastContent.has(panelId)) {
          content(panelEl, panel.content as string | Node | undefined);
          lastContent.set(panelId, panel.content);
        } else if (panelEl && lastContent.get(panelId) !== panel.content) {
          content(panelEl, panel.content as string | Node | undefined);
          lastContent.set(panelId, panel.content);
        }
      }

      const rootProps = api.getRootProps() as Record<string, unknown>;
      const zagStyle = (rootProps.style ?? {}) as Record<string, string>;
      spread(rootEl, {
        ...rootProps,
        class: [baseClass, "q-splitter", o.className].filter(Boolean).join(" "),
        style: { ...zagStyle, ...styleRecord(o.style) },
        "data-q-component": "Splitter",
        "data-q-part": "root",
        "data-state": api.dragging
          ? "dragging"
          : o.disabled
            ? "disabled"
            : "idle",
        ...(o.title ? { title: o.title } : {}),
      });

      panels.forEach((panel, index) => {
        const panelId = panel.id as string;
        const panelEl = panelEls.get(panelId);
        if (!panelEl) return;
        const collapsed = panel.collapsible
          ? api.isPanelCollapsed(panelId)
          : false;
        spread(panelEl, {
          ...(api.getPanelProps({ id: panelId }) as Record<string, unknown>),
          class: "q-splitter__panel",
          "data-q-part": "panel",
          "data-state": panel.collapsible
            ? collapsed
              ? "collapsed"
              : "expanded"
            : undefined,
        });

        const next = panels[index + 1];
        if (!next) return;
        const triggerId = splitterTriggerId(panelId, next.id as string);
        const triggerEl = triggerEls.get(triggerId);
        const indicatorEl = indicatorEls.get(triggerId);
        if (!triggerEl || !indicatorEl) return;
        const triggerState = api.getResizeTriggerState({
          id: triggerId,
          disabled: o.disabled,
        });
        spread(triggerEl, {
          ...(api.getResizeTriggerProps({
            id: triggerId,
            disabled: o.disabled,
          }) as Record<string, unknown>),
          class: "q-splitter__handle",
          "data-q-part": "resizeTrigger",
          "aria-label": splitterHandleLabel(panel, next),
          "aria-disabled": o.disabled || undefined,
          "data-state": o.disabled
            ? "disabled"
            : triggerState.dragging
              ? "dragging"
              : triggerState.focused
                ? "focused"
                : "idle",
        });
        spread(indicatorEl, {
          ...(api.getResizeTriggerIndicator({
            id: triggerId,
            disabled: o.disabled,
          }) as Record<string, unknown>),
          class: "q-splitter__indicator",
          "data-q-part": "resizeTriggerIndicator",
          "aria-hidden": true,
        });
      });
    };

    const unsubscribe = machine.subscribe(render);
    let resizeObserver: ResizeObserver | undefined;
    // Render before start so the root carries the Zag root id when the
    // machine entry syncSize looks it up; starting first leaves the size
    // context empty and every drag/keyboard interaction inert.
    render(machine.service);
    machine.start();

    const sizeContext = machine.service.context as unknown as {
      get: (key: string) => unknown;
    };
    const initialSize = sizeContext.get("size") as number[] | undefined;
    if (
      (!initialSize || initialSize.length === 0) &&
      typeof ResizeObserver !== "undefined"
    ) {
      // A detached create() root has no laid-out size yet and Zag could
      // not register its root observer (its effect already ran); forward
      // every later resize for the lifetime of the widget instead of
      // standing down once the size populates, or container resizes
      // after attachment would never reach the machine.
      resizeObserver = new ResizeObserver(() => {
        if (!alive) return;
        machine.service.send({ type: "ROOT.RESIZE" });
      });
      resizeObserver.observe(rootEl);
    }

    ctx.onUpdate(() => {
      machine.updateProps(machineProps());
      render(machine.service);
    });
    ctx.onDestroy(() => {
      alive = false;
      resizeObserver?.disconnect();
      unsubscribe();
      machine.stop();
      for (const cleanup of cleanups.values()) cleanup();
      cleanups.clear();
    });
  });

  const enriched = Object.assign(handle, {
    focus(): SplitterHandle {
      const target = rootEl.querySelector<HTMLElement>(
        '[data-q-part="resizeTrigger"]',
      );
      if (target) target.focus();
      else handle.focus();
      return enriched;
    },
    getSizes(): number[] {
      if (apiRef) return roundSplitterSizes(apiRef.getSizes());
      return roundSplitterSizes(
        normalizeSplitterSizes(
          options.size ?? options.defaultSize,
          options.panels,
        ),
      );
    },
    setSizes(
      sizes: readonly (number | string | null | undefined)[],
    ): SplitterHandle {
      if (apiRef) {
        apiRef.setSizes(normalizeSplitterSizes(sizes, options.panels));
      }
      return enriched;
    },
    resetSizes(): SplitterHandle {
      apiRef?.resetSizes();
      return enriched;
    },
    collapsePanel(panelId: string): SplitterHandle {
      apiRef?.collapsePanel(panelId);
      return enriched;
    },
    expandPanel(panelId: string): SplitterHandle {
      apiRef?.expandPanel(panelId);
      return enriched;
    },
    resizePanel(panelId: string, size: number): SplitterHandle {
      apiRef?.resizePanel(panelId, size);
      return enriched;
    },
  }) as SplitterHandle;

  return enriched;
}
