import { mount } from "../runtime";
import type { Handle } from "../runtime";
import {
  activeIndexForKey,
  buildBarLayout,
  buildSeriesLineLayout,
  buildSparklineLayout,
  createIdGenerator,
  defaultActiveIndex,
  formatChartValue,
  indexAtFraction,
  nearestFiniteIndex,
  normalizeSeriesDataset,
  seriesActiveDetail,
  seriesChartDataset,
  seriesDashArray,
  seriesInspectableValues,
  seriesTableRows,
  sparklineSummaryText,
  tooltipPlacement,
  type ChartPoint,
  type ChartSeries,
  type NormalizedSeriesDataset,
  type SeriesActiveDetail,
} from "@zpyoung/quirk-core";

export type SeriesChartPoint = ChartPoint;
export type SeriesChartSeries = ChartSeries;
export type { SeriesActiveDetail };

const nextSeriesId = createIdGenerator("q-series-chart");
const SVG_NS = "http://www.w3.org/2000/svg";
const CHART_HEIGHT = 190;
const SPARKLINE_HEIGHT = 48;

export interface SeriesCommonOptions {
  label: string;
  data?: readonly ChartPoint[];
  series?: readonly ChartSeries[];
  categories?: readonly string[];
  formatValue?: (value: number) => string;
  className?: string;
  id?: string;
}

export interface LineChartOptions extends SeriesCommonOptions {
  stepped?: boolean;
  includeZero?: boolean;
  onActiveChange?: (detail: SeriesActiveDetail) => void;
}

export interface BarChartOptions extends SeriesCommonOptions {
  includeZero?: boolean;
  onActiveChange?: (detail: SeriesActiveDetail) => void;
}

export interface SparklineOptions extends SeriesCommonOptions {
  stepped?: boolean;
}

type AnySeriesOptions = LineChartOptions & BarChartOptions & SparklineOptions;
type SeriesKind = "LineChart" | "BarChart" | "Sparkline";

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

function valueText(
  dataset: NormalizedSeriesDataset,
  index: number,
  fmt: (v: number) => string,
): string {
  const label = dataset.categories[index] ?? "";
  const parts: string[] = [];
  for (const s of dataset.series) {
    const v = s.points[index]?.value ?? Number.NaN;
    if (!Number.isFinite(v)) continue;
    parts.push(dataset.series.length > 1 ? s.label + " " + fmt(v) : fmt(v));
  }
  return label + ": " + parts.join(", ");
}

