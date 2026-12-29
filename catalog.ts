import { colors, fonts, presets, type DarkId, type Style } from "./styles";
import { darkStudies } from "./dark";
import {
  isStudyId,
  studies,
  studyById,
  studyGroups,
  studyId,
  type StudyId,
} from "./lab/studies";
import { humanizedTitle, type Study } from "./lab/types";

export { isStudyId, studies, studyById, studyGroups, studyId };
export type { StudyId };

const legacySamples = {
  workspace: "Workspace",
  inbox: "Inbox",
  insights: "Analytics",
  flowchart: "Flowchart",
  typography: "Article",
  spacing: "Schedule",
  cards: "Project card",
  accent: "Invitation",
  button: "Button",
  fields: "Form fields",
  selection: "Selection controls",
  badges: "Badges",
  alerts: "Alerts",
} as const;
export type LegacySample = keyof typeof legacySamples;
export type Sample = LegacySample | StudyId;
export const samples: { [key in Sample]: string } = {
  ...legacySamples,
  ...(Object.fromEntries(
    studies.map((s) => [studyId(s), s.title || humanizedTitle(s.name)]),
  ) as { [key in StudyId]: string }),
};
export type LegacyTopic =
  | "style"
  | "dark"
  | "tone"
  | "accent"
  | "iconWeight"
  | "font"
  | "headingCase"
  | "tracking"
  | "bodySize"
  | "leading"
  | "density"
  | "divider"
  | "depth"
  | "radius"
  | "buttonStyle"
  | "buttonIcon"
  | "buttonSize"
  | "buttonRadius"
  | "field"
  | "labelPosition"
  | "tabs"
  | "switchShape"
  | "badge"
  | "alert"
  | "navigation"
  | "navActive"
  | "inboxLayout"
  | "unread"
  | "avatar"
  | "chartKind"
  | "chartGrid"
  | "metricLayout"
  | "delta"
  | "tableStyle"
  | "layout"
  | "connectors"
  | "grid"
  | "nodeShape"
  | "nodeColor"
  | "ports"
  | "edgeStyle";
export type Topic = LegacyTopic | StudyId | DarkId;

export function isDarkTopic(topic: string): topic is DarkId {
  return topic.startsWith("dark:");
}
export type TopicKind = "token" | "layout" | "control";
export type Option = {
  id: string;
  label: string;
  patch: Partial<Style>;
  preset?: Style;
};
export type Test = {
  id: string;
  topic: Topic;
  kind: TopicKind;
  title: string;
  sample: Sample;
  question: string;
  options: Option[] | number;
};

