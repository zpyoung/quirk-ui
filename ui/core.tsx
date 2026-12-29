import { useState } from "react";
import type {
  ComponentPropsWithRef,
  CSSProperties,
  MouseEvent,
  ReactNode,
} from "react";
import {
  alertRole,
  buttonClass,
  headingTag,
  initials,
  navCurrentValue,
  resolveButtonType,
  themeTokens,
  toneClass,
} from "@zpyoung/quirk-core";
import type { ButtonVariant, HeadingLevel, Tone } from "@zpyoung/quirk-core";
import profile from "../quirk-style.json";
import { cx } from "./cx";

export const theme = profile;
export type { ButtonVariant, HeadingLevel, Tone };
type ContainerProps = ComponentPropsWithRef<"div">;

export type QuirkProviderProps = ContainerProps & {
  tokens?: Record<string, string>;
};

// Saved theme tokens apply inline (mirroring vanilla createQuirkProvider);
// tokens merge over them and caller style wins last, so local overrides apply.
export function QuirkProvider({
  className,
  style,
  tokens,
  ...props
}: QuirkProviderProps) {
  const mergedStyle = {
    ...themeTokens,
    ...(tokens ?? {}),
    ...(style ?? {}),
  } as CSSProperties;
  return (
    <div
      {...props}
      data-q-react=""
      data-q-component="QuirkProvider"
      data-q-part="root"
      className={cx("q-ui", className)}
      style={mergedStyle}
    />
  );
}

export function Stack({ className, ...props }: ContainerProps) {
  return (
    <div
      {...props}
      data-q-component="Stack"
      data-q-part="root"
      className={cx("q-stack", className)}
    />
  );
}

export function Inline({ className, ...props }: ContainerProps) {
  return (
    <div
      {...props}
      data-q-component="Inline"
      data-q-part="root"
      className={cx("q-inline", className)}
    />
  );
}

export function Card({ className, ...props }: ContainerProps) {
  return (
    <div
      {...props}
      data-q-component="Card"
      data-q-part="root"
      className={cx("q-card", className)}
    />
  );
}

export type HeadingProps = ComponentPropsWithRef<"h2"> & {
  level?: HeadingLevel;
};
export function Heading({ level = 2, className, ...props }: HeadingProps) {
  const Tag = headingTag(level);
  return (
    <Tag
      {...props}
      data-q-component="Heading"
      data-q-part="root"
      className={cx("q-heading", className)}
    />
  );
}

export type ButtonProps = ComponentPropsWithRef<"button"> & {
  variant?: ButtonVariant;
  icon?: ReactNode;
  label?: ReactNode;
  pending?: boolean;
};
export function Button({
  children,
  label,
  variant,
  type,
  icon,
  pending = false,
  disabled,
  onClick,
  "aria-disabled": ariaDisabled,
  "aria-busy": ariaBusy,
  className,
  ...props
}: ButtonProps) {
  const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
    if (pending) {
      event.preventDefault();
      return;
    }
    onClick?.(event);
  };
  return (
    <button
      {...props}
      type={resolveButtonType(type)}
      disabled={disabled}
      aria-disabled={pending ? true : ariaDisabled}
      aria-busy={pending ? true : ariaBusy}
      data-q-component="Button"
      data-q-part="root"
      data-state={pending ? "pending" : undefined}
      onClick={handleClick}
      className={cx(buttonClass(variant), className)}
    >
      {pending ? (
        <span
          className="q-button-icon q-spinner"
          data-q-part="spinner"
          aria-hidden="true"
        />
      ) : icon ? (
        <span className="q-button-icon" data-q-part="icon" aria-hidden="true">
          {icon}
        </span>
      ) : null}
      {pending && <span className="q-visually-hidden">Loading: </span>}
      {children ?? label}
    </button>
  );
}

