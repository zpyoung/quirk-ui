import { spec } from "../contract";
import type { Tone } from "./base";

/** Element rendered by Text: a paragraph by default, or an inline span. */
export type TextElement = "p" | "span";

/** Text colour roles; `default` is the inherited ink colour. */
export type TextTone = "default" | "muted" | Tone;

/** Logical text alignment (`start`/`end` follow the inline direction). */
export type TextAlign = "start" | "center" | "end" | "justify";

/** Named font weights. */
export type TextWeight = "normal" | "medium" | "semibold" | "bold";

/** Text size relative to the profile body size (`md` is `--body-size`). */
export type TextSize = "sm" | "md" | "lg";

/** Line-height roles; `normal` is the profile `--leading`. */
export type TextLeading = "tight" | "normal" | "relaxed";

/** Separator orientation. */
export type SeparatorOrientation = "horizontal" | "vertical";

const TEXT_TONES: readonly TextTone[] = [
  "default",
  "muted",
  "info",
  "success",
  "warning",
  "danger",
  "neutral",
];
const TEXT_ALIGNS: readonly TextAlign[] = ["start", "center", "end", "justify"];
const TEXT_WEIGHTS: readonly TextWeight[] = [
  "normal",
  "medium",
  "semibold",
  "bold",
];
const TEXT_SIZES: readonly TextSize[] = ["sm", "md", "lg"];
const TEXT_LEADINGS: readonly TextLeading[] = ["tight", "normal", "relaxed"];

/** Resolve a Text element: only `"span"` stays inline, everything else is a paragraph. */
export function textElementTag(value: unknown): TextElement {
  return value === "span" ? "span" : "p";
}

/** Resolve a Text tone, falling back to `"default"` (the inherited ink). */
export function resolveTextTone(value: unknown): TextTone {
  return TEXT_TONES.includes(value as TextTone)
    ? (value as TextTone)
    : "default";
}

/** Resolve a Text alignment, falling back to logical `"start"`. */
export function resolveTextAlign(value: unknown): TextAlign {
  return TEXT_ALIGNS.includes(value as TextAlign)
    ? (value as TextAlign)
    : "start";
}

/** Resolve a Text weight, falling back to `"normal"`. */
export function resolveTextWeight(value: unknown): TextWeight {
  return TEXT_WEIGHTS.includes(value as TextWeight)
    ? (value as TextWeight)
    : "normal";
}

/** Resolve a Text size, falling back to `"md"` (the profile body size). */
export function resolveTextSize(value: unknown): TextSize {
  return TEXT_SIZES.includes(value as TextSize) ? (value as TextSize) : "md";
}

/** Resolve a Text leading role, falling back to `"normal"` (the profile leading). */
export function resolveTextLeading(value: unknown): TextLeading {
  return TEXT_LEADINGS.includes(value as TextLeading)
    ? (value as TextLeading)
    : "normal";
}

/**
 * Resolve a line-clamp count: a positive finite number floors to whole
 * lines; anything else (including 0) means no clamping.
 */
