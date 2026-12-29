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
  buildScatterLayout,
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
  type ScatterLayoutPoint,
  type ScatterPoint,
} from "@zpyoung/quirk-core";
import { cx } from "../cx";

export type ScatterChartPoint = ScatterPoint;
export type { ScatterActiveDetail, ScatterPoint };

export type ScatterChartProps = Omit<
  ComponentPropsWithoutRef<"div">,
  "children" | "aria-label" | "aria-labelledby"
> & {
  label: string;
  data: readonly ScatterPoint[];
  xLabel?: string;
  yLabel?: string;
  formatValue?: (value: number) => string;
  onActiveChange?: (detail: ScatterActiveDetail | null) => void;
  ref?: Ref<HTMLDivElement>;
};

const CHART_HEIGHT = 220;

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

function ScatterMarker({
  point,
  active,
}: {
  point: ScatterLayoutPoint;
  active?: boolean;
}) {
  const common = {
    className: active
      ? "q-scatter-chart__marker q-scatter-chart__marker--active"
      : "q-scatter-chart__marker",
    "data-q-part": active ? undefined : "marker",
    "data-point-id": point.id,
    "data-group": point.group,
    "data-shape": point.shape,
    "data-state": active ? "active" : undefined,
  };
  if (point.shape === "circle")
    return <circle {...common} cx={point.x} cy={point.y} r={4} />;
  if (point.shape === "square")
    return (
      <rect {...common} x={point.x - 4} y={point.y - 4} width={8} height={8} />
    );
  return <path {...common} d={markerPath(point)} />;
}

