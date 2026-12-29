import { spec } from "../contract";
import styleProfile from "../../quirk-style.json" with { type: "json" };

/** Shared tone names; each maps to a `q-<tone>` class setting `--tone`. */
export type Tone = "info" | "success" | "warning" | "danger" | "neutral";
export const TONES: readonly Tone[] = [
  "info",
  "success",
  "warning",
  "danger",
  "neutral",
];

/** Button visual variants (`q-button-<variant>`). */
export type ButtonVariant = "primary" | "secondary" | "quiet" | "danger";
export const BUTTON_VARIANTS: readonly ButtonVariant[] = [
  "primary",
  "secondary",
  "quiet",
  "danger",
];

/** Native button types. A button defaults to `button`, never `submit`. */
export type ButtonType = "button" | "submit" | "reset";

export type HeadingLevel = 1 | 2 | 3;

/** Initials used by Avatar: first code point of each of the first two words, upper-cased. */
export function initials(name: string | null | undefined): string {
  if (!name) return "";
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => Array.from(word)[0] ?? "")
    .join("")
    .toUpperCase();
}
export const avatarInitials = initials;
export function getInitials(name: string | null | undefined): string {
  return initials(name);
}

/** Resolve a tone, falling back when the value is not a known tone. */
export function resolveTone(
  tone: Tone | string | null | undefined,
  fallback: Tone = "neutral",
): Tone {
  return TONES.includes(tone as Tone) ? (tone as Tone) : fallback;
}

/** `q-<tone>` class for a tone, with fallback tone. */
export function toneClass(
  tone: Tone | string | null | undefined,
  fallback: Tone = "neutral",
): string {
  return `q-${resolveTone(tone, fallback)}`;
}

/** Alert role: an explicit role wins; danger announces assertively, others politely. */
export function alertRole(
  tone: Tone | string | null | undefined,
  role?: string | null,
): string {
  if (role) return role;
  return resolveTone(tone, "info") === "danger" ? "alert" : "status";
}
export const resolveAlertRole = alertRole;

/** Resolve a heading level to 1, 2 or 3 (default 2). */
export function resolveHeadingLevel(level: unknown): HeadingLevel {
  const n = typeof level === "string" ? Number(level) : level;
  return n === 1 || n === 2 || n === 3 ? n : 2;
}

/** Tag name (`h1`|`h2`|`h3`) for a heading level. */
export function headingTag(level: unknown): "h1" | "h2" | "h3" {
  return `h${resolveHeadingLevel(level)}` as "h1" | "h2" | "h3";
}

/** Resolve a button variant, falling back to primary. */
export function resolveButtonVariant(
  variant: string | null | undefined,
): ButtonVariant {
  return BUTTON_VARIANTS.includes(variant as ButtonVariant)
    ? (variant as ButtonVariant)
    : "primary";
}

/** Full button class list for a variant (without any consumer className). */
export function buttonClass(variant?: string | null): string {
  return `q-button q-button-${resolveButtonVariant(variant)}`;
}

/** Resolve a button type; only submit/reset survive, everything else is `button`. */
export function resolveButtonType(type: string | null | undefined): ButtonType {
  return type === "submit" || type === "reset" ? type : "button";
}

/**
 * `aria-current` attribute value for a nav item: an explicit
 * `aria-current` wins, then the `current` alias (`true` -> "page",
 * `false` -> "false", strings pass through). Undefined removes it.
 */
export function navCurrentValue(
  current?: boolean | string | null,
  ariaCurrent?: boolean | string | null,
): string | undefined {
  const raw = ariaCurrent !== undefined ? ariaCurrent : current;
  if (raw === undefined || raw === null) return undefined;
  if (raw === true) return "page";
  if (raw === false) return "false";
  return String(raw);
}

/** Raw theme tokens from the saved quirk-style.json profile. */
export const themeTokens: Record<string, string> = Object.fromEntries(
  Object.entries(styleProfile.tokens).map(
    ([key, value]) => [key, String(value)] as const,
  ),
);
export const quirkTokens = themeTokens;
export const defaultThemeTokens = themeTokens;

