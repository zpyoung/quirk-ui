import { useId } from "react";
import { Box, Flag, GitFork, Play, type LucideIcon } from "lucide-react";
import { cx } from "./cx";

export type WorkflowStep = {
  id: string;
  label: string;
  kind: "start" | "action" | "decision" | "end";
  next?: readonly string[];
};

export type WorkflowProps = {
  label: string;
  steps: readonly WorkflowStep[];
};

type Placed = {
  step: WorkflowStep;
  pending: number;
  row: number;
  x: number;
  y: number;
  targets: Placed[];
};
type Edge = { from: Placed; to: Placed };

const CARD_W = 172;
const CARD_H = 64;
const GAP_X = 20;
const GAP_Y = 56;

const KIND_LABEL = {
  start: "Start",
  action: "Action",
  decision: "Decision",
  end: "End",
} as const;

const KIND_ICON = {
  start: Play,
  action: Box,
  decision: GitFork,
  end: Flag,
} as const;
const PORTS = ["top", "right", "bottom", "left"] as const;
function layoutWorkflow(steps: readonly WorkflowStep[]) {
  const nodes = new Map<string, Placed>();
  for (const step of steps) {
    if (!step.id.trim())
      throw new Error("Workflow: every step needs a non-empty id.");
    if (nodes.has(step.id))
      throw new Error(`Workflow: duplicate step id "${step.id}".`);
    nodes.set(step.id, { step, pending: 0, row: 0, x: 0, y: 0, targets: [] });
  }
  const edges: Edge[] = [];
  for (const from of nodes.values()) {
    for (const id of new Set(from.step.next)) {
      const to = nodes.get(id);
      if (!to)
        throw new Error(
          `Workflow: step "${from.step.id}" references unknown step "${id}".`,
        );
      to.pending++;
      from.targets.push(to);
      edges.push({ from, to });
    }
  }
  // A step can join a row once all its predecessors have been placed.
  const placed = [...nodes.values()].filter((n) => !n.pending);
  const rows: Placed[][] = [];
  let columns = 0;
  for (const node of placed) {
    const row = (rows[node.row] ??= []);
    row.push(node);
    columns = Math.max(columns, row.length);
    for (const next of node.targets) {
      next.row = Math.max(node.row + 1, next.row);
      if (--next.pending === 0) placed.push(next);
    }
  }
  if (placed.length !== steps.length)
    throw new Error(
      "Workflow: cycle detected. Steps must form an acyclic graph.",
    );
  for (const row of rows) {
    row.forEach((node, i) => {
      node.x = ((columns - row.length) / 2 + i) * (CARD_W + GAP_X);
      node.y = node.row * (CARD_H + GAP_Y);
    });
  }
  const width = columns * (CARD_W + GAP_X) - GAP_X;
  const height = rows.length * (CARD_H + GAP_Y) - GAP_Y;
  return { placed, edges, width, height };
}
export function Workflow({ label, steps }: WorkflowProps) {
  const markerId = `q-workflow-arrow-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const caption = label.trim() ? (
    <figcaption className="q-workflow__label">{label}</figcaption>
  ) : null;
  if (steps.length === 0) {
    return (
      <figure className="q-workflow">
        {caption}
        <div className="q-workflow__canvas">
          <p className="q-workflow__empty">No workflow steps yet.</p>
        </div>
      </figure>
    );
  }
  const { placed, edges, width, height } = layoutWorkflow(steps);
  const pathFor = (edge: Edge): string => {
    const x1 = edge.from.x + CARD_W / 2;
    const y1 = edge.from.y + CARD_H;
    const x2 = edge.to.x + CARD_W / 2;
    const y2 = edge.to.y;
    if (edge.to.row > edge.from.row + 1) {
      // Keep long edges clear of intermediate cards.
      return `M${x1} ${y1} V${y1 + GAP_Y / 2} H${width + 10} V${y2 - GAP_Y / 2} H${x2} V${y2}`;
    }
    if (x1 === x2) return `M${x1} ${y1} V${y2}`;
    const midY = (y1 + y2) / 2;
    return `M${x1} ${y1} V${midY} H${x2} V${y2}`;
  };
  return (
    <figure className="q-workflow" aria-label={label.trim() || undefined}>
      {caption}
      <div className="q-workflow__canvas">
        <div className="q-workflow__scroll" aria-hidden="true">
          <div className="q-workflow__stage" style={{ width, height }}>
            <svg
              className="q-workflow__edges"
              width={width}
              height={height}
              viewBox={`0 0 ${width} ${height}`}
              focusable="false"
            >
              <defs>
                <marker
                  id={markerId}
                  viewBox="0 0 8 8"
                  refX={7}
                  refY={4}
                  markerWidth={6}
                  markerHeight={6}
                  orient="auto"
                >
                  <path d="M0 0L8 4L0 8Z" fill="var(--muted)" />
                </marker>
              </defs>
              {edges.map((edge) => (
                <path
                  key={`${edge.from.step.id}-${edge.to.step.id}`}
                  d={pathFor(edge)}
                  markerEnd={`url(#${markerId})`}
                />
              ))}
            </svg>
            {placed.map((node) => {
              const Icon: LucideIcon = KIND_ICON[node.step.kind];
              return (
                <div
                  key={node.step.id}
                  className={cx(
                    "q-workflow__card",
                    `q-workflow__card--${node.step.kind}`,
                  )}
                  style={{ left: node.x, top: node.y }}
                >
                  <span className="q-workflow__icon">
                    <Icon aria-hidden="true" />
                  </span>
                  <span className="q-workflow__text">
                    <span className="q-workflow__kind">
                      {KIND_LABEL[node.step.kind]}
                    </span>
                    <span className="q-workflow__name">{node.step.label}</span>
                  </span>
                  {PORTS.map((port) => (
                    <span
                      key={port}
                      className={`q-workflow__port q-workflow__port--${port}`}
                    />
                  ))}
                </div>
              );
            })}
          </div>
        </div>
      </div>
      <div className="q-workflow__sr-only">
        <p>
          {placed.length} steps, {edges.length} transitions.
        </p>
        <ol aria-label="Steps in order">
          {placed.map((node) => (
            <li key={node.step.id}>
              {node.step.label} ({KIND_LABEL[node.step.kind]})
            </li>
          ))}
        </ol>
        <ul aria-label="Transitions">
          {edges.map((edge) => (
            <li key={`${edge.from.step.id}-${edge.to.step.id}`}>
              {edge.from.step.label} leads to {edge.to.step.label}.
            </li>
          ))}
        </ul>
      </div>
    </figure>
  );
}
