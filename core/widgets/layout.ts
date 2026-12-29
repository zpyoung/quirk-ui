import { spec } from "../contract";
export type Space = "none" | "xs" | "sm" | "md" | "lg" | "xl";
export const SPACES: readonly Space[] = ["none", "xs", "sm", "md", "lg", "xl"];
export const BREAKPOINTS = { sm: "480px", md: "768px", lg: "1024px" } as const;
export type Breakpoint = "base" | keyof typeof BREAKPOINTS;
export type ResponsiveObject = { [key in Breakpoint]?: string | number };
export type ResponsiveValue = Space | string | number | ResponsiveObject;
export function normalizeSpace(value?: unknown, fallback: Space = "md"): Space {
  return typeof value === "string" &&
    (SPACES as readonly string[]).includes(value)
    ? (value as Space)
    : fallback;
}
export function space(value?: Space | string | null): string {
  const gap = "var(--gap, 14px)";
  switch (normalizeSpace(value ?? undefined, "md")) {
    case "none":
      return "0px";
    case "xs":
      return `calc(${gap} * 0.25)`;
    case "sm":
      return `calc(${gap} * 0.5)`;
    case "lg":
      return `calc(${gap} * 1.5)`;
    case "xl":
      return `calc(${gap} * 2)`;
    default:
      return gap;
  }
}
function isPlainObject(v: unknown): v is { [key: string]: unknown } {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}
export function resolveResponsive(
  value: unknown,
  fallback: string | number,
): { [key in Breakpoint]?: string | number } {
  if (
    isPlainObject(value) &&
    ("base" in value || "sm" in value || "md" in value || "lg" in value)
  ) {
    const out: { [key in Breakpoint]?: string | number } = {
      base: (value.base as string | number) ?? fallback,
    };
    for (const bp of ["sm", "md", "lg"] as const)
      if (value[bp] !== undefined) out[bp] = value[bp] as string | number;
    return out;
  }
  return { base: (value as string | number) ?? fallback };
}
export type LayoutTag =
  | "div"
  | "section"
  | "article"
  | "header"
  | "footer"
  | "main"
  | "aside"
  | "nav"
  | "span";
export type BoxTag = LayoutTag;
export type ContainerTag = LayoutTag;
const LAYOUT_TAGS: readonly string[] = [
  "div",
  "section",
  "article",
  "header",
  "footer",
  "main",
  "aside",
  "nav",
  "span",
];
export function normalizeLayoutTag(value?: unknown): LayoutTag {
  return typeof value === "string" && LAYOUT_TAGS.includes(value)
    ? (value as LayoutTag)
    : "div";
}
function pickEnum(
  value: unknown,
  allowed: readonly string[],
  fallback: string,
): string {
  return typeof value === "string" && allowed.includes(value)
    ? value
    : fallback;
}
export type BoxBackground =
  "transparent" | "surface" | "subtle" | "bg" | "accent";
export type BoxRadius = "none" | "sm" | "md" | "lg" | "full";
export interface BoxConfig {
  padding?: unknown;
  background?: unknown;
  border?: unknown;
  radius?: unknown;
}
export function boxVars(config: BoxConfig = {}): { [key: string]: string } {
  const padding = space(normalizeSpace(config.padding, "none"));
  const bgKind = pickEnum(
    config.background,
    ["transparent", "surface", "subtle", "bg", "accent"],
    "transparent",
  );
  const bg =
    bgKind === "surface"
      ? "var(--surface, #fff)"
      : bgKind === "subtle"
        ? "var(--subtle, color-mix(in srgb, var(--ink, #191a21) 6%, transparent))"
        : bgKind === "bg"
          ? "var(--bg, #fff)"
          : bgKind === "accent"
            ? "var(--accent)"
            : "transparent";
  const radiusKind = pickEnum(
    config.radius,
    ["none", "sm", "md", "lg", "full"],
    "none",
  );
  const radius =
    radiusKind === "sm"
      ? "calc(var(--radius, 12px) * 0.5)"
      : radiusKind === "md"
        ? "var(--radius, 12px)"
        : radiusKind === "lg"
          ? "calc(var(--radius, 12px) * 1.5)"
          : radiusKind === "full"
            ? "999px"
            : "0px";
  return {
    "--q-box-padding": padding,
    "--q-box-background": bg,
    "--q-box-border": config.border === true ? "var(--border)" : "none",
    "--q-box-radius": radius,
  };
}
export type FlexDirection = "row" | "row-reverse" | "column" | "column-reverse";
export type FlexWrap = "nowrap" | "wrap" | "wrap-reverse";
export type FlexAlign =
  "stretch" | "flex-start" | "center" | "flex-end" | "baseline";