export type BadgeProps = ComponentPropsWithRef<"span"> & {
  tone?: Tone;
  label?: ReactNode;
};
export function Badge({
  tone = "neutral",
  label,
  children,
  className,
  ...props
}: BadgeProps) {
  return (
    <span
      {...props}
      data-q-component="Badge"
      data-q-part="root"
      className={cx("q-badge", toneClass(tone, "neutral"), className)}
    >
      {children ?? label}
    </span>
  );
}

export type AlertProps = ContainerProps & { tone?: Tone; label?: ReactNode };
export function Alert({
  tone = "info",
  label,
  children,
  className,
  role,
  ...props
}: AlertProps) {
  return (
    <div
      {...props}
      role={alertRole(tone, role) as ComponentPropsWithRef<"div">["role"]}
      data-q-component="Alert"
      data-q-part="root"
      className={cx("q-alert", toneClass(tone, "info"), className)}
    >
      {children ?? label}
    </div>
  );
}

export type AvatarProps = Omit<ComponentPropsWithRef<"span">, "children"> & {
  name: string;
  src?: string;
  alt?: string;
};
export function Avatar({
  name,
  src,
  alt = "",
  onError,
  "aria-label": ariaLabel,
  role,
  className,
  ...props
}: AvatarProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const showImage = Boolean(src) && failedSrc !== src;
  return (
    <span
      role={role ?? "img"}
      aria-label={ariaLabel ?? name}
      {...props}
      data-q-component="Avatar"
      data-q-part="root"
      className={cx("q-avatar", className)}
    >
      {showImage ? (
        <img
          src={src}
          alt={alt}
          onError={(event) => {
            if (src) setFailedSrc(src);
            (onError as ((e: unknown) => void) | undefined)?.(event);
          }}
        />
      ) : (
        initials(name)
      )}
    </span>
  );
}

export type SidebarProps = ComponentPropsWithRef<"nav"> & { label: string };
export function Sidebar({ className, label, ...props }: SidebarProps) {
  return (
    <nav
      aria-label={label}
      {...props}
      data-q-component="Sidebar"
      data-q-part="root"
      className={cx("q-sidebar", className)}
    />
  );
}

export type NavItemProps = ComponentPropsWithRef<"a"> & {
  href: string;
  icon?: ReactNode;
  label?: ReactNode;
  current?: boolean | string;
};
export function NavItem({
  className,
  icon,
  label,
  children,
  current,
  "aria-current": ariaCurrent,
  ...props
}: NavItemProps) {
  const currentValue = navCurrentValue(current, ariaCurrent);
  return (
    <a
      {...props}
      aria-current={currentValue as ComponentPropsWithRef<"a">["aria-current"]}
      data-q-component="NavItem"
      data-q-part="root"
      className={cx("q-nav-item", className)}
    >
      {icon && (
        <span data-q-part="icon" aria-hidden="true">
          {icon}
        </span>
      )}
      {children ?? label}
    </a>
  );
}

export type InboxRowProps = Omit<
  ComponentPropsWithRef<"button">,
  "children" | "type"
> & {
  sender: string;
  subject: string;
  time?: string;
  unread?: boolean;
};
export function InboxRow({
  sender,
  subject,
  time,
  unread,
  disabled,
  className,
  ...props
}: InboxRowProps) {
  return (
    <button
      {...props}
      type="button"
      disabled={disabled}
      data-q-component="InboxRow"
      data-q-part="root"
      className={cx("q-inbox-row", unread && "q-unread", className)}
    >
      <span
        className="q-avatar"
        data-q-part="avatar"
        role="img"
        aria-hidden="true"
        aria-label={sender}
      >
        {initials(sender)}
      </span>
      <span className="q-message" data-q-part="message">
        {unread && <span className="q-visually-hidden">Unread: </span>}
        <strong>{sender}</strong>
        <span>{subject}</span>
      </span>
      {time && (
        <span className="q-time" data-q-part="time">
          {time}
        </span>
      )}
    </button>
  );
}