export function ScatterChart({
  label,
  data,
  xLabel = "X",
  yLabel = "Y",
  formatValue,
  onActiveChange,
  className,
  ref,
  ...rest
}: ScatterChartProps) {
  const fmt = formatValue ?? formatChartValue;
  const hintId = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const hintRef = "q-scatter-hint-" + hintId;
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

  const points = data ?? [];
  const defaultIdx = points.reduce(
    (found, point, i) => (scatterPointFinite(point) ? i : found),
    -1,
  );
  const shownIdx =
    active >= 0 && points.length > active && scatterPointFinite(points[active])
      ? active
      : defaultIdx;
  const lay = useMemo(
    () =>
      buildScatterLayout(points, plotWidth, {
        height: CHART_HEIGHT,
        formatValue,
      }),
    [points, formatValue, plotWidth],
  );

  const activate = (idx: number) => {
    if (0 > idx || idx === active) return;
    setActive(idx);
    onActiveChange?.(scatterActiveDetail(points[idx]));
  };

  const clearActive = () => {
    if (active === -1) return;
    setActive(-1);
    onActiveChange?.(null);
  };

  const onPointer = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!lay) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width === 0) return;
    const found = nearestScatterIndex(
      lay.points,
      e.clientX - rect.left,
      e.clientY - rect.top,
      active,
    );
    if (found >= 0) activate(found);
  };

  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const next = scatterIndexForKey(points, shownIdx, e.key);
    if (next === null) return;
    e.preventDefault();
    if (next !== active) activate(next);
    else setActive(next);
  };

  if (!lay || shownIdx === -1) {
    return (
      <div
        ref={ref}
        className={cx("q-scatter-chart", className)}
        data-q-component="ScatterChart"
        data-q-part="root"
        data-state="empty"
        {...rest}
      >
        <div
          className="q-scatter-chart__empty"
          data-q-part="empty"
          role="img"
          aria-label={label + ": no data"}
        >
          <p>No data available</p>
        </div>
      </div>
    );
  }

  const shown = points[shownIdx];
  const sp = lay.points[shownIdx];
  const W = plotWidth;
  const H = CHART_HEIGHT;
  const tip = tooltipPlacement(sp, W);
  const inspected = active >= 0 && shownIdx === active;
  const shownText = scatterPointText(shown, { formatValue, xLabel, yLabel });
  const tooltipWho = scatterGroup(shown)
    ? scatterDisplayLabel(shown) + " (" + scatterGroup(shown) + ")"
    : scatterDisplayLabel(shown);

  return (
    <div
      ref={ref}
      className={cx("q-scatter-chart", className)}
      data-q-component="ScatterChart"
      data-q-part="root"
      data-state="ready"
      {...rest}
    >
      <div
        ref={measureRef}
        className="q-scatter-chart__plot"
        tabIndex={0}
        role="slider"
        aria-label={label}
        aria-describedby={hintRef}
        aria-orientation="horizontal"
        aria-valuemin={0}
        aria-valuemax={points.length - 1}
        aria-valuenow={shownIdx}
        aria-valuetext={shownText}
        data-q-part="plot"
        onPointerMove={onPointer}
        onPointerDown={onPointer}
        onPointerLeave={clearActive}
        onBlur={clearActive}
        onKeyDown={onKeyDown}
      >
        <svg
          className="q-scatter-chart__svg"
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
                className="q-scatter-chart__grid-h"
                x1={lay.margins.l}
                x2={lay.margins.l + lay.plotWidth}
                y1={t.y}
                y2={t.y}
              />
              <text
                className="q-scatter-chart__axis-label"
                x={lay.margins.l - 8}
                y={t.y}
                textAnchor="end"
                dominantBaseline="middle"
              >
                {t.label}
              </text>
            </g>
          ))}
          {lay.xTicks.map((t) => (
            <line
              key={t.value}
              className="q-scatter-chart__grid-v"
              x1={t.x}
              x2={t.x}
              y1={lay.margins.t}
              y2={lay.bottom}
            />
          ))}
          <line
            className="q-scatter-chart__axis"
            x1={lay.margins.l}
            x2={lay.margins.l}
            y1={lay.margins.t}
            y2={lay.bottom}
          />
          <line
            className="q-scatter-chart__axis"
            x1={lay.margins.l}
            x2={lay.margins.l + lay.plotWidth}
            y1={lay.bottom}
            y2={lay.bottom}
          />
          <line
            className="q-scatter-chart__guide"
            x1={sp.x}
            x2={sp.x}
            y1={sp.y}
            y2={lay.bottom}
          />
          <line
            className="q-scatter-chart__guide"
            x1={lay.margins.l}
            x2={sp.x}
            y1={sp.y}
            y2={sp.y}
          />
          {lay.points.map(
            (p) => p.finite && <ScatterMarker key={p.index} point={p} />,
          )}
          {inspected && (
            <circle
              className="q-scatter-chart__halo"
              cx={sp.x}
              cy={sp.y}
              r={10}
            />
          )}
          {inspected && <ScatterMarker point={sp} active />}
          {lay.xTicks.map((t, i, arr) => (
            <text
              key={t.value}
              className="q-scatter-chart__axis-label"
              x={t.x}
              y={lay.bottom + 16}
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
              {t.label}
            </text>
          ))}
          <text
            className="q-scatter-chart__axis-title"
            x={lay.margins.l + lay.plotWidth / 2}
            y={H - 4}
            textAnchor="middle"
          >
            {xLabel}
          </text>
          <text
            className="q-scatter-chart__axis-title"
            transform={
              "rotate(-90 13 " + (lay.margins.t + lay.plotHeight / 2) + ")"
            }
            x={13}
            y={lay.margins.t + lay.plotHeight / 2}
            textAnchor="middle"
          >
            {yLabel}
          </text>
        </svg>
        {inspected && (
          <div
            className={cx(
              "q-scatter-chart__tooltip",
              tip.below && "q-scatter-chart__tooltip--below",
            )}
            data-q-part="tooltip"
            style={{ left: tip.left, top: sp.y }}
            aria-hidden="true"
          >
            <span className="q-scatter-chart__tooltip-value">
              {xLabel + " " + fmt(shown.x) + ", " + yLabel + " " + fmt(shown.y)}
            </span>
            <span className="q-scatter-chart__tooltip-label">{tooltipWho}</span>
          </div>
        )}
      </div>
      {lay.groups.length > 1 && (
        <ul className="q-scatter-chart__legend" data-q-part="legend">
          {lay.groups.map((g) => (
            <li key={g.key || "ungrouped"}>
              <span
                className="q-scatter-chart__legend-swatch"
                data-shape={g.shape}
                aria-hidden="true"
              />
              {g.label}
            </li>
          ))}
        </ul>
      )}
      <p id={hintRef} className="q-scatter-chart__sr" data-q-part="hint">
        Use the left and right arrow keys to inspect points. Coincident points
        are reached one at a time in data order.
      </p>
      <table className="q-scatter-chart__sr" data-q-part="table">
        <caption>{label + " data"}</caption>
        <thead>
          <tr>
            <th scope="col">Point</th>
            <th scope="col">Group</th>
            <th scope="col" data-numeric>
              {xLabel}
            </th>
            <th scope="col" data-numeric>
              {yLabel}
            </th>
          </tr>
        </thead>
        <tbody>
          {scatterTableRows(points, { formatValue, xLabel, yLabel }).map(
            (row, i) => (
              <tr key={i} data-point-id={row.id}>
                <th scope="row">{row.label}</th>
                <td>{row.group}</td>
                <td data-numeric>{row.xText}</td>
                <td data-numeric>{row.yText}</td>
              </tr>
            ),
          )}
        </tbody>
      </table>
    </div>
  );
}
