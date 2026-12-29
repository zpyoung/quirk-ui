import {
  useMemo,
  useState,
  type ComponentPropsWithoutRef,
  type Ref,
} from "react";
import {
  buildRadarLayout,
  formatChartValue,
  seriesDashArray,
  type RadarAxis,
  type RadarSeries,
} from "@zpyoung/quirk-core";
import { cx } from "../cx";

export type { RadarAxis, RadarSeries };

export type RadarChartProps = Omit<
  ComponentPropsWithoutRef<"div">,
  "children" | "aria-label" | "aria-labelledby" | "title"
> & {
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
  ref?: Ref<HTMLDivElement>;
};

const SERIES_MODS = 6;

export function RadarChart({
  label,
  axes,
  series,
  rings,
  visibleSeries,
  defaultVisibleSeries,
  formatValue,
  disabled,
  onSeriesChange,
  className,
  ref,
  ...rest
}: RadarChartProps) {
  const [hidden, setHidden] = useState(() => {
    if (defaultVisibleSeries === undefined) return new Set<string>();
    const shown = new Set(defaultVisibleSeries);
    return new Set(series.filter((s) => !shown.has(s.key)).map((s) => s.key));
  });
  const layout = useMemo(
    () => buildRadarLayout({ axes, series }, { rings }),
    [axes, series, rings],
  );
  const visibleKeys = useMemo(() => {
    if (visibleSeries !== undefined) {
      const shown = new Set(visibleSeries);
      return series.filter((s) => shown.has(s.key)).map((s) => s.key);
    }
    return series.filter((s) => !hidden.has(s.key)).map((s) => s.key);
  }, [series, visibleSeries, hidden]);
  const visibleSet = useMemo(() => new Set(visibleKeys), [visibleKeys]);
  const fmt = (value: number, axis: RadarAxis): string =>
    formatValue ? formatValue(value, axis) : formatChartValue(value);

  const toggle = (key: string) => {
    const next = series
      .map((s) => s.key)
      .filter((k) => (k === key ? !visibleSet.has(k) : visibleSet.has(k)));
    if (visibleSeries === undefined)
      setHidden((prev) => {
        const copy = new Set(prev);
        if (copy.has(key)) copy.delete(key);
        else copy.add(key);
        return copy;
      });
    onSeriesChange?.(next);
  };

  if (!layout) {
    return (
      <div
        ref={ref}
        className={cx("q-radar-chart", className)}
        data-q-component="RadarChart"
        data-q-part="root"
        data-state="empty"
        {...rest}
      >
        <div
          className="q-radar-chart__empty"
          data-q-part="empty"
          role="img"
          aria-label={label + ": no data"}
        >
          <p>No data available</p>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={ref}
      className={cx("q-radar-chart", className)}
      data-q-component="RadarChart"
      data-q-part="root"
      data-state="ready"
      {...rest}
    >
      <div
        className="q-radar-chart__plot"
        data-q-part="plot"
        role="img"
        aria-label={label}
      >
        <svg
          className="q-radar-chart__svg"
          width={layout.width}
          height={layout.height}
          viewBox={"0 0 " + layout.width + " " + layout.height}
          aria-hidden="true"
          focusable="false"
          data-q-part="svg"
        >
          {layout.rings.map((ring) => (
            <polygon
              key={ring.fraction}
              className="q-radar-chart__ring"
              data-q-part="ring"
              points={ring.points}
            />
          ))}
          {layout.axes.map((axis) => (
            <line
              key={axis.key}
              className="q-radar-chart__axis"
              data-q-part="axis"
              data-axis-key={axis.key}
              x1={layout.cx}
              y1={layout.cy}
              x2={axis.x}
              y2={axis.y}
            />
          ))}
          {layout.series
            .filter((s) => visibleSet.has(s.key))
            .map((s) => (
              <path
                key={s.key}
                className={cx(
                  "q-radar-chart__series",
                  "q-radar-chart__series--" + (s.index % SERIES_MODS),
                )}
                data-q-part="series"
                data-series-key={s.key}
                strokeDasharray={seriesDashArray(s.index)}
                d={s.path}
              />
            ))}
          {layout.series
            .filter((s) => visibleSet.has(s.key))
            .flatMap((s) =>
              s.points
                .filter((p) => p.available)
                .map((p) => (
                  <circle
                    key={s.key + ":" + p.axisKey}
                    className={cx(
                      "q-radar-chart__dot",
                      "q-radar-chart__dot--" + (s.index % SERIES_MODS),
                    )}
                    data-q-part="dot"
                    data-series-key={s.key}
                    data-axis-key={p.axisKey}
                    cx={p.x as number}
                    cy={p.y as number}
                    r={3}
                  />
                )),
            )}
          {layout.axes.map((axis) => (
            <text
              key={axis.key}
              className="q-radar-chart__axis-label"
              data-q-part="axis-label"
              data-axis-key={axis.key}
              x={axis.labelX}
              y={axis.labelY}
              textAnchor={axis.anchor}
              dominantBaseline="middle"
            >
              {axis.text}
            </text>
          ))}
        </svg>
      </div>
      <div
        className="q-radar-chart__legend"
        data-q-part="legend"
        role="group"
        aria-label="Series"
      >
        {series.map((s, i) => {
          const visible = visibleSet.has(s.key);
          return (
            <button
              key={s.key}
              type="button"
              className={cx(
                "q-radar-chart__legend-item",
                "q-radar-chart__legend-item--" + (i % SERIES_MODS),
                !visible && "q-radar-chart__legend-item--hidden",
              )}
              data-q-part="legend-item"
              data-series-key={s.key}
              data-state={visible ? "visible" : "hidden"}
              aria-pressed={visible}
              disabled={disabled || undefined}
              onClick={() => toggle(s.key)}
            >
              <span
                className={cx(
                  "q-radar-chart__legend-swatch",
                  "q-radar-chart__legend-swatch--" + (i % SERIES_MODS),
                )}
                data-q-part="legend-swatch"
                aria-hidden="true"
              />
              {s.label}
            </button>
          );
        })}
      </div>
      <div
        className="q-radar-chart__table-wrap"
        data-q-part="table-wrap"
        tabIndex={0}
        role="region"
        aria-label={label + " data table"}
      >
        <table className="q-radar-chart__table" data-q-part="table">
          <caption data-q-part="caption">{label + " data"}</caption>
          <thead>
            <tr>
              <th scope="col">Series</th>
              {layout.axes.map((axis) => (
                <th
                  key={axis.key}
                  scope="col"
                  data-axis-key={axis.key}
                  data-numeric={true}
                >
                  {axis.text}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {layout.series.map((s) => {
              const visible = visibleSet.has(s.key);
              return (
                <tr
                  key={s.key}
                  className={visible ? undefined : "q-radar-chart__row--hidden"}
                  data-state={visible ? undefined : "hidden"}
                >
                  <th scope="row">{s.label}</th>
                  {s.points.map((p, i) => (
                    <td
                      key={p.axisKey}
                      data-axis-key={p.axisKey}
                      data-numeric={true}
                    >
                      {p.value === null ? "—" : fmt(p.value, axes[i])}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
