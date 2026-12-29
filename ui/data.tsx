import {
  useCallback,
  useId,
  useMemo,
  useState,
  type ComponentPropsWithoutRef,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type Ref,
} from "react";
import {
  activeIndexForKey,
  buildAreaLayout,
  chartTableRows,
  defaultActiveIndex,
  formatChartValue,
  indexAtFraction,
  metricDelta,
  nearestFiniteIndex,
  tableCellText,
  tooltipPlacement,
  type ChartPoint,
  type TableColumn,
  type TableRow,
} from "@zpyoung/quirk-core";
import { cx } from "./cx";

export type { TableColumn, TableRow };

/* ------------------------------- Metric ------------------------------ */

export type MetricProps = Omit<ComponentPropsWithoutRef<"div">, "children"> & {
  label: string;
  value: ReactNode;
  /** Percentage change; positive reads "higher", negative "lower". */
  change?: number;
  ref?: Ref<HTMLDivElement>;
};

export function Metric({
  label,
  value,
  change,
  className,
  ref,
  ...rest
}: MetricProps) {
  const delta = change !== undefined ? metricDelta(change) : null;
  return (
    <div
      ref={ref}
      className={cx("q-metric", className)}
      data-q-component="Metric"
      data-q-part="root"
      {...rest}
    >
      <span className="q-metric__label" data-q-part="label">
        {label}
      </span>
      <span className="q-metric__value" data-q-part="value">
        {value}
      </span>
      {delta && (
        <span
          className={cx("q-metric__delta", "q-metric__delta--" + delta.kind)}
          data-q-part="delta"
          data-state={delta.kind}
        >
          <b>{delta.amount}</b>{" "}
          <span className="q-metric__delta-word">{delta.word}</span>
        </span>
      )}
    </div>
  );
}

/* -------------------------------- Table ------------------------------ */

export type TableProps = Omit<ComponentPropsWithoutRef<"table">, "children"> & {
  /** Visible, required table caption. */
  caption: string;
  /** Data-only columns; rendered as thead/tbody when no children are given. */
  columns?: readonly TableColumn[];
  /** Data-only rows keyed by column key; missing cells render an em dash. */
  rows?: readonly TableRow[];
  children?: ReactNode;
  ref?: Ref<HTMLTableElement>;
};

