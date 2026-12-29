import * as tour from "@zag-js/tour";
import { spec } from "../contract";

export const tourMachine: typeof tour.machine = tour.machine;
export const tourConnect = tour.connect;
export type TourMachineProps = tour.Props;
export type TourService = tour.Service;
export type TourApi = tour.Api;
export type TourZagStep = tour.StepDetails;
export type TourStatus = tour.StepStatus;
export type TourStepChangeDetails = tour.StepChangeDetails;
export type TourStatusChangeDetails = tour.StatusChangeDetails;
export type TourPlacement = tour.StepPlacement;
export type TourStepAction = tour.StepAction;

/** One JSON-safe tour step; `target` is a root-scoped key, never a selector. */
export interface TourStep {
  id: string;
  target?: string;
  title: string;
  description?: string;
  placement?: TourPlacement;
}

export type TourStepChange = (details: TourStepChangeDetails) => void;
export type TourStatusChange = (details: TourStatusChangeDetails) => void;

/** Shared props/options for the React, vanilla and HTML renderers. */
export interface TourOptions {
  label?: string;
  startLabel?: string;
  steps?: readonly TourStep[];
  /** Bounded ms to wait for a missing target before `not-found`. */
  targetTimeout?: number;
  keyboardNavigation?: boolean;
  closeOnEscape?: boolean;
  closeOnInteractOutside?: boolean;
  preventInteraction?: boolean;
  /** Render inert demo anchors for step targets (default true). */
  renderTargets?: boolean;
  className?: string;
  onStepChange?: TourStepChange;
  onStatusChange?: TourStatusChange;
  /** Fired exactly once per run when the tour completes. */
  onComplete?: TourStatusChange;
}

export const TOUR_DEFAULT_TARGET_TIMEOUT = 3000;
export const TOUR_LABELS = {
  prev: "Previous",
  next: "Next",
  finish: "Finish",
  skip: "Skip",
  close: "Close tour",
} as const;

export function normalizeTourSteps(
  steps: readonly TourStep[] | undefined,
): TourStep[] {
  if (steps === undefined) return [];
  if (!Array.isArray(steps)) throw new Error("Tour: steps must be an array.");
  const seen = new Set();
  return steps.map((step) => {
    if (!step || typeof step.id !== "string" || !step.id.trim())
      throw new Error("Tour: every step needs a non-empty id.");
    if (seen.has(step.id))
      throw new Error(`Tour: duplicate step id "${step.id}".`);
    seen.add(step.id);
    if (typeof step.title !== "string" || !step.title.trim())
      throw new Error(`Tour: step "${step.id}" needs a non-empty title.`);
    return { ...step };
  });
}

/** Unique target keys of `steps`, in first-use order. */
export function tourTargetKeys(steps: readonly TourStep[]): string[] {
  const out: string[] = [];
  for (const s of steps)
    if (s.target && !out.includes(s.target)) out.push(s.target);
  return out;
}

/** Human label for a demo anchor: `my-key` -> `My Key`. */
export function tourTargetLabel(key: string): string {
  const words = String(key)
    .split(/[-_\s]+/)
    .filter(Boolean);
  return words.length
    ? words.map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ")
    : String(key);
}