function createSeriesChart<O extends AnySeriesOptions>(
  kind: SeriesKind,
  options: O,
  element?: HTMLElement,
): Handle<O> {
  const host = element ?? document.createElement("figure");
  const rootClass =
    kind === "LineChart"
      ? "q-series q-line-chart"
      : kind === "BarChart"
        ? "q-series q-bar-chart"
        : "q-series q-sparkline";
  const legendKind =
    kind === "LineChart" ? "line" : kind === "BarChart" ? "bar" : "sparkline";
  return mount(host, options, !element, (ctx) => {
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
    const uid = nextSeriesId().replace(/[^a-zA-Z0-9_-]/g, "");
    const hintId = "q-series-hint-" + uid;
    let active = -1;
    let width = 600;
    let plotEl: HTMLElement | null = null;
    let observed: HTMLElement | null = null;
    let ro: ResizeObserver | null = null;

    const datasetOf = () => normalizeSeriesDataset(ctx.options);
    const fmtOf = () => ctx.options.formatValue ?? formatChartValue;

    const makeLegend = (
      dataset: NormalizedSeriesDataset,
    ): HTMLElement | null => {
      if (1 >= dataset.series.length) return null;
      const ul = make(doc, "ul", "q-series__legend", "legend");
      dataset.series.forEach((s, i) => {
        const li = make(doc, "li", "q-series__legend-item", "legend-item");
        li.setAttribute("data-series-key", s.key);
        li.setAttribute("data-series-index", String(i));
        const dash = make(
          doc,
          "span",
          "q-series__legend-dash q-series__legend-dash--" +
            legendKind +
            "-" +
            i,
        );
        dash.setAttribute("data-dash", seriesDashArray(i));
        dash.setAttribute("aria-hidden", "true");
        const lab = make(doc, "span", "q-series__legend-label");
        lab.textContent = s.label;
        li.append(dash, lab);
        ul.appendChild(li);
      });
      return ul;
    };

    const makeTable = (
      label: string,
      dataset: NormalizedSeriesDataset,
      fmt: (v: number) => string,
    ): HTMLTableElement => {
      const table = make(
        doc,
        "table",
        "q-series__sr",
        "table",
      ) as HTMLTableElement;
      const cap = make(doc, "caption");
      cap.textContent = label + " data";
      table.appendChild(cap);
      const thead = make(doc, "thead");
      const htr = make(doc, "tr");
      const th0 = make(doc, "th");
      th0.setAttribute("scope", "col");
      th0.textContent = "Label";
      htr.appendChild(th0);
      for (const s of dataset.series) {
        const th = make(doc, "th");
        th.setAttribute("scope", "col");
        th.setAttribute("data-numeric", "true");
        th.textContent = s.label;
        htr.appendChild(th);
      }
      thead.appendChild(htr);
      table.appendChild(thead);
      const tbody = make(doc, "tbody");
      for (const row of seriesTableRows(dataset, fmt)) {
        const tr = make(doc, "tr");
        const th = make(doc, "th");
        th.setAttribute("scope", "row");
        th.textContent = row.label;
        tr.appendChild(th);
        for (const c of row.cells) {
          const td = make(doc, "td");
          td.setAttribute("data-numeric", "true");
          td.textContent = c.text;
          tr.appendChild(td);
        }
        tbody.appendChild(tr);
      }
      table.appendChild(tbody);
      return table;
    };

    const makeHint = (): HTMLParagraphElement => {
      const hint = make(
        doc,
        "p",
        "q-series__sr",
        "hint",
      ) as HTMLParagraphElement;
      hint.id = hintId;
      hint.textContent = "Use the left and right arrow keys to inspect values.";
      return hint;
    };

    const makeEmpty = (label: string): HTMLDivElement => {
      const empty = make(
        doc,
        "div",
        "q-series__empty",
        "empty",
      ) as HTMLDivElement;
      empty.setAttribute("role", "img");
      empty.setAttribute("aria-label", label + ": no data");
      const p = make(doc, "p");
      p.textContent = "No data available";
      empty.appendChild(p);
      return empty;
    };

    const setupSlider = (
      plot: HTMLElement,
      dataset: NormalizedSeriesDataset,
      shownIdx: number,
      fmt: (v: number) => string,
    ) => {
      plot.setAttribute("tabindex", "0");
      plot.setAttribute("role", "slider");
      plot.setAttribute("aria-label", ctx.options.label ?? "");
      plot.setAttribute("aria-describedby", hintId);
      plot.setAttribute("aria-orientation", "horizontal");
      plot.setAttribute("aria-valuemin", "0");
      plot.setAttribute("aria-valuemax", String(dataset.categories.length - 1));
      plot.setAttribute("aria-valuenow", String(shownIdx));
      plot.setAttribute("aria-valuetext", valueText(dataset, shownIdx, fmt));
    };

    const makeTooltip = (
      dataset: NormalizedSeriesDataset,
      shownIdx: number,
      fmt: (v: number) => string,
      point: { x: number; y: number },
    ): HTMLElement => {
      const tip = tooltipPlacement(point, width);
      const below = tip.below ? " q-series__tooltip--below" : "";
      const tooltip = make(doc, "div", "q-series__tooltip" + below, "tooltip");
      tooltip.setAttribute(
        "style",
        "left: " + tip.left + "px; top: " + point.y + "px;",
      );
      tooltip.setAttribute("aria-hidden", "true");
      const tl = make(doc, "span", "q-series__tooltip-label");
      tl.textContent = dataset.categories[shownIdx];
      tooltip.appendChild(tl);
      for (const s of dataset.series) {
        const v = s.points[shownIdx]?.value ?? Number.NaN;
        if (!Number.isFinite(v)) continue;
        const tv = make(doc, "span", "q-series__tooltip-value");
        tv.textContent =
          dataset.series.length > 1 ? s.label + " " + fmt(v) : fmt(v);
        tooltip.appendChild(tv);
      }
      return tooltip;
    };

    const baseRoot = () => {
      const o = ctx.options;
      el.className = rootClass + (o.className ? " " + o.className : "");
      el.setAttribute("data-q-component", kind);
      el.setAttribute("data-q-part", "root");
      if (o.id) el.id = o.id;
      plotEl = null;
    };

    const buildLine = (): boolean => {
      const o = ctx.options;
      const fmt = fmtOf();
      const dataset = datasetOf();
      const lay = buildSeriesLineLayout(o, width, {
        height: CHART_HEIGHT,
        stepped: o.stepped,
        includeZero: o.includeZero,
        formatValue: o.formatValue,
      });
      const inspectable = seriesInspectableValues(dataset);
      const shownIdx = lay
        ? active >= 0 &&
          dataset.categories.length > active &&
          Number.isFinite(inspectable[active])
          ? active
          : defaultActiveIndex(inspectable)
        : -1;
      if (!lay || shownIdx === -1) return false;
      baseRoot();
      el.setAttribute("data-state", "ready");
      const plot = make(doc, "div", "q-series__plot", "plot");
      setupSlider(plot, dataset, shownIdx, fmt);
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
        "q-series__svg",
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
            "q-series__grid-h",
          ),
        );
        svgText(
          doc,
          g,
          "q-series__axis-label",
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
        const x = lay.series[0].points[idx].x;
        svg.appendChild(
          makeSvg(
            doc,
            "line",
            { x1: x, x2: x, y1: lay.margins.t, y2: lay.bottom },
            "q-series__grid-v",
          ),
        );
      }
      if (lay.crossesZero) {
        svg.appendChild(
          makeSvg(
            doc,
            "line",
            {
              x1: lay.margins.l,
              x2: lay.margins.l + lay.plotWidth,
              y1: lay.baselineY,
              y2: lay.baselineY,
            },
            "q-series__baseline",
          ),
        );
      }
      for (const s of lay.series) {
        if (!s.path) continue;
        const attrs: { [key: string]: string | number } = {
          d: s.path,
          "data-series-key": s.key,
          "data-series-index": s.index,
        };
        if (s.dash !== "none") attrs["stroke-dasharray"] = s.dash;
        svg.appendChild(
          makeSvg(
            doc,
            "path",
            attrs,
            "q-series__line q-series__line--" + s.index,
          ),
        );
      }
      if (lay.showDots) {
        for (const s of lay.series)
          for (const p of s.points)
            if (p.finite)
              svg.appendChild(
                makeSvg(
                  doc,
                  "circle",
                  { cx: p.x, cy: p.y, r: 3 },
                  "q-series__dot q-series__dot--" + s.index,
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
          "q-series__axis",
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
          "q-series__axis",
        ),
      );
      const shownPts = lay.series
        .map((s) => s.points[shownIdx])
        .filter((p) => p && p.finite);
      const primary = shownPts[0];
      const guideTop = Math.min(...shownPts.map((p) => p.y));
      svg.appendChild(
        makeSvg(
          doc,
          "line",
          { x1: primary.x, x2: primary.x, y1: guideTop, y2: lay.bottom },
          "q-series__guide",
        ),
      );
      for (const s of lay.series) {
        const p = s.points[shownIdx];
        if (!p.finite) continue;
        const g = makeSvg(doc, "g", {});
        g.appendChild(
          makeSvg(
            doc,
            "circle",
            { cx: p.x, cy: p.y, r: 10 },
            "q-series__halo q-series__halo--" + s.index,
          ),
        );
        g.appendChild(
          makeSvg(
            doc,
            "circle",
            { cx: p.x, cy: p.y, r: 4.5 },
            "q-series__dot q-series__dot--" + s.index,
          ),
        );
        svg.appendChild(g);
      }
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
          "q-series__axis-label",
          {
            x: lay.series[0].points[idx].x,
            y: CHART_HEIGHT - 7,
            "text-anchor": anchor,
          },
          dataset.categories[idx],
        );
      });
      plot.appendChild(svg);
      if (active >= 0 && shownIdx === active)
        plot.appendChild(makeTooltip(dataset, shownIdx, fmt, primary));
      const children: Node[] = [plot];
      const legend = makeLegend(dataset);
      if (legend) children.push(legend);
      children.push(makeHint(), makeTable(o.label ?? "", dataset, fmt));
      el.replaceChildren(...children);
      return true;
    };

    const buildBar = (): boolean => {
      const o = ctx.options;
      const fmt = fmtOf();
      const dataset = datasetOf();
      const lay = buildBarLayout(seriesChartDataset(o), width, {
        height: CHART_HEIGHT,
        includeZero: o.includeZero ?? true,
        formatValue: o.formatValue,
      });
      const inspectable = seriesInspectableValues(dataset);
      const shownIdx = lay
        ? active >= 0 &&
          dataset.categories.length > active &&
          Number.isFinite(inspectable[active])
          ? active
          : defaultActiveIndex(inspectable)
        : -1;
      if (!lay || shownIdx === -1) return false;
      baseRoot();
      el.setAttribute("data-state", "ready");
      const plot = make(doc, "div", "q-series__plot", "plot");
      setupSlider(plot, dataset, shownIdx, fmt);
      plotEl = plot;
      const centerX = (idx: number) =>
        lay.margins.l + idx * lay.groupWidth + lay.groupWidth / 2;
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
        "q-series__svg",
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
            "q-series__grid-h",
          ),
        );
        svgText(
          doc,
          g,
          "q-series__axis-label",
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
        const x = centerX(idx);
        svg.appendChild(
          makeSvg(
            doc,
            "line",
            { x1: x, x2: x, y1: lay.margins.t, y2: lay.bottom },
            "q-series__grid-v",
          ),
        );
      }
      for (const b of lay.bars) {
        if (!b.finite) continue;
        svg.appendChild(
          makeSvg(
            doc,
            "rect",
            {
              x: b.x,
              y: b.y,
              width: b.width,
              height: b.height,
              "data-series-key": b.seriesKey,
              "data-series-index": b.seriesIndex,
              "data-index": b.index,
            },
            "q-series__bar q-series__bar--" +
              b.seriesIndex +
              (b.index === shownIdx ? " q-series__bar--active" : ""),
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
          "q-series__axis",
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
          "q-series__axis",
        ),
      );
      if (lay.domain.min < 0 && lay.domain.max > 0) {
        svg.appendChild(
          makeSvg(
            doc,
            "line",
            {
              x1: lay.margins.l,
              x2: lay.margins.l + lay.plotWidth,
              y1: lay.baselineY,
              y2: lay.baselineY,
            },
            "q-series__baseline",
          ),
        );
      }
      svg.appendChild(
        makeSvg(
          doc,
          "line",
          {
            x1: centerX(shownIdx),
            x2: centerX(shownIdx),
            y1: lay.margins.t,
            y2: lay.bottom,
          },
          "q-series__guide",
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
          "q-series__axis-label",
          {
            x: centerX(idx),
            y: CHART_HEIGHT - 7,
            "text-anchor": anchor,
          },
          dataset.categories[idx],
        );
      });
      plot.appendChild(svg);
      if (active >= 0 && shownIdx === active) {
        const shownBars = lay.bars.filter(
          (b) => b.index === shownIdx && b.finite,
        );
        const tipY = Math.min(...shownBars.map((b) => b.y));
        plot.appendChild(
          makeTooltip(dataset, shownIdx, fmt, {
            x: centerX(shownIdx),
            y: tipY,
          }),
        );
      }
      const children: Node[] = [plot];
      const legend = makeLegend(dataset);
      if (legend) children.push(legend);
      children.push(makeHint(), makeTable(o.label ?? "", dataset, fmt));
      el.replaceChildren(...children);
      return true;
    };

    const buildSparkline = (): boolean => {
      const o = ctx.options;
      const fmt = fmtOf();
      const dataset = datasetOf();
      const lay = buildSparklineLayout(o, width, {
        height: SPARKLINE_HEIGHT,
        stepped: o.stepped,
      });
      if (!lay) return false;
      baseRoot();
      el.setAttribute("data-state", "ready");
      const plot = make(doc, "div", "q-series__plot q-sparkline__plot", "plot");
      plotEl = plot;
      const svg = makeSvg(
        doc,
        "svg",
        {
          width,
          height: SPARKLINE_HEIGHT,
          viewBox: "0 0 " + width + " " + SPARKLINE_HEIGHT,
          "aria-hidden": "true",
          focusable: "false",
          "data-q-part": "svg",
        },
        "q-series__svg q-sparkline__svg",
      );
      for (const s of lay.series) {
        if (!s.path) continue;
        const attrs: { [key: string]: string | number } = {
          d: s.path,
          "data-series-key": s.key,
          "data-series-index": s.index,
        };
        if (s.dash !== "none") attrs["stroke-dasharray"] = s.dash;
        svg.appendChild(
          makeSvg(
            doc,
            "path",
            attrs,
            "q-series__sparkline-path q-series__sparkline-path--" + s.index,
          ),
        );
      }
      for (const s of lay.series) {
        const finite = s.points.filter((p) => p.finite);
        if (finite.length === 0) continue;
        const last = finite[finite.length - 1];
        svg.appendChild(
          makeSvg(
            doc,
            "circle",
            { cx: last.x, cy: last.y, r: 2.5 },
            "q-series__sparkline-end q-series__sparkline-end--" + s.index,
          ),
        );
      }
      plot.appendChild(svg);
      const summary = make(doc, "p", "q-series__summary", "summary");
      summary.textContent =
        (o.label ?? "") + ": " + sparklineSummaryText(o, o.formatValue);
      const children: Node[] = [plot, summary];
      const legend = makeLegend(dataset);
      if (legend) children.push(legend);
      children.push(makeTable(o.label ?? "", dataset, fmt));
      el.replaceChildren(...children);
      return true;
    };

    const build = () => {
      const ok =
        kind === "LineChart"
          ? buildLine()
          : kind === "BarChart"
            ? buildBar()
            : buildSparkline();
      if (!ok) {
        baseRoot();
        el.setAttribute("data-state", "empty");
        el.replaceChildren(makeEmpty(ctx.options.label ?? ""));
      }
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
      if (hadFocus && plotEl && kind !== "Sparkline")
        plotEl.focus({ preventScroll: true });
    };

    const inPlot = (target: EventTarget | null) =>
      plotEl !== null && target instanceof Node && plotEl.contains(target);

    const activate = (idx: number, dataset: NormalizedSeriesDataset) => {
      if (idx === active) return;
      active = idx;
      render();
      const detail = seriesActiveDetail(dataset, idx);
      if (detail) {
        ctx.emit("activeChange", detail);
        ctx.options.onActiveChange?.(detail);
      }
    };

    const layoutForPointer = () => {
      const o = ctx.options;
      if (kind === "LineChart")
        return buildSeriesLineLayout(o, width, {
          height: CHART_HEIGHT,
          stepped: o.stepped,
          includeZero: o.includeZero,
          formatValue: o.formatValue,
        });
      if (kind === "BarChart")
        return buildBarLayout(seriesChartDataset(o), width, {
          height: CHART_HEIGHT,
          includeZero: o.includeZero ?? true,
          formatValue: o.formatValue,
        });
      return null;
    };

    const onPointer = (
      event: { target: EventTarget | null; clientX: number },
      refocus: boolean,
    ) => {
      if (kind === "Sparkline") return;
      const dataset = datasetOf();
      if (!inPlot(event.target) || !plotEl || dataset.categories.length === 0)
        return;
      const lay = layoutForPointer();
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
        seriesInspectableValues(dataset),
        indexAtFraction(fx, dataset.categories.length),
      );
      if (found >= 0) activate(found, dataset);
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
      if (kind === "Sparkline" || !inPlot(event.target)) return;
      const dataset = datasetOf();
      const inspectable = seriesInspectableValues(dataset);
      const shown =
        active >= 0 &&
        inspectable.length > active &&
        Number.isFinite(inspectable[active])
          ? active
          : defaultActiveIndex(inspectable);
      const next = activeIndexForKey(inspectable, shown, event.key);
      if (next === null) return;
      event.preventDefault();
      activate(next, dataset);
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

export function createLineChart(
  options: LineChartOptions,
  element?: HTMLElement,
): Handle<LineChartOptions> {
  return createSeriesChart("LineChart", options, element);
}

export function createBarChart(
  options: BarChartOptions,
  element?: HTMLElement,
): Handle<BarChartOptions> {
  return createSeriesChart("BarChart", options, element);
}

export function createSparkline(
  options: SparklineOptions,
  element?: HTMLElement,
): Handle<SparklineOptions> {
  return createSeriesChart("Sparkline", options, element);
}