export function Table({
  caption,
  columns,
  rows,
  children,
  className,
  ref,
  ...rest
}: TableProps) {
  const captionId = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  return (
    <div
      className="q-table-wrap"
      tabIndex={0}
      role="region"
      aria-labelledby={captionId}
      data-q-component="Table"
      data-q-part="root"
    >
      <table
        ref={ref}
        className={cx("q-table", className)}
        data-q-part="table"
        {...rest}
      >
        <caption id={captionId} data-q-part="caption">
          {caption}
        </caption>
        {children ??
          (columns ? (
            <>
              <thead>
                <tr>
                  {columns.map((col) => (
                    <th
                      key={col.key}
                      scope="col"
                      data-numeric={col.numeric || undefined}
                    >
                      {col.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {(rows ?? []).map((row, i) => (
                  <tr key={i}>
                    {columns.map((col) => (
                      <td key={col.key} data-numeric={col.numeric || undefined}>
                        {tableCellText(row, col.key)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </>
          ) : null)}
      </table>
    </div>
  );
}

/* ------------------------------ AreaChart ---------------------------- */

export type AreaChartPoint = ChartPoint;

export type AreaChartProps = Omit<
  ComponentPropsWithoutRef<"figure">,
  "children" | "aria-label" | "aria-labelledby"
> & {
  /** Accessible name of the chart. */
  label: string;
  data: readonly AreaChartPoint[];
  formatValue?: (value: number) => string;
  ref?: Ref<HTMLElement>;
};

const CHART_HEIGHT = 190;

export function AreaChart({
  label,
  data,
  formatValue,
  className,
  ref,
  ...rest
}: AreaChartProps) {
  const fmt = formatValue ?? formatChartValue;
  const hintId = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const gradId = "q-area-grad-" + hintId;
  const hintRef = "q-area-hint-" + hintId;
  const [plotWidth, setPlotWidth] = useState(600);
  const [active, setActive] = useState(-1);

  const measureRef = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width > 0) setPlotWidth(rect.width);
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0].contentRect.width;
      if (w > 0) setPlotWidth(w);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const values = useMemo(() => data.map((p) => p.value), [data]);
  const defaultIdx = defaultActiveIndex(values);
  const shownIdx =
    active >= 0 && data.length > active && Number.isFinite(values[active])
      ? active
      : defaultIdx;
  const lay = useMemo(
    () =>
      buildAreaLayout(data, plotWidth, { height: CHART_HEIGHT, formatValue }),
    [data, formatValue, plotWidth],
  );

  const onPointer = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!lay || data.length === 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width === 0) return;
    const fx = Math.min(
      1,
      Math.max(0, (e.clientX - rect.left - lay.margins.l) / lay.plotWidth),
    );
    const found = nearestFiniteIndex(values, indexAtFraction(fx, data.length));
    if (found >= 0) setActive(found);
  };

  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const next = activeIndexForKey(values, shownIdx, e.key);
    if (next === null) return;
    e.preventDefault();
    setActive(next);
  };

  if (!lay || shownIdx === -1) {
    return (
      <figure
        ref={ref}
        className={cx("q-area-chart", className)}
        data-q-component="AreaChart"
        data-q-part="root"
        data-state="empty"
        {...rest}
      >
        <div
          className="q-area-chart__empty"
          data-q-part="empty"
          role="img"
          aria-label={label + ": no data"}
        >
          <p>No data available</p>
        </div>
      </figure>
    );
  }

  const shown = data[shownIdx];
  const sp = lay.points[shownIdx];
  const W = plotWidth;
  const H = CHART_HEIGHT;
  const tip = tooltipPlacement(sp, W);

  return (
    <figure
      ref={ref}
      className={cx("q-area-chart", className)}
      data-q-component="AreaChart"
      data-q-part="root"
      data-state="ready"
      {...rest}
    >
      <div
        ref={measureRef}
        className="q-area-chart__plot"
        tabIndex={0}
        role="slider"
        aria-label={label}
        aria-describedby={hintRef}
        aria-orientation="horizontal"
        aria-valuemin={0}
        aria-valuemax={data.length - 1}
        aria-valuenow={shownIdx}
        aria-valuetext={shown.label + ": " + fmt(shown.value)}
        data-q-part="plot"
        onPointerMove={onPointer}
        onPointerDown={onPointer}
        onPointerLeave={() => setActive(-1)}
        onBlur={() => setActive(-1)}
        onKeyDown={onKeyDown}
      >
        <svg
          className="q-area-chart__svg"
          width={W}
          height={H}
          viewBox={"0 0 " + W + " " + H}
          aria-hidden="true"
          focusable="false"
          data-q-part="svg"
        >
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" className="q-area-chart__grad-top" />
              <stop offset="55%" className="q-area-chart__grad-mid" />
              <stop offset="100%" className="q-area-chart__grad-bottom" />
            </linearGradient>
          </defs>
          {lay.yTicks.map((t) => (
            <g key={t.value}>
              <line
                className="q-area-chart__grid-h"
                x1={lay.margins.l}
                x2={lay.margins.l + lay.plotWidth}
                y1={t.y}
                y2={t.y}
              />
              <text
                className="q-area-chart__axis-label"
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
              className="q-area-chart__grid-v"
              x1={lay.points[idx].x}
              x2={lay.points[idx].x}
              y1={lay.margins.t}
              y2={lay.bottom}
            />
          ))}
          {lay.areaPaths.map((d, i) => (
            <path key={i} d={d} fill={"url(#" + gradId + ")"} />
          ))}
          {lay.linePath && (
            <path className="q-area-chart__line" d={lay.linePath} />
          )}
          {lay.showDots &&
            lay.points.map(
              (p) =>
                p.finite && (
                  <circle
                    key={p.index}
                    className="q-area-chart__dot"
                    cx={p.x}
                    cy={p.y}
                    r={3}
                  />
                ),
            )}
          <line
            className="q-area-chart__axis"
            x1={lay.margins.l}
            x2={lay.margins.l}
            y1={lay.margins.t}
            y2={lay.bottom}
          />
          <line
            className="q-area-chart__axis"
            x1={lay.margins.l}
            x2={lay.margins.l + lay.plotWidth}
            y1={lay.bottom}
            y2={lay.bottom}
          />
          <line
            className="q-area-chart__guide"
            x1={sp.x}
            x2={sp.x}
            y1={sp.y}
            y2={lay.bottom}
          />
          <circle className="q-area-chart__halo" cx={sp.x} cy={sp.y} r={10} />
          <circle className="q-area-chart__dot" cx={sp.x} cy={sp.y} r={4.5} />
          {lay.xTickIndices.map((idx, i, arr) => (
            <text
              key={idx}
              className="q-area-chart__axis-label"
              x={lay.points[idx].x}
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
              {data[idx].label}
            </text>
          ))}
        </svg>

        {active >= 0 && shownIdx === active && (
          <div
            className={cx(
              "q-area-chart__tooltip",
              tip.below && "q-area-chart__tooltip--below",
            )}
            data-q-part="tooltip"
            style={{ left: tip.left, top: sp.y }}
            aria-hidden="true"
          >
            <span className="q-area-chart__tooltip-value">
              {fmt(shown.value)}
            </span>
            <span className="q-area-chart__tooltip-label">{shown.label}</span>
          </div>
        )}
      </div>

      <p id={hintRef} className="q-area-chart__sr" data-q-part="hint">
        Use the left and right arrow keys to inspect values.
      </p>

      <table className="q-area-chart__sr" data-q-part="table">
        <caption>{label + " data"}</caption>
        <thead>
          <tr>
            <th scope="col">Label</th>
            <th scope="col" data-numeric>
              Value
            </th>
          </tr>
        </thead>
        <tbody>
          {chartTableRows(data, fmt).map((row, i) => (
            <tr key={i}>
              <th scope="row">{row.label}</th>
              <td data-numeric>{row.text}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
