import { colors, fonts, presets, type Style } from "./styles";

export const samples = {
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
export type Sample = keyof typeof samples;
export type Topic = "style" | Exclude<keyof Style, "name">;
export type Option = { label: string; patch: Partial<Style>; preset?: Style };
export type Test = {
  topic: Topic;
  title: string;
  sample: Sample;
  question: string;
  options: Option[] | number;
};

// Sessions store votes by position. Append new options rather than reordering existing ones.
function choice<K extends keyof Style>(
  topic: K & Topic,
  title: string,
  sample: Sample,
  question: string,
  values: NonNullable<Style[K]>[],
  labels?: string[],
): Test {
  return {
    topic,
    title,
    sample,
    question,
    options: values.map((value, i) => ({
      label:
        labels?.[i] ??
        (typeof value === "string" && !value.startsWith("#")
          ? value[0].toUpperCase() + value.slice(1)
          : String(value)),
      patch: { [topic]: value },
    })),
  };
}

export const groups: { name: string; tests: Test[] }[] = [
  {
    name: "Look and feel",
    tests: [
      {
        topic: "style",
        title: "Overall style",
        sample: "workspace",
        question: "Which workspace feels more like you?",
        options: presets.map((preset) => ({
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
        topic: "radius",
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
        topic: "buttonRadius",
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
export const tests = groups.flatMap((group) => group.tests);
