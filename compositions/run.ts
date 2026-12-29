import { layoutWorkflow, type WorkflowLayout } from "@zpyoung/quirk-core";
import type { Step, StepState } from "./pipeline";

export interface ScheduledStep {
  step: Step;
  row: number;
  start: number;
  end: number;
  duration: number;
  predecessors: string[];
  successors: string[];
}

export interface RunEvent {
  id: number;
  t: number;
  kind: "info" | "started" | "done" | "finished";
  stepId?: string;
  text: string;
}

export interface RunSchedule {
  layout: WorkflowLayout;
  scheduled: ScheduledStep[];
  byId: { [id: string]: ScheduledStep };
  totalDuration: number;
  initialElapsed: number;
  initialSelectedId: string;
  events: RunEvent[];
}

interface RawRunEvent {
  t: number;
  kind: "info" | "started" | "done" | "finished";
  stepId?: string;
  text: string;
}

export interface StepSnapshot {
  item: ScheduledStep;
  status: "queued" | "running" | "done";
  canvasState: StepState;
  progress: number;
  inStepElapsed: number;
}

function durationFor(step: Step): number {
  let hash = 0;
  for (let i = 0; step.id.length > i; i++) {
    hash = (hash * 31 + step.id.charCodeAt(i)) >>> 0;
  }
  const base =
    step.kind === "start" || step.kind === "end"
      ? 3
      : step.kind === "decision"
        ? 6
        : 8;
  return base + (hash % 5);
}

export function formatRunTime(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
}

function initialElapsedFor(
  scheduled: ScheduledStep[],
  totalDuration: number,
): number {
  if (!scheduled.length || totalDuration === 0) return 0;
  const groups: ScheduledStep[][] = [];
  for (const item of scheduled) {
    const group = groups[item.row] || (groups[item.row] = []);
    group.push(item);
  }
  const group = (groups.find((g) => g.length >= 2) || groups[1] || groups[0])!;
  const start = Math.min(...group.map((item) => item.start));
  const shortest = Math.min(...group.map((item) => item.duration));
  return Math.min(totalDuration, start + shortest * 0.4);
}

export function buildRunSchedule(steps: readonly Step[]): RunSchedule {
  const layout = layoutWorkflow(steps);
  const stepById = new Map(steps.map((step) => [step.id, step]));
  const predecessors = new Map(steps.map((step) => [step.id, [] as string[]]));
  for (const edge of layout.edges) {
    predecessors.get(edge.to.step.id)?.push(edge.from.step.id);
  }
  const byId: { [id: string]: ScheduledStep } = {};
  const scheduled = layout.placed.map((placed) => {
    const step = stepById.get(placed.step.id)!;
    const preds = predecessors.get(placed.step.id) || [];
    const start = preds.reduce(
      (latest, id) => Math.max(latest, byId[id]!.end),
      0,
    );
    const duration = durationFor(step);
    const item: ScheduledStep = {
      step,
      row: placed.row,
      start,
      end: start + duration,
      duration,
      predecessors: preds,
      successors: placed.targets.map((target) => target.step.id),
    };
    byId[step.id] = item;
    return item;
  });
  const totalDuration = scheduled.reduce(
    (latest, item) => Math.max(latest, item.end),
    0,
  );
  const rawEvents: RawRunEvent[] = [];
  rawEvents.push({ t: 0, kind: "info", text: "Run started." });
  for (const item of scheduled) {
    rawEvents.push({
      t: item.start,
      kind: "started",
      stepId: item.step.id,
      text: item.step.label + " started.",
    });
    rawEvents.push({
      t: item.end,
      kind: "done",
      stepId: item.step.id,
      text:
        item.step.label + " finished in " + formatRunTime(item.duration) + ".",
    });
  }
  if (scheduled.length) {
    rawEvents.push({
      t: totalDuration,
      kind: "finished",
      text: "Run finished in " + formatRunTime(totalDuration) + ".",
    });
  }
  rawEvents.sort((a, b) => a.t - b.t);
  const events = rawEvents.map((event, id) => ({ ...event, id }));
  const initialElapsed = initialElapsedFor(scheduled, totalDuration);
  const runningAtOpen = scheduled.find(
    (item) => initialElapsed >= item.start && item.end > initialElapsed,
  );
  return {
    layout,
    scheduled,
    byId,
    totalDuration,
    initialElapsed,
    initialSelectedId: runningAtOpen
      ? runningAtOpen.step.id
      : scheduled[0]?.step.id || "",
    events,
  };
}

export function snapshotAt(
  item: ScheduledStep,
  elapsed: number,
  paused: boolean,
): StepSnapshot {
  const status =
    elapsed >= item.end ? "done" : elapsed >= item.start ? "running" : "queued";
  const inStepElapsed = Math.min(
    item.duration,
    Math.max(0, elapsed - item.start),
  );
  return {
    item,
    status,
    canvasState: status === "running" && paused ? "paused" : status,
    progress: item.duration ? (inStepElapsed / item.duration) * 100 : 0,
    inStepElapsed,
  };
}

export function eventsAt(schedule: RunSchedule, elapsed: number): RunEvent[] {
  return schedule.events.filter((event) => elapsed >= event.t);
}
