import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useId,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  Box,
  Check,
  Clock,
  Flag,
  GitFork,
  LoaderCircle,
  Maximize,
  Minus,
  Pause,
  Play,
  Plus,
  type LucideIcon,
} from "lucide-react";
import {
  WORKFLOW_CARD_HEIGHT,
  WORKFLOW_CARD_WIDTH,
  WORKFLOW_KIND_LABELS,
  createWorkflowMarkerId,
  layoutWorkflow,
  type PlacedWorkflowStep,
  type WorkflowLayout,
} from "@zpyoung/quirk-core";
import type { Step, StepState } from "./pipeline";
import "./pipeline.css";

/** Breathing room (unscaled px) kept around the graph so fit never crops it. */
const PAD = 28;
const MIN_SCALE = 0.05;
const MAX_SCALE = 2.5;
const FIT_MAX_SCALE = 1.5;

const KIND_ICON = {
  start: Play,
  action: Box,
  decision: GitFork,
  end: Flag,
} as const;

const STATE_ICON = {
  queued: Clock,
  running: LoaderCircle,
  done: Check,
  paused: Pause,
} as const;

const STATE_LABELS = {
  queued: "Queued",
  running: "Running",
  done: "Done",
  paused: "Paused",
} as const;

const DIRECTIONS = {
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
} as const;

type EdgeVariant =
  "done" | "active" | "paused" | "queued" | "neutral" | "selected";

const MARKER_SUFFIX: {
  [variant in EdgeVariant]: "accent" | "amber" | "muted" | "neutral";
} = {
  done: "accent",
  active: "accent",
  paused: "amber",
  queued: "muted",
  neutral: "neutral",
  selected: "accent",
};

function clampScale(value: number): number {
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, value));
}

/** Edge treatment follows the run state of its source step; editors highlight the selected node links. */
function edgeVariant(
  fromId: string,
  toId: string,
  states: { [id: string]: StepState } | undefined,
  selected: string,
): EdgeVariant {
  if (!states) {
    return fromId === selected || toId === selected ? "selected" : "neutral";
  }
  const from = states[fromId];
  if (from === "done") return "done";
  if (from === "running") return "active";
  if (from === "paused") return "paused";
  return "queued";
}

