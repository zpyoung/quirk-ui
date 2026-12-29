import { mount } from "../runtime";
import type { Handle } from "../runtime";
import {
  activeIndexForKey,
  buildAreaLayout,
  chartTableRows,
  createIdGenerator,
  defaultActiveIndex,
  formatChartValue,
  indexAtFraction,
  metricDelta,
  nearestFiniteIndex,
  tableCellText,
  tooltipPlacement,
  type AreaChartLayout,
  type ChartPoint,
  type TableColumn,
  type TableRow,
} from "@zpyoung/quirk-core";

export type { TableColumn, TableRow };

const nextTableId = createIdGenerator("q-table-caption");
const nextChartId = createIdGenerator("q-area-chart");
const SVG_NS = "http://www.w3.org/2000/svg";

function make(
  doc: Document,
  tag: string,
  className?: string,
  part?: string,
): HTMLElement {
  const elm = doc.createElement(tag);
  if (className) elm.className = className;
  if (part) elm.setAttribute("data-q-part", part);
  return elm;
}

function makeSvg(
  doc: Document,
  tag: string,
  attrs: { [key: string]: string | number },
  className?: string,
): Element {
  const elm = doc.createElementNS(SVG_NS, tag);
  if (className) elm.setAttribute("class", className);
  for (const key of Object.keys(attrs))
    elm.setAttribute(key, String(attrs[key]));
  return elm;
}

function svgText(
  doc: Document,
  parent: Element,
  className: string,
  attrs: { [key: string]: string | number },
  text: string,
): void {
  const t = makeSvg(doc, "text", attrs, className);
  t.textContent = text;
  parent.appendChild(t);
}

/* ------------------------------- Metric ------------------------------ */

export interface MetricOptions {
  label: string;
  value: string | number | Node;
  change?: number;
  className?: string;
  id?: string;
}

export function createMetric(
  options: MetricOptions,
  element?: HTMLElement,
): Handle<MetricOptions> {
  return mount(
    element ?? document.createElement("div"),
    options,
    !element,
    (ctx) => {
      const render = () => {
        const o = ctx.options;
        const el = ctx.el;
        el.className = "q-metric" + (o.className ? " " + o.className : "");
        el.setAttribute("data-q-component", "Metric");
        el.setAttribute("data-q-part", "root");
        if (o.id) el.id = o.id;
        const label = make(
          el.ownerDocument,
          "span",
          "q-metric__label",
          "label",
        );
        label.textContent = o.label ?? "";
        const value = make(
          el.ownerDocument,
          "span",
          "q-metric__value",
          "value",
        );
        if (o.value instanceof Node) value.appendChild(o.value);
        else
          value.textContent =
            o.value === undefined || o.value === null ? "" : String(o.value);
        el.replaceChildren(label, value);
        const delta = o.change !== undefined ? metricDelta(o.change) : null;
        if (delta) {
          const wrap = make(
            el.ownerDocument,
            "span",
            "q-metric__delta q-metric__delta--" + delta.kind,
            "delta",
          );
          wrap.setAttribute("data-state", delta.kind);
          const b = make(el.ownerDocument, "b");
          b.textContent = delta.amount;
          const word = make(el.ownerDocument, "span", "q-metric__delta-word");
          word.textContent = delta.word;
          wrap.append(b, el.ownerDocument.createTextNode(" "), word);
          el.appendChild(wrap);
        }
      };
      ctx.onUpdate(render);
      render();
    },
  );
}

/* -------------------------------- Table ------------------------------ */

export interface TableOptions {
  caption: string;
  columns?: readonly TableColumn[];
  rows?: readonly TableRow[];
  children?: string | Node | readonly Node[];
  className?: string;
}