export type FlexJustify =
  | "flex-start"
  | "center"
  | "flex-end"
  | "space-between"
  | "space-around"
  | "space-evenly";
export interface FlexConfig {
  direction?: unknown;
  wrap?: unknown;
  align?: unknown;
  justify?: unknown;
  gap?: unknown;
  inline?: unknown;
}
function responsiveVars(
  prefix: string,
  value: unknown,
  fallback: string | number,
  map: (v: string | number) => string,
): { [key: string]: string } {
  const resolved = resolveResponsive(value, fallback);
  const out: { [key: string]: string } = {};
  out[prefix] = map(resolved.base ?? fallback);
  for (const bp of ["sm", "md", "lg"] as const)
    if (resolved[bp] !== undefined)
      out[`${prefix}-${bp}`] = map(resolved[bp] as string | number);
  return out;
}
export function flexVars(config: FlexConfig = {}): { [key: string]: string } {
  return {
    ...responsiveVars("--q-flex-direction", config.direction, "row", (v) =>
      pickEnum(v, ["row", "row-reverse", "column", "column-reverse"], "row"),
    ),
    ...responsiveVars("--q-flex-gap", config.gap, "md", (v) =>
      space(normalizeSpace(v, "md")),
    ),
    "--q-flex-wrap": pickEnum(
      config.wrap,
      ["nowrap", "wrap", "wrap-reverse"],
      "nowrap",
    ),
    "--q-flex-align": pickEnum(
      config.align,
      ["stretch", "flex-start", "center", "flex-end", "baseline"],
      "stretch",
    ),
    "--q-flex-justify": pickEnum(
      config.justify,
      [
        "flex-start",
        "center",
        "flex-end",
        "space-between",
        "space-around",
        "space-evenly",
      ],
      "flex-start",
    ),
    "--q-flex-display": config.inline === true ? "inline-flex" : "flex",
  };
}
export type GridMode = "tracks" | "columns" | "min";
export interface GridConfig {
  tracks?: unknown;
  columns?: unknown;
  minItemWidth?: unknown;
  gap?: unknown;
  span?: unknown;
}
function normalizeColumns(value: unknown): number | undefined {
  const n =
    typeof value === "number"
      ? value
      : typeof value === "string" && value.trim() !== ""
        ? Number(value)
        : NaN;
  return Number.isFinite(n)
    ? Math.min(12, Math.max(1, Math.floor(n)))
    : undefined;
}
function normalizeLength(value: unknown): string | undefined {
  if (typeof value === "number" && Number.isFinite(value) && value > 0)
    return `${value}px`;
  if (typeof value !== "string") return undefined;
  const v = value.trim();
  if ((SPACES as readonly string[]).includes(v)) return space(v as Space);
  return /^\d+(\.\d+)?(px|rem|em|%|vw|ch)$/.test(v) ? v : undefined;
}
export function gridSpanStyle(span?: unknown): string | undefined {
  if (span === "full") return "1 / -1";
  const n = normalizeColumns(span);
  return n === undefined ? undefined : `span ${n}`;
}
export function gridVars(config: GridConfig = {}): {
  vars: { [key: string]: string };
  mode: GridMode;
} {
  const tracks =
    typeof config.tracks === "string" &&
    config.tracks.trim() !== "" &&
    !/[;{}]/.test(config.tracks)
      ? config.tracks.trim()
      : undefined;
  const cols = resolveResponsive(config.columns, 1);
  const colsValue = config.columns;
  // Null or invalid columns are treated as absent, so e.g. columns: null
  // clears an inherited columns value and falls through to minItemWidth.
  const hasColumns = isPlainObject(colsValue)
    ? ["base", "sm", "md", "lg"].some(
        (k) => normalizeColumns(colsValue[k]) !== undefined,
      )
    : normalizeColumns(colsValue) !== undefined;
  const vars: { [key: string]: string } = {
    ...responsiveVars("--q-grid-gap", config.gap, "md", (v) =>
      space(normalizeSpace(v, "md")),
    ),
  };
  if (tracks !== undefined) {
    vars["--q-grid-tracks"] = tracks;
    return { vars, mode: "tracks" };
  }
  if (hasColumns) {
    vars["--q-grid-columns"] = String(normalizeColumns(cols.base) ?? 1);
    for (const bp of ["sm", "md", "lg"] as const) {
      const n = normalizeColumns(cols[bp]);
      if (n !== undefined) vars[`--q-grid-columns-${bp}`] = String(n);
    }
    return { vars, mode: "columns" };
  }
  vars["--q-grid-min"] = normalizeLength(config.minItemWidth) ?? "16rem";
  return { vars, mode: "min" };
}
export type ContainerSize = "sm" | "md" | "lg" | "xl" | "full";
export interface ContainerConfig {
  maxWidth?: unknown;
  size?: unknown;
  fluid?: unknown;
  gutter?: unknown;
  nested?: unknown;
}
export function containerMaxWidth(value?: unknown): string {
  const presets: { [key: string]: string } = {
    sm: "40rem",
    md: "48rem",
    lg: "64rem",
    xl: "80rem",
    full: "none",
  };
  if (typeof value === "string" && presets[value] !== undefined)
    return presets[value];
  return normalizeLength(value) ?? presets.lg;
}
export function containerVars(config: ContainerConfig = {}): {
  [key: string]: string;
} {
  const max =
    config.fluid === true
      ? "none"
      : containerMaxWidth(config.maxWidth ?? config.size);
  if (config.nested === true)
    return { "--q-container-max": max, "--q-container-gutter": "0px" };
  return {
    "--q-container-max": max,
    ...responsiveVars("--q-container-gutter", config.gutter, "md", (v) =>
      space(normalizeSpace(v, "md")),
    ),
  };
}
const commonProps = {
  children:
    "string | Node (ReactNode in React); content rendered inside the root in source order",
  className: "string; extra classes appended to the root class list",
  id: "string; id applied to the root element",
  style:
    "string | record; inline styles on the root; wins over component CSS variables",
  title: "string; title attribute on the root",
} as const;
const bpNote =
  "Breakpoints: base below 480px, sm >=480px, md >=768px, lg >=1024px.";
