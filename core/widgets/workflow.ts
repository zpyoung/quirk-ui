import { spec } from "../contract";

/** Kind of one workflow step; drives its label, icon and card colour. */
export type WorkflowStepKind = "start" | "action" | "decision" | "end";

/** One node of the workflow DAG. `next` lists ids of successor steps. */
export interface WorkflowStep {
  id: string;
  label: string;
  kind: WorkflowStepKind;
  next?: readonly string[];
}

/** Shared props/options for the React, vanilla and HTML renderers. */
export interface WorkflowOptions {
  /** Accessible name and caption text; empty hides the caption. */
  label?: string;
  /** DAG nodes; placed in dependency (row) order regardless of declaration order. */
  steps?: readonly WorkflowStep[];
  /** Extra class appended to the root `q-workflow` element. */
  className?: string;
}

export const WORKFLOW_STEP_KINDS: readonly WorkflowStepKind[] = [
  "start",
  "action",
  "decision",
  "end",
];

export const WORKFLOW_KIND_LABELS: { [K in WorkflowStepKind]: string } = {
  start: "Start",
  action: "Action",
  decision: "Decision",
  end: "End",
};
export const WORKFLOW_PORTS = ["top", "right", "bottom", "left"] as const;
export const WORKFLOW_CARD_WIDTH = 172;
export const WORKFLOW_CARD_HEIGHT = 64;
export const WORKFLOW_GAP_X = 20;
export const WORKFLOW_GAP_Y = 56;
export type WorkflowPort = (typeof WORKFLOW_PORTS)[number];

/** A step after layout: grid position plus resolved successor nodes. */
export interface PlacedWorkflowStep {
  step: WorkflowStep;
  row: number;
  x: number;
  y: number;
  targets: PlacedWorkflowStep[];
}

/** A routed transition between two placed steps. */
export interface WorkflowEdge {
  from: PlacedWorkflowStep;
  to: PlacedWorkflowStep;
  /** SVG path data (bottom port of `from` to top port of `to`). */
  path: string;
}

/** Deterministic layout of a whole graph; empty input lays out to 0x0. */
export interface WorkflowLayout {
  placed: PlacedWorkflowStep[];
  edges: WorkflowEdge[];
  width: number;
  height: number;
  columns: number;
  rows: number;
}

/**
 * SVG path from the bottom centre of `from` to the top centre of `to`.
 * Edges skipping a row route through the right-hand gutter (just past the
 * widest row) so they stay clear of intermediate cards.
 */
export function workflowEdgePath(
  from: { x: number; y: number; row: number },
  to: { x: number; y: number; row: number },
  width: number,
): string {
  const x1 = from.x + WORKFLOW_CARD_WIDTH / 2;
  const y1 = from.y + WORKFLOW_CARD_HEIGHT;
  const x2 = to.x + WORKFLOW_CARD_WIDTH / 2;
  const y2 = to.y;
  if (to.row > from.row + 1) {
    return `M${x1} ${y1} V${y1 + WORKFLOW_GAP_Y / 2} H${width + 10} V${y2 - WORKFLOW_GAP_Y / 2} H${x2} V${y2}`;
  }
  if (x1 === x2) return `M${x1} ${y1} V${y2}`;
  const midY = (y1 + y2) / 2;
  return `M${x1} ${y1} V${midY} H${x2} V${y2}`;
}

/** Instance-scoped SVG marker id from any unique base (React useId, vanilla uid). */
export function createWorkflowMarkerId(base: string): string {
  const clean = String(base ?? "").replace(/[^a-zA-Z0-9_-]/g, "");
  return `q-workflow-arrow-${clean || "workflow"}`;
}

interface InternalNode {
  step: WorkflowStep;
  pending: number;
  row: number;
  x: number;
  y: number;
  targets: InternalNode[];
}

/**
 * Validate `steps` and lay the DAG out in rows: a step joins the first row
 * after all of its predecessors, rows are centred in the widest row, and
 * edges carry ready-to-render SVG path data. Pure and deterministic: the
 * input is never mutated. Throws the historical Workflow errors for empty
 * or duplicate ids, unknown targets, unknown kinds and cycles (including
 * self-loops), which can never be fully placed.
 */
