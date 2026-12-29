import type { StudyId } from "./lab/studies";
import { darkPalette } from "./dark";

export type DarkId = `dark:${string}`;

// Profile-only token safeguards. This marker must survive render spreads
// and the structured clone used to pass a Style to component preview frames.
// Profile storage and export deliberately exclude it from choices and bundles.
export const profileContrast = "profileContrast";

export const fonts = {
  Inter: '"Inter Variable", sans-serif',
  Manrope: '"Manrope Variable", sans-serif',
  Lora: "Lora, serif",
  "IBM Plex Mono": '"IBM Plex Mono", monospace',
  "Space Grotesk": '"Space Grotesk Variable", sans-serif',
  Nunito: '"Nunito Variable", sans-serif',
  Fraunces: '"Fraunces Variable", serif',
};
export const colors = [
  "#22252b",
  "#5055ed",
  "#2563eb",
  "#008363",
  "#c34e15",
  "#c22e75",
  "#853ad8",
  "#087e99",
  "#c62c3c",
  "#a16a00",
  "#477321",
  "#764a37",
  "#ef885a",
];
export type Style = {
  name: string;
  font: keyof typeof fonts;
  accent: string;
  radius: number;
  buttonRadius?: number;
  layout?: "horizontal" | "vertical";
  connectors?: "curve" | "elbow" | "straight";
  nodeShape?: "card" | "pill" | "tile";
  edgeStyle?: "solid" | "dash" | "heavy";
  ports?: "all" | "connected" | "hidden";
  nodeColor?: "accent" | "category" | "neutral";
  navigation?: "side" | "top" | "rail";
  navActive?: "tint" | "bar" | "fill";
  inboxLayout?: "rows" | "cards";
  unread?: "dot" | "bold" | "stripe";
  avatar?: "circle" | "rounded" | "square";
  chartKind?: "area" | "line" | "bar" | "step";
  chartGrid?: "horizontal" | "both" | "none";
  metricLayout?: "tiles" | "inline" | "stacked";
  tableStyle?: "rules" | "stripes" | "plain";
  delta?: "tint" | "arrow" | "text";
  field?: "outline" | "filled" | "underline";
  labelPosition?: "above" | "beside" | "inside";
  badge?: "tint" | "solid" | "outline" | "dot";
  tabs?: "segment" | "line" | "pill";
  alert?: "tint" | "stripe" | "outline";
  switchShape?: "round" | "square" | "check";
  buttonStyle?: "solid" | "outline" | "soft";
  buttonSize?: number;
  buttonIcon?: "start" | "end" | "none";
  iconWeight?: number;
  headingCase?: "none" | "uppercase" | "lowercase";
  tracking?: number;
  bodySize?: number;
  leading?: number;
  divider?: "faint" | "visible" | "strong";
  grid?: "dots" | "lines" | "plain";
  density: number;
  depth: number;
  dark: boolean;
  tone: number;
  motion?: "system" | "reduced";
  [profileContrast]?: true;
  variants?: Partial<Record<StudyId | DarkId, string>>;
};

export function inMode(style: Style, dark: boolean): Style {
  return style.dark === dark ? style : { ...style, dark };
}
export const presets: Style[] = [
  {
    name: "Studio",
    font: "Inter",
    accent: colors[1],
    radius: 12,
    density: 1,
    depth: 1,
    dark: false,
    tone: 0,
  },
  {
    name: "Editorial",
    font: "Lora",
    accent: "#a34429",
    radius: 2,
    density: 2,
    depth: 0,
    dark: false,
    tone: 1,
  },
  {
    name: "Terminal",
    font: "IBM Plex Mono",
    accent: "#54e5af",
    radius: 3,
    density: 0,
    depth: 0,
    dark: true,
    tone: 2,
  },
  {
    name: "Soft",
    font: "Manrope",
    accent: "#ba377b",
    radius: 24,
    density: 2,
    depth: 1,
    dark: false,
    tone: 3,
  },
  {
    name: "Mono",
    font: "Inter",
    accent: colors[0],
    radius: 6,
    density: 0,
    depth: 0,
    dark: false,
    tone: 4,
  },
  {
    name: "Bold",
    font: "Manrope",
    accent: "#6831d5",
    radius: 8,
    density: 1,
    depth: 2,
    dark: false,
    tone: 5,
  },
  {
    name: "Blueprint",
    font: "Space Grotesk",
    accent: "#0b59cf",
    radius: 0,
    density: 0,
    depth: 0,
    dark: false,
    tone: 6,
    divider: "visible",
    buttonStyle: "outline",
    headingCase: "uppercase",
    navigation: "rail",
    grid: "lines",
    connectors: "elbow",
  },
  {
    name: "Citrus",
    font: "Nunito",
    accent: "#477321",
    radius: 20,
    density: 2,
    depth: 1,
    dark: false,
    tone: 7,
    buttonRadius: 20,
    buttonSize: 44,
    iconWeight: 2.6,
    badge: "solid",
    tabs: "pill",
    navigation: "top",
  },
  {
    name: "Gazette",
    font: "Fraunces",
    accent: "#edba73",
    radius: 4,
    density: 1,
    depth: 0,
    dark: true,
    tone: 1,
    buttonIcon: "end",
    tracking: 0,
    field: "underline",
    tabs: "line",
    chartKind: "line",
    inboxLayout: "cards",
  },
  {
    name: "Plum",
    font: "Space Grotesk",
    accent: "#d9a3ff",
    radius: 15,
    density: 1,
    depth: 1,
    dark: true,
    tone: 5,
    buttonStyle: "soft",
    iconWeight: 1.25,
    navigation: "rail",
    field: "filled",
    chartKind: "bar",
    nodeColor: "category",
  },
];
const backgrounds = [
  "#f7f8fb",
  "#f6f1e7",
  "#edf6f2",
  "#fbf1f7",
  "#f3f3f3",
  "#f4f0ff",
  "#e6f1ff",
  "#f3f7dc",
];
function channel(hex: string, index: number) {
  if (hex.length === 4) {
    const digit = hex[index + 1];
    return parseInt(digit + digit, 16);
  }
  const offset = index * 2 + 1;
  return parseInt(hex.slice(offset, offset + 2), 16);
}