export function createTable(
  options: TableOptions,
  element?: HTMLElement,
): Handle<TableOptions> {
  return mount(
    element ?? document.createElement("div"),
    options,
    !element,
    (ctx) => {
      const el = ctx.el;
      const doc = el.ownerDocument;
      let wrap: HTMLElement;
      let table: HTMLElement;
      if (el.tagName === "TABLE") {
        table = el;
        wrap = make(doc, "div", "q-table-wrap");
        wrap.setAttribute("tabindex", "0");
        wrap.setAttribute("role", "region");
        wrap.setAttribute("data-q-component", "Table");
        wrap.setAttribute("data-q-part", "root");
        if (el.parentNode) el.parentNode.insertBefore(wrap, el);
        wrap.appendChild(el);
        ctx.onDestroy(() => {
          const parent = wrap.parentNode;
          if (parent) {
            parent.insertBefore(table, wrap);
            parent.removeChild(wrap);
          }
        });
      } else {
        wrap = el;
        const found = el.querySelector("table");
        table = found ?? make(doc, "table");
        if (!found) el.appendChild(table);
      }
      let caption = Array.from(table.childNodes).find(
        (n) => n.nodeType === 1 && (n as Element).tagName === "CAPTION",
      ) as HTMLElement | undefined;
      const savedNodes = Array.from(table.childNodes).filter(
        (n) => n !== caption,
      );
      if (!caption) caption = make(doc, "caption");
      caption.setAttribute("data-q-part", "caption");
      if (!caption.id) caption.id = nextTableId();
      const captionId = caption.id;

      const childNodes = (children: TableOptions["children"]): Node[] => {
        if (children === undefined || children === null) return [];
        if (typeof children === "string") return [doc.createTextNode(children)];
        if (children instanceof Node) return [children];
        return Array.from(children);
      };

      const render = () => {
        const o = ctx.options;
        wrap.className = "q-table-wrap";
        wrap.setAttribute("tabindex", "0");
        wrap.setAttribute("role", "region");
        wrap.setAttribute("aria-labelledby", captionId);
        wrap.setAttribute("data-q-component", "Table");
        wrap.setAttribute("data-q-part", "root");
        table.className = "q-table" + (o.className ? " " + o.className : "");
        table.setAttribute("data-q-part", "table");
        if (typeof o.caption === "string") caption.textContent = o.caption;
        let content: Node[];
        if (o.children !== undefined && o.children !== null) {
          content = childNodes(o.children);
        } else if (o.columns) {
          const thead = make(doc, "thead");
          const headRow = make(doc, "tr");
          for (const col of o.columns) {
            const th = make(doc, "th");
            th.setAttribute("scope", "col");
            if (col.numeric) th.setAttribute("data-numeric", "true");
            th.textContent = col.label;
            headRow.appendChild(th);
          }
          thead.appendChild(headRow);
          const tbody = make(doc, "tbody");
          for (const row of o.rows ?? []) {
            const tr = make(doc, "tr");
            for (const col of o.columns) {
              const td = make(doc, "td");
              if (col.numeric) td.setAttribute("data-numeric", "true");
              td.textContent = tableCellText(row, col.key);
              tr.appendChild(td);
            }
            tbody.appendChild(tr);
          }
          content = [thead, tbody];
        } else {
          content = savedNodes;
        }
        table.replaceChildren(caption, ...content);
      };
      ctx.onUpdate(render);
      render();
    },
  );
}

/* ------------------------------ AreaChart ---------------------------- */

export type AreaChartPoint = ChartPoint;

export interface AreaChartOptions {
  label: string;
  data: readonly AreaChartPoint[];
  formatValue?: (value: number) => string;
  className?: string;
  id?: string;
}

const CHART_HEIGHT = 190;