export function layoutWorkflow(steps: readonly WorkflowStep[]): WorkflowLayout {
  if (!Array.isArray(steps)) {
    throw new Error("Workflow: steps must be an array.");
  }
  if (steps.length === 0) {
    return { placed: [], edges: [], width: 0, height: 0, columns: 0, rows: 0 };
  }
  const nodes = new Map<string, InternalNode>();
  for (const step of steps) {
    if (!step || typeof step.id !== "string" || !step.id.trim()) {
      throw new Error("Workflow: every step needs a non-empty id.");
    }
    if (nodes.has(step.id)) {
      throw new Error(`Workflow: duplicate step id "${step.id}".`);
    }
    if (!WORKFLOW_STEP_KINDS.includes(step.kind)) {
      throw new Error(
        `Workflow: step "${step.id}" has unknown kind "${String(step.kind)}".`,
      );
    }
    if (step.next !== undefined && !Array.isArray(step.next)) {
      throw new Error(
        `Workflow: step "${step.id}" next must be an array of step ids.`,
      );
    }
    nodes.set(step.id, { step, pending: 0, row: 0, x: 0, y: 0, targets: [] });
  }
  const rawEdges: { from: InternalNode; to: InternalNode }[] = [];
  for (const from of nodes.values()) {
    for (const id of new Set(from.step.next)) {
      const to = nodes.get(id);
      if (!to) {
        throw new Error(
          `Workflow: step "${from.step.id}" references unknown step "${id}".`,
        );
      }
      to.pending++;
      from.targets.push(to);
      rawEdges.push({ from, to });
    }
  }
  // A step can join a row once all its predecessors have been placed.
  const order: InternalNode[] = [...nodes.values()].filter((n) => !n.pending);
  const rows: InternalNode[][] = [];
  let columns = 0;
  for (const node of order) {
    const row = (rows[node.row] ??= []);
    row.push(node);
    columns = Math.max(columns, row.length);
    for (const next of node.targets) {
      next.row = Math.max(node.row + 1, next.row);
      if (--next.pending === 0) order.push(next);
    }
  }
  if (order.length !== steps.length) {
    throw new Error(
      "Workflow: cycle detected. Steps must form an acyclic graph.",
    );
  }
  for (const row of rows) {
    row.forEach((node, i) => {
      node.x =
        ((columns - row.length) / 2 + i) *
        (WORKFLOW_CARD_WIDTH + WORKFLOW_GAP_X);
      node.y = node.row * (WORKFLOW_CARD_HEIGHT + WORKFLOW_GAP_Y);
    });
  }
  const width =
    columns * (WORKFLOW_CARD_WIDTH + WORKFLOW_GAP_X) - WORKFLOW_GAP_X;
  const height =
    rows.length * (WORKFLOW_CARD_HEIGHT + WORKFLOW_GAP_Y) - WORKFLOW_GAP_Y;
  const placedByInternal = new Map<InternalNode, PlacedWorkflowStep>();
  const placed = order.map((node) => {
    const placedNode: PlacedWorkflowStep = {
      step: node.step,
      row: node.row,
      x: node.x,
      y: node.y,
      targets: [],
    };
    placedByInternal.set(node, placedNode);
    return placedNode;
  });
  for (const node of order) {
    placedByInternal.get(node)!.targets = node.targets.map((t) =>
      placedByInternal.get(t)!,
    );
  }
  const edges: WorkflowEdge[] = rawEdges.map(({ from, to }) => {
    const placedFrom = placedByInternal.get(from)!;
    const placedTo = placedByInternal.get(to)!;
    return {
      from: placedFrom,
      to: placedTo,
      path: workflowEdgePath(placedFrom, placedTo, width),
    };
  });
  return { placed, edges, width, height, columns, rows: rows.length };
}

export const workflowSpecs = [
  spec({
    name: "Workflow",
    description:
      "Directed acyclic workflow diagram: validated DAG steps laid out in centred rows with routed elbow edges, arrow markers and a screen-reader ordered step and transition list.",
    parts: [
      "root",
      "label",
      "canvas",
      "scroll",
      "stage",
      "edges",
      "card",
      "description",
    ],
    props: {
      label:
        "string: accessible name of the figure and its visible caption (empty hides the caption)",
      steps:
        "WorkflowStep[]: DAG nodes with id, label, kind (start|action|decision|end) and optional next successor ids",
      className: "string: extra class appended to the root element",
    },
    defaults: { label: "", steps: [] },
    states: ["empty", "ready"],
    events: {},
    methods: ["update", "focus", "destroy"],
    accessibility:
      "The figure takes its accessible name from label. The scrolling visual diagram is aria-hidden; ordered steps and 'X leads to Y' transitions are exposed in a visually hidden list that stays available while the diagram scrolls.",
    form: "none",
    tokens: [
      "--accent",
      "--border",
      "--icon-weight",
      "--ink",
      "--muted",
      "--on-accent",
      "--radius",
      "--shadow",
      "--surface",
      "--tracking",
    ],
    preferences: [
      "connectors",
      "edgeStyle",
      "grid",
      "layout",
      "nodeColor",
      "nodeShape",
      "ports",
    ],
    example: {
      label: "Checkout flow",
      steps: [
        {
          id: "start",
          label: "Start checkout",
          kind: "start",
          next: ["review"],
        },
        {
          id: "review",
          label: "Review order",
          kind: "action",
          next: ["pay", "save"],
        },
        {
          id: "pay",
          label: "Payment approved?",
          kind: "decision",
          next: ["done"],
        },
        { id: "save", label: "Save for later", kind: "action", next: ["done"] },
        { id: "done", label: "Order complete", kind: "end" },
      ],
    },
  }),
];
