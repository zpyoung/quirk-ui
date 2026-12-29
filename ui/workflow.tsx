import { useId } from "react";
import { Box, Flag, GitFork, Play, type LucideIcon } from "lucide-react";
import {
  WORKFLOW_KIND_LABELS,
  WORKFLOW_PORTS,
  createWorkflowMarkerId,
  layoutWorkflow,
  type WorkflowStep,
} from "@zpyoung/quirk-core";
import { cx } from "./cx";

export type { WorkflowStep, WorkflowStepKind } from "@zpyoung/quirk-core";

export type WorkflowProps = {
  label: string;
  steps: readonly WorkflowStep[];
  className?: string;
  id?: string;
};

const KIND_ICON = {
  start: Play,
  action: Box,
  decision: GitFork,
  end: Flag,
} as const;

export function Workflow({ label, steps, className, id }: WorkflowProps) {
  const markerId = createWorkflowMarkerId(useId());
  const caption = label.trim() ? (
    <figcaption className="q-workflow__label" data-q-part="label">
      {label}
    </figcaption>
  ) : null;
  const list = steps ?? [];
  if (list.length === 0) {
    return (
      <figure
        id={id}
        className={cx("q-workflow", className)}
        data-q-component="Workflow"
        data-q-part="root"
        data-state="empty"
        aria-label={label.trim() || undefined}
      >
        {caption}
        <div className="q-workflow__canvas" data-q-part="canvas">
          <p className="q-workflow__empty">No workflow steps yet.</p>
        </div>
      </figure>
    );
  }
  const layout = layoutWorkflow(list);
  return (
    <figure
      id={id}
      className={cx("q-workflow", className)}
      data-q-component="Workflow"
      data-q-part="root"
      data-state="ready"
      aria-label={label.trim() || undefined}
    >
      {caption}
      <div className="q-workflow__canvas" data-q-part="canvas">
        <div
          className="q-workflow__scroll"
          data-q-part="scroll"
          aria-hidden="true"
        >
          <div
            className="q-workflow__stage"
            data-q-part="stage"
            style={{ width: layout.width, height: layout.height }}
          >
            <svg
              className="q-workflow__edges"
              data-q-part="edges"
              width={layout.width}
              height={layout.height}
              viewBox={`0 0 ${layout.width} ${layout.height}`}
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
              {layout.edges.map((edge) => (
                <path
                  key={`${edge.from.step.id}-${edge.to.step.id}`}
                  d={edge.path}
                  markerEnd={`url(#${markerId})`}
                />
              ))}
            </svg>
            {layout.placed.map((node) => {
              const Icon: LucideIcon = KIND_ICON[node.step.kind];
              return (
                <div
                  key={node.step.id}
                  className={cx(
                    "q-workflow__card",
                    `q-workflow__card--${node.step.kind}`,
                  )}
                  data-q-part="card"
                  style={{ left: node.x, top: node.y }}
                >
                  <span className="q-workflow__icon">
                    <Icon aria-hidden="true" />
                  </span>
                  <span className="q-workflow__text">
                    <span className="q-workflow__kind">
                      {WORKFLOW_KIND_LABELS[node.step.kind]}
                    </span>
                    <span className="q-workflow__name">{node.step.label}</span>
                  </span>
                  {WORKFLOW_PORTS.map((port) => (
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
      <div className="q-workflow__sr-only" data-q-part="description">
        <p>
          {layout.placed.length} steps, {layout.edges.length} transitions.
        </p>
        <ol aria-label="Steps in order">
          {layout.placed.map((node) => (
            <li key={node.step.id}>
              {node.step.label} ({WORKFLOW_KIND_LABELS[node.step.kind]})
            </li>
          ))}
        </ol>
        <ul aria-label="Transitions">
          {layout.edges.map((edge) => (
            <li key={`${edge.from.step.id}-${edge.to.step.id}`}>
              {edge.from.step.label} leads to {edge.to.step.label}.
            </li>
          ))}
        </ul>
      </div>
    </figure>
  );
}
