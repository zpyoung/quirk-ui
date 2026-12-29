import { mount, type Handle } from "../runtime";
import {
  buildRadarLayout,
  formatChartValue,
  seriesDashArray,
  type RadarAxis,
  type RadarSeries,
} from "@zpyoung/quirk-core";

export type { RadarAxis, RadarSeries };

export interface RadarChartOptions {
  /** Accessible name of the chart. */
  label: string;
  /** Ordered dimensions with explicit ranges and units. */
  axes: readonly RadarAxis[];
  /** Keyed series of original values per axis key. */
  series: readonly RadarSeries[];
  /** Guide-ring count, clamped to 1..8 (default 4). */
  rings?: number;
  /** Controlled visible series keys; omit for uncontrolled behavior. */
  visibleSeries?: readonly string[];
  /** Initially visible series keys when uncontrolled (default all). */
  defaultVisibleSeries?: readonly string[];
  /** Formats original values in the fallback table. */
  formatValue?: (value: number, axis: RadarAxis) => string;
  /** Disables the legend series toggles. */
  disabled?: boolean;
  /** Called with the next visible series keys after a legend toggle. */
  onSeriesChange?: (visible: readonly string[]) => void;
  className?: string;
  id?: string;
}

const SERIES_MODS = 6;
const SVG_NS = "http://www.w3.org/2000/svg";

function make(
  doc: Document,
  tag: string,
  className?: string,
  part?: string,
): HTMLElement {
  const el = doc.createElement(tag);
  if (className) el.className = className;
  if (part) el.setAttribute("data-q-part", part);
  return el;
}

function makeSvg(
  doc: Document,
  tag: string,
  attrs: { [key: string]: string | number },
  className?: string,
): Element {
  const el = doc.createElementNS(SVG_NS, tag);
  if (className) el.setAttribute("class", className);
  for (const [key, value] of Object.entries(attrs))
    el.setAttribute(key, String(value));
  return el;
}

