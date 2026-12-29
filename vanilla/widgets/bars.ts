import { mount } from "../runtime";
import {
  barActiveDetail,
  createIdGenerator,
  nextBarIndex,
  normalizeBars,
  resolveBarTitle,
  type BarActiveDetail,
  type BarDatum,
  type BarSort,
  type NormalizedBarDatum,
} from "@zpyoung/quirk-core";

export type {
  BarActiveDetail,
  BarDatum,
  BarItem,
  BarSort,
} from "@zpyoung/quirk-core";
export type BarListItem = BarDatum;
export type BarSegmentItem = BarDatum;

export interface BarSharedOptions {
  label?: string;
  data?: readonly BarDatum[];
  unit?: string;
  sort?: BarSort;
  showValue?: boolean;
  showShare?: boolean;
  formatValue?: (value: number, datum: BarDatum) => string;
  activeKey?: string | null;
  defaultActiveKey?: string | null;
  emptyText?: string;
  onActiveChange?: (detail: BarActiveDetail) => void;
  className?: string;
  id?: string;
}

export type BarListOptions = BarSharedOptions;

export interface BarSegmentOptions extends BarSharedOptions {
  showLegend?: boolean;
}

const nextListTitleId = createIdGenerator("q-bar-list-title");
const nextSegmentTitleId = createIdGenerator("q-bar-segment-title");

function make(doc: Document, tag: string, className: string, part: string) {
  const node = doc.createElement(tag);
  node.className = className;
  if (part) node.setAttribute("data-q-part", part);
  return node;
}

/** Whitespace between parts so their text reads as separate words. */
function separator(doc: Document) {
  return doc.createTextNode(" ");
}

function valueSpan(doc: Document, item: NormalizedBarDatum, base: string) {
  const span = make(doc, "span", base + "__value", "value");
  if (item.valid) span.setAttribute("data-value", String(item.rawValue));
  span.textContent = item.valueText;
  return span;
}

function shareSpan(doc: Document, item: NormalizedBarDatum, base: string) {
  const span = make(doc, "span", base + "__share", "share");
  if (item.valid) span.setAttribute("data-share", String(item.share));
  span.textContent = item.shareText;
  return span;
}

function paintActive(
  root: HTMLElement,
  activeItem: NormalizedBarDatum | null | undefined,
) {
  if (activeItem) root.setAttribute("data-active-key", activeItem.key);
  else root.removeAttribute("data-active-key");
  const keyed = Array.from(root.querySelectorAll("[data-key]"));
  for (const node of keyed) {
    const el = node as HTMLElement;
    const part = el.getAttribute("data-q-part");
    const interactive = part === "row" || part === "segment";
    const on =
      activeItem !== null &&
      activeItem !== undefined &&
      el.getAttribute("data-key") === activeItem.key;
    if (on) el.setAttribute("data-active", "true");
    else el.removeAttribute("data-active");
    if (interactive) {
      if (on) el.setAttribute("aria-current", "true");
      else el.removeAttribute("aria-current");
    }
  }
}

function closestKeyed(event: Event, root: HTMLElement) {
  const target = event.target as HTMLElement | null;
  const found = target && target.closest ? target.closest("[data-key]") : null;
  if (!found || !root.contains(found)) return null;
  const part = found.getAttribute("data-q-part");
  if (part !== "row" && part !== "segment" && part !== "legend-item")
    return null;
  return found as HTMLElement;
}

