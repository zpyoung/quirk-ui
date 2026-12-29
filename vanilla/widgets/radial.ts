import { mount } from "../runtime";
import type { Handle } from "../runtime";
import {
  RADIAL_PATTERN_COUNT,
  buildRadialLayout,
  createIdGenerator,
  formatChartValue,
  formatRadialShare,
  radialBreakdownRows,
  radialIndexForKey,
  radialLegendLabel,
  radialSliceText,
  resolveRadialSelection,
  type RadialCategory,
  type RadialLayout,
} from "@zpyoung/quirk-core";

export type PieChartCategory = RadialCategory;
export type DonutChartCategory = RadialCategory;

const nextRadialId = createIdGenerator("q-radial");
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

/* Six slice patterns: solid, diagonals, dots, horizontal, cross, vertical. */
function buildPatterns(doc: Document, uid: string): Element {
  const defs = makeSvg(doc, "defs", {});
  for (let n = 0; n < RADIAL_PATTERN_COUNT; n++) {
    const pattern = makeSvg(doc, "pattern", {
      id: uid + "-p" + n,
      width: 8,
      height: 8,
      patternUnits: "userSpaceOnUse",
    });
    pattern.appendChild(
      makeSvg(
        doc,
        "rect",
        { width: 8, height: 8 },
        "q-radial__pat-bg q-radial__pat-bg--" + n,
      ),
    );
    if (n === 1)
      pattern.appendChild(
        makeSvg(doc, "path", { d: "M0 8L8 0" }, "q-radial__pat-line"),
      );
    if (n === 2) {
      const dots = makeSvg(doc, "g", {}, "q-radial__pat-dots");
      dots.appendChild(makeSvg(doc, "circle", { cx: 2, cy: 2, r: 1.3 }));
      dots.appendChild(makeSvg(doc, "circle", { cx: 6, cy: 6, r: 1.3 }));
      pattern.appendChild(dots);
    }
    if (n === 3)
      pattern.appendChild(
        makeSvg(doc, "path", { d: "M0 2H8M0 6H8" }, "q-radial__pat-line"),
      );
    if (n === 4)
      pattern.appendChild(
        makeSvg(doc, "path", { d: "M0 0L8 8M0 8L8 0" }, "q-radial__pat-line"),
      );
    if (n === 5)
      pattern.appendChild(
        makeSvg(doc, "path", { d: "M2 0V8M6 0V8" }, "q-radial__pat-line"),
      );
    defs.appendChild(pattern);
  }
  return defs;
}

/* --------------------------- shared radial --------------------------- */

export interface RadialChartOptions {
  label: string;
  data: readonly RadialCategory[];
  formatValue?: (value: number) => string;
  /** Controlled selection by category key; omit or pass null for uncontrolled. */
  selectedKey?: string | null;
  /** Initial uncontrolled selection; defaults to first positive slice. */
  defaultSelectedKey?: string;
  disabled?: boolean;
  className?: string;
  id?: string;
}

export type PieChartOptions = RadialChartOptions;

export interface DonutChartOptions extends RadialChartOptions {
  /** Hole radius as a fraction of the outer radius, default 0.55. */
  innerRadius?: number;
  /** Center summary shown in place of the selected share. */
  summary?: string;
}

type RadialFactoryOptions = RadialChartOptions & {
  innerRadius?: number;
  summary?: string;
};