export default function PipelineCanvas({
  steps,
  selected,
  onSelect,
  states,
}: {
  steps: Step[];
  selected: string;
  onSelect: (id: string) => void;
  states?: { [id: string]: StepState };
}) {
  const viewportRef = useRef(null as HTMLDivElement | null);
  const nodeRefs = useRef(
    {} as { [id: string]: HTMLButtonElement | undefined },
  );
  const markerBase = useId();
  const [scale, setScale] = useState(1);
  const scaleRef = useRef(1);
  const dirtyRef = useRef(false);
  const pendingScrollRef = useRef(null as { x: number; y: number } | null);
  const dragRef = useRef(
    null as {
      pointerId: number;
      x: number;
      y: number;
      left: number;
      top: number;
    } | null,
  );
  const [dragging, setDragging] = useState(false);

  const laid: { layout: WorkflowLayout | null; layoutError: boolean } =
    useMemo(() => {
      try {
        return { layout: layoutWorkflow(steps), layoutError: false };
      } catch {
        return { layout: null, layoutError: true };
      }
    }, [steps]);
  const layout = laid.layout;
  const layoutW = layout ? layout.width : 0;
  const layoutH = layout ? layout.height : 0;
  const contentW = layoutW + PAD * 2;
  const contentH = layoutH + PAD * 2;

  const ports = useMemo(() => {
    const incoming = new Set();
    const outgoing = new Set();
    if (layout) {
      for (const edge of layout.edges) {
        outgoing.add(edge.from.step.id);
        incoming.add(edge.to.step.id);
      }
    }
    return { incoming, outgoing };
  }, [layout]);

  const markerIds = useMemo(
    () => ({
      accent: createWorkflowMarkerId(markerBase + "-accent"),
      amber: createWorkflowMarkerId(markerBase + "-amber"),
      muted: createWorkflowMarkerId(markerBase + "-muted"),
      neutral: createWorkflowMarkerId(markerBase + "-neutral"),
    }),
    [markerBase],
  );

  const applyScale = useCallback((next: number) => {
    scaleRef.current = next;
    setScale(next);
  }, []);

  const fit = () => {
    const vp = viewportRef.current;
    if (!vp || contentW === 0 || contentH === 0) return;
    const vw = vp.clientWidth;
    const vh = vp.clientHeight - parseFloat(getComputedStyle(vp).paddingTop);
    if (vw === 0 || vh === 0) return;
    const next = Math.min(
      FIT_MAX_SCALE,
      clampScale(Math.min(vw / contentW, vh / contentH)),
    );
    dirtyRef.current = false;
    pendingScrollRef.current = {
      x: Math.max(0, (contentW * next - vw) / 2),
      y: Math.max(0, (contentH * next - vh) / 2),
    };
    applyScale(next);
  };
  const fitRef = useRef(fit);
  useEffect(() => {
    fitRef.current = fit;
  });

  // Fit on mount and whenever the graph size changes (for example the editor
  // adds a step), so the whole edited graph stays reachable.
  useLayoutEffect(() => {
    fit();
  }, [layoutW, layoutH]);

  // Apply zooms and fits once the scaled stage has rendered.
  useLayoutEffect(() => {
    const pending = pendingScrollRef.current;
    const vp = viewportRef.current;
    if (vp && pending) {
      vp.scrollLeft = pending.x;
      vp.scrollTop = pending.y;
      pendingScrollRef.current = null;
    }
  });

  // Keep an untouched, fitted view fitted when the canvas is resized.
  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      if (!dirtyRef.current) fitRef.current();
    });
    observer.observe(vp);
    return () => observer.disconnect();
  }, []);

  const zoomAt = useCallback(
    (clientX: number, clientY: number, factor: number) => {
      const vp = viewportRef.current;
      if (!vp) return;
      const rect = vp.getBoundingClientRect();
      const vx = clientX - rect.left;
      const vy = clientY - rect.top;
      const oldScale = scaleRef.current;
      const next = clampScale(oldScale * factor);
      if (next === oldScale) return;
      dirtyRef.current = true;
      // A fitted diagram has auto margins. Account for them on both sides
      // of the zoom so that the node under the pointer stays there.
      const anchor = (
        position: number,
        scroll: number,
        space: number,
        size: number,
      ) => {
        const margin = (ratio: number) =>
          Math.max(0, (space - size * ratio) / 2);
        const point = (position + scroll - margin(oldScale)) / oldScale;
        return point * next + margin(next) - position;
      };
      const inset = parseFloat(getComputedStyle(vp).paddingTop);
      pendingScrollRef.current = {
        x: anchor(vx, vp.scrollLeft, vp.clientWidth, contentW),
        y: anchor(vy - inset, vp.scrollTop, vp.clientHeight - inset, contentH),
      };
      applyScale(next);
    },
    [applyScale, contentW, contentH],
  );

  const zoomCenter = useCallback(
    (factor: number) => {
      const vp = viewportRef.current;
      if (!vp) return;
      const rect = vp.getBoundingClientRect();
      zoomAt(rect.left + rect.width / 2, rect.top + rect.height / 2, factor);
    },
    [zoomAt],
  );

  // Ctrl or Cmd plus wheel (including trackpad pinch) zooms at the pointer;
  // a plain wheel keeps native scrolling.
  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      zoomAt(event.clientX, event.clientY, event.deltaY > 0 ? 1 / 1.12 : 1.12);
    };
    vp.addEventListener("wheel", onWheel, { passive: false });
    return () => vp.removeEventListener("wheel", onWheel);
  }, [zoomAt]);

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || event.pointerType === "touch") return;
    if (
      (event.target as HTMLElement).closest(
        "[data-qp-node], .qp-pipeline__toolbar",
      )
    )
      return;
    const vp = viewportRef.current;
    if (!vp) return;
    vp.setPointerCapture(event.pointerId);
    dragRef.current = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      left: vp.scrollLeft,
      top: vp.scrollTop,
    };
    setDragging(true);
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    const vp = viewportRef.current;
    if (!drag || !vp || drag.pointerId !== event.pointerId) return;
    dirtyRef.current = true;
    vp.scrollLeft = drag.left - (event.clientX - drag.x);
    vp.scrollTop = drag.top - (event.clientY - drag.y);
  };

  const handlePointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    setDragging(false);
    const vp = viewportRef.current;
    if (vp && vp.hasPointerCapture(event.pointerId)) {
      vp.releasePointerCapture(event.pointerId);
    }
  };

  const handleNodeKeyDown = (
    event: ReactKeyboardEvent<HTMLButtonElement>,
    node: PlacedWorkflowStep,
  ) => {
    if (!layout) return;
    if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      const target =
        event.key === "Home"
          ? layout.placed[0]
          : layout.placed[layout.placed.length - 1];
      if (target) {
        nodeRefs.current[target.step.id]?.focus();
        onSelect(target.step.id);
      }
      return;
    }
    const dir = DIRECTIONS[event.key as keyof typeof DIRECTIONS];
    if (!dir) return;
    event.preventDefault();
    const cx = node.x + WORKFLOW_CARD_WIDTH / 2;
    const cy = node.y + WORKFLOW_CARD_HEIGHT / 2;
    let best: PlacedWorkflowStep | null = null;
    let bestScore = Infinity;
    for (const candidate of layout.placed) {
      if (candidate === node) continue;
      const dx = candidate.x + WORKFLOW_CARD_WIDTH / 2 - cx;
      const dy = candidate.y + WORKFLOW_CARD_HEIGHT / 2 - cy;
      const primary = dx * dir[0] + dy * dir[1];
      if (8 >= primary) continue;
      const perp = Math.abs(dx * dir[1] - dy * dir[0]);
      const score = primary + perp * 2;
      if (bestScore > score) {
        bestScore = score;
        best = candidate;
      }
    }
    if (best) {
      const target: PlacedWorkflowStep = best;
      nodeRefs.current[target.step.id]?.focus();
      onSelect(target.step.id);
    }
  };

  const handleViewportKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) return;
    if (event.key === "+" || event.key === "=") {
      event.preventDefault();
      zoomCenter(1.25);
    } else if (event.key === "-" || event.key === "_") {
      event.preventDefault();
      zoomCenter(1 / 1.25);
    } else if (event.key === "0") {
      event.preventDefault();
      fit();
    }
  };

  const showGraph = layout !== null && layout.placed.length > 0;

  return (
    <div className="qp-pipeline">
      <div
        className="qp-pipeline__toolbar"
        role="group"
        aria-label="Canvas zoom controls"
      >
        <button
          type="button"
          className="qp-pipeline__control"
          aria-label="Zoom out"
          title="Zoom out"
          onClick={() => zoomCenter(1 / 1.25)}
        >
          <Minus aria-hidden="true" />
        </button>
        <span className="qp-pipeline__zoom" aria-hidden="true">
          {Math.round(scale * 100)}%
        </span>
        <button
          type="button"
          className="qp-pipeline__control"
          aria-label="Zoom in"
          title="Zoom in"
          onClick={() => zoomCenter(1.25)}
        >
          <Plus aria-hidden="true" />
        </button>
        <span className="qp-pipeline__divider" aria-hidden="true" />
        <button
          type="button"
          className="qp-pipeline__control"
          aria-label="Fit workflow to canvas"
          title="Fit to canvas"
          onClick={fit}
        >
          <Maximize aria-hidden="true" />
        </button>
      </div>
      <div
        ref={viewportRef}
        className={
          dragging
            ? "qp-pipeline__viewport qp-pipeline__viewport--dragging"
            : "qp-pipeline__viewport"
        }
        tabIndex={0}
        role="region"
        aria-label="Workflow diagram"
        onKeyDown={handleViewportKeyDown}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      >
        {laid.layoutError ? (
          <p className="qp-pipeline__message">
            This workflow cannot be drawn yet. Check for a loop or a missing
            link.
          </p>
        ) : showGraph && layout ? (
          <div
            className="qp-pipeline__sizer"
            style={{ width: contentW * scale, height: contentH * scale }}
          >
            <div
              className="qp-pipeline__stage"
              style={{
                width: layout.width,
                height: layout.height,
                left: PAD * scale,
                top: PAD * scale,
                transform: "scale(" + scale + ")",
              }}
            >
              <svg
                className="qp-pipeline__edges"
                width={layout.width}
                height={layout.height}
                viewBox={"0 0 " + layout.width + " " + layout.height}
                aria-hidden="true"
                focusable="false"
              >
                <defs>
                  <marker
                    id={markerIds.accent}
                    viewBox="0 0 8 8"
                    refX={7}
                    refY={4}
                    markerWidth={6}
                    markerHeight={6}
                    orient="auto"
                  >
                    <path
                      d="M0 0L8 4L0 8Z"
                      style={{ fill: "var(--accent, #087e99)" }}
                    />
                  </marker>
                  <marker
                    id={markerIds.amber}
                    viewBox="0 0 8 8"
                    refX={7}
                    refY={4}
                    markerWidth={6}
                    markerHeight={6}
                    orient="auto"
                  >
                    <path d="M0 0L8 4L0 8Z" fill="#b45309" />
                  </marker>
                  <marker
                    id={markerIds.muted}
                    viewBox="0 0 8 8"
                    refX={7}
                    refY={4}
                    markerWidth={6}
                    markerHeight={6}
                    orient="auto"
                  >
                    <path
                      d="M0 0L8 4L0 8Z"
                      style={{ fill: "var(--muted, #646671)" }}
                    />
                  </marker>
                  <marker
                    id={markerIds.neutral}
                    viewBox="0 0 8 8"
                    refX={7}
                    refY={4}
                    markerWidth={6}
                    markerHeight={6}
                    orient="auto"
                  >
                    <path
                      d="M0 0L8 4L0 8Z"
                      style={{
                        fill: "color-mix(in srgb, var(--ink, #191a21) 55%, var(--surface, #fff))",
                      }}
                    />
                  </marker>
                </defs>
                {layout.edges.map((edge) => {
                  const variant = edgeVariant(
                    edge.from.step.id,
                    edge.to.step.id,
                    states,
                    selected,
                  );
                  return (
                    <path
                      key={edge.from.step.id + "-" + edge.to.step.id}
                      className={
                        "qp-pipeline__edge qp-pipeline__edge--" + variant
                      }
                      d={edge.path}
                      markerEnd={
                        "url(#" + markerIds[MARKER_SUFFIX[variant]] + ")"
                      }
                    />
                  );
                })}
              </svg>
              {layout.placed.map((node) => {
                const KindIcon: LucideIcon = KIND_ICON[node.step.kind];
                const state = states ? states[node.step.id] : undefined;
                const StateIcon = state ? STATE_ICON[state] : null;
                const isSelected = node.step.id === selected;
                const names = [
                  node.step.label,
                  WORKFLOW_KIND_LABELS[node.step.kind],
                  state ? STATE_LABELS[state] : null,
                  isSelected ? "selected" : null,
                ].filter(Boolean);
                return (
                  <button
                    key={node.step.id}
                    ref={(el) => {
                      if (el) nodeRefs.current[node.step.id] = el;
                      else delete nodeRefs.current[node.step.id];
                    }}
                    type="button"
                    data-qp-node={node.step.id}
                    data-kind={node.step.kind}
                    data-state={state}
                    className={
                      isSelected
                        ? "qp-pipeline__node qp-pipeline__node--selected"
                        : "qp-pipeline__node"
                    }
                    style={{ left: node.x, top: node.y }}
                    aria-label={names.join(", ")}
                    aria-pressed={isSelected}
                    onClick={() => onSelect(node.step.id)}
                    onKeyDown={(event) => handleNodeKeyDown(event, node)}
                  >
                    <span className="qp-pipeline__node-icon" aria-hidden="true">
                      <KindIcon />
                    </span>
                    <span className="qp-pipeline__node-text">
                      <span className="qp-pipeline__node-kind">
                        {state ? (
                          <span className="qp-pipeline__node-state">
                            {STATE_LABELS[state]}
                          </span>
                        ) : (
                          WORKFLOW_KIND_LABELS[node.step.kind]
                        )}
                      </span>
                      <span className="qp-pipeline__node-name">
                        {node.step.label}
                      </span>
                    </span>
                    {StateIcon ? (
                      <span
                        className="qp-pipeline__node-status"
                        aria-hidden="true"
                      >
                        <StateIcon />
                      </span>
                    ) : null}
                    {ports.incoming.has(node.step.id) ? (
                      <span
                        className="qp-pipeline__port qp-pipeline__port--top"
                        aria-hidden="true"
                      />
                    ) : null}
                    {ports.outgoing.has(node.step.id) ? (
                      <span
                        className="qp-pipeline__port qp-pipeline__port--bottom"
                        aria-hidden="true"
                      />
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <p className="qp-pipeline__message">No steps yet.</p>
        )}
      </div>
      <p className="qp-pipeline__hint" aria-hidden="true">
        Drag to pan · Ctrl + scroll to zoom
      </p>
    </div>
  );
}
