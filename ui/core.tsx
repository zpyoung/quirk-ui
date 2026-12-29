import type { ComponentPropsWithRef, CSSProperties, ReactNode } from "react";
import profile from "../quirk-style.json";
import { cx } from "./cx";

export const theme = profile;
type ContainerProps = ComponentPropsWithRef<"div">;
export type QuirkProviderProps = ContainerProps;

export function QuirkProvider({
  className,
  style,
  ...props
}: QuirkProviderProps) {
  return (
    <div
      {...props}
      className={cx("q-ui", className)}
      style={{ ...theme.tokens, ...style } as CSSProperties}
    />
  );
}

export function Stack({ className, ...props }: ContainerProps) {
  return <div {...props} className={cx("q-stack", className)} />;
}

export function Inline({ className, ...props }: ContainerProps) {
  return <div {...props} className={cx("q-inline", className)} />;
}

export function Card({ className, ...props }: ContainerProps) {
  return <div {...props} className={cx("q-card", className)} />;
}

export type HeadingProps = ComponentPropsWithRef<"h2"> & { level?: 1 | 2 | 3 };
export function Heading({ level = 2, className, ...props }: HeadingProps) {
  const Tag = `h${level}` as const;
  return <Tag {...props} className={cx("q-heading", className)} />;
}

export type ButtonProps = ComponentPropsWithRef<"button"> & {
  variant?: "primary" | "secondary" | "quiet" | "danger";
  icon?: ReactNode;
};
export function Button({
  children,
  variant = "primary",
  type = "button",
  icon,
  className,
  ...props
}: ButtonProps) {
  return (
    <button
      {...props}
      type={type}
      className={cx("q-button", `q-button-${variant}`, className)}
    >
      {icon && (
        <span className="q-button-icon" aria-hidden="true">
          {icon}
        </span>
      )}
      {children}
    </button>
  );
}

export type Tone = "info" | "success" | "warning" | "danger" | "neutral";
export type BadgeProps = ComponentPropsWithRef<"span"> & { tone?: Tone };
export function Badge({ tone = "neutral", className, ...props }: BadgeProps) {
  return <span {...props} className={cx("q-badge", `q-${tone}`, className)} />;
}

export type AlertProps = ContainerProps & { tone?: Tone };
export function Alert({
  tone = "info",
  className,
  role = tone === "danger" ? "alert" : "status",
  ...props
}: AlertProps) {
  return (
    <div
      {...props}
      role={role}
      className={cx("q-alert", `q-${tone}`, className)}
    />
  );
}

export type AvatarProps = Omit<ComponentPropsWithRef<"span">, "children"> & {
  name: string;
  src?: string;
};
export function Avatar({ name, src, className, ...props }: AvatarProps) {
  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => Array.from(word)[0])
    .join("")
    .toUpperCase();
  return (
    <span
      role="img"
      aria-label={name}
      {...props}
      className={cx("q-avatar", className)}
    >
      {src ? <img src={src} alt="" /> : initials}
    </span>
  );
}

export type SidebarProps = ComponentPropsWithRef<"nav"> & { label: string };
export function Sidebar({ className, label, ...props }: SidebarProps) {
  return (
    <nav aria-label={label} {...props} className={cx("q-sidebar", className)} />
  );
}

export type NavItemProps = ComponentPropsWithRef<"a"> & {
  href: string;
  icon?: ReactNode;
};
export function NavItem({ className, icon, children, ...props }: NavItemProps) {
  return (
    <a {...props} className={cx("q-nav-item", className)}>
      {icon && <span aria-hidden="true">{icon}</span>}
      {children}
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
  className,
  ...props
}: InboxRowProps) {
  return (
    <button
      {...props}
      type="button"
      className={cx("q-inbox-row", unread && "q-unread", className)}
    >
      <Avatar name={sender} aria-hidden="true" />
      <span className="q-message">
        {unread && <span className="q-visually-hidden">Unread: </span>}
        <strong>{sender}</strong>
        <span>{subject}</span>
      </span>
      {time && <span className="q-time">{time}</span>}
    </button>
  );
}