const providerTokens = Object.keys(themeTokens);
const toneTokens = [
  "--tone",
  "--accent",
  "--positive",
  "--danger",
  "--muted",
  "--surface",
  "--line",
  "--radius",
];
const clickEvent =
  "Detail is the native MouseEvent. React calls onClick; vanilla calls onClick and emits q:click once per activation. External updates emit nothing.";

const containerProps = {
  children:
    "string | Node (ReactNode in React); content rendered inside the root. JSON examples use a string.",
  className: "string; extra classes appended to the root class list",
  id: "string; id applied to the root element",
  style:
    "string | record; inline styles on the root (CSS custom properties allowed)",
  title: "string; title attribute on the root",
} as const;

export const baseSpecs = [
  spec({
    name: "QuirkProvider",
    description:
      "Theme scope for descendant widgets. The q-ui class supplies default CSS variables; tokens and style override them.",
    parts: ["root"],
    props: {
      ...containerProps,
      theme:
        "'light' | 'dark'; sets data-theme on the root. Use light to reset a nested dark scope.",
      tokens:
        "record of CSS custom property names and values; overrides the theme, and inline style wins over tokens",
    },
    slots: ["children"],
    events: {},
    accessibility:
      "Plain div with the q-ui class; it adds no semantics or accessible name. Descendants keep their own names.",
    tokens: providerTokens,
    preferences: ["dark"],
    example: { children: "Team inbox" },
  }),
  spec({
    name: "Stack",
    description:
      "Vertical flex container (div.q-stack) with the theme gap. Purely presentational: no listeners are attached in vanilla.",
    parts: ["root"],
    props: { ...containerProps },
    slots: ["children"],
    events: {},
    accessibility:
      "Plain div; no semantics. Children keep their own accessible names.",
    tokens: ["--gap"],
    preferences: ["density"],
    example: { children: "First stack item" },
  }),
  spec({
    name: "Inline",
    description:
      "Wrapping horizontal flex container (div.q-inline) with the theme gap; items wrap onto new lines in narrow containers and RTL.",
    parts: ["root"],
    props: { ...containerProps },
    slots: ["children"],
    events: {},
    accessibility:
      "Plain div; no semantics. Children keep their own accessible names.",
    tokens: ["--gap"],
    preferences: ["density"],
    example: { children: "Inline item" },
  }),
  spec({
    name: "Card",
    description:
      "Surface container (div.q-card): column flex with padding, border, radius and shadow from the theme. Purely presentational.",
    parts: ["root"],
    props: { ...containerProps },
    slots: ["children"],
    events: {},
    accessibility:
      "Plain div; no semantics. Children keep their own accessible names.",
    tokens: ["--gap", "--surface", "--border", "--shadow", "--radius", "--ink"],
    preferences: ["radius", "depth"],
    example: { children: "Card content" },
  }),
  spec({
    name: "Heading",
    description:
      "Section heading rendered as h1, h2 or h3 by level (default h2) with class q-heading, matching the React Heading element.",
    parts: ["root"],
    props: {
      children: "string | Node (ReactNode in React); heading text",
      level: "1 | 2 | 3; heading element level (default 2)",
      className: "string; extra classes appended to q-heading",
      id: "string; id applied to the heading element",
      style: "string | record; inline styles on the heading element",
      title: "string; title attribute",
    },
    defaults: { level: 2 },
    slots: ["children"],
    events: {},
    accessibility:
      "Real h1/h2/h3 element, so the heading text is the accessible name and it appears in the heading outline at the requested level.",
    tokens: ["--ink", "--tracking", "--heading-case"],
    preferences: ["headingCase", "tracking"],
    example: { level: 2, children: "Review feedback summary" },
  }),
  spec({
    name: "Button",
    description:
      "Native button element with q-button variant classes. Icon content renders first (order from --button-icon-order) inside an aria-hidden span; type defaults to button so a button inside a form never submits implicitly. Vanilla accepts a DOM node icon and label/children content. While pending, the icon slot is replaced by a decorative spinner (span.q-button-icon.q-spinner, part 'spinner') and the retained label is prefixed with a visually-hidden 'Loading: '; the spinner is still (non-animated) under prefers-reduced-motion.",
    parts: ["root", "icon", "spinner"],
    props: {
      children:
        "string | Node (ReactNode in React); button label content, wins over label when both are supplied",
      label:
        "string | Node; visible button text used in vanilla when children is omitted",
      icon: "string | Node (ReactNode in React); rendered before the content inside an aria-hidden span.q-button-icon. JSON string icons render as text.",
      variant:
        "'primary' | 'secondary' | 'quiet' | 'danger' (default 'primary'); maps to q-button-<variant>",
      type: "'button' | 'submit' | 'reset' (default 'button'); the literal default keeps buttons inert inside forms",
      disabled: "boolean; native disabled attribute and property",
      pending:
        "boolean (default false); while pending, renders the decorative spinner in place of the icon, keeps the label (prefixed with a visually-hidden 'Loading: '), sets aria-busy='true', aria-disabled='true' and data-state='pending' without touching native disabled (focus and width retained), and suppresses click activation (preventDefault; no onClick or q:click) so an async action cannot be submitted twice. Clearing pending restores the icon, any supplied aria-disabled/aria-busy values, and the original disabled state.",
      onClick:
        "function (React/vanilla options only, never JSON); called with the native MouseEvent",
      className: "string; extra classes appended to the button classes",
      id: "string; id applied to the button",
      title: "string; title attribute",
      "aria-label":
        "string; accessible name override when the visible content is not descriptive",
    },
    defaults: {
      variant: "primary",
      type: "button",
      disabled: false,
      pending: false,
    },
    slots: ["children", "icon"],
    states: ["disabled", "pending"],
    events: { click: clickEvent },
    methods: ["focus"],
    accessibility:
      "Native button: accessible name from its content (icon slot is aria-hidden), Space/Enter activates it, disabled removes it from tab order. A descriptive aria-label should supplement icon-only use. While pending, aria-busy and aria-disabled are true, data-state is 'pending' and a single visually-hidden 'Loading: ' prefix joins the accessible name (the spinner itself is aria-hidden); the button stays focusable with its enabled-versus-disabled state exactly as supplied, repeated activation is suppressed, and clearing pending restores the previous aria values.",
    form: "Native button element. type defaults to 'button', so it does not submit an enclosing form unless type='submit' is set explicitly; a named button contributes its value on submit like a native button. While pending, click activation is prevented (no onClick, no q:click, no form submission), so a repeated Space/Enter/click cannot submit the same async action twice; clearing pending restores normal activation and the original disabled state.",
    tokens: [
      "--button-bg",
      "--button-ink",
      "--button-ring",
      "--button-height",
      "--button-radius",
      "--button-icon",
      "--button-icon-order",
      "--accent",
      "--surface",
      "--line",
      "--danger",
      "--ink",
    ],
    preferences: [
      "buttonStyle",
      "buttonIcon",
      "buttonSize",
      "buttonRadius",
      "iconWeight",
    ],
    assertions: ["render", "a11y", "visual", "cleanup", "keyboard"],
    example: { children: "Add reviewer", icon: "★", variant: "primary" },
  }),
  spec({
    name: "Badge",
    description:
      "Inline tone label (span.q-badge q-<tone>). Purely presentational; the tone is conveyed visually and the text itself remains the accessible content.",
    parts: ["root"],
    props: {
      children: "string | Node (ReactNode in React); badge text",
      label:
        "string | Node; badge text used in vanilla when children is omitted",
      tone: "'info' | 'success' | 'warning' | 'danger' | 'neutral' (default 'neutral'); maps to q-<tone>",
      className: "string; extra classes appended to q-badge and the tone class",
      id: "string; id applied to the span",
      title: "string; title attribute",
    },
    defaults: { tone: "neutral" },
    slots: ["children"],
    events: {},
    accessibility:
      "Plain span; no role and no accessible name of its own — the badge text comes from children (label in vanilla when children is omitted) and is read as ordinary text. Meaning must not rely on tone colour alone.",
    tokens: toneTokens,
    preferences: ["badge", "tone"],
    example: { children: "Ready", tone: "success" },
  }),
  spec({
    name: "Alert",
    description:
      "Tone message region (div.q-alert q-<tone>). Danger uses role=alert by default; every other tone uses role=status unless a role is supplied.",
    parts: ["root"],
    props: {
      children: "string | Node (ReactNode in React); message text",
      label:
        "string | Node; message text used in vanilla when children is omitted",
      tone: "'info' | 'success' | 'warning' | 'danger' | 'neutral' (default 'info'); maps to q-<tone>",
      role: "string; live-region role override (default 'alert' for danger, 'status' otherwise)",
      className: "string; extra classes appended to q-alert and the tone class",
      id: "string; id applied to the div",
      title: "string; title attribute",
    },
    defaults: { tone: "info" },
    slots: ["children"],
    events: {},
    accessibility:
      "Live region: role=alert for tone=danger, otherwise role=status, unless role is overridden. The announced message text comes from children (label in vanilla when children is omitted).",
    tokens: [...toneTokens, "--ink"],
    preferences: ["alert", "tone"],
    example: {
      children: "All checks passed. The release is ready to ship.",
      tone: "success",
    },
  }),
  spec({
    name: "Avatar",
    description:
      "Person avatar (span.q-avatar, role=img). Shows the image when src is given (alt empty, the span carries the name), otherwise the initials derived from name.",
    parts: ["root"],
    props: {
      name: "string; person name. Becomes aria-label and the source of the initials fallback (first letters of the first two words, upper-cased).",
      src: "string; image URL. When present the img fills the avatar; when absent or empty the initials are shown.",
      alt: "string; img alt text (default empty string because the labelled span carries the name)",
      role: "string; role override (default 'img')",
      "aria-label": "string; accessible-name override (default the name prop)",
      "aria-hidden":
        "boolean | string; set to true when the avatar sits inside a labelled control (as in InboxRow) so the sender is not announced twice",
      className: "string; extra classes appended to q-avatar",
      id: "string; id applied to the span",
      title: "string; title attribute",
    },
    slots: [],
    states: ["initials", "image"],
    events: {},
    accessibility:
      "role=img with aria-label from name (or an aria-label override). The inner img has empty alt; without src the initials text is presentational inside the labelled span.",
    tokens: ["--accent", "--on-accent", "--avatar-radius"],
    preferences: ["avatar"],
    example: { name: "Maya Chen" },
  }),
  spec({
    name: "Sidebar",
    description:
      "Navigation landmark (nav.q-sidebar) labelled by the label prop. Purely presentational container for NavItem children; instances are independent.",
    parts: ["root"],
    props: {
      children: "string | Node (ReactNode in React); navigation items",
      label: "string; aria-label for the nav landmark",
      "aria-label":
        "string; accessible-name override, wins over label when both are supplied",
      className: "string; extra classes appended to q-sidebar",
      id: "string; id applied to the nav",
      title: "string; title attribute",
    },
    slots: ["children"],
    events: {},
    accessibility:
      "Native nav landmark named by label (aria-label). Give each sidebar on a page a distinct label so landmarks are distinguishable.",
    tokens: ["--surface", "--gap"],
    preferences: ["navigation", "density"],
    example: { label: "Primary", children: "Inbox" },
  }),
  spec({
    name: "NavItem",
    description:
      "Real anchor (a.q-nav-item) for navigation. Icon content renders first inside an aria-hidden span; the current item carries aria-current. Router click handling stays composable through onClick and the vanilla q:click event.",
    parts: ["root", "icon"],
    props: {
      children:
        "string | Node (ReactNode in React); link text, wins over label when both are supplied",
      label:
        "string | Node; link text used in vanilla when children is omitted",
      icon: "string | Node (ReactNode in React); rendered before the text inside an aria-hidden span. JSON string icons render as text.",
      href: "string; anchor href (link target), applied verbatim",
      "aria-current":
        "boolean | string; current-item attribute (true renders 'page', false renders 'false'); wins over current when both are supplied",
      current:
        "boolean | string; alias for aria-current used by vanilla consumers (true renders 'page')",
      target: "string; anchor target attribute",
      rel: "string; anchor rel attribute",
      download: "boolean | string; anchor download attribute",
      onClick:
        "function (React/vanilla options only, never JSON); called with the native MouseEvent. Preventing it (or q:click) keeps the default navigation from proceeding.",
      className: "string; extra classes appended to q-nav-item",
      id: "string; id applied to the anchor",
      title: "string; title attribute",
    },
    slots: ["children", "icon"],
    states: ["current"],
    events: { click: clickEvent },
    methods: ["focus"],
    accessibility:
      "Real anchor with link text as the accessible name (icon slot aria-hidden). The current item exposes aria-current='page' by default; href and target are the native attributes, so Tab reaches the link and Enter activates it.",
    form: "Not a form control: a native anchor. It never submits form data.",
    tokens: [
      "--ink",
      "--subtle",
      "--tint",
      "--accent",
      "--button-radius",
      "--icon-weight",
    ],
    preferences: ["navigation", "navActive", "iconWeight"],
    assertions: ["render", "a11y", "visual", "cleanup", "keyboard"],
    example: {
      href: "#inbox",
      children: "Inbox",
      icon: "★",
      "aria-current": "page",
    },
  }),
  spec({
    name: "InboxRow",
    description:
      "Message row as a native button: sender avatar (aria-hidden), unread visually-hidden prefix, sender and subject text, and an optional time. Unread shows the theme stripe (q-unread). Activation is a normal button click; consumers toggle unread themselves.",
    parts: ["root", "avatar", "message", "time"],
    props: {
      sender:
        "string; sender name. Shown in bold, used for the avatar initials and its aria-label.",
      subject:
        "string; message subject text, truncated with ellipsis in narrow containers while the full text stays in the accessible name",
      time: "string; optional timestamp shown at the trailing edge (part rendered only when supplied)",
      unread:
        "boolean; unread state. Adds q-unread (stripe) and the visually-hidden 'Unread: ' prefix (default false)",
      type: "'button'; InboxRow always renders a native button with type=button and never submits a form",
      disabled: "boolean; native disabled attribute and property",
      onClick:
        "function (React/vanilla options only, never JSON); called with the native MouseEvent",
      className:
        "string; extra classes appended to q-inbox-row (and q-unread when unread)",
      id: "string; id applied to the button",
      title: "string; title attribute",
      "aria-label": "string; accessible-name override for the whole row",
    },
    defaults: { unread: false, type: "button" },
    slots: [],
    states: ["unread", "disabled"],
    events: { click: clickEvent },
    methods: ["focus"],
    accessibility:
      "Native button whose accessible name comes from its contents — the sender and subject text, prefixed by a visually-hidden 'Unread: ' on unread rows — unless an aria-label override is supplied, which wins. The avatar is aria-hidden and contributes no name. Long subjects keep their full text in the accessible name even when visually truncated.",
    form: "Native button element with type always 'button': it activates on click/Space/Enter and never submits an enclosing form.",
    tokens: ["--surface", "--ink", "--line", "--subtle", "--accent", "--font"],
    preferences: ["inboxLayout", "unread", "avatar"],
    assertions: ["render", "a11y", "visual", "cleanup", "keyboard"],
    example: {
      sender: "Maya Chen",
      subject: "Pricing page is ready for review",
      time: "9:42",
      unread: true,
    },
  }),
];
