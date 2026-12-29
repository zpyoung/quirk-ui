import { createElement } from "react";
import type { CSSProperties, ReactNode } from "react";
import {
  boxVars,
  containerVars,
  flexVars,
  gridVars,
  gridSpanStyle,
  normalizeLayoutTag,
} from "@zpyoung/quirk-core";
import type {
  BoxBackground,
  BoxRadius,
  Breakpoint,
  ContainerSize,
  FlexAlign,
  FlexDirection,
  FlexJustify,
  FlexWrap,
  LayoutTag,
  Space,
} from "@zpyoung/quirk-core";
import { cx } from "../cx";
export type {
  BoxBackground,
  BoxRadius,
  ContainerSize,
  FlexAlign,
  FlexDirection,
  FlexJustify,
  FlexWrap,
  LayoutTag,
  Space,
};
export interface LayoutBaseProps {
  children?: ReactNode;
  className?: string;
  style?: CSSProperties;
  id?: string;
  title?: string;
  lang?: string;
  dir?: string;
  hidden?: boolean;
  tabIndex?: number;
  role?: string;
  "aria-label"?: string;
  ref?: unknown;
  [key: string]: unknown;
}
export interface BoxProps extends LayoutBaseProps {
  as?: LayoutTag;
  padding?: Space;
  background?: BoxBackground;
  border?: boolean;
  radius?: BoxRadius;
}
export interface FlexProps extends LayoutBaseProps {
  as?: LayoutTag;
  direction?: FlexDirection | { [key in Breakpoint]?: FlexDirection };
  wrap?: FlexWrap;
  align?: FlexAlign;
  justify?: FlexJustify;
  gap?: Space | { [key in Breakpoint]?: Space };
  inline?: boolean;
}
export interface GridProps extends LayoutBaseProps {
  as?: LayoutTag;
  tracks?: string;
  columns?: number | { [key in Breakpoint]?: number | null } | null;
  minItemWidth?: Space | string | number;
  gap?: Space | { [key in Breakpoint]?: Space };
  span?: number | "full";
}
export interface ContainerProps extends LayoutBaseProps {
  as?: LayoutTag;
  maxWidth?: ContainerSize | string;
  size?: ContainerSize | string;
  fluid?: boolean;
  gutter?: Space | { [key in Breakpoint]?: Space };
  nested?: boolean;
}
const CONTROLLED: { [key: string]: boolean } = {
  as: true,
  padding: true,
  background: true,
  border: true,
  radius: true,
  direction: true,
  wrap: true,
  align: true,
  justify: true,
  gap: true,
  inline: true,
  tracks: true,
  columns: true,
  minItemWidth: true,
  span: true,
  maxWidth: true,
  size: true,
  fluid: true,
  gutter: true,
  nested: true,
};
function layoutElement(
  tag: LayoutTag,
  component: string,
  baseClass: string,
  vars: { [key: string]: string },
  extraStyle: CSSProperties,
  props: LayoutBaseProps,
  extraAttrs: { [key: string]: string } = {},
) {
  const { children, className, style, ref, ...rest } = props;
  const clean: { [key: string]: unknown } = {};
  for (const key of Object.keys(rest))
    if (CONTROLLED[key] !== true) clean[key] = rest[key];
  const mergedStyle = {
    ...vars,
    ...extraStyle,
    ...(style ?? {}),
  } as CSSProperties;
  const attrs: { [key: string]: unknown } = {
    ...clean,
    ...extraAttrs,
    ref: ref as never,
    "data-q-component": component,
    "data-q-part": "root",
    className: cx(baseClass, className),
    style: mergedStyle,
  };
  return createElement(tag as "div", attrs as never, children);
}
export function Box(props: BoxProps) {
  const { as, padding, background, border, radius } = props;
  return layoutElement(
    normalizeLayoutTag(as),
    "Box",
    "q-box",
    boxVars({ padding, background, border, radius }),
    {},
    props,
  );
}
export function Flex(props: FlexProps) {
  const { as, direction, wrap, align, justify, gap, inline } = props;
  return layoutElement(
    normalizeLayoutTag(as),
    "Flex",
    "q-flex",
    flexVars({ direction, wrap, align, justify, gap, inline }),
    {},
    props,
  );
}
export function Grid(props: GridProps) {
  const { as, tracks, columns, minItemWidth, gap, span } = props;
  const resolved = gridVars({ tracks, columns, minItemWidth, gap, span });
  const spanStyle = gridSpanStyle(span);
  return layoutElement(
    normalizeLayoutTag(as),
    "Grid",
    "q-grid",
    resolved.vars,
    spanStyle ? { gridColumn: spanStyle } : {},
    props,
    { "data-q-grid-mode": resolved.mode },
  );
}
export function Container(props: ContainerProps) {
  const { as, maxWidth, size, fluid, gutter, nested } = props;
  return layoutElement(
    normalizeLayoutTag(as),
    "Container",
    "q-container",
    containerVars({ maxWidth, size, fluid, gutter, nested }),
    {},
    props,
  );
}