export function createRadarChart(
  options: RadarChartOptions,
  element?: HTMLElement,
): Handle<RadarChartOptions> {
  const host = element ?? document.createElement("div");
  return mount(host, options, !element, (ctx) => {
    const el = ctx.el;
    const doc = el.ownerDocument;
    let legendItem: HTMLElement | null = null;

    const hidden = new Set<string>();
    if (ctx.options.defaultVisibleSeries !== undefined) {
      const shown = new Set(ctx.options.defaultVisibleSeries);
      for (const s of ctx.options.series ?? [])
        if (!shown.has(s.key)) hidden.add(s.key);
    } else if (ctx.options.visibleSeries !== undefined) {
      const shown = new Set(ctx.options.visibleSeries);
      for (const s of ctx.options.series ?? [])
        if (!shown.has(s.key)) hidden.add(s.key);
    }

    const visibleKeysOf = (): string[] => {
      const series = ctx.options.series ?? [];
      if (ctx.options.visibleSeries !== undefined) {
        const shown = new Set(ctx.options.visibleSeries);
        return series.filter((s) => shown.has(s.key)).map((s) => s.key);
      }
      return series.filter((s) => !hidden.has(s.key)).map((s) => s.key);
    };

    const render = () => {
      const o = ctx.options;
      const axes = o.axes ?? [];
      const series = o.series ?? [];
      const layout = buildRadarLayout({ axes, series }, { rings: o.rings });
      const fmt = (value: number, axis: RadarAxis): string =>
        o.formatValue ? o.formatValue(value, axis) : formatChartValue(value);
      el.className = "q-radar-chart" + (o.className ? " " + o.className : "");
      el.setAttribute("data-q-component", "RadarChart");
      el.setAttribute("data-q-part", "root");
      if (o.id) el.id = o.id;

      if (!layout) {
        legendItem = null;
        el.setAttribute("data-state", "empty");
        const empty = make(doc, "div", "q-radar-chart__empty", "empty");
        empty.setAttribute("role", "img");
        empty.setAttribute("aria-label", (o.label ?? "") + ": no data");
        const p = make(doc, "p");
        p.textContent = "No data available";
        empty.appendChild(p);
        el.replaceChildren(empty);
        return;
      }
      el.setAttribute("data-state", "ready");
      const visibleSet = new Set(visibleKeysOf());

      const plot = make(doc, "div", "q-radar-chart__plot", "plot");
      plot.setAttribute("role", "img");
      plot.setAttribute("aria-label", o.label ?? "");
      const svg = makeSvg(
        doc,
        "svg",
        {
          width: layout.width,
          height: layout.height,
          viewBox: "0 0 " + layout.width + " " + layout.height,
          "aria-hidden": "true",
          focusable: "false",
          "data-q-part": "svg",
        },
        "q-radar-chart__svg",
      );
      for (const ring of layout.rings) {
        const poly = makeSvg(
          doc,
          "polygon",
          { points: ring.points },
          "q-radar-chart__ring",
        );
        poly.setAttribute("data-q-part", "ring");
        svg.appendChild(poly);
      }
      for (const axis of layout.axes) {
        const line = makeSvg(
          doc,
          "line",
          { x1: layout.cx, y1: layout.cy, x2: axis.x, y2: axis.y },
          "q-radar-chart__axis",
        );
        line.setAttribute("data-q-part", "axis");
        line.setAttribute("data-axis-key", axis.key);
        svg.appendChild(line);
      }
      for (const s of layout.series) {
        if (!visibleSet.has(s.key)) continue;
        const path = makeSvg(
          doc,
          "path",
          { d: s.path, "stroke-dasharray": seriesDashArray(s.index) },
          "q-radar-chart__series q-radar-chart__series--" +
            (s.index % SERIES_MODS),
        );
        path.setAttribute("data-q-part", "series");
        path.setAttribute("data-series-key", s.key);
        svg.appendChild(path);
      }
      for (const s of layout.series) {
        if (!visibleSet.has(s.key)) continue;
        for (const p of s.points) {
          if (!p.available) continue;
          const dot = makeSvg(
            doc,
            "circle",
            { cx: p.x as number, cy: p.y as number, r: 3 },
            "q-radar-chart__dot q-radar-chart__dot--" + (s.index % SERIES_MODS),
          );
          dot.setAttribute("data-q-part", "dot");
          dot.setAttribute("data-series-key", s.key);
          dot.setAttribute("data-axis-key", p.axisKey);
          svg.appendChild(dot);
        }
      }
      for (const axis of layout.axes) {
        const text = makeSvg(
          doc,
          "text",
          {
            x: axis.labelX,
            y: axis.labelY,
            "text-anchor": axis.anchor,
            "dominant-baseline": "middle",
          },
          "q-radar-chart__axis-label",
        );
        text.setAttribute("data-q-part", "axis-label");
        text.setAttribute("data-axis-key", axis.key);
        text.textContent = axis.text;
        svg.appendChild(text);
      }
      plot.appendChild(svg);

      const legend = make(doc, "div", "q-radar-chart__legend", "legend");
      legend.setAttribute("role", "group");
      legend.setAttribute("aria-label", "Series");
      series.forEach((s, i) => {
        const visible = visibleSet.has(s.key);
        const mod = i % SERIES_MODS;
        const btn = make(
          doc,
          "button",
          "q-radar-chart__legend-item q-radar-chart__legend-item--" +
            mod +
            (visible ? "" : " q-radar-chart__legend-item--hidden"),
          "legend-item",
        ) as HTMLButtonElement;
        btn.type = "button";
        btn.setAttribute("data-series-key", s.key);
        btn.setAttribute("data-state", visible ? "visible" : "hidden");
        btn.setAttribute("aria-pressed", String(visible));
        if (o.disabled) btn.disabled = true;
        const swatch = make(
          doc,
          "span",
          "q-radar-chart__legend-swatch q-radar-chart__legend-swatch--" + mod,
          "legend-swatch",
        );
        swatch.setAttribute("aria-hidden", "true");
        btn.append(swatch, doc.createTextNode(s.label));
        btn.addEventListener("click", () => toggle(s.key));
        legend.appendChild(btn);
      });

      const wrap = make(doc, "div", "q-radar-chart__table-wrap", "table-wrap");
      wrap.setAttribute("tabindex", "0");
      wrap.setAttribute("role", "region");
      wrap.setAttribute("aria-label", (o.label ?? "") + " data table");
      const table = make(doc, "table", "q-radar-chart__table", "table");
      const caption = make(doc, "caption", undefined, "caption");
      caption.textContent = (o.label ?? "") + " data";
      table.appendChild(caption);
      const thead = make(doc, "thead");
      const htr = make(doc, "tr");
      const seriesHead = make(doc, "th");
      seriesHead.setAttribute("scope", "col");
      seriesHead.textContent = "Series";
      htr.appendChild(seriesHead);
      for (const axis of layout.axes) {
        const th = make(doc, "th");
        th.setAttribute("scope", "col");
        th.setAttribute("data-axis-key", axis.key);
        th.setAttribute("data-numeric", "true");
        th.textContent = axis.text;
        htr.appendChild(th);
      }
      thead.appendChild(htr);
      table.appendChild(thead);
      const tbody = make(doc, "tbody");
      for (const s of layout.series) {
        const visible = visibleSet.has(s.key);
        const tr = make(doc, "tr");
        if (!visible) {
          tr.className = "q-radar-chart__row--hidden";
          tr.setAttribute("data-state", "hidden");
        }
        const head = make(doc, "th");
        head.setAttribute("scope", "row");
        head.textContent = s.label;
        tr.appendChild(head);
        s.points.forEach((p, i) => {
          const td = make(doc, "td");
          td.setAttribute("data-axis-key", p.axisKey);
          td.setAttribute("data-numeric", "true");
          td.textContent = p.value === null ? "—" : fmt(p.value, axes[i]);
          tr.appendChild(td);
        });
        tbody.appendChild(tr);
      }
      table.appendChild(tbody);
      wrap.appendChild(table);

      el.replaceChildren(plot, legend, wrap);
      if (legendItem) {
        const key = legendItem.getAttribute("data-series-key");
        const next = key
          ? (legend.querySelector(
              'button[data-series-key="' + key + '"]',
            ) as HTMLElement | null)
          : null;
        if (next) next.focus({ preventScroll: true });
        legendItem = null;
      }
    };

    const toggle = (key: string) => {
      const o = ctx.options;
      if (o.disabled) return;
      const series = o.series ?? [];
      const current = new Set(visibleKeysOf());
      const next = series
        .map((s) => s.key)
        .filter((k) => (k === key ? !current.has(k) : current.has(k)));
      const controlled = o.visibleSeries !== undefined;
      if (!controlled) {
        if (hidden.has(key)) hidden.delete(key);
        else hidden.add(key);
      }
      // Rebuilding replaces the legend buttons; remember the focused
      // one so keyboard toggling keeps focus on the same series.
      const active = doc.activeElement;
      if (
        active instanceof HTMLElement &&
        active.getAttribute("data-q-part") === "legend-item"
      )
        legendItem = active;
      if (!controlled) render();
      if (typeof o.onSeriesChange === "function") o.onSeriesChange(next);
      ctx.emit("seriesChange", next);
    };

    ctx.onUpdate(() => {
      const active = doc.activeElement;
      if (
        active instanceof HTMLElement &&
        el.contains(active) &&
        active.getAttribute("data-q-part") === "legend-item"
      )
        legendItem = active;
      render();
    });

    render();
  });
}