function mixHex(from: string, to: string, amount: number) {
  let result = "#";
  for (let i = 0; i < 3; i++) {
    const a = channel(from, i);
    const b = channel(to, i);
    result += Math.round(a + (b - a) * amount)
      .toString(16)
      .padStart(2, "0");
  }
  return result;
}

const luminanceWeights = [0.2126, 0.7152, 0.0722];

function luminance(hex: string) {
  let result = 0;
  for (let i = 0; i < 3; i++) {
    const c = channel(hex, i) / 255;
    result +=
      luminanceWeights[i] *
      (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  }
  return result;
}

function readableOn(color: string, backdrop: number, dark: boolean) {
  // Accent is also small text, not merely decorative. Keep it on the
  // foreground side of the most demanding surface at WCAG AA contrast.
  const limit = dark
    ? (backdrop + 0.05) * 4.5 - 0.05
    : (backdrop + 0.05) / 4.5 - 0.05;
  const meets = (l: number) => (dark ? l >= limit : l <= limit);
  if (meets(luminance(color))) return color;
  const endpoint = dark ? "#fff" : "#000";
  let low = 0,
    high = 1,
    result = endpoint;
  for (let i = 0; i < 8; i++) {
    const mid = (low + high) / 2;
    const proposed = mixHex(color, endpoint, mid);
    if (meets(luminance(proposed))) {
      result = proposed;
      high = mid;
    } else {
      low = mid;
    }
  }
  return result;
}

export function tokens(s: Style) {
  const { dark, tone, depth, radius, density } = s;
  const palette = dark ? darkPalette(s) : undefined;
  let accent = palette?.["--accent"] ?? s.accent;
  const surface = tone === 1 ? "#fffcf6" : "#fff";
  const ink = tone === 1 ? "#30261e" : "#191a21";
  const solid = !s.buttonStyle || s.buttonStyle === "solid";
  let profileColors:
    | Record<"--accent" | "--on-accent" | "--ink" | "--muted", string>
    | undefined;
  if (s[profileContrast]) {
    const panel = palette?.["--surface"] ?? surface;
    const foreground = palette?.["--ink"] ?? ink;
    const muted = palette?.["--muted"] ?? "#646671";
    const canvas = palette?.["--bg"] ?? backgrounds[tone];
    const subtle = mixHex(panel, foreground, 0.06);
    const backdrop = palette
      ? Math.max(
          luminance(canvas),
          luminance(panel),
          luminance(subtle),
          luminance(palette["--control"]),
          luminance(palette["--selection"]),
        )
      : Math.min(luminance(canvas), luminance(panel), luminance(subtle));
    // Legacy dark tokens may express the accent tint as CSS. Use the same
    // tint in RGB here so we can measure it without a DOM or computed styles.
    if (!accent.startsWith("#")) accent = mixHex(s.accent, "#fff", 0.52);
    accent = readableOn(accent, backdrop, dark);
    // Accent fills need their own foreground; do not reuse the text color
    // from the surrounding surface. Choose the larger contrast ratio;
    // (L + .05)/.05 = 1.05/(L + .05) is the black/white crossover.
    const onAccent =
      luminance(accent) >= Math.sqrt(0.05 * 1.05) - 0.05 ? "#000" : "#fff";
    profileColors = {
      "--accent": accent,
      "--on-accent": onAccent,
      "--ink": readableOn(foreground, backdrop, dark),
      "--muted": readableOn(muted, backdrop, dark),
    };
  }
  const buttonInk = s[profileContrast]
    ? "var(--ink)"
    : "color-mix(in srgb, var(--accent) 55%, var(--ink))";
  const line =
    s.divider === "strong" ? "42%" : s.divider === "visible" ? "24%" : "10%";
  const lightness = dark
    ? 0
    : Array.from(
        [1, 3, 5],
        (p, i) =>
          [0.2126, 0.7152, 0.0722][i] *
          ((parseInt(accent.slice(p, p + 2), 16) / 255 + 0.055) / 1.055) ** 2.4,
      ).reduce((a, b) => a + b);
  return {
    "--bg": backgrounds[tone],
    "--surface": surface,
    "--ink": ink,
    "--muted": "#646671",
    "--line": `color-mix(in srgb, var(--ink) ${line}, transparent)`,
    "--accent": accent,
    "--on-accent": lightness > 0.18 ? "#080808" : "white",
    "--border": depth === 2 ? `2px solid ${ink}` : "1px solid var(--line)",
    "--shadow": [
      "none",
      "0 2px 4px #10102206,0 1px 2px #10102205",
      `4px 4px 0 ${ink}`,
    ][depth],
    ...palette,
    ...profileColors,
    ...(s[profileContrast]
      ? { "--profile-reading": "var(--body-size)/var(--leading) var(--font)" }
      : {}),
    ...(s.motion ? { "--motion": s.motion } : {}),
    "--font": fonts[s.font],
    "--button-bg": solid
      ? accent
      : s.buttonStyle === "soft"
        ? "color-mix(in srgb, var(--accent) 15%, var(--surface))"
        : "transparent",
    "--button-ink": solid ? "var(--on-accent)" : buttonInk,
    "--button-ring":
      s.buttonStyle === "outline"
        ? `inset 0 0 0 1.5px ${s[profileContrast] ? "var(--accent)" : buttonInk}`
        : "none",
    "--button-height": s.buttonSize ? `${s.buttonSize}px` : undefined,
    "--button-icon": s.buttonIcon === "none" ? "none" : "block",
    "--button-icon-order": s.buttonIcon === "end" ? 1 : 0,
    "--icon-weight": s.iconWeight ?? 1.8,
    "--heading-case": s.headingCase ?? "none",
    "--tracking": (s.tracking ?? -0.035) + "em",
    "--body-size": (s.bodySize ?? 16) + "px",
    "--leading": s.leading ?? 1.6,
    "--avatar-radius":
      s.avatar === "rounded" ? "25%" : s.avatar === "square" ? "0" : "50%",
    "--radius": radius + "px",
    "--button-radius": (s.buttonRadius ?? radius * 0.72) + "px",
    "--gap": [14, 21, 28][density] + "px",
  };
}

// CSS tokens are the --* keys above. Structural/control preferences (field,
// labelPosition, buttonStyle, layout, ...) are not tokens: they map to
// component props or data attributes below and never enter tokens().
export type TokenMap = ReturnType<typeof tokens>;
export const tokenNames: readonly string[] = [
  "--bg",
  "--surface",
  "--ink",
  "--muted",
  "--line",
  "--accent",
  "--on-accent",
  "--font",
  "--button-bg",
  "--button-ink",
  "--button-ring",
  "--button-height",
  "--button-icon",
  "--button-icon-order",
  "--icon-weight",
  "--heading-case",
  "--tracking",
  "--body-size",
  "--leading",
  "--avatar-radius",
  "--radius",
  "--button-radius",
  "--gap",
  "--border",
  "--shadow",
  "--positive",
  "--danger",
  "--warning",
  "--on-tone",
  "--control",
  "--selection",
  "--chart-grid",
  "--scrim",
  "--flow-dot",
  "--profile-reading",
  "--motion",
];

export type LabelPosition = "above" | "beside" | "inside";
export type ButtonVariant = "primary" | "secondary" | "quiet";
export function buttonVariantFor(s: Style): ButtonVariant {
  return s.buttonStyle === "outline"
    ? "secondary"
    : s.buttonStyle === "soft"
      ? "quiet"
      : "primary";
}
export function labelPositionFor(s: Style): LabelPosition {
  return s.labelPosition ?? "above";
}
export function pairedPropsFor(s: Style) {
  return {
    button: { variant: buttonVariantFor(s) },
    textField: {
      labelPosition: labelPositionFor(s),
      field: s.field ?? "outline",
    },
  } as const;
}
