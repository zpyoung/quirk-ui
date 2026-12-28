export const fonts = {
  Inter: '"Inter Variable", sans-serif',
  Manrope: '"Manrope Variable", sans-serif',
  Lora: "Lora, serif",
  "IBM Plex Mono": '"IBM Plex Mono", monospace',
};
export const colors = [
  "#22252b",
  "#5055ed",
  "#2563eb",
  "#008363",
  "#c34e15",
  "#c22e75",
];
export type Style = {
  name: string;
  font: keyof typeof fonts;
  accent: string;
  radius: number;
  density: number;
  depth: number;
  dark: boolean;
  tone: number;
};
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
];
const backgrounds = [
  "#f7f8fb",
  "#f6f1e7",
  "#edf6f2",
  "#fbf1f7",
  "#f3f3f3",
  "#f4f0ff",
];
const darks = [
  "#151623",
  "#241e18",
  "#101e1b",
  "#271a25",
  "#181818",
  "#211933",
];
export function tokens(s: Style) {
  const { dark, tone, depth, radius, density, accent } = s;
  const surface = dark ? "#22232b" : tone === 1 ? "#fffcf6" : "#fff";
  const ink = dark ? "#fafafa" : tone === 1 ? "#30261e" : "#191a21";
  const lightness = Array.from(
    [1, 3, 5],
    (p, i) =>
      [0.2126, 0.7152, 0.0722][i] *
      ((parseInt(accent.slice(p, p + 2), 16) / 255 + 0.055) / 1.055) ** 2.4,
  ).reduce((a, b) => a + b);
  return {
    "--bg": (dark ? darks : backgrounds)[tone],
    "--surface": dark
      ? `color-mix(in srgb, ${darks[tone]} 94%, white)`
      : surface,
    "--ink": ink,
    "--muted": dark ? "#bec0ca" : "#646671",
    "--line": dark ? "#ffffff26" : "#1718231a",
    "--accent": accent,
    "--on-accent": lightness > 0.18 ? "#080808" : "white",
    "--font": fonts[s.font],
    "--radius": radius + "px",
    "--gap": [14, 21, 28][density] + "px",
    "--border": depth === 2 ? `2px solid ${ink}` : "1px solid var(--line)",
    "--shadow": [
      "none",
      "0 2px 4px #10102206,0 1px 2px #10102205",
      `4px 4px 0 ${ink}`,
    ][depth],
  };
}
