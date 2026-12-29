import {
  useCallback,
  useId,
  useMemo,
  useState,
  type ComponentPropsWithoutRef,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type Ref,
} from "react";
import {
  activeIndexForKey,
  buildBarLayout,
  buildSeriesLineLayout,
  buildSparklineLayout,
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
import { cx } from "../cx";

export type SeriesChartPoint = ChartPoint;
export type SeriesChartSeries = ChartSeries;
export type { SeriesActiveDetail };

const CHART_HEIGHT = 190;
const SPARKLINE_HEIGHT = 48;

export interface SeriesCommonProps {
  label: string;
  data?: readonly ChartPoint[];
  series?: readonly ChartSeries[];
  categories?: readonly string[];
  formatValue?: (value: number) => string;
}

export type LineChartProps = Omit<
  ComponentPropsWithoutRef<"figure">,
  "children" | "aria-label" | "aria-labelledby"
> &
  SeriesCommonProps & {
    stepped?: boolean;
    includeZero?: boolean;
    onActiveChange?: (detail: SeriesActiveDetail) => void;
    ref?: Ref<HTMLElement>;
  };

export type BarChartProps = Omit<
  ComponentPropsWithoutRef<"figure">,
  "children" | "aria-label" | "aria-labelledby"
> &
  SeriesCommonProps & {
    includeZero?: boolean;
    onActiveChange?: (detail: SeriesActiveDetail) => void;
    ref?: Ref<HTMLElement>;
  };

export type SparklineProps = Omit<
  ComponentPropsWithoutRef<"figure">,
  "children" | "aria-label" | "aria-labelledby"
> &
  SeriesCommonProps & {
    stepped?: boolean;
    ref?: Ref<HTMLElement>;
  };

function useSeriesWidth() {
  const [width, setWidth] = useState(600);
  const ref = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width > 0) setWidth(rect.width);
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0].contentRect.width;
      if (w > 0) setWidth(w);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [width, ref] as const;
}