export function resolveTextClamp(value: unknown): number {
  const n =
    typeof value === "number"
      ? value
      : typeof value === "string"
        ? Number(value)
        : NaN;
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

/** Resolve a separator orientation; only `"vertical"` is vertical. */
export function resolveSeparatorOrientation(
  value: unknown,
): SeparatorOrientation {
  return value === "vertical" ? "vertical" : "horizontal";
}

/**
 * Whether a link is indicated as opening elsewhere: explicitly via the
 * `external` prop, or implicitly by `target="_blank"`.
 */
export function resolveLinkExternal(
  external: unknown,
  target: unknown,
): boolean {
  return external === true || target === "_blank";
}

/**
 * Merge a link `rel` with the tokens required for `target="_blank"`
 * (`noopener noreferrer`); an absent result stays `undefined` so no
 * empty `rel` attribute is rendered.
 */
export function mergeLinkRel(
  rel: unknown,
  target: unknown,
): string | undefined {
  const tokens =
    typeof rel === "string" ? rel.split(/\s+/).filter(Boolean) : [];
  if (target === "_blank") {
    for (const token of ["noopener", "noreferrer"]) {
      if (!tokens.includes(token)) tokens.push(token);
    }
  }
  return tokens.length > 0 ? tokens.join(" ") : undefined;
}

const commonProps = {
  className: "string; extra classes appended to the root class list",
  id: "string; id applied to the root element",
  style:
    "string | record; inline styles on the root (CSS custom properties allowed)",
  title: "string; title attribute on the root",
} as const;

const clickEvent =
  "Detail is the native MouseEvent. React calls onClick; vanilla calls onClick and emits q:click once per activation, and cancelling either (preventDefault on the event or on q:click) cancels the navigation. External updates emit nothing.";

export const typographySpecs = [
  spec({
    name: "Text",
    description:
      "Body copy rendered as a paragraph (default) or an inline span (p.q-text / span.q-text) inheriting the active profile's body size and leading. Tone, size, weight, alignment and leading are data attributes styled by targeted CSS; clamp truncates visually (one-line ellipsis at 1, multiline line-clamp above) while the full text stays in the DOM, selectable and readable by assistive technology.",
    parts: ["root"],
    props: {
      children:
        "string | Node (ReactNode in React); text content, wins over label when both are supplied",
      label:
        "string | Node; text content used when children is omitted (vanilla fallback)",
      as: "'p' | 'span' (default 'p'); paragraph or inline element. Headings belong to the Heading API, not Text",
      tone: "'default' | 'muted' | 'info' | 'success' | 'warning' | 'danger' | 'neutral' (default 'default'); maps to data-tone and the text colour",
      size: "'sm' | 'md' | 'lg' (default 'md'); maps to data-size, md is the profile --body-size",
      weight:
        "'normal' | 'medium' | 'semibold' | 'bold' (default 'normal'); maps to data-weight",
      leading:
        "'tight' | 'normal' | 'relaxed' (default 'normal'); maps to data-leading, normal is the profile --leading",
      align:
        "'start' | 'center' | 'end' | 'justify' (default 'start'); maps to data-align with logical alignment",
      clamp:
        "number; maximum visible lines (0 or omitted = no clamp). 1 is one-line ellipsis; greater values use multiline line-clamp. The full text remains in the DOM either way",
      ...commonProps,
    },
    defaults: {
      as: "p",
      tone: "default",
      size: "md",
      weight: "normal",
      leading: "normal",
      align: "start",
      clamp: 0,
    },
    slots: ["children"],
    events: {},
    accessibility:
      "Plain p/span with no role or accessible name of its own: the text is read as ordinary content, stays selectable, and survives visual clamping in the accessibility tree. Use Heading for headings.",
    tokens: [
      "--ink",
      "--muted",
      "--accent",
      "--positive",
      "--danger",
      "--body-size",
      "--leading",
      "--q-text-clamp",
    ],
    preferences: ["bodySize", "leading"],
    example: { as: "p", children: "Release notes are ready for review." },
  }),
  spec({
    name: "Separator",
    description:
      "Semantic divider rendered as hr.q-separator. A meaningful separator carries role=separator with an explicit aria-orientation; a decorative one is aria-hidden with no role so assistive technology skips it. Horizontal rules span the container (taking their own line in a wrapping flex layout); vertical rules use the inline-start border and align-self:stretch so they fill a flex row.",
    parts: ["root"],
    props: {
      orientation:
        "'horizontal' | 'vertical' (default 'horizontal'); maps to data-orientation and, when meaningful, aria-orientation",
      decorative:
        "boolean (default false); when true the rule is hidden from assistive technology (aria-hidden, no role) and is purely visual",
      role: "string; role override for a meaningful separator (default 'separator'); ignored when decorative",
      "aria-label":
        "string; accessible name for a meaningful separator when the division needs a label",
      ...commonProps,
    },
    defaults: { orientation: "horizontal", decorative: false },
    slots: [],
    events: {},
    accessibility:
      "Meaningful: native hr exposed as role=separator with aria-orientation matching the orientation prop, so only meaningful dividers appear in the accessibility tree. Decorative: aria-hidden=true and no role or orientation, so it is skipped entirely; never make a decorative separator the only carrier of meaning.",
    tokens: ["--line", "--gap"],
    preferences: ["divider", "density"],
    example: { orientation: "horizontal", decorative: false },
  }),
  spec({
    name: "Link",
    description:
      "Native anchor (a.q-link) with href, target, rel and download passed through to the element. Optional leading and trailing icons render inside aria-hidden spans so they never contribute to the accessible name. When external is true, or the target is _blank, a decorative external glyph plus visually hidden '(opens in a new tab)' text joins the name; _blank always merges noopener noreferrer into rel. Native modified-click and Enter behaviour is preserved, and onClick / q:click can cancel a navigation once. Use NavItem inside navigation lists instead.",
    parts: ["root", "icon", "external"],
    props: {
      children:
        "string | Node (ReactNode in React); link text, wins over label when both are supplied",
      label:
        "string | Node; link text used when children is omitted (vanilla fallback)",
      href: "string; anchor href, applied verbatim",
      target:
        "string; native target (e.g. '_blank'); _blank merges noopener noreferrer into rel",
      rel: "string; native rel tokens, merged with noopener noreferrer when target is _blank",
      download:
        "boolean | string; native download attribute (true renders an empty download attribute)",
      icon: "string | Node (ReactNode in React); leading decorative icon inside an aria-hidden span.q-link-icon. JSON string icons render as text",
      trailingIcon:
        "string | Node (ReactNode in React); trailing decorative icon inside an aria-hidden span.q-link-icon.q-link-trailing-icon",
      external:
        "boolean (default false); when true the link is indicated as opening elsewhere. Target _blank implies the same indication",
      onClick:
        "function (React/vanilla options only, never JSON); called with the native MouseEvent, preventDefault cancels the navigation",
      "aria-label":
        "string; accessible-name override when the visible text is not descriptive",
      ...commonProps,
    },
    defaults: { external: false },
    slots: ["children", "icon", "trailingIcon"],
    states: ["external"],
    events: { click: clickEvent },
    methods: ["focus"],
    accessibility:
      "Native anchor: the accessible name comes from the link text; the icon and trailing-icon slots and the external glyph are aria-hidden, while the external destination text '(opens in a new tab)' is part of the name when external or target=_blank indicates a new destination. Enter activates the link and modified clicks keep their native new-tab/window behaviour; intercepting with preventDefault (React onClick, or a q:click listener in vanilla/HTML) cancels the navigation.",
    form: "Native anchor element, not a form control: it submits nothing and contributes no form data. A named anchor keeps native download navigation.",
    tokens: ["--accent", "--ink", "--focus-ring"],
    preferences: ["accent", "tone"],
    assertions: ["render", "a11y", "visual", "cleanup", "keyboard"],
    example: {
      href: "https://example.com/quirk-guide",
      target: "_blank",
      icon: "★",
      children: "Quirk UI guide",
    },
  }),
];
