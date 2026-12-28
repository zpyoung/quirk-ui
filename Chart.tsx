import {
  useCallback,
  useId,
  useMemo,
  useState,
  type PointerEvent,
  type KeyboardEvent,
} from "react";
import type { Style } from "./styles";
import "./chart.css";

type Period = "7D" | "1M" | "3M" | "1Y";
type Pt = { value: number; date: Date };
type Cfg = {
  count: number;
  days: number;
  start: number;
  seed: number;
  jag: number;
  step: number;
  seas: number;
  events: [number, number, number][];
};

const END = 32480,
  MIN = 10000,
  MAX = 40000;
const END_MS = Date.UTC(2025, 5, 30);

const CONFIGS: { [K in Period]: Cfg } = {
  "7D": {
    count: 56,
    days: 6,
    start: 29680,
    seed: 11,
    jag: 150,
    step: 210,
    seas: 220,
    events: [
      [0.14, -620, 0.05],
      [0.3, 480, 0.045],
      [0.46, -720, 0.05],
      [0.63, 420, 0.04],
      [0.79, -360, 0.04],
      [0.92, 240, 0.035],
    ],
  },
  "1M": {
    count: 84,
    days: 29,
    start: 13840,
    seed: 29,
    jag: 810,
    step: 930,
    seas: 1220,
    events: [
      [0.12, -980, 0.055],
      [0.28, 3760, 0.05],
      [0.44, -3150, 0.05],
      [0.62, 2690, 0.045],
      [0.8, -3540, 0.04],
      [0.93, 1320, 0.035],
    ],
  },
  "3M": {
    count: 84,
    days: 90,
    start: 18320,
    seed: 47,
    jag: 260,
    step: 520,
    seas: 850,
    events: [
      [0.1, -1600, 0.06],
      [0.26, 1450, 0.055],
      [0.42, -1900, 0.055],
      [0.6, 1250, 0.05],
      [0.78, -950, 0.045],
      [0.92, 520, 0.04],
    ],
  },
  "1Y": {
    count: 96,
    days: 364,
    start: 12180,
    seed: 83,
    jag: 300,
    step: 680,
    seas: 1300,
    events: [
      [0.14, -1400, 0.055],
      [0.3, 2100, 0.05],
      [0.47, -2400, 0.05],
      [0.64, 1750, 0.045],
      [0.81, -1300, 0.04],
      [0.93, 650, 0.035],
    ],
  },
};

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildSeries(cfg: Cfg): Pt[] {
  const rand = rng(cfg.seed * 7919 + cfg.count);
  const startMs = END_MS - cfg.days * 86400000;
  let walk = 0;
  const out: Pt[] = [];
  for (let i = 0; i < cfg.count; i++) {
    const t = i / (cfg.count - 1);
    walk = walk * 0.88 + (rand() - 0.48) * cfg.step;
    let v = cfg.start + (END - cfg.start) * Math.pow(t, 0.92);
    v += Math.sin(t * 9.1 + cfg.seed) * cfg.seas * 0.55;
    v += Math.sin(t * 23.7 + cfg.seed * 1.7) * cfg.seas * 0.3;
    for (const [c, amp, w] of cfg.events) {
      const d = (t - c) / w;
      v += amp * Math.exp(-d * d);
    }
    v += walk + (rand() - 0.5) * 2 * cfg.jag;
    v = Math.max(MIN + 250, Math.min(MAX - 250, v));
    out.push({
      value: Math.round(v),
      date: new Date(startMs + t * cfg.days * 86400000),
    });
  }
  for (let k = 1; k <= 4; k++) {
    const idx = cfg.count - 1 - k;
    const blend = Math.pow(1 - k / 5, 2) * 0.8;
    out[idx].value = Math.round(out[idx].value * (1 - blend) + END * blend);
  }
  out[cfg.count - 1].value = END;
  return out;
}

const money = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});
const dayFmt = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