export function createBarList(options: BarListOptions, element?: HTMLElement) {
  const titleId = nextListTitleId();
  return mount(
    element ?? document.createElement("div"),
    options,
    !element,
    (ctx) => {
      const el = ctx.el;
      const doc = el.ownerDocument;
      let controlled = options.activeKey !== undefined;
      let activeKey: string | null = controlled
        ? (options.activeKey ?? null)
        : (options.defaultActiveKey ?? null);
      let currentItems: NormalizedBarDatum[] = [];
      const activate = (item: NormalizedBarDatum, notify = true) => {
        if (activeKey === item.key) return;
        activeKey = item.key;
        paintActive(el, item);
        if (!notify) return;
        const detail = barActiveDetail(item);
        ctx.emit("activeChange", detail);
        if (typeof ctx.options.onActiveChange === "function")
          ctx.options.onActiveChange(detail);
      };
      const findItem = (key: string) =>
        currentItems.find((item) => item.key === key);
      const render = () => {
        const o = ctx.options;
        const activeEl = doc.activeElement as HTMLElement | null;
        const focusedPart =
          activeEl && el.contains(activeEl)
            ? activeEl.getAttribute("data-q-part")
            : null;
        const focusedKey =
          activeEl && el.contains(activeEl)
            ? activeEl.getAttribute("data-key")
            : null;
        const normalized = normalizeBars(o.data, {
          unit: o.unit,
          sort: o.sort ?? "descending",
          formatValue: o.formatValue,
          widthMode: "bar",
        });
        currentItems = normalized.items;
        el.className = "q-bar-list" + (o.className ? " " + o.className : "");
        el.setAttribute("data-q-component", "BarList");
        el.setAttribute("data-q-part", "root");
        el.setAttribute("data-state", normalized.state);
        el.setAttribute("aria-labelledby", titleId);
        el.setAttribute("role", "region");
        if (o.id) el.id = o.id;
        const title = make(doc, "div", "q-bar-list__title", "title");
        title.id = titleId;
        title.textContent = resolveBarTitle(o.label, "Bar list");
        const list = make(doc, "ul", "q-bar-list__list", "list");
        for (const item of normalized.items) {
          const li = make(doc, "li", "q-bar-list__item", "");
          const btn = make(doc, "button", "q-bar-list__row", "row");
          btn.setAttribute("type", "button");
          btn.setAttribute("data-key", item.key);
          btn.setAttribute("data-state", item.valid ? "valid" : "invalid");
          btn.setAttribute("aria-label", item.accessibleText);
          btn.setAttribute("title", item.label);
          const rank = make(doc, "span", "q-bar-list__rank", "rank");
          rank.setAttribute("aria-hidden", "true");
          rank.textContent = item.rank === null ? "—" : String(item.rank);
          const lab = make(doc, "span", "q-bar-list__label", "label");
          lab.textContent = item.label;
          const track = make(doc, "span", "q-bar-list__track", "track");
          track.setAttribute("aria-hidden", "true");
          const fill = make(doc, "span", "q-bar-list__fill", "fill");
          fill.style.width = item.width;
          track.appendChild(fill);
          btn.appendChild(rank);
          btn.appendChild(separator(doc));
          btn.appendChild(lab);
          btn.appendChild(separator(doc));
          btn.appendChild(track);
          btn.appendChild(separator(doc));
          if (o.showValue !== false)
            btn.appendChild(valueSpan(doc, item, "q-bar-list"));
          btn.appendChild(separator(doc));
          if (o.showShare !== false)
            btn.appendChild(shareSpan(doc, item, "q-bar-list"));
          li.appendChild(btn);
          list.appendChild(li);
        }
        const empty = make(doc, "p", "q-bar-list__empty", "empty");
        if (normalized.items.length > 0) empty.setAttribute("hidden", "");
        empty.textContent =
          normalized.items.length === 0 ? (o.emptyText ?? "No data") : "";
        el.replaceChildren(title, list, empty);
        const activeItem = activeKey ? findItem(activeKey) : undefined;
        paintActive(el, activeItem ?? null);
        if (focusedPart === "row" && focusedKey) {
          const again = el.querySelector(
            'button[data-q-part="row"][data-key="' + focusedKey + '"]',
          ) as HTMLElement | null;
          if (again && doc.activeElement !== again)
            again.focus({ preventScroll: true });
        }
      };
      ctx.listen(el, "focusin", (event: Event) => {
        const keyed = closestKeyed(event, el);
        if (!keyed) return;
        const item = findItem(keyed.getAttribute("data-key") ?? "");
        if (item) activate(item, false);
      });
      ctx.listen(el, "pointerover", (event: Event) => {
        const keyed = closestKeyed(event, el);
        if (!keyed) return;
        const item = findItem(keyed.getAttribute("data-key") ?? "");
        if (item) activate(item);
      });
      ctx.listen(el, "click", (event: Event) => {
        const keyed = closestKeyed(event, el);
        if (!keyed) return;
        const item = findItem(keyed.getAttribute("data-key") ?? "");
        if (item) activate(item);
      });
      ctx.listen(el, "keydown", (event: KeyboardEvent) => {
        const target = event.target as HTMLElement | null;
        const btn =
          target && target.closest
            ? target.closest('button[data-q-part="row"]')
            : null;
        if (!btn || !el.contains(btn)) return;
        const buttons = Array.from(
          el.querySelectorAll('button[data-q-part="row"]'),
        ) as HTMLElement[];
        const current = buttons.indexOf(btn as HTMLElement);
        const rtl = doc.defaultView
          ? doc.defaultView.getComputedStyle(el).direction === "rtl"
          : false;
        const next = nextBarIndex(current, buttons.length, event.key, rtl);
        if (next === null) return;
        event.preventDefault();
        const nextBtn = buttons[next] as HTMLElement;
        const nextItem = nextBtn
          ? findItem(nextBtn.getAttribute("data-key") ?? "")
          : undefined;
        if (nextItem) activate(nextItem);
        const elNext = buttons[next];
        if (elNext) elNext.focus();
      });
      ctx.onUpdate((patch) => {
        if (patch && "activeKey" in patch) {
          controlled = patch.activeKey !== undefined;
          activeKey = patch.activeKey ?? null;
        }
        void controlled;
        render();
      });
      render();
    },
  );
}

