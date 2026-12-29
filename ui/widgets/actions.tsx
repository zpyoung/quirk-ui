import {
  useCallback,
  type ComponentPropsWithRef,
  type ReactNode,
  type RefCallback,
} from "react";
import {
  CLOSE_GLYPH_PATH,
  CLOSE_GLYPH_VIEWBOX,
  iconButtonAccessibleName,
  spinnerClass,
  type ButtonType,
  type ButtonVariant,
  type SpinnerSize,
} from "@zpyoung/quirk-core";
import { Button } from "../core";
import { cx } from "../cx";

export type { SpinnerSize };

export type IconButtonProps = Omit<
  ComponentPropsWithRef<"button">,
  "children"
> & {
  /** Accessible name; required and non-empty (throws otherwise). */
  label: string;
  /** Icon slot content; ignored while close or pending. */
  icon?: ReactNode;
  /** Render the standard framework-free close glyph instead of icon. */
  close?: boolean;
  variant?: ButtonVariant;
  pending?: boolean;
};

/** Framework-free close glyph, identical in every adapter. */
function CloseGlyph() {
  return (
    <svg
      viewBox={CLOSE_GLYPH_VIEWBOX}
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={CLOSE_GLYPH_PATH} />
    </svg>
  );
}

/**
 * Icon-only action built on the actual Button component, so variant, type,
 * disabled and pending behavior (decorative spinner replacing the icon, one
 * visually-hidden Loading prefix, aria-busy/aria-disabled, suppressed
 * activation, native disabled untouched) match Button exactly in React.
 * Button stamps data-q-component="Button" on its root; the ref callback
 * re-stamps the root as IconButton so the rendered root names this
 * component, matching the vanilla and HTML roots.
 */
export function IconButton({
  label,
  icon,
  close = false,
  variant,
  type,
  pending = false,
  disabled,
  onClick,
  className,
  ref,
  "aria-label": ariaLabel,
  ...props
}: IconButtonProps) {
  const name = iconButtonAccessibleName(label, pending, ariaLabel);
  const setRootRef = useCallback<RefCallback<HTMLButtonElement>>(
    (el) => {
      if (el) el.setAttribute("data-q-component", "IconButton");
      if (typeof ref === "function") return ref(el);
      else if (ref && typeof ref === "object")
        (ref as { current: HTMLButtonElement | null }).current = el;
    },
    [ref],
  );
  return (
    <Button
      {...props}
      ref={setRootRef}
      type={type}
      variant={variant}
      pending={pending}
      disabled={disabled}
      onClick={onClick}
      aria-label={name}
      className={cx("q-icon-button", className)}
      icon={close ? <CloseGlyph /> : icon}
    />
  );
}

export type SpinnerProps = Omit<ComponentPropsWithRef<"span">, "children"> & {
  /** Accessible name for named mode; empty selects decorative mode. */
  label?: string;
  /** Force decorative (aria-hidden, no role) mode, ignoring the label. */
  decorative?: boolean;
  size?: SpinnerSize;
};

/**
 * Token-sized progress indicator. Named mode (a label or aria-label and
 * not decorative) is a polite status announced once; decorative mode is
 * aria-hidden. The ring restyles from --spinner-size and is still under
 * prefers-reduced-motion (see actions.css).
 */
export function Spinner({
  label,
  decorative = false,
  size,
  className,
  ref,
  "aria-label": ariaLabel,
  ...props
}: SpinnerProps) {
  const name = (ariaLabel ?? label ?? "").trim();
  const named = !decorative && name !== "";
  return (
    <span
      {...props}
      ref={ref}
      data-q-component="Spinner"
      data-q-part="root"
      className={cx(spinnerClass(size), className)}
      role={named ? "status" : undefined}
      aria-label={named ? name : undefined}
      aria-hidden={named ? undefined : true}
    />
  );
}