export default function Chart({
  period,
  chartKind = "area",
  chartGrid = "horizontal",
}: { period: string } & Pick<Style, "chartKind" | "chartGrid">) {
  const cfgKey: Period =
    period === "7D" || period === "1M" || period === "3M" || period === "1Y"
      ? period
      : "1M";
  const series = useMemo(() => buildSeries(CONFIGS[cfgKey]), [cfgKey]);
  const [size, setSize] = useState({ w: 640, h: 180 });
  const [hover, setHover] = useState(-1);
  const handleHost = useCallback((el: HTMLDivElement | null) => {
    if (!el || typeof ResizeObserver === "undefined") return;
    const rect = el.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0)
      setSize({ w: rect.width, h: rect.height });
    const ro = new ResizeObserver((entries) => {
      const r = entries[0].contentRect;
      if (r.width > 0 && r.height > 0) setSize({ w: r.width, h: r.height });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const gradId = "qg" + useId().replace(/[^a-zA-Z0-9]/g, "");
  const W = size.w,
    H = size.h;
  const m = { l: 38, r: 8, t: 14, b: 22 };
  const pw = Math.max(40, W - m.l - m.r),
    ph = Math.max(40, H - m.t - m.b);
  const n = series.length;
  const defaultIdx = Math.round(0.68 * (n - 1));
  const activeIdx = hover >= 0 && hover < n ? hover : defaultIdx;
  const xFor = (i: number) => m.l + (i / (n - 1)) * pw;
  const yFor = (v: number) => m.t + ((MAX - v) / (MAX - MIN)) * ph;
  const bottom = m.t + ph;
  const linePath = series
    .map((p, i) => {
      const x = xFor(i).toFixed(1),
        y = yFor(p.value).toFixed(1);
      if (chartKind === "bar") return `M${x} ${bottom}V${y}`;
      if (i === 0) return `M${x} ${y}`;
      return chartKind === "step" ? `H${x}V${y}` : `L${x} ${y}`;
    })
    .join(" ");
  const yTicks = [40000, 30000, 20000, 10000];
  const tickCount = W < 360 ? 4 : W < 560 ? 5 : 6;
  const xTicks = Array.from({ length: tickCount }, (_, i) =>
    Math.round((i / (tickCount - 1)) * (n - 1)),
  );
  const active = series[activeIdx];
  const ax = xFor(activeIdx),
    ay = yFor(active.value);
  const tipLeft = Math.min(Math.max(ax, 56), Math.max(56, W - 56));
  const tipBelow = ay < 54;
  const onMove = (e: PointerEvent) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const fx = (e.clientX - rect.left - m.l) / pw;
    setHover(Math.round(Math.min(1, Math.max(0, fx)) * (n - 1)));
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      setHover(Math.max(0, activeIdx - 1));
    }
    if (e.key === "ArrowRight") {
      e.preventDefault();
      setHover(Math.min(n - 1, activeIdx + 1));
    }
  };
  return (
    <div
      className="qu-chart"
      ref={handleHost}
      tabIndex={0}
      onKeyDown={onKey}
      onPointerLeave={() => setHover(-1)}
      role="img"
      aria-label={
        "Balance chart, " +
        money.format(active.value) +
        " on " +
        dayFmt.format(active.date)
      }
    >
      <svg
        className="qu-chart__svg"
        viewBox={"0 0 " + W + " " + H}
        onPointerMove={onMove}
        onPointerDown={onMove}
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" className="qu-chart__grad-top" />
            <stop offset="55%" className="qu-chart__grad-mid" />
            <stop offset="100%" className="qu-chart__grad-bottom" />
          </linearGradient>
        </defs>
        {yTicks.map((v) => (
          <g key={v}>
            <line
              className="qu-chart__grid-line"
              visibility={chartGrid === "none" ? "hidden" : undefined}
              x1={m.l}
              x2={W - m.r}
              y1={yFor(v)}
              y2={yFor(v)}
            />
            <text
              className="qu-chart__axis-label"
              x={m.l - 8}
              y={yFor(v)}
              textAnchor="end"
              dominantBaseline="middle"
            >
              {"$" + v / 1000 + "k"}
            </text>
          </g>
        ))}
        {chartGrid === "both" &&
          xTicks.map((idx) => (
            <line
              key={idx}
              className="qu-chart__grid-line"
              x1={xFor(idx)}
              x2={xFor(idx)}
              y1={m.t}
              y2={bottom}
            />
          ))}
        {chartKind === "area" && (
          <path
            d={`${linePath} V${bottom} H${m.l} Z`}
            fill={"url(#" + gradId + ")"}
          />
        )}
        <path
          className="qu-chart__line"
          d={linePath}
          style={
            chartKind === "bar" ? { strokeWidth: (pw / n) * 0.72 } : undefined
          }
        />
        <line
          className="qu-chart__guide-line"
          x1={ax}
          x2={ax}
          y1={ay}
          y2={bottom}
        />
        <circle className="qu-chart__halo" cx={ax} cy={ay} r={10} />
        <circle className="qu-chart__dot" cx={ax} cy={ay} r={5} />
        {xTicks.map((idx, i) => (
          <text
            key={idx}
            className="qu-chart__axis-label"
            x={xFor(idx)}
            y={H - 6}
            textAnchor={
              i === 0 ? "start" : i === xTicks.length - 1 ? "end" : "middle"
            }
          >
            {dayFmt.format(series[idx].date)}
          </text>
        ))}
      </svg>
      <div
        className={
          "qu-chart__tooltip" + (tipBelow ? " qu-chart__tooltip--below" : "")
        }
        style={{ left: tipLeft, top: ay }}
      >
        <span className="qu-chart__tooltip-amount">
          {money.format(active.value)}
        </span>
        <span className="qu-chart__tooltip-date">
          {dayFmt.format(active.date)}
        </span>
      </div>
    </div>
  );
}
