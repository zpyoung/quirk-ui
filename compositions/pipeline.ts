import { layoutWorkflow, type WorkflowStep } from "@zpyoung/quirk-core";

/** One step in the Relay release pipeline, with inspector detail text. */
export type Step = WorkflowStep & { detail: string };

/** Run state shown on the status page. The editor omits states entirely. */
export type StepState = "queued" | "running" | "done" | "paused";

/** localStorage key for the live editor graph. Static preview never reads it. */
const STORAGE_KEY = "quirk.compositions.pipeline.v1";

/** Display title for the shared Relay release graph. */
export const pipelineTitle = "Release pipeline";

/** Seed graph: tag the release, build, check in parallel, preview, publish. */
export const initialSteps: Step[] = [
  {
    id: "tag",
    label: "Release tag",
    kind: "start",
    detail:
      "Tags v2.4.0 on the release branch and opens the release checklist.",
    next: ["build"],
  },
  {
    id: "build",
    label: "Build package",
    kind: "action",
    detail:
      "Compiles the app and packs the Relay bundle the checks run against.",
    next: ["test", "types"],
  },
  {
    id: "test",
    label: "Run tests",
    kind: "action",
    detail:
      "Runs the unit and integration suites. A failure stops the pipeline here.",
    next: ["preview"],
  },
  {
    id: "types",
    label: "Check types",
    kind: "action",
    detail:
      "Runs the TypeScript checker over the package without writing files.",
    next: ["preview"],
  },
  {
    id: "preview",
    label: "Deploy preview",
    kind: "action",
    detail: "Publishes the checked build at a preview link reviewers can open.",
    next: ["publish"],
  },
  {
    id: "publish",
    label: "Publish",
    kind: "end",
    detail: "Ships the previewed build to everyone and closes the 2.4 release.",
  },
];

// The editor updates immutable snapshots. Reject a broken draft as a whole:
// dropping an edge could turn two dependent steps into parallel ones.
export function loadSteps(): Step[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return initialSteps;
    const steps: Step[] = JSON.parse(raw);
    if (
      !steps.length ||
      !steps.every(
        (step) => step.label.trim() && typeof step.detail === "string",
      )
    )
      return initialSteps;
    layoutWorkflow(steps);
    return steps;
  } catch {
    return initialSteps;
  }
}

export function saveSteps(steps: Step[]): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(steps));
}