export function optionIdForValue(value: unknown): string {
  return (
    String(value)
      .replace(/^#/, "")
      .replace(/[^a-zA-Z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "value"
  );
}
export function pixelOptionId(n: number): string {
  return n + "px";
}
const legacyTopicKinds = {
  style: "token",
  dark: "token",
  tone: "token",
  accent: "token",
  iconWeight: "token",
  font: "token",
  headingCase: "token",
  tracking: "token",
  bodySize: "token",
  leading: "token",
  density: "token",
  divider: "token",
  depth: "token",
  radius: "token",
  buttonStyle: "control",
  buttonIcon: "control",
  buttonSize: "token",
  buttonRadius: "token",
  field: "control",
  labelPosition: "control",
  tabs: "control",
  switchShape: "control",
  badge: "control",
  alert: "control",
  navigation: "layout",
  navActive: "control",
  inboxLayout: "layout",
  unread: "control",
  avatar: "control",
  chartKind: "layout",
  chartGrid: "control",
  metricLayout: "layout",
  delta: "control",
  tableStyle: "control",
  layout: "layout",
  connectors: "control",
  grid: "layout",
  nodeShape: "layout",
  nodeColor: "control",
  ports: "layout",
  edgeStyle: "control",
} as const;
function kindForStudy(s: Study): "control" | "layout" {
  if (s.parts) {
    if (s.parts.length) return "layout";
  }
  return "control";
}
export function kindForStudyId(id: StudyId): "control" | "layout" {
  const found = studyById.get(id);
  return found ? kindForStudy(found) : "control";
}
export const studyKinds: { [key in StudyId]?: TopicKind } = {};
for (const item of studies) studyKinds[studyId(item)] = kindForStudy(item);
export const topicKinds: { [key in Topic]: TopicKind } = {
  ...legacyTopicKinds,
  ...(studyKinds as { [key in StudyId]: TopicKind }),
  ...Object.fromEntries(
    darkStudies.map(({ topic }) => [topic, "token" as const]),
  ),
};
export function kindForTopic(topic: Topic): TopicKind {
  return topicKinds[topic];
}
// Option IDs are stable within a topic. Append new options rather than
// reordering existing ones; v1 positional votes are migrated in trials.ts.
function choice<K extends keyof Style>(
  topic: K & Topic,
  title: string,
  sample: Sample,
  question: string,
  values: NonNullable<Style[K]>[],
  labels?: string[],
): Test {
  return {
    id: topic,
    topic,
    kind: kindForTopic(topic),
    title,
    sample,
    question,
    options: values.map((value, i) => ({
      id: optionIdForValue(value),
      label:
        labels?.[i] ??
        (typeof value === "string" && !value.startsWith("#")
          ? value[0].toUpperCase() + value.slice(1)
          : String(value)),
      patch: { [topic]: value },
    })),
  };
}

export const legacyGroups: { name: string; tests: Test[] }[] = [
  {
    name: "Look and feel",
    tests: [
      {
        id: "style",
        topic: "style",
        kind: "token",
        title: "Overall style",
        sample: "workspace",
        question: "Which workspace feels more like you?",
        options: presets.map((preset) => ({
          id: optionIdForValue(preset.name),
          label: preset.name,
          patch: preset,
          preset,
        })),
      },
      choice(
        "dark",
        "Appearance",
        "workspace",
        "Which feels easier on your eyes?",
        [false, true],
        ["Light", "Dark"],
      ),
      choice(
        "tone",
        "Surface palette",
        "workspace",
        "Which background suits the workspace?",
        [0, 1, 2, 3, 4, 5, 6, 7],
        ["Slate", "Sand", "Mint", "Rose", "Neutral", "Lavender", "Sky", "Lime"],
      ),
      choice(
        "accent",
        "Accent color",
        "accent",
        "Which accent color do you prefer?",
        colors,
      ),
      choice(
        "iconWeight",
        "Icon weight",
        "spacing",
        "Which icons are easier to recognize?",
        [1.2, 2, 3],
        ["Fine", "Regular", "Heavy"],
      ),
    ],
  },
  {
    name: "Typography",
    tests: [
      choice(
        "font",
        "Typeface",
        "typography",
        "Which typeface would you rather read?",
        Object.keys(fonts) as Style["font"][],
      ),
      choice(
        "headingCase",
        "Heading case",
        "typography",
        "How should titles read?",
        ["none", "uppercase", "lowercase"],
        ["Sentence case", "ALL CAPS", "lowercase"],
      ),
      choice(
        "tracking",
        "Letter spacing",
        "typography",
        "Which title spacing looks right?",
        [-0.055, 0, 0.07],
        ["Tight", "Normal", "Wide"],
      ),
      choice(
        "bodySize",
        "Reading size",
        "typography",
        "Which text size feels comfortable?",
        [14, 16, 18, 20],
        ["14px", "16px", "18px", "20px"],
      ),
      choice(
        "leading",
        "Line height",
        "typography",
        "Which lines are easier to follow?",
        [1.25, 1.55, 1.85],
      ),
    ],
  },
  {
    name: "Surfaces",
    tests: [
      choice(
        "density",
        "Spacing",
        "spacing",
        "Which spacing feels right?",
        [0, 1, 2],
        ["Compact", "Default", "Roomy"],
      ),
      choice(
        "divider",
        "Dividers",
        "workspace",
        "How prominent should separators be?",
        ["faint", "visible", "strong"],
      ),
      choice(
        "depth",
        "Elevation",
        "cards",
        "Which card treatment do you prefer?",
        [0, 1, 2],
        ["Flat", "Subtle", "Offset"],
      ),
      {
        id: "radius",
        topic: "radius",
        kind: "token",
        title: "Card corners",
        sample: "cards",
        question: "Which card corners look better?",
        options: 24,
      },
    ],
  },
  {
    name: "Buttons",
    tests: [
      choice(
        "buttonStyle",
        "Button fill",
        "button",
        "Which primary action stands out best?",
        ["solid", "outline", "soft"],
      ),
      choice(
        "buttonIcon",
        "Icon placement",
        "button",
        "Which button label reads better?",
        ["start", "end", "none"],
        ["Before", "After", "No icon"],
      ),
      choice(
        "buttonSize",
        "Button height",
        "button",
        "Which target size feels right?",
        [32, 40, 48, 56],
        ["32px", "40px", "48px", "56px"],
      ),
      {
        id: "buttonRadius",
        topic: "buttonRadius",
        kind: "token",
        title: "Button radius",
        sample: "button",
        question: "Which button shape feels right?",
        options: 20,
      },
    ],
  },
  {
    name: "Controls",
    tests: [
      choice(
        "field",
        "Field borders",
        "fields",
        "Which fields look easier to fill in?",
        ["outline", "filled", "underline"],
      ),
      choice(
        "labelPosition",
        "Field labels",
        "fields",
        "Where should labels sit?",
        ["above", "beside", "inside"],
      ),
      choice(
        "tabs",
        "Tab selection",
        "selection",
        "Which plan selector is clearer?",
        ["segment", "line", "pill"],
      ),
      choice(
        "switchShape",
        "Switch shape",
        "selection",
        "Which switch state is easier to read?",
        ["round", "square", "check"],
      ),
      choice(
        "badge",
        "Status badges",
        "badges",
        "Which statuses can you scan faster?",
        ["tint", "solid", "outline", "dot"],
      ),
      choice(
        "alert",
        "Alerts",
        "alerts",
        "How should notices get your attention?",
        ["tint", "stripe", "outline"],
      ),
    ],
  },
  {
    name: "Inbox",
    tests: [
      choice(
        "navigation",
        "Navigation",
        "inbox",
        "Where would you look for navigation?",
        ["side", "top", "rail"],
        ["Sidebar", "Top bar", "Icon rail"],
      ),
      choice(
        "navActive",
        "Active section",
        "inbox",
        "Which navigation highlight is clearer?",
        ["tint", "bar", "fill"],
      ),
      choice(
        "inboxLayout",
        "Messages",
        "inbox",
        "Which inbox is easier to scan?",
        ["rows", "cards"],
      ),
      choice(
        "unread",
        "Unread messages",
        "inbox",
        "How should unread messages stand out?",
        ["dot", "bold", "stripe"],
      ),
      choice("avatar", "Avatars", "inbox", "Which avatar shape fits?", [
        "circle",
        "rounded",
        "square",
      ]),
    ],
  },
  {
    name: "Analytics",
    tests: [
      choice(
        "chartKind",
        "Chart type",
        "insights",
        "Which chart tells the story best?",
        ["area", "line", "bar", "step"],
      ),
      choice(
        "chartGrid",
        "Chart grid",
        "insights",
        "Which guides help you read the chart?",
        ["horizontal", "both", "none"],
      ),
      choice(
        "metricLayout",
        "Key figures",
        "insights",
        "Which layout makes the numbers clear?",
        ["tiles", "inline", "stacked"],
      ),
      choice(
        "delta",
        "Change indicators",
        "insights",
        "How should changes be marked?",
        ["tint", "arrow", "text"],
      ),
      choice(
        "tableStyle",
        "Table rows",
        "insights",
        "Which rows are easier to follow?",
        ["rules", "stripes", "plain"],
      ),
    ],
  },
  {
    name: "Flowchart",
    tests: [
      choice(
        "layout",
        "Flow direction",
        "flowchart",
        "Which flow is easier to follow?",
        ["vertical", "horizontal"],
      ),
      choice(
        "connectors",
        "Connectors",
        "flowchart",
        "Which connections are clearer?",
        ["curve", "elbow", "straight"],
        ["Curved", "Elbows", "Straight"],
      ),
      choice(
        "grid",
        "Canvas grid",
        "flowchart",
        "Which canvas would you work on?",
        ["dots", "lines", "plain"],
      ),
      choice(
        "nodeShape",
        "Node shape",
        "flowchart",
        "Which shape works best for each step?",
        ["card", "pill", "tile"],
      ),
      choice(
        "nodeColor",
        "Node colors",
        "flowchart",
        "How should the steps use color?",
        ["accent", "category", "neutral"],
      ),
      choice(
        "ports",
        "Connection points",
        "flowchart",
        "Which connection points should be visible?",
        ["all", "connected", "hidden"],
      ),
      choice(
        "edgeStyle",
        "Line style",
        "flowchart",
        "Which lines help you trace the path?",
        ["solid", "dash", "heavy"],
      ),
    ],
  },
];
export const catalogVersion = 5;
const originalTests = legacyGroups.flatMap((group) => group.tests);
// The v1 topic/option ordering is frozen in legacyGroups above. Migration
// of positional v1 votes replays against v1Tests, so new studies are
// appended after this snapshot (in `tests`) without disturbing saved choices.
export const v1Tests = originalTests;
export const v1TopicOrder = originalTests.map((t) => t.topic);
export const v1OptionIds = Object.fromEntries(
  originalTests.map((t) => [
    t.topic,
    typeof t.options === "number" ? [] : t.options.map((o) => o.id),
  ]),
);
export function testForStudy(s: Study): Test {
  const id = studyId(s);
  return {
    id,
    topic: id,
    kind: kindForStudy(s),
    title: s.title || humanizedTitle(s.name),
    sample: id,
    question: s.question,
    options: s.options.map((look) => ({
      id: look.id,
      label: look.label,
      patch: { variants: { [id]: look.id } },
    })),
  };
}
export const newGroups: { name: string; tests: Test[] }[] = studyGroups.map(
  (group) => ({
    name: group.name,
    tests: group.studies.map((s) => testForStudy(s)),
  }),
);
export const darkTests: Test[] = darkStudies.map(
  ({ topic, title, question, sample, options }) => ({
    id: topic,
    topic,
    title,
    question,
    sample,
    kind: "token",
    options: options.map(([id, label]) => ({
      id,
      label,
      patch: { variants: { [topic]: id } },
    })),
  }),
);
export const groups = [
  ...legacyGroups,
  ...newGroups,
  { name: "Dark mode", tests: darkTests },
];
export const newTests = newGroups.flatMap((group) => group.tests);
export const tests = [...v1Tests, ...newTests, ...darkTests];
export const testsByTopic = new Map(tests.map((t) => [t.topic, t] as const));
export const testsById = new Map(tests.map((t) => [t.id, t] as const));