function createRadial(
  variant: "PieChart" | "DonutChart",
  options: RadialFactoryOptions,
  element?: HTMLElement,
): Handle<RadialFactoryOptions> {
  const host = element ?? document.createElement("div");
  return mount(host, options, !element, (ctx) => {
    const el =
      host.tagName === "DIV" ? host : host.ownerDocument.createElement("div");
    if (el !== host) {
      host.appendChild(el);
      host.removeAttribute("data-q-component");
      host.removeAttribute("data-q-options");
      ctx.onDestroy(() => el.remove());
    }
    const doc = el.ownerDocument;
    const uid = nextRadialId().replace(/[^a-zA-Z0-9_-]/g, "");
    const hintId = uid + "-hint";
    let internalKey: string | null = options.defaultSelectedKey ?? null;
    let plotEl: HTMLElement | null = null;

    const layoutOf = (): RadialLayout =>
      buildRadialLayout(ctx.options.data ?? [], {
        innerRadius:
          variant === "DonutChart" ? (ctx.options.innerRadius ?? 0.55) : 0,
      });

    const select = (key: string) => {
      const o = ctx.options;
      if (o.disabled) return;
      const lay = layoutOf();
      const requested =
        o.selectedKey !== undefined && o.selectedKey !== null
          ? o.selectedKey
          : internalKey;
      const current = resolveRadialSelection(lay.slices, requested);
      const slice = lay.slices.find((s) => s.key === key);
      if (!slice || !slice.valid || current === slice.index) return;
      if (o.selectedKey === undefined || o.selectedKey === null)
        internalKey = key;
      ctx.emit("selectionChange", key);
      render();
    };

    const build = () => {
      const o = ctx.options;
      const fmt = o.formatValue ?? formatChartValue;
      const lay = layoutOf();
      const requested =
        o.selectedKey !== undefined && o.selectedKey !== null
          ? o.selectedKey
          : internalKey;
      const selectedIndex = resolveRadialSelection(lay.slices, requested);
      const selected = selectedIndex >= 0 ? lay.slices[selectedIndex] : null;
      el.className =
        "q-radial " +
        (variant === "PieChart" ? "q-pie-chart" : "q-donut-chart") +
        (o.className ? " " + o.className : "");
      el.setAttribute("data-q-component", variant);
      el.setAttribute("data-q-part", "root");
      if (o.id) el.id = o.id;
      if (o.disabled) el.setAttribute("data-disabled", "true");
      else el.removeAttribute("data-disabled");
      plotEl = null;
      if (lay.state === "empty" || !selected) {
        el.setAttribute("data-state", "empty");
        const empty = make(doc, "div", "q-radial__empty", "empty");
        empty.setAttribute("role", "img");
        empty.setAttribute("aria-label", (o.label ?? "") + ": no data");
        const p = make(doc, "p");
        p.textContent = "No data available";
        empty.appendChild(p);
        el.replaceChildren(empty);
        return;
      }
      el.setAttribute("data-state", "ready");
      const rows = radialBreakdownRows(lay.slices, fmt);
      const shareText = formatRadialShare(selected.fraction);
      const body = make(doc, "div", "q-radial__body");
      const plot = make(doc, "div", "q-radial__plot", "plot");
      plot.setAttribute("tabindex", o.disabled ? "-1" : "0");
      plot.setAttribute("role", "slider");
      plot.setAttribute("aria-label", o.label ?? "");
      plot.setAttribute("aria-describedby", hintId);
      plot.setAttribute("aria-orientation", "horizontal");
      if (o.disabled) plot.setAttribute("aria-disabled", "true");
      plot.setAttribute("aria-valuemin", "0");
      plot.setAttribute(
        "aria-valuemax",
        String(rows.filter((r) => r.valid).length - 1),
      );
      plot.setAttribute("aria-valuenow", String(selected.selectIndex));
      plot.setAttribute("aria-valuetext", radialSliceText(selected, fmt));
      plotEl = plot;

      const svg = makeSvg(
        doc,
        "svg",
        {
          width: lay.size,
          height: lay.size,
          viewBox: "0 0 " + lay.size + " " + lay.size,
          "aria-hidden": "true",
          focusable: "false",
          "data-q-part": "svg",
        },
        "q-radial__svg",
      );
      svg.appendChild(buildPatterns(doc, uid));
      for (const s of lay.slices) {
        if (!s.available) continue;
        const path = makeSvg(
          doc,
          "path",
          {
            d: s.path,
            fill: "url(#" + uid + "-p" + s.patternIndex + ")",
            "data-q-part": "slice",
            "data-key": s.key,
          },
          "q-radial__slice q-radial__slice--" +
            s.patternIndex +
            (s.index === selected.index ? " q-radial__slice--selected" : ""),
        );
        if (s.index === selected.index)
          path.setAttribute("data-selected", "true");
        svg.appendChild(path);
      }
      plot.appendChild(svg);

      if (variant === "DonutChart") {
        const center = make(doc, "div", "q-radial__center", "center");
        center.setAttribute("aria-hidden", "true");
        const cv = make(doc, "span", "q-radial__center-value", "center-value");
        cv.textContent = o.summary ? o.summary : shareText;
        const cl = make(doc, "span", "q-radial__center-label", "center-label");
        cl.textContent = o.summary
          ? selected.label + " · " + shareText
          : selected.label;
        center.append(cv, cl);
        plot.appendChild(center);
      }
      body.appendChild(plot);

      const legend = make(doc, "ul", "q-radial__legend", "legend");
      lay.slices.forEach((s, i) => {
        const li = make(doc, "li");
        const btn = make(
          doc,
          "button",
          "q-radial__legend-item" +
            (s.index === selected.index
              ? " q-radial__legend-item--selected"
              : ""),
          "legend-item",
        );
        btn.setAttribute("type", "button");
        btn.setAttribute("data-key", s.key);
        btn.setAttribute(
          "aria-pressed",
          s.index === selected.index ? "true" : "false",
        );
        btn.setAttribute("aria-label", radialLegendLabel(s, fmt));
        if (o.disabled || !s.valid) btn.setAttribute("disabled", "");
        const swatch = make(
          doc,
          "span",
          "q-radial__swatch q-radial__swatch--" + s.patternIndex,
        );
        swatch.setAttribute("aria-hidden", "true");
        const lab = make(doc, "span", "q-radial__legend-label");
        lab.textContent = s.label;
        const val = make(doc, "span", "q-radial__legend-value");
        val.textContent = " " + rows[i].valueText;
        const shr = make(doc, "span", "q-radial__legend-share");
        shr.textContent = " " + rows[i].shareText;
        btn.append(swatch, lab, val, shr);
        li.appendChild(btn);
        legend.appendChild(li);
      });
      body.appendChild(legend);

      const detail = make(doc, "p", "q-radial__detail", "detail");
      detail.textContent = radialSliceText(selected, fmt);
      const hint = make(doc, "p", "q-radial__sr", "hint");
      hint.id = hintId;
      hint.textContent = "Use the left and right arrow keys to inspect values.";
      const sr = make(doc, "table", "q-radial__sr", "table");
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
      const th3 = make(doc, "th");
      th3.setAttribute("scope", "col");
      th3.setAttribute("data-numeric", "true");
      th3.textContent = "Share";
      htr.append(th1, th2, th3);
      thead.appendChild(htr);
      sr.appendChild(thead);
      const tbody = make(doc, "tbody");
      for (const row of rows) {
        const tr = make(doc, "tr");
        const th = make(doc, "th");
        th.setAttribute("scope", "row");
        th.textContent = row.label;
        const td = make(doc, "td");
        td.setAttribute("data-numeric", "true");
        td.textContent = row.valueText;
        const td2 = make(doc, "td");
        td2.setAttribute("data-numeric", "true");
        td2.textContent = row.shareText;
        tr.append(th, td, td2);
        tbody.appendChild(tr);
      }
      sr.appendChild(tbody);
      el.replaceChildren(body, detail, hint, sr);
    };

    const render = () => {
      const active = doc.activeElement;
      const focusPart =
        active instanceof HTMLElement
          ? active.getAttribute("data-q-part")
          : null;
      const focusKey =
        active instanceof HTMLElement ? active.getAttribute("data-key") : null;
      build();
      if (focusPart === "plot" && plotEl) {
        plotEl.focus({ preventScroll: true });
      } else if (focusPart === "legend-item" && focusKey) {
        const btn = el.querySelector(
          '[data-q-part="legend-item"][data-key="' +
            focusKey.replace(/"/g, "") +
            '"]',
        );
        if (btn instanceof HTMLElement) btn.focus({ preventScroll: true });
      }
    };

    const keyOf = (target: EventTarget | null): string | null => {
      if (!(target instanceof Element)) return null;
      const hit = target.closest("[data-key]");
      return hit ? hit.getAttribute("data-key") : null;
    };

    ctx.listen(el, "click", (event: MouseEvent) => {
      const key = keyOf(event.target);
      if (key) select(key);
    });
    ctx.listen(el, "keydown", (event: KeyboardEvent) => {
      if (!plotEl || !plotEl.contains(event.target as Node)) return;
      if (ctx.options.disabled) return;
      const lay = layoutOf();
      const requested =
        ctx.options.selectedKey !== undefined &&
        ctx.options.selectedKey !== null
          ? ctx.options.selectedKey
          : internalKey;
      const current = resolveRadialSelection(lay.slices, requested);
      const next = radialIndexForKey(lay.slices, current, event.key);
      if (next === null) return;
      event.preventDefault();
      select(lay.slices[next].key);
    });

    ctx.onUpdate(() => render());
    render();
  });
}

export function createPieChart(
  options: PieChartOptions,
  element?: HTMLElement,
): Handle<PieChartOptions> {
  return createRadial("PieChart", options, element) as Handle<PieChartOptions>;
}

export function createDonutChart(
  options: DonutChartOptions,
  element?: HTMLElement,
): Handle<DonutChartOptions> {
  return createRadial(
    "DonutChart",
    options,
    element,
  ) as Handle<DonutChartOptions>;
}