export function createBarSegment(
  options: BarSegmentOptions,
  element?: HTMLElement,
) {
  const titleId = nextSegmentTitleId();
  return mount(
    element ?? document.createElement("div"),
    options,
    !element,
    (ctx) => {
      const el = ctx.el;
      const doc = el.ownerDocument;
      let activeKey: string | null =
        options.activeKey !== undefined
          ? (options.activeKey ?? null)
          : (options.defaultActiveKey ?? null);
      let currentItems: NormalizedBarDatum[] = [];
      const activate = (item: NormalizedBarDatum, notify = true) => {
        if (activeKey === item.key) return;
        activeKey = item.key;
        paintActive(el, item);
        if (!notify) return;
        const detail = barActiveDetail(item);
        ctx.emit("activeChange", detail);
        if (typeof ctx.options.onActiveChange === "function")
          ctx.options.onActiveChange(detail);
      };
      const findItem = (key: string) =>
        currentItems.find((item) => item.key === key);
      const render = () => {
        const o = ctx.options;
        const activeEl = doc.activeElement as HTMLElement | null;
        const focusedPart =
          activeEl && el.contains(activeEl)
            ? activeEl.getAttribute("data-q-part")
            : null;
        const focusedKey =
          activeEl && el.contains(activeEl)
            ? activeEl.getAttribute("data-key")
            : null;
        const normalized = normalizeBars(o.data, {
          unit: o.unit,
          sort: o.sort ?? "input",
          formatValue: o.formatValue,
          widthMode: "segment",
        });
        currentItems = normalized.items;
        el.className = "q-bar-segment" + (o.className ? " " + o.className : "");
        el.setAttribute("data-q-component", "BarSegment");
        el.setAttribute("data-q-part", "root");
        el.setAttribute("data-state", normalized.state);
        el.setAttribute("aria-labelledby", titleId);
        el.setAttribute("role", "region");
        if (o.id) el.id = o.id;
        const title = make(doc, "div", "q-bar-segment__title", "title");
        title.id = titleId;
        title.textContent = resolveBarTitle(o.label, "Bar segment");
        const track = make(doc, "div", "q-bar-segment__track", "track");
        for (const item of normalized.items) {
          const btn = make(
            doc,
            "button",
            "q-bar-segment__segment q-bar-segment__segment--" + item.colorIndex,
            "segment",
          );
          btn.setAttribute("type", "button");
          btn.setAttribute("data-key", item.key);
          btn.setAttribute("data-state", item.valid ? "valid" : "invalid");
          btn.setAttribute("aria-label", item.accessibleText);
          btn.setAttribute("title", item.label);
          btn.style.width = item.width;
          track.appendChild(btn);
        }
        const parts: Node[] = [title, track];
        if (o.showLegend !== false) {
          const legend = make(doc, "ul", "q-bar-segment__legend", "legend");
          for (const item of normalized.items) {
            const li = make(
              doc,
              "li",
              "q-bar-segment__legend-item",
              "legend-item",
            );
            li.setAttribute("data-key", item.key);
            li.setAttribute("data-state", item.valid ? "valid" : "invalid");
            const swatch = make(
              doc,
              "span",
              "q-bar-segment__swatch q-bar-segment__swatch--" + item.colorIndex,
              "swatch",
            );
            swatch.setAttribute("aria-hidden", "true");
            const lab = make(doc, "span", "q-bar-segment__label", "label");
            lab.textContent = item.label;
            li.appendChild(swatch);
            li.appendChild(separator(doc));
            li.appendChild(lab);
            li.appendChild(separator(doc));
            if (o.showValue !== false)
              li.appendChild(valueSpan(doc, item, "q-bar-segment"));
            li.appendChild(separator(doc));
            if (o.showShare !== false)
              li.appendChild(shareSpan(doc, item, "q-bar-segment"));
            legend.appendChild(li);
          }
          parts.push(legend);
        }
        const empty = make(doc, "p", "q-bar-segment__empty", "empty");
        if (normalized.items.length > 0) empty.setAttribute("hidden", "");
        empty.textContent =
          normalized.items.length === 0 ? (o.emptyText ?? "No data") : "";
        parts.push(empty);
        el.replaceChildren(...parts);
        const activeItem = activeKey ? findItem(activeKey) : undefined;
        paintActive(el, activeItem ?? null);
        if (focusedPart === "segment" && focusedKey) {
          const again = el.querySelector(
            'button[data-q-part="segment"][data-key="' + focusedKey + '"]',
          ) as HTMLElement | null;
          if (again && doc.activeElement !== again)
            again.focus({ preventScroll: true });
        }
      };
      ctx.listen(el, "focusin", (event: Event) => {
        const keyed = closestKeyed(event, el);
        if (!keyed) return;
        const item = findItem(keyed.getAttribute("data-key") ?? "");
        if (item) activate(item, false);
      });
      ctx.listen(el, "pointerover", (event: Event) => {
        const keyed = closestKeyed(event, el);
        if (!keyed) return;
        const item = findItem(keyed.getAttribute("data-key") ?? "");
        if (item) activate(item);
      });
      ctx.listen(el, "click", (event: Event) => {
        const keyed = closestKeyed(event, el);
        if (!keyed) return;
        const item = findItem(keyed.getAttribute("data-key") ?? "");
        if (item) activate(item);
      });
      ctx.listen(el, "keydown", (event: KeyboardEvent) => {
        const target = event.target as HTMLElement | null;
        const btn =
          target && target.closest
            ? target.closest('button[data-q-part="segment"]')
            : null;
        if (!btn || !el.contains(btn)) return;
        const buttons = Array.from(
          el.querySelectorAll('button[data-q-part="segment"]'),
        ) as HTMLElement[];
        const current = buttons.indexOf(btn as HTMLElement);
        const rtl = doc.defaultView
          ? doc.defaultView.getComputedStyle(el).direction === "rtl"
          : false;
        const next = nextBarIndex(current, buttons.length, event.key, rtl);
        if (next === null) return;
        event.preventDefault();
        const nextBtn = buttons[next] as HTMLElement;
        const nextItem = nextBtn
          ? findItem(nextBtn.getAttribute("data-key") ?? "")
          : undefined;
        if (nextItem) activate(nextItem);
        const elNext = buttons[next];
        if (elNext) elNext.focus();
      });
      ctx.onUpdate((patch) => {
        if (patch && "activeKey" in patch) activeKey = patch.activeKey ?? null;
        render();
      });
      render();
    },
  );
}
