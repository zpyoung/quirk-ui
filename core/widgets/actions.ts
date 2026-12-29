import { spec } from "../contract";
import type { ButtonType, ButtonVariant } from "./base";

export type { ButtonType, ButtonVariant };

/** Spinner sizes; each maps to a `--spinner-size` token value in actions.css. */
export type SpinnerSize = "sm" | "md" | "lg";
export const SPINNER_SIZES: readonly SpinnerSize[] = ["sm", "md", "lg"];

/** Resolve a spinner size, falling back to `md` for unknown values. */
export function resolveSpinnerSize(
  size: SpinnerSize | string | null | undefined,
): SpinnerSize {
  return SPINNER_SIZES.includes(size as SpinnerSize)
    ? (size as SpinnerSize)
    : "md";
}

/** Full spinner class list for a size. */
export function spinnerClass(size?: SpinnerSize | string | null): string {
  return "q-spinner q-spinner-" + resolveSpinnerSize(size);
}

/** Framework-free close glyph geometry shared by every adapter. */
export const CLOSE_GLYPH_VIEWBOX = "0 0 16 16";
export const CLOSE_GLYPH_PATH = "M3.5 3.5l9 9M12.5 3.5l-9 9";

/**
 * Trim an action label and fail when nothing readable remains. Icon-only
 * actions have no visible text, so a missing label would leave the button
 * unnamed; callers surface this TypeError on mount and on update.
 */
export function requireActionLabel(
  label: string | null | undefined,
  component: string,
): string {
  const name = typeof label === "string" ? label.trim() : "";
  if (!name) {
    throw new TypeError(
      component + ' requires a non-empty "label" for its accessible name',
    );
  }
  return name;
}

/**
 * Accessible name for an icon-only action: the supplied aria-label when
 * present, otherwise the trimmed label. While pending, a single
 * "Loading: " prefix joins the name (the spinner itself is aria-hidden),
 * so the pending state is announced exactly once.
 */
export function iconButtonAccessibleName(
  label: string | null | undefined,
  pending?: boolean | null,
  ariaLabel?: string | null,
): string {
  const override = typeof ariaLabel === "string" ? ariaLabel.trim() : "";
  const name = override || requireActionLabel(label, "IconButton");
  return pending ? "Loading: " + name : name;
}

const clickEvent =
  "Detail is the native MouseEvent. React calls onClick; vanilla calls onClick and emits q:click once per activation. External updates emit nothing. While pending, activation is suppressed entirely (no onClick, no q:click, no form submission).";

export const actionsSpecs = [
  spec({
    name: "IconButton",
    description:
      "Native icon-only button reusing Button variants, type, disabled and pending handling. Square sizing comes from --button-height and the content is a supplied icon slot or, with close:true, a framework-free close glyph. While pending the icon slot is replaced by a decorative spinner and the accessible name gains a single Loading prefix. The icon is the sole visible affordance, so scoped CSS keeps it visible even when the decorative-icon setting (--button-icon: none) hides Button icons.",
    parts: ["root", "icon"],
    props: {
      label:
        "string (required, non-empty after trimming); the accessible name. Mounting or updating with an empty label throws a TypeError rather than rendering an unnamed button",
      icon: "string | Node (ReactNode in React); rendered inside an aria-hidden span.q-button-icon. JSON string icons render as text. Ignored while close is true and while pending",
      close:
        "boolean (default false); when true, renders the standard framework-free close glyph (inline SVG) inside the icon slot instead of the supplied icon",
      variant:
        "'primary' | 'secondary' | 'quiet' | 'danger' (default 'primary'); maps to the Button variant class",
      type: "'button' | 'submit' | 'reset' (default 'button'); the literal default keeps buttons inert inside forms",
      disabled:
        "boolean; native disabled attribute and property, exactly as Button",
      pending:
        "boolean (default false); while pending, renders the decorative spinner (span.q-button-icon.q-spinner, part spinner) in place of the icon, sets aria-busy and aria-disabled to true and data-state to pending without touching native disabled, and suppresses activation so an async action cannot be submitted twice. The square width and focus are retained; clearing pending restores the icon, the supplied aria values and the original disabled state",
      onClick:
        "function (React/vanilla options only, never JSON); called with the native MouseEvent, once per activation",
      "aria-label":
        "string; accessible-name override joined with the Loading prefix while pending",
      className: "string; extra classes appended to the button classes",
      id: "string; id applied to the button",
      title: "string; title attribute",
    },
    defaults: {
      variant: "primary",
      type: "button",
      disabled: false,
      close: false,
      pending: false,
    },
    slots: ["icon"],
    states: ["disabled", "pending"],
    events: { click: clickEvent },
    methods: ["focus"],
    accessibility:
      "Native button: accessible name from label (or aria-label), Space/Enter and pointer activate it once per press, disabled removes it from tab order, and the global focus-visible ring shows focus. While pending, aria-busy and aria-disabled are true, data-state is pending and a single Loading prefix joins the accessible name (spinner aria-hidden, plus one visually-hidden Loading span mirroring Button); the button stays focusable with its supplied disabled state, repeated activation is suppressed, and clearing pending restores the previous name, aria values and disabled state. An empty label throws instead of rendering an unnamed button.",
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
      "--focus-ring",
    ],
    preferences: [
      "buttonStyle",
      "buttonIcon",
      "buttonSize",
      "buttonRadius",
      "iconWeight",
    ],
    example: { label: "Close dialog", close: true, variant: "secondary" },
  }),
  spec({
    name: "Spinner",
    description:
      "Token-sized progress indicator (span with q-spinner and a size class). Decorative mode is aria-hidden with no role; named mode uses role status with the label as its accessible name so loading is announced once. This is the same ring Button and IconButton show while pending. Under prefers-reduced-motion the ring is a still indicator (animation removed) that remains visible.",
    parts: ["root"],
    props: {
      label:
        "string; accessible name for named mode. A non-empty label (or aria-label) selects named mode unless decorative is true",
      decorative:
        "boolean (default false); when true the indicator is aria-hidden with no role and any label is ignored",
      size: "'sm' | 'md' | 'lg' (default 'md', unknown values fall back to 'md'); sizes set the --spinner-size token locally to 12px, 16px and 24px",
      "aria-label":
        "string; accessible-name override for named mode, wins over label",
      className: "string; extra classes appended to the spinner classes",
      id: "string; id applied to the spinner",
      title: "string; title attribute",
    },
    defaults: { size: "md", decorative: false },
    slots: [],
    states: [],
    events: {},
    methods: [],
    accessibility:
      "Decorative mode: aria-hidden true, no role, never announced. Named mode: role status (implicit polite live region) with aria-label from label or aria-label, so the loading state is announced once when it appears; the ring itself carries no text. Under prefers-reduced-motion the animation is removed and the static ring remains as the still indicator.",
    form: "none; a presentational progress indicator that never participates in a form and holds no value",
    tokens: ["--spinner-size", "--spinner-width"],
    preferences: [],
    example: { label: "Loading releases", size: "md" },
  }),
];
