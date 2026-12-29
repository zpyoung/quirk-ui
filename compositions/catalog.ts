import type * as UI from "@zpyoung/quirk-ui";
import type { Study, StudyPart } from "../lab/types";
import type { Style } from "../styles";

export type PageProps = {
  layout: string;
  preview: boolean;
  style: Style;
  openPage?: (name: string) => void;
};

export type PageSpec = Study & {
  parts: StudyPart[];
  summary: string;
  canvas?: boolean;
  rules: string[];
  layoutNotes: [string, string];
};

function blocks(slots: Record<string, keyof typeof UI>): StudyPart[] {
  return Object.entries(slots).map(([slot, component]) => ({
    slot,
    component,
    props: {},
  }));
}

// A page has one renderer in pages/<name>.tsx. The first layout is the
// recommendation until the user picks a different one in the style test.
export const pages: PageSpec[] = [
  {
    name: "workflow-editor",
    canvas: true,
    title: "Workflow editor",
    summary:
      "Build a workflow without losing sight of the steps around the one you’re changing.",
    question: "Where should the selected step’s settings open?",
    options: [
      { id: "inspector-right", label: "Right inspector" },
      { id: "inspector-below", label: "Bottom inspector" },
    ],
    layoutNotes: [
      "Pin the inspector on the right to leave the full height for a vertical flow. Stack it under the canvas on narrow screens.",
      "Place the inspector below the canvas to leave the full width for parallel branches.",
    ],
    rules: [
      "Lay out dependencies from top to bottom. Route elbows between connected ports on the dotted grid.",
      "Highlight one step at a time. Show its name and connections together, outside the diagram.",
      "Insert steps into the existing path. Keep undo close to the edit controls and give running the workflow its own action.",
    ],
    parts: blocks({
      inspector: "Field",
      kind: "Badge",
      actions: "Button",
      feedback: "Alert",
    }),
  },
  {
    name: "workflow-status",
    canvas: true,
    title: "Workflow status",
    summary:
      "Show where a run stands and let someone investigate a step without editing the workflow.",
    question: "Where is the run history easiest to follow?",
    options: [
      { id: "log-right", label: "Side log" },
      { id: "log-below", label: "Bottom log" },
    ],
    layoutNotes: [
      "Keep events beside the graph so a reader can follow the run without scrolling away from the active step.",
      "Move events below the graph to make room for long messages and wide branches.",
    ],
    rules: [
      "Keep the editor’s node positions and connections. Replace edit tools with progress and elapsed time.",
      "Pair each state color with a label or icon. Show running steps even when another step is selected.",
      "Separate run controls from step inspection. Pausing must freeze progress and the clock together.",
    ],
    parts: blocks({
      state: "Status",
      completion: "Progress",
      controls: "Button",
    }),
  },
  {
    name: "task-manager",
    title: "Task manager",
    summary:
      "Scan the release backlog, find an owner and update a task without leaving the project.",
    question: "How would you scan a project’s tasks?",
    options: [
      { id: "list", label: "Grouped list" },
      { id: "board", label: "Status board" },
    ],
    layoutNotes: [
      "Group compact rows by status. Align the same fields across rows so people can scan down a column.",
      "Give each status a lane and keep the same task fields in the same order on every card.",
    ],
    rules: [
      "Put project progress above the list. Keep search, filters and a single new-task action in reach.",
      "Lead with the task title. Use consistent identifiers and show priority and owner without opening the task.",
      "Keep filters and edits when changing layouts. Offer a way to clear filters when nothing matches.",
    ],
    parts: blocks({
      progress: "Progress",
      search: "TextField",
      filters: "SelectField",
      owner: "Avatar",
      priority: "Badge",
      state: "Status",
      details: "Textarea",
      create: "Button",
      empty: "EmptyState",
    }),
  },
  {
    name: "explainer",
    title: "Explainer document",
    summary:
      "Explain a process in reading order, then let the reader try it in context.",
    question: "Where should the section links live?",
    options: [
      { id: "outline-rail", label: "Side outline" },
      { id: "inline-outline", label: "Inline contents" },
    ],
    layoutNotes: [
      "Keep an outline beside the reading column on wide screens. Mark the section in view and move links above the text on phones.",
      "Place the contents between the introduction and first section. Keep the reading column centered.",
    ],
    rules: [
      "Start with the reader’s question. Use descriptive headings and keep paragraphs to a readable measure of about 65 characters per line.",
      "Place the diagram next to the explanation it supports. Keep optional implementation details behind a disclosure.",
      "Use section links for movement within the document. Give the next action a clear destination in the app.",
    ],
    parts: blocks({
      title: "Heading",
      outline: "NavItem",
      diagram: "Workflow",
      example: "Card",
      note: "Alert",
      disclosure: "Accordion",
      next: "Button",
    }),
  },
];

export const pageByName = new Map(pages.map((page) => [page.name, page]));
