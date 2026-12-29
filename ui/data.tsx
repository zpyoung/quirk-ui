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
import { cx } from "./cx";

/* ------------------------------- Metric ------------------------------ */

export type MetricProps = Omit<ComponentPropsWithoutRef<"div">, "children"> & {
  label: string;
  value: ReactNode;
  /** Percentage change; positive reads "higher", negative "lower". */
  change?: number;
  ref?: Ref<HTMLDivElement>;
};

const pctFmt = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });

function deltaParts(change: number) {
  const abs = Math.abs(change);
  const rounded = Math.round(abs * 10) / 10;
  const shown =
    rounded === 0 && abs > 0
      ? String(Number(abs.toFixed(2)))
      : pctFmt.format(abs);
  if (change > 0) return { amount: `${shown}%`, word: "higher", kind: "pos" };
  if (change < 0) return { amount: `${shown}%`, word: "lower", kind: "neg" };
  return { amount: `${shown}%`, word: "unchanged", kind: "flat" };
}

export function Metric({
  label,
  value,
  change,
  className,
  ref,
  ...rest
}: MetricProps) {
  const delta =
    change !== undefined && Number.isFinite(change) ? deltaParts(change) : null;
  return (
    <div ref={ref} className={cx("q-metric", className)} {...rest}>
      <span className="q-metric__label">{label}</span>
      <span className="q-metric__value">{value}</span>
      {delta && (
        <span
          className={cx("q-metric__delta", `q-metric__delta--${delta.kind}`)}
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
  children?: ReactNode;
  ref?: Ref<HTMLTableElement>;
};

export function Table({
  caption,
  children,
  className,
  ref,
  ...rest
}: TableProps) {
  const captionId = useId();
  return (
    <div
      className="q-table-wrap"
      tabIndex={0}
      role="region"
      aria-labelledby={captionId}
    >
      <table ref={ref} className={cx("q-table", className)} {...rest}>
        <caption id={captionId}>{caption}</caption>
        {children}
      </table>
    </div>
  );
}

/* ------------------------------ AreaChart ---------------------------- */

export type AreaChartPoint = { label: string; value: number };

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
const valueFmt = new Intl.NumberFormat(undefined, {
  maximumFractionDigits: 2,
});
const tickFmt = new Intl.NumberFormat(undefined, {
  notation: "compact",
  maximumFractionDigits: 1,
});
const fmtValueDefault = (v: number) => valueFmt.format(v);
const fmtTickDefault = (v: number) => tickFmt.format(v);

type Pt = { x: number; y: number; finite: boolean };

/** Round-number ticks covering [min, max]; expands flat ranges. */
function niceTicks(min: number, max: number) {
  let lo = min;
  let hi = max;
  if (lo === hi) {
    const pad = Math.abs(lo) * 0.1 || 1;
    lo -= pad;
    hi += pad;
  }
  const raw = (hi - lo) / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const norm = raw / mag;
  const step = (norm < 1.5 ? 1 : norm < 3.5 ? 2 : norm < 7.5 ? 5 : 10) * mag;
  const start = Math.floor(lo / step) * step;
  const end = Math.ceil(hi / step) * step;
  // Count intervals instead of accumulating floats; adding a sub-ULP step may never advance.
  const count = Math.round((end - start) / step);
  const ticks = Array.from({ length: count + 1 }, (_, i) => start + i * step);
  return { lo: start, hi: end, ticks, step };
}

export function AreaChart({
  label,
  data,
  formatValue,
  className,
  ref,
  ...rest
}: AreaChartProps) {
  const fmt = formatValue ?? fmtValueDefault;
  const hintId = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const gradId = `q-area-grad-${hintId}`;
  const hintRef = `q-area-hint-${hintId}`;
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

  const defaultIdx = useMemo(() => {
    for (let i = data.length - 1; i >= 0; i--)
      if (Number.isFinite(data[i].value)) return i;
    return -1;
  }, [data]);

  const finiteAt = (i: number) =>
    i >= 0 && i < data.length && Number.isFinite(data[i].value);

  const shownIdx = active >= 0 && finiteAt(active) ? active : defaultIdx;

  const geom = useMemo(() => {
    if (data.length === 0) return null;
    let min = Infinity;
    let max = -Infinity;
    for (const p of data) {
      if (!Number.isFinite(p.value)) continue;
      if (p.value < min) min = p.value;
      if (p.value > max) max = p.value;
    }
    if (!Number.isFinite(min)) return null;

    const { lo, hi, ticks, step } = niceTicks(min, max);
    let fmtTick: (v: number) => string;
    if (formatValue) fmtTick = formatValue;
    else if (step >= 1000) fmtTick = fmtTickDefault;
    else {
      const dec = step >= 1 ? 0 : Math.min(6, Math.ceil(-Math.log10(step)));
      const plain = new Intl.NumberFormat(undefined, {
        minimumFractionDigits: dec,
        maximumFractionDigits: dec,
      });
      fmtTick = (v) => plain.format(v);
    }
    const tickLabels = ticks.map((v) => fmtTick(v));
    const maxLabel = tickLabels.reduce((a, s) => Math.max(a, s.length), 0);
    const m = {
      l: Math.min(76, Math.max(34, maxLabel * 6.2 + 12)),
      r: 10,
      t: 12,
      b: 28,
    };
    const pw = Math.max(40, plotWidth - m.l - m.r);
    const ph = Math.max(40, CHART_HEIGHT - m.t - m.b);
    const n = data.length;
    const bottom = m.t + ph;
    const xFor = (i: number) =>
      n === 1 ? m.l + pw / 2 : m.l + (i / (n - 1)) * pw;
    const yFor = (v: number) => m.t + ((hi - v) / (hi - lo)) * ph;

    const points: Pt[] = data.map((p, i) => ({
      x: xFor(i),
      y: Number.isFinite(p.value) ? yFor(p.value) : bottom,
      finite: Number.isFinite(p.value),
    }));

    let linePath = "";
    const areaPaths: string[] = [];
    let seg: Pt[] = [];
    const flush = () => {
      if (!seg.length) return;
      const path = seg
        .map(
          (p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`,
        )
        .join(" ");
      linePath += path;
      if (seg.length > 1)
        areaPaths.push(`${path} V${bottom} H${seg[0].x.toFixed(1)} Z`);
      seg = [];
    };
    for (const p of points) {
      if (p.finite) seg.push(p);
      else flush();
    }
    flush();

    const xCount = Math.min(n, plotWidth < 340 ? 3 : plotWidth < 480 ? 4 : 5);
    const xTicks =
      n === 1
        ? [0]
        : Array.from({ length: xCount }, (_, i) =>
            Math.round((i / (xCount - 1)) * (n - 1)),
          ).filter((v, i, a) => a.indexOf(v) === i);

    return {
      m,
      pw,
      ph,
      bottom,
      points,
      ticks,
      tickLabels,
      xTicks,
      linePath,
      areaPaths,
      lo,
      hi,
      showDots: points.filter((p) => p.finite).length <= 20,
    };
  }, [data, formatValue, plotWidth]);

  const nearestFinite = (idx: number) => {
    if (finiteAt(idx)) return idx;
    for (let d = 1; d < data.length; d++) {
      if (finiteAt(idx - d)) return idx - d;
      if (finiteAt(idx + d)) return idx + d;
    }
    return -1;
  };

  const onPointer = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!geom || data.length === 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width === 0) return;
    const fx = Math.min(
      1,
      Math.max(0, (e.clientX - rect.left - geom.m.l) / geom.pw),
    );
    const found = nearestFinite(Math.round(fx * (data.length - 1)));
    if (found >= 0) setActive(found);
  };

  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (shownIdx < 0) return;
    const n = data.length;
    const stepIdx = Math.max(1, Math.round(n / 10));
    let next = shownIdx;
    const move = (dir: number, by: number) => {
      let i = shownIdx;
      for (let s = 0; s < by; s++) {
        let j = i + dir;
        while (j >= 0 && j < n && !finiteAt(j)) j += dir;
        if (j < 0 || j >= n) break;
        i = j;
      }
      return i;
    };
    switch (e.key) {
      case "ArrowLeft":
      case "ArrowDown":
        next = move(-1, 1);
        break;
      case "ArrowRight":
      case "ArrowUp":
        next = move(1, 1);
        break;
      case "PageDown":
        next = move(-1, stepIdx);
        break;
      case "PageUp":
        next = move(1, stepIdx);
        break;
      case "Home": {
        let i = 0;
        while (i < n && !finiteAt(i)) i++;
        next = i;
        break;
      }
      case "End":
        next = defaultIdx;
        break;
      default:
        return;
    }
    e.preventDefault();
    if (next >= 0) setActive(next);
  };

  if (!geom || shownIdx < 0) {
    return (
      <figure ref={ref} className={cx("q-area-chart", className)} {...rest}>
        <div
          className="q-area-chart__empty"
          role="img"
          aria-label={`${label}: no data`}
        >
          <p>No data available</p>
        </div>
      </figure>
    );
  }

  const shown = data[shownIdx];
  const sp = geom.points[shownIdx];
  const W = plotWidth;
  const H = CHART_HEIGHT;
  const tipLeft = Math.min(Math.max(sp.x, 56), Math.max(56, W - 56));
  const tipBelow = sp.y < 56;
  const { showDots } = geom;

  return (
    <figure ref={ref} className={cx("q-area-chart", className)} {...rest}>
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
        aria-valuetext={`${shown.label}: ${fmt(shown.value)}`}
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
          viewBox={`0 0 ${W} ${H}`}
          aria-hidden="true"
          focusable="false"
        >
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" className="q-area-chart__grad-top" />
              <stop offset="55%" className="q-area-chart__grad-mid" />
              <stop offset="100%" className="q-area-chart__grad-bottom" />
            </linearGradient>
          </defs>

          {geom.ticks.map((v, i) => {
            const y =
              geom.m.t + ((geom.hi - v) / (geom.hi - geom.lo)) * geom.ph;
            return (
              <g key={i}>
                <line
                  className="q-area-chart__grid-h"
                  x1={geom.m.l}
                  x2={geom.m.l + geom.pw}
                  y1={y}
                  y2={y}
                />
                <text
                  className="q-area-chart__axis-label"
                  x={geom.m.l - 8}
                  y={y}
                  textAnchor="end"
                  dominantBaseline="middle"
                >
                  {geom.tickLabels[i]}
                </text>
              </g>
            );
          })}
          {geom.xTicks.map((idx) => (
            <line
              key={idx}
              className="q-area-chart__grid-v"
              x1={geom.points[idx].x}
              x2={geom.points[idx].x}
              y1={geom.m.t}
              y2={geom.bottom}
            />
          ))}

          {geom.areaPaths.map((d, i) => (
            <path key={i} d={d} fill={`url(#${gradId})`} />
          ))}
          {geom.linePath && (
            <path className="q-area-chart__line" d={geom.linePath} />
          )}

          {showDots &&
            geom.points.map(
              (p, i) =>
                p.finite && (
                  <circle
                    key={i}
                    className="q-area-chart__dot"
                    cx={p.x}
                    cy={p.y}
                    r={3}
                  />
                ),
            )}

          <line
            className="q-area-chart__axis"
            x1={geom.m.l}
            x2={geom.m.l}
            y1={geom.m.t}
            y2={geom.bottom}
          />
          <line
            className="q-area-chart__axis"
            x1={geom.m.l}
            x2={geom.m.l + geom.pw}
            y1={geom.bottom}
            y2={geom.bottom}
          />

          <line
            className="q-area-chart__guide"
            x1={sp.x}
            x2={sp.x}
            y1={sp.y}
            y2={geom.bottom}
          />
          <circle className="q-area-chart__halo" cx={sp.x} cy={sp.y} r={10} />
          <circle className="q-area-chart__dot" cx={sp.x} cy={sp.y} r={4.5} />

          {geom.xTicks.map((idx, i, arr) => (
            <text
              key={idx}
              className="q-area-chart__axis-label"
              x={geom.points[idx].x}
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

        {active >= 0 && (
          <div
            className={cx(
              "q-area-chart__tooltip",
              tipBelow && "q-area-chart__tooltip--below",
            )}
            style={{ left: tipLeft, top: sp.y }}
            aria-hidden="true"
          >
            <span className="q-area-chart__tooltip-value">
              {fmt(shown.value)}
            </span>
            <span className="q-area-chart__tooltip-label">{shown.label}</span>
          </div>
        )}
      </div>

      <p id={hintRef} className="q-area-chart__sr">
        Use the left and right arrow keys to inspect values.
      </p>

      <table className="q-area-chart__sr">
        <caption>{`${label} data`}</caption>
        <thead>
          <tr>
            <th scope="col">Label</th>
            <th scope="col" data-numeric>
              Value
            </th>
          </tr>
        </thead>
        <tbody>
          {data.map((p, i) => (
            <tr key={i}>
              <th scope="row">{p.label}</th>
              <td data-numeric>
                {Number.isFinite(p.value) ? fmt(p.value) : "—"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
