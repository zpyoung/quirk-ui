import { ArrowDown, ArrowUp, DollarSign, UserPlus, Users } from "lucide-react";
import type { Style } from "./styles";
import "./insights.css";

// One deterministic series drives every chart kind, so variants differ only in rendering.
const DATA = [18, 22, 19, 26, 23, 30, 27, 34, 31, 38, 36, 44];
const X_LABELS = ["Feb 24", "Mar 10", "Mar 24", "Apr 7", "Apr 21", "May 5"];
const W = 600,
  H = 180,
  BASE = 164,
  TOP = 16,
  MAX = 48,
  X0 = 16,
  X1 = 584;
const y = (v: number) => BASE - (v / MAX) * (BASE - TOP);
const pts = DATA.map(
  (v, i) => [X0 + (i * (X1 - X0)) / (DATA.length - 1), y(v)] as const,
);
const linePath = pts.map((p, i) => `${i ? "L" : "M"}${p[0]} ${p[1]}`).join(" ");
const stepPath = pts.reduce(
  (d, p, i) =>
    i ? `${d} L${p[0]} ${pts[i - 1][1]} L${p[0]} ${p[1]}` : `M${p[0]} ${p[1]}`,
  "",
);
const areaPath = `${linePath} L${X1} ${BASE} L${X0} ${BASE} Z`;
const barW = ((X1 - X0) / (DATA.length - 1)) * 0.62;

const METRICS = [
  { label: "Active users", value: "44,218", delta: 12.4, Icon: Users },
  { label: "Signups", value: "1,842", delta: -2.1, Icon: UserPlus },
  { label: "Revenue", value: "$96,430", delta: 8.7, Icon: DollarSign },
];
const SOURCES = [
  { name: "Organic search", sessions: "18,160", share: 41.1 },
  { name: "Direct", sessions: "12,170", share: 27.5 },
  { name: "Referral", sessions: "8,180", share: 18.5 },
  { name: "Social", sessions: "5,708", share: 12.9 },
];
const maxShare = Math.max(...SOURCES.map((s) => s.share));

function Delta({ value, mode }: { value: number; mode: string }) {
  const abs = `${Math.abs(value).toFixed(1)}%`;
  const signed = `${value > 0 ? "+" : "−"}${abs}`;
  const cls = `ins-delta ${value > 0 ? "pos" : "neg"}`;
  if (mode === "arrow")
    return (
      <span className={cls}>
        {value > 0 ? <ArrowUp size={12} /> : <ArrowDown size={12} />}
        {abs}
      </span>
    );
  if (mode === "text")
    return (
      <span className={cls}>
        <b>{abs}</b>
        <span className="ins-delta-word">{value > 0 ? "higher" : "lower"}</span>
      </span>
    );
  return <span className={cls}>{signed}</span>;
}

export default function Insights({ style }: { style: Style }) {
  const chartKind = style.chartKind ?? "area";
  const grid = style.chartGrid ?? "horizontal";
  const metricLayout = style.metricLayout ?? "tiles";
  const tableStyle = style.tableStyle ?? "rules";
  const delta = style.delta ?? "tint";
  return (
    <article
      className="insights"
      data-chart={chartKind}
      data-grid={grid}
      data-metric={metricLayout}
      data-table={tableStyle}
      data-delta={delta}
    >
      <div className="ins-head">
        <div>
          <p className="ins-eyebrow">Analytics</p>
          <h2>Traffic overview</h2>
        </div>
        <span className="ins-period">Last 12 weeks</span>
      </div>

      <section className="ins-metrics" aria-label="Key metrics">
        {METRICS.map((m) => (
          <div className="ins-metric" key={m.label}>
            <span className="ins-m-label">
              <span className="ins-icon">
                <m.Icon size={13} />
              </span>
              {m.label}
            </span>
            <span className="ins-m-value">{m.value}</span>
            <Delta value={m.delta} mode={delta} />
          </div>
        ))}
      </section>

      <section className="ins-chartsec" aria-label="Sessions chart">
        <div className="ins-secthead">
          <h3>Sessions</h3>
          <span>Peak 44.2k · week of May 12</span>
        </div>
        <div className="ins-chartwrap">
          <svg
            className="ins-chart"
            viewBox={`0 0 ${W} ${H}`}
            preserveAspectRatio="none"
            role="img"
            aria-label="Sessions trend over the last 12 weeks"
          >
            {grid !== "none" && (
              <g className="ins-grid">
                {[0, 16, 32, 48].map((v) => (
                  <line key={v} x1={X0} x2={X1} y1={y(v)} y2={y(v)} />
                ))}
                {grid === "both" &&
                  pts.map((p, i) => (
                    <line
                      key={i}
                      className="ins-v"
                      x1={p[0]}
                      x2={p[0]}
                      y1={y(MAX)}
                      y2={BASE}
                    />
                  ))}
              </g>
            )}
            <line className="ins-axis" x1={X0} x2={X1} y1={BASE} y2={BASE} />
            {chartKind === "bar" &&
              pts.map((p, i) => (
                <rect
                  key={i}
                  className="ins-bar"
                  x={p[0] - barW / 2}
                  y={p[1]}
                  width={barW}
                  height={BASE - p[1]}
                  rx={5}
                />
              ))}
            {chartKind === "area" && <path className="ins-area" d={areaPath} />}
            {chartKind !== "bar" && (
              <path
                className="ins-line"
                d={chartKind === "step" ? stepPath : linePath}
              />
            )}
            {chartKind !== "bar" && (
              <g className="ins-dots">
                {pts.map((p, i) => (
                  <circle
                    key={i}
                    cx={p[0]}
                    cy={p[1]}
                    r={chartKind === "step" ? 3 : 3.6}
                  />
                ))}
              </g>
            )}
          </svg>
        </div>
        <div className="ins-xlabels" aria-hidden="true">
          {X_LABELS.map((l) => (
            <span key={l}>{l}</span>
          ))}
        </div>
      </section>

      <section className="ins-tablesec" aria-label="Traffic sources">
        <div className="ins-secthead">
          <h3>Traffic sources</h3>
          <span>44,218 sessions</span>
        </div>
        <table className="ins-table">
          <thead>
            <tr>
              <th scope="col">Source</th>
              <th scope="col" className="num">
                Sessions
              </th>
              <th scope="col">Share</th>
            </tr>
          </thead>
          <tbody>
            {SOURCES.map((s) => (
              <tr key={s.name}>
                <td className="src">{s.name}</td>
                <td className="num">{s.sessions}</td>
                <td>
                  <span className="ins-share">
                    <span className="ins-sharebar">
                      <i style={{ width: `${(s.share / maxShare) * 100}%` }} />
                    </span>
                    {s.share.toFixed(1)}%
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </article>
  );
}