function seriesValueText(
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

function SeriesLegend({
  dataset,
  kind,
}: {
  dataset: NormalizedSeriesDataset;
  kind: string;
}) {
  if (dataset.series.length > 1) {
    return (
      <ul className="q-series__legend" data-q-part="legend">
        {dataset.series.map((s, i) => (
          <li
            key={s.key}
            className="q-series__legend-item"
            data-q-part="legend-item"
            data-series-key={s.key}
            data-series-index={i}
          >
            <span
              className={
                "q-series__legend-dash q-series__legend-dash--" + kind + "-" + i
              }
              data-dash={seriesDashArray(i)}
              aria-hidden="true"
            />
            <span className="q-series__legend-label">{s.label}</span>
          </li>
        ))}
      </ul>
    );
  }
  return null;
}

function SeriesTable({
  label,
  dataset,
  fmt,
}: {
  label: string;
  dataset: NormalizedSeriesDataset;
  fmt: (v: number) => string;
}) {
  return (
    <table className="q-series__sr" data-q-part="table">
      <caption>{label + " data"}</caption>
      <thead>
        <tr>
          <th scope="col">Label</th>
          {dataset.series.map((s) => (
            <th key={s.key} scope="col" data-numeric>
              {s.label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {seriesTableRows(dataset, fmt).map((row, i) => (
          <tr key={i}>
            <th scope="row">{row.label}</th>
            {row.cells.map((c) => (
              <td key={c.key} data-numeric>
                {c.text}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function LineChart({
  label,
  data,
  series,
  categories,
  stepped,
  includeZero,
  formatValue,
  onActiveChange,
  className,
  ref,
  ...rest
}: LineChartProps) {
  const fmt = formatValue ?? formatChartValue;
  const hintId = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const hintRef = "q-series-hint-" + hintId;
  const [plotWidth, measureRef] = useSeriesWidth();
  const [active, setActive] = useState(-1);
  const dataset = useMemo(
    () => normalizeSeriesDataset({ data, series, categories }),
    [data, series, categories],
  );
  const inspectable = useMemo(
    () => seriesInspectableValues(dataset),
    [dataset],
  );
  const shownIdx =
    active >= 0 &&
    dataset.categories.length > active &&
    Number.isFinite(inspectable[active])
      ? active
      : defaultActiveIndex(inspectable);
  const lay = useMemo(
    () =>
      buildSeriesLineLayout({ data, series, categories }, plotWidth, {
        height: CHART_HEIGHT,
        stepped,
        includeZero,
        formatValue,
      }),
    [data, series, categories, stepped, includeZero, formatValue, plotWidth],
  );
  const activate = (idx: number) => {
    if (idx === active) return;
    setActive(idx);
    const detail = seriesActiveDetail(dataset, idx);
    if (detail) onActiveChange?.(detail);
  };
  const onPointer = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!lay || dataset.categories.length === 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width === 0) return;
    const fx = Math.min(
      1,
      Math.max(0, (e.clientX - rect.left - lay.margins.l) / lay.plotWidth),
    );
    const found = nearestFiniteIndex(
      inspectable,
      indexAtFraction(fx, dataset.categories.length),
    );
    if (found >= 0) activate(found);
  };
  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const next = activeIndexForKey(inspectable, shownIdx, e.key);
    if (next === null) return;
    e.preventDefault();
    activate(next);
  };
  if (!lay || shownIdx === -1) {
    return (
      <figure
        ref={ref}
        className={cx("q-series q-line-chart", className)}
        data-q-component="LineChart"
        data-q-part="root"
        data-state="empty"
        {...rest}
      >
        <div
          className="q-series__empty"
          data-q-part="empty"
          role="img"
          aria-label={label + ": no data"}
        >
          <p>No data available</p>
        </div>
      </figure>
    );
  }
  const shownSeries = lay.series
    .map((s) => s.points[shownIdx])
    .filter((p) => p && p.finite);
  const primary = shownSeries[0];
  const guideTop = Math.min(...shownSeries.map((p) => p.y));
  const tip = tooltipPlacement(primary, plotWidth);
  const W = plotWidth;
  const H = CHART_HEIGHT;
  return (
    <figure
      ref={ref}
      className={cx("q-series q-line-chart", className)}
      data-q-component="LineChart"
      data-q-part="root"
      data-state="ready"
      {...rest}
    >
      <div
        ref={measureRef}
        className="q-series__plot"
        tabIndex={0}
        role="slider"
        aria-label={label}
        aria-describedby={hintRef}
        aria-orientation="horizontal"
        aria-valuemin={0}
        aria-valuemax={dataset.categories.length - 1}
        aria-valuenow={shownIdx}
        aria-valuetext={seriesValueText(dataset, shownIdx, fmt)}
        data-q-part="plot"
        onPointerMove={onPointer}
        onPointerDown={onPointer}
        onPointerLeave={() => setActive(-1)}
        onBlur={() => setActive(-1)}
        onKeyDown={onKeyDown}
      >
        <svg
          className="q-series__svg"
          width={W}
          height={H}
          viewBox={"0 0 " + W + " " + H}
          aria-hidden="true"
          focusable="false"
          data-q-part="svg"
        >
          {lay.yTicks.map((t) => (
            <g key={t.value}>
              <line
                className="q-series__grid-h"
                x1={lay.margins.l}
                x2={lay.margins.l + lay.plotWidth}
                y1={t.y}
                y2={t.y}
              />
              <text
                className="q-series__axis-label"
                x={lay.margins.l - 8}
                y={t.y}
                textAnchor="end"
                dominantBaseline="middle"
              >
                {t.label}
              </text>
            </g>
          ))}
          {lay.xTickIndices.map((idx) => (
            <line
              key={idx}
              className="q-series__grid-v"
              x1={lay.series[0].points[idx].x}
              x2={lay.series[0].points[idx].x}
              y1={lay.margins.t}
              y2={lay.bottom}
            />
          ))}
          {lay.crossesZero && (
            <line
              className="q-series__baseline"
              x1={lay.margins.l}
              x2={lay.margins.l + lay.plotWidth}
              y1={lay.baselineY}
              y2={lay.baselineY}
            />
          )}
          {lay.series.map(
            (s) =>
              s.path && (
                <path
                  key={s.key}
                  className={"q-series__line q-series__line--" + s.index}
                  d={s.path}
                  data-series-key={s.key}
                  data-series-index={s.index}
                  {...(s.dash !== "none" ? { strokeDasharray: s.dash } : {})}
                />
              ),
          )}
          {lay.showDots &&
            lay.series.flatMap((s) =>
              s.points.map(
                (p) =>
                  p.finite && (
                    <circle
                      key={s.key + "-" + p.index}
                      className={"q-series__dot q-series__dot--" + s.index}
                      cx={p.x}
                      cy={p.y}
                      r={3}
                    />
                  ),
              ),
            )}
          <line
            className="q-series__axis"
            x1={lay.margins.l}
            x2={lay.margins.l}
            y1={lay.margins.t}
            y2={lay.bottom}
          />
          <line
            className="q-series__axis"
            x1={lay.margins.l}
            x2={lay.margins.l + lay.plotWidth}
            y1={lay.bottom}
            y2={lay.bottom}
          />
          <line
            className="q-series__guide"
            x1={primary.x}
            x2={primary.x}
            y1={guideTop}
            y2={lay.bottom}
          />
          {lay.series.map((s) => {
            const p = s.points[shownIdx];
            if (!p.finite) return null;
            return (
              <g key={s.key}>
                <circle
                  className={"q-series__halo q-series__halo--" + s.index}
                  cx={p.x}
                  cy={p.y}
                  r={10}
                />
                <circle
                  className={"q-series__dot q-series__dot--" + s.index}
                  cx={p.x}
                  cy={p.y}
                  r={4.5}
                />
              </g>
            );
          })}
          {lay.xTickIndices.map((idx, i, arr) => (
            <text
              key={idx}
              className="q-series__axis-label"
              x={lay.series[0].points[idx].x}
              y={H - 7}
              textAnchor={
                arr.length === 1
                  ? "middle"
                  : i === 0
                    ? "start"
                    : i === arr.length - 1
                      ? "end"
                      : "middle"
              }
            >
              {dataset.categories[idx]}
            </text>
          ))}
        </svg>
        {active >= 0 && shownIdx === active && (
          <div
            className={cx(
              "q-series__tooltip",
              tip.below && "q-series__tooltip--below",
            )}
            data-q-part="tooltip"
            style={{ left: tip.left, top: primary.y }}
            aria-hidden="true"
          >
            <span className="q-series__tooltip-label">
              {dataset.categories[shownIdx]}
            </span>
            {dataset.series.map((s) => {
              const v = s.points[shownIdx]?.value ?? Number.NaN;
              if (!Number.isFinite(v)) return null;
              return (
                <span key={s.key} className="q-series__tooltip-value">
                  {dataset.series.length > 1 ? s.label + " " + fmt(v) : fmt(v)}
                </span>
              );
            })}
          </div>
        )}
      </div>
      <SeriesLegend dataset={dataset} kind="line" />
      <p id={hintRef} className="q-series__sr" data-q-part="hint">
        Use the left and right arrow keys to inspect values.
      </p>
      <SeriesTable label={label} dataset={dataset} fmt={fmt} />
    </figure>
  );
}

export function BarChart({
  label,
  data,
  series,
  categories,
  includeZero = true,
  formatValue,
  onActiveChange,
  className,
  ref,
  ...rest
}: BarChartProps) {
  const fmt = formatValue ?? formatChartValue;
  const hintId = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const hintRef = "q-series-hint-" + hintId;
  const [plotWidth, measureRef] = useSeriesWidth();
  const [active, setActive] = useState(-1);
  const dataset = useMemo(
    () => normalizeSeriesDataset({ data, series, categories }),
    [data, series, categories],
  );
  const inspectable = useMemo(
    () => seriesInspectableValues(dataset),
    [dataset],
  );
  const shownIdx =
    active >= 0 &&
    dataset.categories.length > active &&
    Number.isFinite(inspectable[active])
      ? active
      : defaultActiveIndex(inspectable);
  const lay = useMemo(
    () =>
      buildBarLayout(
        seriesChartDataset({ data, series, categories }),
        plotWidth,
        {
          height: CHART_HEIGHT,
          includeZero,
          formatValue,
        },
      ),
    [data, series, categories, includeZero, formatValue, plotWidth],
  );
  const activate = (idx: number) => {
    if (idx === active) return;
    setActive(idx);
    const detail = seriesActiveDetail(dataset, idx);
    if (detail) onActiveChange?.(detail);
  };
  const onPointer = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!lay || dataset.categories.length === 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width === 0) return;
    const fx = Math.min(
      1,
      Math.max(0, (e.clientX - rect.left - lay.margins.l) / lay.plotWidth),
    );
    const found = nearestFiniteIndex(
      inspectable,
      indexAtFraction(fx, dataset.categories.length),
    );
    if (found >= 0) activate(found);
  };
  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const next = activeIndexForKey(inspectable, shownIdx, e.key);
    if (next === null) return;
    e.preventDefault();
    activate(next);
  };
  if (!lay || shownIdx === -1) {
    return (
      <figure
        ref={ref}
        className={cx("q-series q-bar-chart", className)}
        data-q-component="BarChart"
        data-q-part="root"
        data-state="empty"
        {...rest}
      >
        <div
          className="q-series__empty"
          data-q-part="empty"
          role="img"
          aria-label={label + ": no data"}
        >
          <p>No data available</p>
        </div>
      </figure>
    );
  }
  const centerX = (idx: number) =>
    lay.margins.l + idx * lay.groupWidth + lay.groupWidth / 2;
  const shownBars = lay.bars.filter((b) => b.index === shownIdx && b.finite);
  const tipY = Math.min(...shownBars.map((b) => b.y));
  const tip = tooltipPlacement({ x: centerX(shownIdx), y: tipY }, plotWidth);
  const W = plotWidth;
  const H = CHART_HEIGHT;
  const crossesZero = lay.domain.min < 0 && lay.domain.max > 0;
  return (
    <figure
      ref={ref}
      className={cx("q-series q-bar-chart", className)}
      data-q-component="BarChart"
      data-q-part="root"
      data-state="ready"
      {...rest}
    >
      <div
        ref={measureRef}
        className="q-series__plot"
        tabIndex={0}
        role="slider"
        aria-label={label}
        aria-describedby={hintRef}
        aria-orientation="horizontal"
        aria-valuemin={0}
        aria-valuemax={dataset.categories.length - 1}
        aria-valuenow={shownIdx}
        aria-valuetext={seriesValueText(dataset, shownIdx, fmt)}
        data-q-part="plot"
        onPointerMove={onPointer}
        onPointerDown={onPointer}
        onPointerLeave={() => setActive(-1)}
        onBlur={() => setActive(-1)}
        onKeyDown={onKeyDown}
      >
        <svg
          className="q-series__svg"
          width={W}
          height={H}
          viewBox={"0 0 " + W + " " + H}
          aria-hidden="true"
          focusable="false"
          data-q-part="svg"
        >
          {lay.yTicks.map((t) => (
            <g key={t.value}>
              <line
                className="q-series__grid-h"
                x1={lay.margins.l}
                x2={lay.margins.l + lay.plotWidth}
                y1={t.y}
                y2={t.y}
              />
              <text
                className="q-series__axis-label"
                x={lay.margins.l - 8}
                y={t.y}
                textAnchor="end"
                dominantBaseline="middle"
              >
                {t.label}
              </text>
            </g>
          ))}
          {lay.xTickIndices.map((idx) => (
            <line
              key={idx}
              className="q-series__grid-v"
              x1={centerX(idx)}
              x2={centerX(idx)}
              y1={lay.margins.t}
              y2={lay.bottom}
            />
          ))}
          {lay.bars
            .filter((b) => b.finite)
            .map((b) => (
              <rect
                key={b.seriesKey + "-" + b.index}
                className={
                  "q-series__bar q-series__bar--" +
                  b.seriesIndex +
                  (b.index === shownIdx ? " q-series__bar--active" : "")
                }
                x={b.x}
                y={b.y}
                width={b.width}
                height={b.height}
                data-series-key={b.seriesKey}
                data-series-index={b.seriesIndex}
                data-index={b.index}
              />
            ))}
          <line
            className="q-series__axis"
            x1={lay.margins.l}
            x2={lay.margins.l}
            y1={lay.margins.t}
            y2={lay.bottom}
          />
          <line
            className="q-series__axis"
            x1={lay.margins.l}
            x2={lay.margins.l + lay.plotWidth}
            y1={lay.bottom}
            y2={lay.bottom}
          />
          {crossesZero && (
            <line
              className="q-series__baseline"
              x1={lay.margins.l}
              x2={lay.margins.l + lay.plotWidth}
              y1={lay.baselineY}
              y2={lay.baselineY}
            />
          )}
          <line
            className="q-series__guide"
            x1={centerX(shownIdx)}
            x2={centerX(shownIdx)}
            y1={lay.margins.t}
            y2={lay.bottom}
          />
          {lay.xTickIndices.map((idx, i, arr) => (
            <text
              key={idx}
              className="q-series__axis-label"
              x={centerX(idx)}
              y={H - 7}
              textAnchor={
                arr.length === 1
                  ? "middle"
                  : i === 0
                    ? "start"
                    : i === arr.length - 1
                      ? "end"
                      : "middle"
              }
            >
              {dataset.categories[idx]}
            </text>
          ))}
        </svg>
        {active >= 0 && shownIdx === active && (
          <div
            className={cx(
              "q-series__tooltip",
              tip.below && "q-series__tooltip--below",
            )}
            data-q-part="tooltip"
            style={{ left: tip.left, top: tipY }}
            aria-hidden="true"
          >
            <span className="q-series__tooltip-label">
              {dataset.categories[shownIdx]}
            </span>
            {dataset.series.map((s) => {
              const v = s.points[shownIdx]?.value ?? Number.NaN;
              if (!Number.isFinite(v)) return null;
              return (
                <span key={s.key} className="q-series__tooltip-value">
                  {dataset.series.length > 1 ? s.label + " " + fmt(v) : fmt(v)}
                </span>
              );
            })}
          </div>
        )}
      </div>
      <SeriesLegend dataset={dataset} kind="bar" />
      <p id={hintRef} className="q-series__sr" data-q-part="hint">
        Use the left and right arrow keys to inspect values.
      </p>
      <SeriesTable label={label} dataset={dataset} fmt={fmt} />
    </figure>
  );
}

export function Sparkline({
  label,
  data,
  series,
  categories,
  stepped,
  formatValue,
  className,
  ref,
  ...rest
}: SparklineProps) {
  const fmt = formatValue ?? formatChartValue;
  const [plotWidth, measureRef] = useSeriesWidth();
  const dataset = useMemo(
    () => normalizeSeriesDataset({ data, series, categories }),
    [data, series, categories],
  );
  const lay = useMemo(
    () =>
      buildSparklineLayout({ data, series, categories }, plotWidth, {
        height: SPARKLINE_HEIGHT,
        stepped,
      }),
    [data, series, categories, stepped, plotWidth],
  );
  const summary = sparklineSummaryText(
    { data, series, categories },
    formatValue,
  );
  if (!lay) {
    return (
      <figure
        ref={ref}
        className={cx("q-series q-sparkline", className)}
        data-q-component="Sparkline"
        data-q-part="root"
        data-state="empty"
        {...rest}
      >
        <div
          className="q-series__empty"
          data-q-part="empty"
          role="img"
          aria-label={label + ": no data"}
        >
          <p>No data available</p>
        </div>
      </figure>
    );
  }
  return (
    <figure
      ref={ref}
      className={cx("q-series q-sparkline", className)}
      data-q-component="Sparkline"
      data-q-part="root"
      data-state="ready"
      {...rest}
    >
      <div
        ref={measureRef}
        className="q-series__plot q-sparkline__plot"
        data-q-part="plot"
      >
        <svg
          className="q-series__svg q-sparkline__svg"
          width={plotWidth}
          height={SPARKLINE_HEIGHT}
          viewBox={"0 0 " + plotWidth + " " + SPARKLINE_HEIGHT}
          aria-hidden="true"
          focusable="false"
          data-q-part="svg"
        >
          {lay.series.map(
            (s) =>
              s.path && (
                <path
                  key={s.key}
                  className={
                    "q-series__sparkline-path q-series__sparkline-path--" +
                    s.index
                  }
                  d={s.path}
                  data-series-key={s.key}
                  data-series-index={s.index}
                  {...(s.dash !== "none" ? { strokeDasharray: s.dash } : {})}
                />
              ),
          )}
          {lay.series.map((s) => {
            const finite = s.points.filter((p) => p.finite);
            if (finite.length === 0) return null;
            const last = finite[finite.length - 1];
            return (
              <circle
                key={s.key}
                className={
                  "q-series__sparkline-end q-series__sparkline-end--" + s.index
                }
                cx={last.x}
                cy={last.y}
                r={2.5}
              />
            );
          })}
        </svg>
      </div>
      <p className="q-series__summary" data-q-part="summary">
        {label}: {summary}
      </p>
      <SeriesLegend dataset={dataset} kind="sparkline" />
      <SeriesTable label={label} dataset={dataset} fmt={fmt} />
    </figure>
  );
}