export function createAreaChart(
  options: AreaChartOptions,
  element?: HTMLElement,
): Handle<AreaChartOptions> {
  const host = element ?? document.createElement("figure");
  return mount(host, options, !element, (ctx) => {
    // Root is a figure: enhance a supplied figure in place, otherwise
    // create one inside the supplied host (marker only on the figure).
    const el =
      host.tagName === "FIGURE"
        ? host
        : host.ownerDocument.createElement("figure");
    if (el !== host) {
      host.appendChild(el);
      host.removeAttribute("data-q-component");
      host.removeAttribute("data-q-options");
      ctx.onDestroy(() => el.remove());
    }
    const doc = el.ownerDocument;
    const uid = nextChartId().replace(/[^a-zA-Z0-9_-]/g, "");
    const gradId = "q-area-grad-" + uid;
    const hintId = "q-area-hint-" + uid;
    let active = -1;
    let width = 600;
    let plotEl: HTMLElement | null = null;
    let observed: HTMLElement | null = null;
    let ro: ResizeObserver | null = null;
    let layCache: {
      data: readonly AreaChartPoint[];
      width: number;
      fmt: AreaChartOptions["formatValue"];
      lay: AreaChartLayout | null;
    } | null = null;

    const valuesOf = () => (ctx.options.data ?? []).map((p) => p.value);
    const shownIndex = (values: readonly number[]) =>
      active >= 0 && values.length > active && Number.isFinite(values[active])
        ? active
        : defaultActiveIndex(values);

    const build = () => {
      const o = ctx.options;
      const data = o.data ?? [];
      const fmt = o.formatValue ?? formatChartValue;
      const values = data.map((p) => p.value);
      const lay = buildAreaLayout(data, width, {
        height: CHART_HEIGHT,
        formatValue: o.formatValue,
      });
      layCache = { data, width, fmt: o.formatValue, lay };
      const shownIdx = lay ? shownIndex(values) : -1;
      el.className = "q-area-chart" + (o.className ? " " + o.className : "");
      el.setAttribute("data-q-component", "AreaChart");
      el.setAttribute("data-q-part", "root");
      if (o.id) el.id = o.id;
      plotEl = null;
      if (!lay || shownIdx === -1) {
        el.setAttribute("data-state", "empty");
        const empty = make(doc, "div", "q-area-chart__empty", "empty");
        empty.setAttribute("role", "img");
        empty.setAttribute("aria-label", (o.label ?? "") + ": no data");
        const p = make(doc, "p");
        p.textContent = "No data available";
        empty.appendChild(p);
        el.replaceChildren(empty);
        return;
      }
      el.setAttribute("data-state", "ready");
      const shown = data[shownIdx];
      const sp = lay.points[shownIdx];
      const plot = make(doc, "div", "q-area-chart__plot", "plot");
      plot.setAttribute("tabindex", "0");
      plot.setAttribute("role", "slider");
      plot.setAttribute("aria-label", o.label ?? "");
      plot.setAttribute("aria-describedby", hintId);
      plot.setAttribute("aria-orientation", "horizontal");
      plot.setAttribute("aria-valuemin", "0");
      plot.setAttribute("aria-valuemax", String(data.length - 1));
      plot.setAttribute("aria-valuenow", String(shownIdx));
      plot.setAttribute(
        "aria-valuetext",
        shown.label + ": " + fmt(shown.value),
      );
      plotEl = plot;

      const svg = makeSvg(
        doc,
        "svg",
        {
          width,
          height: CHART_HEIGHT,
          viewBox: "0 0 " + width + " " + CHART_HEIGHT,
          "aria-hidden": "true",
          focusable: "false",
          "data-q-part": "svg",
        },
        "q-area-chart__svg",
      );
      const defs = makeSvg(doc, "defs", {});
      const grad = makeSvg(doc, "linearGradient", {
        id: gradId,
        x1: "0",
        y1: "0",
        x2: "0",
        y2: "1",
      });
      grad.appendChild(
        makeSvg(doc, "stop", { offset: "0%" }, "q-area-chart__grad-top"),
      );
      grad.appendChild(
        makeSvg(doc, "stop", { offset: "55%" }, "q-area-chart__grad-mid"),
      );
      grad.appendChild(
        makeSvg(doc, "stop", { offset: "100%" }, "q-area-chart__grad-bottom"),
      );
      defs.appendChild(grad);
      svg.appendChild(defs);
      for (const t of lay.yTicks) {
        const g = makeSvg(doc, "g", {});
        g.appendChild(
          makeSvg(
            doc,
            "line",
            {
              x1: lay.margins.l,
              x2: lay.margins.l + lay.plotWidth,
              y1: t.y,
              y2: t.y,
            },
            "q-area-chart__grid-h",
          ),
        );
        svgText(
          doc,
          g,
          "q-area-chart__axis-label",
          {
            x: lay.margins.l - 8,
            y: t.y,
            "text-anchor": "end",
            "dominant-baseline": "middle",
          },
          t.label,
        );
        svg.appendChild(g);
      }
      for (const idx of lay.xTickIndices) {
        svg.appendChild(
          makeSvg(
            doc,
            "line",
            {
              x1: lay.points[idx].x,
              x2: lay.points[idx].x,
              y1: lay.margins.t,
              y2: lay.bottom,
            },
            "q-area-chart__grid-v",
          ),
        );
      }
      for (const d of lay.areaPaths)
        svg.appendChild(
          makeSvg(doc, "path", { d, fill: "url(#" + gradId + ")" }),
        );
      if (lay.linePath)
        svg.appendChild(
          makeSvg(doc, "path", { d: lay.linePath }, "q-area-chart__line"),
        );
      if (lay.showDots) {
        for (const p of lay.points) {
          if (p.finite)
            svg.appendChild(
              makeSvg(
                doc,
                "circle",
                { cx: p.x, cy: p.y, r: 3 },
                "q-area-chart__dot",
              ),
            );
        }
      }
      svg.appendChild(
        makeSvg(
          doc,
          "line",
          {
            x1: lay.margins.l,
            x2: lay.margins.l,
            y1: lay.margins.t,
            y2: lay.bottom,
          },
          "q-area-chart__axis",
        ),
      );
      svg.appendChild(
        makeSvg(
          doc,
          "line",
          {
            x1: lay.margins.l,
            x2: lay.margins.l + lay.plotWidth,
            y1: lay.bottom,
            y2: lay.bottom,
          },
          "q-area-chart__axis",
        ),
      );
      svg.appendChild(
        makeSvg(
          doc,
          "line",
          { x1: sp.x, x2: sp.x, y1: sp.y, y2: lay.bottom },
          "q-area-chart__guide",
        ),
      );
      svg.appendChild(
        makeSvg(
          doc,
          "circle",
          { cx: sp.x, cy: sp.y, r: 10 },
          "q-area-chart__halo",
        ),
      );
      svg.appendChild(
        makeSvg(
          doc,
          "circle",
          { cx: sp.x, cy: sp.y, r: 4.5 },
          "q-area-chart__dot",
        ),
      );
      lay.xTickIndices.forEach((idx, i, arr) => {
        const anchor =
          arr.length === 1
            ? "middle"
            : i === 0
              ? "start"
              : i === arr.length - 1
                ? "end"
                : "middle";
        svgText(
          doc,
          svg,
          "q-area-chart__axis-label",
          { x: lay.points[idx].x, y: CHART_HEIGHT - 7, "text-anchor": anchor },
          data[idx].label,
        );
      });
      plot.appendChild(svg);

      if (active >= 0 && shownIdx === active) {
        const tip = tooltipPlacement(sp, width);
        const below = tip.below ? " q-area-chart__tooltip--below" : "";
        const tooltip = make(
          doc,
          "div",
          "q-area-chart__tooltip" + below,
          "tooltip",
        );
        tooltip.setAttribute(
          "style",
          "left: " + tip.left + "px; top: " + sp.y + "px;",
        );
        tooltip.setAttribute("aria-hidden", "true");
        const tv = make(doc, "span", "q-area-chart__tooltip-value");
        tv.textContent = fmt(shown.value);
        const tl = make(doc, "span", "q-area-chart__tooltip-label");
        tl.textContent = shown.label;
        tooltip.append(tv, tl);
        plot.appendChild(tooltip);
      }

      const hint = make(doc, "p", "q-area-chart__sr", "hint");
      hint.id = hintId;
      hint.textContent = "Use the left and right arrow keys to inspect values.";
      const sr = make(doc, "table", "q-area-chart__sr", "table");
      const cap = make(doc, "caption");
      cap.textContent = (o.label ?? "") + " data";
      sr.appendChild(cap);
      const thead = make(doc, "thead");
      const htr = make(doc, "tr");
      const th1 = make(doc, "th");
      th1.setAttribute("scope", "col");
      th1.textContent = "Label";
      const th2 = make(doc, "th");
      th2.setAttribute("scope", "col");
      th2.setAttribute("data-numeric", "true");
      th2.textContent = "Value";
      htr.append(th1, th2);
      thead.appendChild(htr);
      sr.appendChild(thead);
      const tbody = make(doc, "tbody");
      for (const row of chartTableRows(data, fmt)) {
        const tr = make(doc, "tr");
        const th = make(doc, "th");
        th.setAttribute("scope", "row");
        th.textContent = row.label;
        const td = make(doc, "td");
        td.setAttribute("data-numeric", "true");
        td.textContent = row.text;
        tr.append(th, td);
        tbody.appendChild(tr);
      }
      sr.appendChild(tbody);
      el.replaceChildren(plot, hint, sr);
    };

    const render = () => {
      // Rebuilding replaces the plot node; keep keyboard focus on the
      // new plot so arrow-key inspection can continue across renders.
      const hadFocus = plotEl !== null && doc.activeElement === plotEl;
      build();
      if (plotEl) {
        const w = plotEl.getBoundingClientRect().width;
        if (w > 0 && w !== width) {
          width = w;
          build();
        }
      }
      if (ro && plotEl !== observed) {
        if (observed) ro.unobserve(observed);
        if (plotEl) ro.observe(plotEl);
        observed = plotEl;
      }
      if (hadFocus && plotEl) plotEl.focus({ preventScroll: true });
    };

    const inPlot = (target: EventTarget | null) =>
      plotEl !== null && target instanceof Node && plotEl.contains(target);

    const onPointer = (
      event: { target: EventTarget | null; clientX: number },
      refocus: boolean,
    ) => {
      const o = ctx.options;
      const data = o.data ?? [];
      if (!inPlot(event.target) || !plotEl || data.length === 0) return;
      const lay =
        layCache &&
        layCache.data === data &&
        layCache.width === width &&
        layCache.fmt === o.formatValue
          ? layCache.lay
          : buildAreaLayout(data, width, {
              height: CHART_HEIGHT,
              formatValue: o.formatValue,
            });
      if (!lay) return;
      const rect = plotEl.getBoundingClientRect();
      if (rect.width === 0) return;
      const fx = Math.min(
        1,
        Math.max(
          0,
          (event.clientX - rect.left - lay.margins.l) / lay.plotWidth,
        ),
      );
      const found = nearestFiniteIndex(
        valuesOf(),
        indexAtFraction(fx, data.length),
      );
      if (found >= 0 && found !== active) {
        active = found;
        render();
      }
      // Rebuilding on pointerdown replaces the node the browser is about
      // to focus; move focus to the new plot so keyboard input follows.
      if (refocus && plotEl) plotEl.focus({ preventScroll: true });
    };

    ctx.listen(el, "pointermove", (event: PointerEvent) =>
      onPointer(event, false),
    );
    ctx.listen(el, "pointerdown", (event: PointerEvent) =>
      onPointer(event, true),
    );
    ctx.listen(el, "pointerout", (event: PointerEvent) => {
      const rel = event.relatedTarget;
      if (
        inPlot(event.target) &&
        !(rel instanceof Node && plotEl && plotEl.contains(rel)) &&
        active !== -1
      ) {
        active = -1;
        render();
      }
    });
    ctx.listen(el, "focusout", (event: FocusEvent) => {
      if (inPlot(event.target) && active !== -1) {
        active = -1;
        render();
      }
    });
    ctx.listen(el, "keydown", (event: KeyboardEvent) => {
      if (!inPlot(event.target)) return;
      const values = valuesOf();
      const next = activeIndexForKey(values, shownIndex(values), event.key);
      if (next === null) return;
      event.preventDefault();
      if (next !== active) {
        active = next;
        render();
      }
    });

    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver((entries) => {
        const w = entries[0].contentRect.width;
        if (w > 0 && w !== width) {
          width = w;
          render();
        }
      });
    }
    ctx.onDestroy(() => {
      if (ro) ro.disconnect();
    });
    ctx.onUpdate(() => render());
    render();
  });
}