function escapeKey(key: string): string {
  const g = globalThis as { CSS?: { escape?: (s: string) => string } };
  if (g.CSS && typeof g.CSS.escape === "function") return g.CSS.escape(key);
  return key.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

/** Resolve a target key strictly inside `scope` (never the document). */
export function resolveTourTarget(
  scope: HTMLElement | null | undefined,
  key: string,
): HTMLElement | null {
  if (!scope || !key) return null;
  const found = scope.querySelector(`[data-q-tour-target="${escapeKey(key)}"]`);
  return (found as HTMLElement | null) ?? null;
}

/**
 * Sync the `data-tour-highlighted` attribute with the active step target.
 * Zag sets it for targets resolved when a step starts, but not for targets
 * resolved through its bounded-wait path, so late-appearing targets would
 * never highlight. Adapters call this after each render while open (and
 * with `null` to clear): it marks only the current target and removes the
 * attribute from every other element strictly inside `scope`.
 */
export function syncTourHighlight(
  scope: HTMLElement | null | undefined,
  targetKey: string | null | undefined,
): HTMLElement | null {
  if (!scope) return null;
  const current = targetKey ? resolveTourTarget(scope, targetKey) : null;
  for (const el of Array.from(
    scope.querySelectorAll("[data-tour-highlighted]"),
  )) {
    if (el !== current) el.removeAttribute("data-tour-highlighted");
  }
  if (current) current.setAttribute("data-tour-highlighted", "");
  return current;
}

export type TourActionKind = "skip" | "prev" | "next" | "finish";

export interface TourActionDescriptor {
  kind: TourActionKind;
  label: string;
  zagAction: TourStepAction;
}

/** Footer actions for one step: Skip, Previous, Next/Finish. No app actions. */
export function tourFooterActions(
  index: number,
  total: number,
  labels: { [key: string]: string } = TOUR_LABELS,
): TourActionDescriptor[] {
  const L = { ...TOUR_LABELS, ...labels };
  const last = total > 0 && index >= total - 1;
  // Zag disables a "next" action on the last step and STEP.NEXT loops back
  // to the first step (nextIndex with loop:true), so Finish must dismiss:
  // the machine treats DISMISS on the last step as completion (it fires
  // invokeOnComplete after invokeOnDismiss) and restores the focus captured
  // at start. Adapters guard onComplete so it still fires exactly once.
  const finish: TourStepAction = {
    label: L.finish,
    action: "dismiss",
  };
  return [
    {
      kind: "skip",
      label: L.skip,
      zagAction: { label: L.skip, action: "skip" },
    },
    {
      kind: "prev",
      label: L.prev,
      zagAction: { label: L.prev, action: "prev" },
    },
    {
      kind: last ? "finish" : "next",
      label: last ? L.finish : L.next,
      zagAction: last ? finish : { label: L.next, action: "next" },
    },
  ];
}

/** Map JSON steps to Zag steps; targets resolve root-scoped at call time. */
export function toTourSteps(
  steps: readonly TourStep[],
  getScope: () => HTMLElement | null,
): TourZagStep[] {
  const normalized = normalizeTourSteps(steps);
  return normalized.map((step, index) => ({
    id: step.id,
    ...(step.target
      ? {
          type: "tooltip" as const,
          target: () => resolveTourTarget(getScope(), step.target as string),
        }
      : { type: "dialog" as const }),
    title: step.title,
    description: step.description ?? "",
    placement: step.placement ?? "bottom",
    backdrop: true,
    arrow: Boolean(step.target),
    actions: tourFooterActions(index, normalized.length).map(
      (d) => d.zagAction,
    ),
  }));
}

export interface TourHandlerSet {
  onStepChange?: TourStepChange;
  onStatusChange?: TourStatusChange;
}

/** Build Zag machine props from shared options. Bounded target wait by default. */
export function toTourProps(
  options: TourOptions,
  machineId: string,
  getScope: () => HTMLElement | null,
  handlers: TourHandlerSet = {},
): TourMachineProps & { id: string } {
  const timeout = options.targetTimeout;
  return {
    id: machineId,
    steps: toTourSteps(options.steps ?? [], getScope),
    keyboardNavigation: options.keyboardNavigation ?? true,
    closeOnEscape: options.closeOnEscape ?? true,
    closeOnInteractOutside: options.closeOnInteractOutside ?? false,
    preventInteraction: options.preventInteraction ?? false,
    targetTimeout:
      timeout === undefined || timeout === null || Number.isNaN(timeout)
        ? TOUR_DEFAULT_TARGET_TIMEOUT
        : timeout,
    translations: { close: TOUR_LABELS.close },
    ...(handlers.onStepChange ? { onStepChange: handlers.onStepChange } : {}),
    ...(handlers.onStatusChange
      ? { onStatusChange: handlers.onStatusChange }
      : {}),
  };
}

export const tourSpecs = [
  spec({
    name: "Tour",
    description:
      "Explicitly started, root-scoped guided tour on the Zag tour machine: bounded wait for late targets, not-found handling for missing or removed targets, spotlight highlighting, scrolling and repositioning, Previous/Next/Skip/Finish/Close navigation, single completion event and focus restoration. Advancing never invokes application actions.",
    parts: [
      "root",
      "trigger",
      "targets",
      "target",
      "backdrop",
      "spotlight",
      "positioner",
      "arrow",
      "arrowTip",
      "content",
      "header",
      "title",
      "close",
      "description",
      "footer",
      "progress",
      "actions",
      "action",
    ],
    props: {
      label: "string: accessible name of the tour root",
      startLabel:
        "string: text of the explicit Start tour button (default 'Start tour')",
      steps:
        "TourStep[]: {id, target?, title, description?, placement?}; target is a root-scoped data-q-tour-target key",
      targetTimeout:
        "number: bounded ms to wait for a missing target before not-found (default 3000)",
      keyboardNavigation:
        "boolean: ArrowLeft/ArrowRight step navigation (default true)",
      closeOnEscape: "boolean: Escape dismisses the tour (default true)",
      closeOnInteractOutside:
        "boolean: outside interaction dismisses the tour (default false)",
      preventInteraction:
        "boolean: block page interaction while open (default false)",
      renderTargets:
        "boolean: render inert demo anchors for step targets (default true; set false to supply your own root-scoped targets)",
      className: "string: extra class appended to the root element",
      onStepChange:
        "function: called with {stepId, stepIndex, totalSteps, complete, progress} on step changes",
      onStatusChange:
        "function: called with {status, stepId, stepIndex} on status changes",
      onComplete:
        "function: called once per run with the completed status details",
    },
    defaults: {
      startLabel: "Start tour",
      targetTimeout: 3000,
      keyboardNavigation: true,
      closeOnEscape: true,
      closeOnInteractOutside: false,
      preventInteraction: false,
      renderTargets: true,
    },
    slots: ["targets"],
    states: [
      "idle",
      "started",
      "skipped",
      "completed",
      "dismissed",
      "not-found",
    ],
    events: {
      stepChange:
        "{stepId, stepIndex, totalSteps, complete, progress}; vanilla emits q:stepChange with same detail",
      statusChange:
        "{status, stepId, stepIndex}; vanilla emits q:statusChange with same detail",
      complete:
        "{status:'completed', stepId, stepIndex}; fired once per completed run; vanilla emits q:complete",
    },
    methods: [
      "start",
      "next",
      "prev",
      "skip",
      "dismiss",
      "update",
      "focus",
      "destroy",
    ],
    accessibility:
      "Start button begins the tour explicitly. The step card is a modal dialog (role=dialog, aria-modal, aria-labelledby title, aria-describedby description, aria-live polite) with a visible progress text ('1 of 2'). ArrowLeft/ArrowRight navigate when keyboardNavigation is on, Escape dismisses, Tab stays among card controls, and focus returns to the element focused before start. Missing targets end in the not-found state instead of hanging.",
    form: "none",
    tokens: [
      "--accent",
      "--border",
      "--gap",
      "--ink",
      "--muted",
      "--on-accent",
      "--radius",
      "--shadow",
      "--surface",
    ],
    preferences: ["depth", "dark", "tone"],
    example: {
      label: "Product tour",
      startLabel: "Start tour",
      steps: [
        {
          id: "search",
          target: "search",
          title: "Search anything",
          description: "Find pages and actions quickly from one place.",
          placement: "bottom",
        },
        {
          id: "settings",
          target: "settings",
          title: "Settings live here",
          description: "Adjust your preferences whenever you like.",
          placement: "bottom",
        },
      ],
    },
    assertions: ["render", "a11y", "visual", "cleanup", "keyboard"],
  }),
];
