import { mount } from "../runtime";
import type { Handle } from "../runtime";
import {
  buildScatterLayout,
  createIdGenerator,
  formatChartValue,
  nearestScatterIndex,
  scatterActiveDetail,
  scatterDisplayLabel,
  scatterGroup,
  scatterIndexForKey,
  scatterPointFinite,
  scatterPointText,
  scatterTableRows,
  tooltipPlacement,
  type ScatterActiveDetail,
  type ScatterLayout,
  type ScatterLayoutPoint,
  type ScatterPoint,
} from "@zpyoung/quirk-core";

export type ScatterChartPoint = ScatterPoint;
export type { ScatterActiveDetail, ScatterPoint };

export interface ScatterChartOptions {
  label: string;
  data: readonly ScatterPoint[];
  xLabel?: string;
  yLabel?: string;
  formatValue?: (value: number) => string;
  onActiveChange?: (detail: ScatterActiveDetail | null) => void;
  className?: string;
  id?: string;
}

const nextScatterId = createIdGenerator("q-scatter-chart");
const SVG_NS = "http://www.w3.org/2000/svg";
const CHART_HEIGHT = 220;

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

function markerPath(point: ScatterLayoutPoint): string {
  if (point.shape === "triangle")
    return (
      "M " +
      point.x +
      " " +
      (point.y - 5) +
      " L " +
      (point.x + 5) +
      " " +
      (point.y + 4) +
      " L " +
      (point.x - 5) +
      " " +
      (point.y + 4) +
      " Z"
    );
  return (
    "M " +
    point.x +
    " " +
    (point.y - 6) +
    " L " +
    (point.x + 5) +
    " " +
    point.y +
    " L " +
    point.x +
    " " +
    (point.y + 6) +
    " L " +
    (point.x - 5) +
    " " +
    point.y +
    " Z"
  );
}

function makeMarker(
  doc: Document,
  point: ScatterLayoutPoint,
  activeMarker: boolean,
): Element {
  const className = activeMarker
    ? "q-scatter-chart__marker q-scatter-chart__marker--active"
    : "q-scatter-chart__marker";
  const attrs: { [key: string]: string | number } = {
    "data-point-id": point.id,
    "data-shape": point.shape,
  };
  if (!activeMarker) attrs["data-q-part"] = "marker";
  if (point.group !== undefined) attrs["data-group"] = point.group;
  if (activeMarker) attrs["data-state"] = "active";
  if (point.shape === "circle")
    return makeSvg(
      doc,
      "circle",
      { ...attrs, cx: point.x, cy: point.y, r: 4 },
      className,
    );
  if (point.shape === "square")
    return makeSvg(
      doc,
      "rect",
      {
        ...attrs,
        x: point.x - 4,
        y: point.y - 4,
        width: 8,
        height: 8,
      },
      className,
    );
  return makeSvg(doc, "path", { ...attrs, d: markerPath(point) }, className);
}

