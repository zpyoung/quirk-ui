import type { ComponentPropsWithRef, CSSProperties, ReactNode } from "react";
import {
  mergeLinkRel,
  resolveLinkExternal,
  resolveSeparatorOrientation,
  resolveTextAlign,
  resolveTextClamp,
  resolveTextLeading,
  resolveTextSize,
  resolveTextTone,
  resolveTextWeight,
  textElementTag,
} from "@zpyoung/quirk-core";
import type {
  SeparatorOrientation,
  TextAlign,
  TextElement,
  TextLeading,
  TextSize,
  TextTone,
  TextWeight,
} from "@zpyoung/quirk-core";
import { cx } from "../cx";

export type TextProps = Omit<ComponentPropsWithRef<"p">, "children"> & {
  children?: ReactNode;
  label?: ReactNode;
  as?: TextElement;
  tone?: TextTone;
  size?: TextSize;
  weight?: TextWeight;
  leading?: TextLeading;
  align?: TextAlign;
  clamp?: number;
};

export function Text({
  as,
  tone,
  size,
  weight,
  leading,
  align,
  clamp,
  children,
  label,
  className,
  style,
  ...props
}: TextProps) {
  // Runtime tag is "p" | "span"; typed as "p" so the shared p props check.
  const Tag = textElementTag(as) as "p";
  const lines = resolveTextClamp(clamp);
  const mergedStyle =
    lines > 0
      ? ({ ...(style ?? {}), "--q-text-clamp": String(lines) } as CSSProperties)
      : style;
  return (
    <Tag
      {...props}
      data-q-component="Text"
      data-q-part="root"
      data-tone={resolveTextTone(tone)}
      data-size={resolveTextSize(size)}
      data-weight={resolveTextWeight(weight)}
      data-leading={resolveTextLeading(leading)}
      data-align={resolveTextAlign(align)}
      data-clamp={lines}
      className={cx("q-text", className)}
      style={mergedStyle}
    >
      {children ?? label}
    </Tag>
  );
}

export type SeparatorProps = Omit<ComponentPropsWithRef<"hr">, "children"> & {
  decorative?: boolean;
  orientation?: SeparatorOrientation;
};

export function Separator({
  decorative = false,
  orientation,
  role,
  className,
  ...props
}: SeparatorProps) {
  const resolvedOrientation = resolveSeparatorOrientation(orientation);
  return (
    <hr
      {...props}
      data-q-component="Separator"
      data-q-part="root"
      data-orientation={resolvedOrientation}
      aria-hidden={decorative ? true : undefined}
      role={decorative ? undefined : (role ?? "separator")}
      aria-orientation={decorative ? undefined : resolvedOrientation}
      className={cx("q-separator", className)}
    />
  );
}

export type LinkProps = ComponentPropsWithRef<"a"> & {
  icon?: ReactNode;
  trailingIcon?: ReactNode;
  external?: boolean;
  label?: ReactNode;
};

export function Link({
  href,
  target,
  rel,
  download,
  icon,
  trailingIcon,
  external,
  label,
  children,
  className,
  ...props
}: LinkProps) {
  const showExternal = resolveLinkExternal(external, target);
  return (
    <a
      {...props}
      href={href}
      target={target}
      rel={mergeLinkRel(rel, target)}
      download={download}
      data-q-component="Link"
      data-q-part="root"
      data-external={showExternal}
      className={cx("q-link", className)}
    >
      {icon !== undefined && icon !== null ? (
        <span data-q-part="icon" aria-hidden="true" className="q-link-icon">
          {icon}
        </span>
      ) : null}
      {children ?? label}
      {showExternal ? (
        <span data-q-part="external" className="q-link-external">
          <span aria-hidden="true" className="q-link-external-icon">
            ↗
          </span>
          <span className="q-visually-hidden"> (opens in a new tab)</span>
        </span>
      ) : null}
      {trailingIcon !== undefined && trailingIcon !== null ? (
        <span
          data-q-part="trailing-icon"
          aria-hidden="true"
          className="q-link-icon q-link-trailing-icon"
        >
          {trailingIcon}
        </span>
      ) : null}
    </a>
  );
}