export const layoutSpecs = [
  spec({
    name: "Box",
    description:
      "Lightweight presentational element (div.q-box by default) with allowlisted tag, token padding, background, border and radius. Adds no shadow or spacing by default; Card remains the elevated surface.",
    parts: ["root"],
    props: {
      ...commonProps,
      as: "'div'|'section'|'article'|'header'|'footer'|'main'|'aside'|'nav'|'span'; root element (default 'div')",
      padding:
        "Space ('none'|'xs'|'sm'|'md'|'lg'|'xl'); padding on all sides from the space scale (default 'none')",
      background:
        "'transparent'|'surface'|'subtle'|'bg'|'accent'; background token (default 'transparent')",
      border: "boolean; applies the theme border token (default false)",
      radius:
        "'none'|'sm'|'md'|'lg'|'full'; corner radius from the theme radius token (default 'none')",
    },
    defaults: {
      as: "div",
      padding: "none",
      background: "transparent",
      border: false,
      radius: "none",
    },
    slots: ["children"],
    events: {},
    accessibility:
      "Plain div wrapper by default with no semantics: adds no role and no accessible name of its own, so children content keeps its own accessible name. " +
      "Alternative roles come only from the consumer-selected element (as 'section'|'article'|'header'|'footer'|'main'|'aside'|'nav'|'span' keeps that element's native semantics) or an explicit role/aria-label passed through.",
    tokens: [
      "--gap",
      "--surface",
      "--subtle",
      "--bg",
      "--accent",
      "--ink",
      "--border",
      "--radius",
    ],
    preferences: ["density", "radius"],
    example: {
      children: "Box content",
      padding: "md",
      background: "surface",
      border: true,
      radius: "md",
    },
  }),
  spec({
    name: "Flex",
    description:
      "Flexbox container (div.q-flex) with direction, wrap, align, justify and token gaps, including responsive direction and gap. Items keep DOM source order, shrink below content size, and logical alignment follows dir (RTL).",
    parts: ["root"],
    props: {
      ...commonProps,
      as: "'div'|'section'|'article'|'header'|'footer'|'main'|'aside'|'nav'|'span'; root element (default 'div')",
      direction:
        "FlexDirection | responsive {base,sm,md,lg}; flex direction (default 'row'). " +
        bpNote,
      wrap: "'nowrap'|'wrap'|'wrap-reverse'; flex-wrap (default 'nowrap')",
      align:
        "'stretch'|'flex-start'|'center'|'flex-end'|'baseline'; align-items (default 'stretch')",
      justify:
        "'flex-start'|'center'|'flex-end'|'space-between'|'space-around'|'space-evenly'; justify-content, logical in RTL (default 'flex-start')",
      gap:
        "Space | responsive {base,sm,md,lg}; gap from the shared space resolver (default 'md'). " +
        bpNote,
      inline: "boolean; render inline-flex instead of flex (default false)",
    },
    defaults: {
      as: "div",
      direction: "row",
      wrap: "nowrap",
      align: "stretch",
      justify: "flex-start",
      gap: "md",
      inline: false,
    },
    slots: ["children"],
    events: {},
    accessibility:
      "Plain div wrapper (div.q-flex) by default with no semantics: adds no role and no accessible name of its own; focus and reading order follow DOM source order in LTR and RTL, and children content keeps its own accessible name. " +
      "Alternative roles come only from the consumer-selected element (as 'section'|'article'|'header'|'footer'|'main'|'aside'|'nav'|'span' keeps that element's native semantics) or an explicit role/aria-label passed through.",
    tokens: ["--gap"],
    preferences: ["density"],
    example: {
      children: "Alpha Beta Gamma Delta",
      direction: "row",
      wrap: "wrap",
      align: "center",
      justify: "flex-start",
      gap: "md",
    },
  }),
  spec({
    name: "Grid",
    description:
      "CSS Grid container (div.q-grid). Precedence: explicit tracks, then responsive column count, then auto-fit minimum item width. Generated tracks use bounded minmax(0, 1fr) so items never force overflow. Children may set data-q-span.",
    parts: ["root"],
    props: {
      ...commonProps,
      as: "'div'|'section'|'article'|'header'|'footer'|'main'|'aside'|'nav'|'span'; root element (default 'div')",
      tracks:
        "string; explicit grid-template-columns value, wins over columns and minItemWidth",
      columns:
        "number 1-12 | responsive {base,sm,md,lg} of numbers; equal bounded tracks; null or invalid is treated as absent and falls through to minItemWidth. " +
        bpNote,
      minItemWidth:
        "Space | CSS length (e.g. '12rem', px number); auto-fit minimum item width (default '16rem')",
      gap: "Space | responsive {base,sm,md,lg}; gap from the shared space resolver (default 'md')",
      span: "number 1-12 | 'full'; column span of this grid when nested in another grid",
    },
    defaults: { as: "div", gap: "md" },
    slots: ["children"],
    events: {},
    accessibility:
      "Plain grid container with no semantics; reading order is DOM source order and tracks honour dir (RTL). Children keep their own names.",
    tokens: ["--gap"],
    preferences: ["density"],
    example: { children: "One Two Three Four Five Six", columns: 3, gap: "md" },
  }),
  spec({
    name: "Container",
    description:
      "Centered logical block (div.q-container by default) with max-width presets or fluid mode, responsive logical gutters, and semantic element selection. nested opts out of doubled gutters; gutters use padding-inline so RTL is symmetric.",
    parts: ["root"],
    props: {
      ...commonProps,
      as: "'div'|'section'|'article'|'header'|'footer'|'main'|'aside'|'nav'|'span'; root element (default 'div')",
      maxWidth:
        "'sm'|'md'|'lg'|'xl'|'full' | CSS length; max width preset (default 'lg')",
      size: "'sm'|'md'|'lg'|'xl'|'full' | CSS length; alias for maxWidth when maxWidth is absent",
      fluid:
        "boolean; full width with no max-width, wins over maxWidth (default false)",
      gutter:
        "Space | responsive {base,sm,md,lg}; inline gutter from the shared space resolver (default 'md'). " +
        bpNote,
      nested:
        "boolean; zero inline gutter for nested containers, wins over gutter (default false)",
    },
    defaults: {
      as: "div",
      maxWidth: "lg",
      fluid: false,
      gutter: "md",
      nested: false,
    },
    slots: ["children"],
    events: {},
    accessibility:
      "Plain div wrapper (div.q-container) by default with no semantics: adds no role and no accessible name of its own; centered with margin-inline auto, and children content keeps its own accessible name. " +
      "Alternative roles come only from the consumer-selected element (as 'section'|'article'|'header'|'footer'|'main'|'aside'|'nav'|'span' keeps that element's native semantics) or an explicit role/aria-label passed through.",
    tokens: ["--gap"],
    preferences: ["density"],
    example: { children: "Container content", maxWidth: "md", gutter: "md" },
  }),
];
