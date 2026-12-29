import defaults from "./dark-theme.json" with { type: "json" };
import profile from "./quirk-style.json" with { type: "json" };
import type { Sample } from "./catalog";
import type { DarkId, Style } from "./styles";

// Compare one role at a time. Keep IDs, not raw CSS, in the vote history;
// only the two values declared for each role can enter a resolved theme.
type Choice = [id: string, label: string, value: string];
type DarkStudy = {
  topic: DarkId;
  title: string;
  question: string;
  sample: Sample;
  token: keyof typeof defaults;
  options: [Choice, Choice];
};

export const darkStudies: DarkStudy[] = [
  {
    topic: "dark:canvas",
    title: "Canvas tone",
    sample: "composition:inbox-triage",
    question: "Which background feels better behind your inbox?",
    token: "--bg",
    options: [
      ["black", "Near black", "#06070a"],
      ["slate", "Blue slate", "#192535"],
    ],
  },
  {
    topic: "dark:surface",
    title: "Surface lift",
    sample: "composition:project-planning",
    question: "How far should panels stand out from the page?",
    token: "--surface",
    options: [
      ["close", "Low contrast", "#171e29"],
      ["raised", "Lighter panels", "#313c4c"],
    ],
  },
  {
    topic: "dark:ink",
    title: "Reading contrast",
    sample: "composition:explainer",
    question: "Which text is easier to read for a few minutes?",
    token: "--ink",
    options: [
      ["white", "Bright white", "#ffffff"],
      ["mist", "Soft silver", "#d4dce7"],
    ],
  },
  {
    topic: "dark:muted",
    title: "Secondary text",
    sample: "composition:analytics-report",
    question: "How prominent should the labels and supporting numbers be?",
    token: "--muted",
    options: [
      ["quiet", "Muted blue-gray", "#a3b3c7"],
      ["clear", "Light gray", "#cbd4e0"],
    ],
  },
  {
    topic: "dark:accent",
    title: "Accent color",
    sample: "composition:search-filters",
    question: "Which accent works best on dark controls?",
    token: "--accent",
    options: [
      ["aqua", "Glacier teal", "#65d4e7"],
      ["iris", "Periwinkle", "#b3a9ff"],
    ],
  },
  {
    topic: "dark:border",
    title: "Panel edges",
    sample: "composition:release-dashboard",
    question: "How clearly should each card be outlined?",
    token: "--border",
    options: [
      ["hairline", "Quiet hairline", "1px solid #465263"],
      ["strong", "Strong outline", "2px solid #9dacc0"],
    ],
  },
  {
    topic: "dark:shadow",
    title: "Elevation",
    sample: "component:Accordion",
    question: "Should a raised panel cast a soft shadow or a crisp edge?",
    token: "--shadow",
    options: [
      ["diffuse", "Soft shadow", "0 8px 18px #0009"],
      ["offset", "Offset edge", "5px 5px 0 #000"],
    ],
  },
  {
    topic: "dark:control",
    title: "Input fill",
    sample: "composition:sign-up",
    question: "Should fields look recessed or raised?",
    token: "--control",
    options: [
      ["inset", "Darker fill", "#0b1019"],
      ["raised", "Lighter fill", "#38475a"],
    ],
  },
  {
    topic: "dark:selection",
    title: "Selected row",
    sample: "composition:task-manager",
    question: "How much color should mark the selected task?",
    token: "--selection",
    options: [
      ["subtle", "Quiet tint", "#263246"],
      ["vivid", "Teal highlight", "#115364"],
    ],
  },
  {
    topic: "dark:grid",
    title: "Chart guides",
    sample: "component:LineChart",
    question:
      "Which grid helps you compare values without distracting from the line?",
    token: "--chart-grid",
    options: [
      ["faint", "Faint guides", "#2e394a"],
      ["defined", "Defined guides", "#72849d"],
    ],
  },
  {
    topic: "dark:backdrop",
    title: "Overlay dimming",
    sample: "component:CommandPalette",
    question:
      "How much of the page should remain visible behind a command menu?",
    token: "--scrim",
    options: [
      ["light", "Light veil", "rgb(0 0 0 / 0.2)"],
      ["deep", "Deep dimming", "rgb(0 0 0 / 0.82)"],
    ],
  },
  {
    topic: "dark:workflow",
    title: "Canvas texture",
    sample: "composition:workflow-editor",
    question: "How visible should the workflow grid be?",
    token: "--flow-dot",
    options: [
      ["quiet", "Subtle dots", "#374252"],
      ["bright", "High-contrast dots", "#8798af"],
    ],
  },
];

// Match the playground's surface swatches until a dark-only vote overrides them.
const darkTones = [
  "#151623",
  "#241e18",
  "#101e1b",
  "#271a25",
  "#181818",
  "#211933",
  "#0a203e",
  "#202812",
];
export function darkPalette(style: Style) {
  const palette = { ...defaults };
  if (style.tone !== profile.tone) palette["--bg"] = darkTones[style.tone];
  if (style.divider !== "strong")
    palette["--line"] = style.divider === "visible" ? "#455269" : "#364255";
  if (style.depth < 2) {
    palette["--border"] = "1px solid var(--line)";
    palette["--shadow"] = style.depth ? "0 4px 12px #0006" : "none";
  }
  // Light presets often use a dark accent intended for white paper.
  // Keep the hue readable on dark surfaces until a dark accent is chosen.
  if (style.accent !== profile.accent) {
    palette["--accent"] = `color-mix(in srgb, ${style.accent} 48%, white)`;
  }
  for (const { topic, token, options } of darkStudies) {
    const id = style.variants?.[topic];
    if (!id) continue;
    const pick = options.find(([key]) => key === id);
    if (pick) palette[token] = pick[2];
  }
  return palette;
}