export function createScatterChart(
  options: ScatterChartOptions,
  element?: HTMLElement,
): Handle<ScatterChartOptions> {
  const host = element ?? document.createElement("div");
  return mount(host, options, !element, (ctx) => {
    const el = host;
    const doc = el.ownerDocument;
    const uid = nextScatterId().replace(/[^a-zA-Z0-9_-]/g, "");
    const hintId = "q-scatter-hint-" + uid;
    let active = -1;
    let width = 600;
    let plotEl: HTMLElement | null = null;
    let observed: HTMLElement | null = null;
    let ro: ResizeObserver | null = null;

    const pointsOf = () => ctx.options.data ?? [];
    const shownIndexFor = (points: readonly ScatterPoint[]) => {
      if (
        active >= 0 &&
        points.length > active &&
        scatterPointFinite(points[active])
      )
        return active;
      for (let i = points.length - 1; i >= 0; i--)
        if (scatterPointFinite(points[i])) return i;
      return -1;
    };

    const notify = (detail: ScatterActiveDetail | null) => {
      ctx.options.onActiveChange?.(detail);
      ctx.emit("activeChange", detail);
    };

    const build = () => {
      const o = ctx.options;
      const points = pointsOf();
      const fmt = o.formatValue ?? formatChartValue;
      const xLabel = o.xLabel ?? "X";
      const yLabel = o.yLabel ?? "Y";
      const lay: ScatterLayout | null = buildScatterLayout(points, width, {
        height: CHART_HEIGHT,
        formatValue: o.formatValue,
      });
      const shownIdx = lay ? shownIndexFor(points) : -1;
      el.className = "q-scatter-chart" + (o.className ? " " + o.className : "");
      el.setAttribute("data-q-component", "ScatterChart");
      el.setAttribute("data-q-part", "root");
      if (o.id) el.id = o.id;
      plotEl = null;
      if (!lay || shownIdx === -1) {
        el.setAttribute("data-state", "empty");
        const empty = make(doc, "div", "q-scatter-chart__empty", "empty");
        empty.setAttribute("role", "img");
        empty.setAttribute("aria-label", (o.label ?? "") + ": no data");
        const p = make(doc, "p");
        p.textContent = "No data available";
        empty.appendChild(p);
        el.replaceChildren(empty);
        return;
      }
      el.setAttribute("data-state", "ready");
      const shown = points[shownIdx];
      const sp = lay.points[shownIdx];
      const inspected = active >= 0 && shownIdx === active;
      const plot = make(doc, "div", "q-scatter-chart__plot", "plot");
      plot.setAttribute("tabindex", "0");
      plot.setAttribute("role", "slider");
      plot.setAttribute("aria-label", o.label ?? "");
      plot.setAttribute("aria-describedby", hintId);
      plot.setAttribute("aria-orientation", "horizontal");
      plot.setAttribute("aria-valuemin", "0");
      plot.setAttribute("aria-valuemax", String(points.length - 1));
      plot.setAttribute("aria-valuenow", String(shownIdx));
      plot.setAttribute(
        "aria-valuetext",
        scatterPointText(shown, { formatValue: o.formatValue, xLabel, yLabel }),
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
        "q-scatter-chart__svg",
      );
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
            "q-scatter-chart__grid-h",
          ),
        );
        svgText(
          doc,
          g,
          "q-scatter-chart__axis-label",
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
      for (const t of lay.xTicks) {
        svg.appendChild(
          makeSvg(
            doc,
            "line",
            {
              x1: t.x,
              x2: t.x,
              y1: lay.margins.t,
              y2: lay.bottom,
            },
            "q-scatter-chart__grid-v",
          ),
        );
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
          "q-scatter-chart__axis",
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
          "q-scatter-chart__axis",
        ),
      );
      svg.appendChild(
        makeSvg(
          doc,
          "line",
          { x1: sp.x, x2: sp.x, y1: sp.y, y2: lay.bottom },
          "q-scatter-chart__guide",
        ),
      );
      svg.appendChild(
        makeSvg(
          doc,
          "line",
          { x1: lay.margins.l, x2: sp.x, y1: sp.y, y2: sp.y },
          "q-scatter-chart__guide",
        ),
      );
      for (const p of lay.points) {
        if (p.finite) svg.appendChild(makeMarker(doc, p, false));
      }
      if (inspected) {
        svg.appendChild(
          makeSvg(
            doc,
            "circle",
            { cx: sp.x, cy: sp.y, r: 10 },
            "q-scatter-chart__halo",
          ),
        );
        svg.appendChild(makeMarker(doc, sp, true));
      }
      lay.xTicks.forEach((t, i, arr) => {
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
          "q-scatter-chart__axis-label",
          { x: t.x, y: lay.bottom + 16, "text-anchor": anchor },
          t.label,
        );
      });
      svgText(
        doc,
        svg,
        "q-scatter-chart__axis-title",
        {
          x: lay.margins.l + lay.plotWidth / 2,
          y: CHART_HEIGHT - 4,
          "text-anchor": "middle",
        },
        xLabel,
      );
      svgText(
        doc,
        svg,
        "q-scatter-chart__axis-title",
        {
          transform:
            "rotate(-90 13 " + (lay.margins.t + lay.plotHeight / 2) + ")",
          x: 13,
          y: lay.margins.t + lay.plotHeight / 2,
          "text-anchor": "middle",
        },
        yLabel,
      );
      plot.appendChild(svg);

      if (inspected) {
        const tip = tooltipPlacement(sp, width);
        const below = tip.below ? " q-scatter-chart__tooltip--below" : "";
        const tooltip = make(
          doc,
          "div",
          "q-scatter-chart__tooltip" + below,
          "tooltip",
        );
        tooltip.setAttribute(
          "style",
          "left: " + tip.left + "px; top: " + sp.y + "px;",
        );
        tooltip.setAttribute("aria-hidden", "true");
        const tv = make(doc, "span", "q-scatter-chart__tooltip-value");
        tv.textContent =
          xLabel + " " + fmt(shown.x) + ", " + yLabel + " " + fmt(shown.y);
        const tl = make(doc, "span", "q-scatter-chart__tooltip-label");
        const group = scatterGroup(shown);
        tl.textContent = group
          ? scatterDisplayLabel(shown) + " (" + group + ")"
          : scatterDisplayLabel(shown);
        tooltip.append(tv, tl);
        plot.appendChild(tooltip);
      }

      const legendNodes: HTMLElement[] = [];
      if (lay.groups.length > 1) {
        const legend = make(doc, "ul", "q-scatter-chart__legend", "legend");
        for (const g of lay.groups) {
          const li = make(doc, "li");
          const swatch = make(doc, "span", "q-scatter-chart__legend-swatch");
          swatch.setAttribute("data-shape", g.shape);
          swatch.setAttribute("aria-hidden", "true");
          li.append(swatch, doc.createTextNode(g.label));
          legend.appendChild(li);
        }
        legendNodes.push(legend);
      }

      const hint = make(doc, "p", "q-scatter-chart__sr", "hint");
      hint.id = hintId;
      hint.textContent =
        "Use the left and right arrow keys to inspect points. Coincident points are reached one at a time in data order.";
      const sr = make(doc, "table", "q-scatter-chart__sr", "table");
      const cap = make(doc, "caption");
      cap.textContent = (o.label ?? "") + " data";
      sr.appendChild(cap);
      const thead = make(doc, "thead");
      const htr = make(doc, "tr");
      const headCell = (text: string, numeric: boolean) => {
        const th = make(doc, "th");
        th.setAttribute("scope", "col");
        if (numeric) th.setAttribute("data-numeric", "true");
        th.textContent = text;
        return th;
      };
      htr.append(
        headCell("Point", false),
        headCell("Group", false),
        headCell(xLabel, true),
        headCell(yLabel, true),
      );
      thead.appendChild(htr);
      sr.appendChild(thead);
      const tbody = make(doc, "tbody");
      for (const row of scatterTableRows(points, {
        formatValue: o.formatValue,
        xLabel,
        yLabel,
      })) {
        const tr = make(doc, "tr");
        tr.setAttribute("data-point-id", row.id);
        const th = make(doc, "th");
        th.setAttribute("scope", "row");
        th.textContent = row.label;
        const groupTd = make(doc, "td");
        groupTd.textContent = row.group;
        const xTd = make(doc, "td");
        xTd.setAttribute("data-numeric", "true");
        xTd.textContent = row.xText;
        const yTd = make(doc, "td");
        yTd.setAttribute("data-numeric", "true");
        yTd.textContent = row.yText;
        tr.append(th, groupTd, xTd, yTd);
        tbody.appendChild(tr);
      }
      sr.appendChild(tbody);
      el.replaceChildren(plot, ...legendNodes, hint, sr);
    };

    const render = () => {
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

    const activate = (idx: number) => {
      const points = pointsOf();
      if (0 > idx || idx === active || !scatterPointFinite(points[idx])) return;
      active = idx;
      render();
      notify(scatterActiveDetail(points[idx]));
    };

    const clearActive = () => {
      if (active === -1) return;
      active = -1;
      render();
      notify(null);
    };

    const inPlot = (target: EventTarget | null) =>
      plotEl !== null && target instanceof Node && plotEl.contains(target);

    const onPointer = (event: PointerEvent, refocus: boolean) => {
      const points = pointsOf();
      if (!inPlot(event.target) || !plotEl || points.length === 0) return;
      const lay = buildScatterLayout(points, width, {
        height: CHART_HEIGHT,
        formatValue: ctx.options.formatValue,
      });
      if (!lay) return;
      const rect = plotEl.getBoundingClientRect();
      if (rect.width === 0) return;
      const found = nearestScatterIndex(
        lay.points,
        event.clientX - rect.left,
        event.clientY - rect.top,
        active,
      );
      if (found >= 0) activate(found);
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
        clearActive();
      }
    });
    ctx.listen(el, "focusout", (event: FocusEvent) => {
      if (inPlot(event.target) && active !== -1) clearActive();
    });
    ctx.listen(el, "keydown", (event: KeyboardEvent) => {
      if (!inPlot(event.target)) return;
      const points = pointsOf();
      const next = scatterIndexForKey(points, shownIndexFor(points), event.key);
      if (next === null) return;
      event.preventDefault();
      if (next !== active) activate(next);
      else render();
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
