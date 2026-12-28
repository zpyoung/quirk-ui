import { useId, type CSSProperties } from "react";
import {
  Box,
  Hand,
  Minus,
  MousePointer2,
  Plus,
  Store,
  Truck,
  Zap,
} from "lucide-react";
import type { Style } from "./styles";
import "./flowchart.css";

type Layout = NonNullable<Style["layout"]>;
type DiagramStyle = Pick<
  Style,
  "layout" | "grid" | "nodeShape" | "edgeStyle" | "ports" | "nodeColor"
> & {
  connectors?: NonNullable<Style["connectors"]> | "straight";
};
type Point = [number, number];
type Route = {
  start: Point;
  end: Point;
  label?: Point;
  verticalStart: boolean;
};
type Diagram = {
  nodes: Point[];
  decision: Point;
  lead: string;
  routes: Route[];
};

// Each split or join is a single quarter turn. Both treatments share the same ports.
const diagrams: Record<Layout, Diagram> = {
  horizontal: {
    nodes: [
      [62, 180],
      [326, 78],
      [326, 282],
      [458, 180],
    ],
    decision: [194, 180],
    lead: "M110 180 H135",
    routes: [
      {
        start: [194, 146],
        end: [273, 78],
        label: [215, 94],
        verticalStart: true,
      },
      {
        start: [194, 214],
        end: [273, 282],
        label: [215, 266],
        verticalStart: true,
      },
      { start: [374, 78], end: [458, 145], verticalStart: false },
      { start: [374, 282], end: [458, 215], verticalStart: false },
    ],
  },
  vertical: {
    nodes: [
      [260, 36],
      [124, 228],
      [396, 228],
      [260, 324],
    ],
    decision: [260, 130],
    lead: "M260 66 V91",
    routes: [
      {
        start: [206, 130],
        end: [124, 193],
        label: [152, 152],
        verticalStart: false,
      },
      {
        start: [314, 130],
        end: [396, 193],
        label: [368, 152],
        verticalStart: false,
      },
      { start: [124, 258], end: [207, 324], verticalStart: true },
      { start: [396, 258], end: [313, 324], verticalStart: true },
    ],
  },
};
const steps = [
  { title: "New order", Icon: Zap },
  { title: "Reserve", Icon: Box },
  { title: "Transfer", Icon: Store },
  { title: "Ship", Icon: Truck },
];
const allPorts: Point[] = [
  [0, 30],
  [0, -30],
  [48, 0],
  [-48, 0],
];
const connectedPorts: Record<Layout, Point[][]> = {
  horizontal: [
    [[48, 0]],
    [
      [-48, 0],
      [48, 0],
    ],
    [
      [-48, 0],
      [48, 0],
    ],
    [[-48, 0]],
  ],
  vertical: [
    [[0, 30]],
    [
      [0, -30],
      [0, 30],
    ],
    [
      [0, -30],
      [0, 30],
    ],
    [[0, -30]],
  ],
};
const categoryColors = ["#7c3aed", "#0f766e", "#b45309", "#be185d"];
function route(
  { start: [x, y], end: [a, b], verticalStart }: Route,
  connectors: NonNullable<DiagramStyle["connectors"]>,
) {
  if (connectors === "straight") return `M${x} ${y} L${a} ${b}`;
  const corner = verticalStart ? `${x} ${b}` : `${a} ${y}`;
  return `M${x} ${y} ${connectors === "curve" ? "Q" : "L"}${corner} ${a} ${b}`;
}
export default function Flowchart({
  layout = "vertical",
  connectors = "curve",
  grid = "dots",
  nodeShape = "card",
  edgeStyle = "solid",
  ports = "all",
  nodeColor = "accent",
}: DiagramStyle) {
  const id = useId();
  const { nodes, decision, lead, routes: baseRoutes } = diagrams[layout];
  const routes =
    connectors === "straight" && layout === "vertical"
      ? baseRoutes.map((edge, i) =>
          edge.label
            ? {
                ...edge,
                label: [
                  edge.label[0] + (i === 0 ? -12 : 12),
                  edge.label[1] - 14,
                ] as Point,
              }
            : edge,
        )
      : baseRoutes;
  return (
    <div
      className={`qu-flow grid-${grid} shape-${nodeShape} color-${nodeColor}`}
      role="img"
      aria-label="Order routing: check stock, then reserve locally or transfer before shipping."
    >
      <div className="flow-bar" aria-hidden="true">
        <span>
          <MousePointer2 />
          <Hand />
          <Plus />
        </span>
        <b>Order routing</b>
        <span>
          <Minus />
          85%
          <Plus />
        </span>
      </div>
      <svg className="diagram" viewBox="0 0 520 360" aria-hidden="true">
        <defs>
          {["default", "accent"].map((kind) => (
            <marker
              id={id + kind}
              key={kind}
              viewBox="0 0 8 8"
              refX="7"
              refY="4"
              markerWidth="5"
              markerHeight="5"
              orient="auto"
            >
              <path
                fill={kind === "accent" ? "var(--accent)" : "var(--muted)"}
                d="M0 0L8 4L0 8Z"
              />
            </marker>
          ))}
        </defs>
        <g
          stroke="var(--muted)"
          fill="none"
          strokeWidth={edgeStyle === "heavy" ? 3.4 : 1.8}
          strokeDasharray={edgeStyle === "dash" ? "7 6" : undefined}
          strokeLinejoin="round"
          markerEnd={`url(#${id}default)`}
        >
          <path d={lead} />
          {routes.map((edge, i) => (
            <path
              key={i}
              d={route(edge, connectors)}
              stroke={i === 0 ? "var(--accent)" : undefined}
              markerEnd={i === 0 ? `url(#${id}accent)` : undefined}
            />
          ))}
        </g>
        <g transform={`translate(${decision})`}>
          <path
            fill="var(--surface)"
            stroke="var(--muted)"
            d="M0 -34L54 0L0 34L-54 0Z"
          />
          <text y="4">In stock?</text>
        </g>
        {routes.map(
          ({ label }, i) =>
            label && (
              <g key={i} transform={`translate(${label})`}>
                <rect
                  x="-17"
                  y="-10"
                  width="34"
                  height="20"
                  rx="10"
                  fill="var(--surface)"
                  stroke="var(--line)"
                />
                <text y="4" fontSize="11">
                  {i === 0 ? "Yes" : "No"}
                </text>
              </g>
            ),
        )}
        {steps.map(({ title, Icon }, i) => {
          const nodePorts =
            ports === "hidden"
              ? []
              : ports === "connected"
                ? connectedPorts[layout][i]
                : allPorts;
          return (
            <g
              key={title}
              transform={`translate(${nodes[i]})`}
              className={`flow-node ${i === 0 ? "trigger" : i === 1 ? "selected" : ""}`}
              style={{ "--node": categoryColors[i] } as CSSProperties}
            >
              {nodeShape === "tile" ? (
                <path
                  className="flow-shape"
                  d="M-32 -30H32L48 -14V14L32 30H-32L-48 14V-14Z"
                />
              ) : (
                <rect
                  className="flow-shape"
                  x="-48"
                  y="-30"
                  width="96"
                  height="60"
                />
              )}
              <Icon x={-8} y={-19} />
              <text y={17}>{title}</text>
              {nodePorts.map(([x, y]) => (
                <circle
                  key={`${x},${y}`}
                  cx={x}
                  cy={y}
                  r="3"
                  fill="var(--surface)"
                  stroke="var(--muted)"
                />
              ))}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
