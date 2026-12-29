import type {
  ComponentPropsWithRef,
  CSSProperties,
  MouseEvent,
  ReactNode,
} from "react";
import {
  headingTag,
  normalizeProgress,
  normalizeSkeleton,
  progressDisplayText,
  resolveTone,
} from "@zpyoung/quirk-core";
import type { HeadingLevel, SkeletonShape, Tone } from "@zpyoung/quirk-core";
import { cx } from "../cx";

export type { SkeletonShape };

/* Skeleton */

export type SkeletonProps = Omit<ComponentPropsWithRef<"div">, "children"> & {
  shape?: SkeletonShape;
  count?: number;
  width?: string | number;
  height?: string | number;
  busy?: boolean;
  label?: string;
  children?: ReactNode;
};

export function Skeleton({
  shape,
  count,
  width,
  height,
  busy,
  label,
  children,
  className,
  "aria-label": ariaLabel,
  ...props
}: SkeletonProps) {
  const state = normalizeSkeleton({ shape, count, width, height, busy, label });
  const placeholderStyle: CSSProperties = {};
  if (state.width !== undefined) placeholderStyle.width = state.width;
  if (state.height !== undefined) placeholderStyle.height = state.height;
  return (
    <div
      {...props}
      role={state.busy ? "status" : undefined}
      aria-label={state.busy ? (ariaLabel ?? state.label) : ariaLabel}
      aria-busy={state.busy ? true : false}
      data-q-component="Skeleton"
      data-q-part="root"
      data-state={state.busy ? "loading" : "ready"}
      className={cx("q-skeleton", className)}
    >
      {state.busy
        ? Array.from({ length: state.count }, (_, i) => (
            <span
              key={i}
              aria-hidden="true"
              data-q-part="placeholder"
              className={cx(
                "q-skeleton__placeholder",
                `q-skeleton__placeholder--${state.shape}`,
              )}
              style={placeholderStyle}
            />
          ))
        : children}
    </div>
  );
}

/* Progress */

export type ProgressProps = Omit<ComponentPropsWithRef<"div">, "children"> & {
  label: string;
  value?: number | null;
  max?: number;
  showValue?: boolean;
};

export function Progress({
  label,
  value,
  max,
  showValue = false,
  className,
  "aria-label": ariaLabel,
  ...props
}: ProgressProps) {
  const state = normalizeProgress(value, max);
  const text = progressDisplayText(state);
  const dataState = !state.determinate
    ? "indeterminate"
    : state.percent === 100
      ? "complete"
      : "progress";
  return (
    <div
      {...props}
      data-q-component="Progress"
      data-q-part="root"
      data-state={dataState}
      className={cx("q-progress", className)}
    >
      <div className="q-progress__header" data-q-part="header">
        <span className="q-progress__label" data-q-part="label">
          {label}
        </span>
        {showValue ? (
          <span className="q-progress__value" data-q-part="value">
            {text}
          </span>
        ) : null}
      </div>
      <progress
        data-q-part="track"
        className={cx(
          "q-progress__track",
          !state.determinate && "q-progress__track--indeterminate",
        )}
        aria-label={ariaLabel ?? label}
        aria-valuemin={0}
        aria-valuemax={state.max}
        aria-valuenow={state.determinate ? state.value : undefined}
        aria-valuetext={state.determinate ? text : undefined}
        value={state.determinate ? state.value : undefined}
        max={state.max}
      />
    </div>
  );
}

/* EmptyState */

export type EmptyStateProps = Omit<
  ComponentPropsWithRef<"div">,
  "title" | "children"
> & {
  title: string;
  headingLevel?: HeadingLevel;
  detail?: ReactNode;
  icon?: ReactNode;
  actionLabel?: string;
  actionDisabled?: boolean;
  announce?: boolean;
  onAction?: (event: MouseEvent<HTMLButtonElement>) => void;
  children?: ReactNode;
};

export function EmptyState({
  title,
  headingLevel,
  detail,
  icon,
  actionLabel,
  actionDisabled = false,
  announce = false,
  onAction,
  children,
  className,
  ...props
}: EmptyStateProps) {
  const Tag = headingTag(headingLevel);
  const hasDetail =
    detail !== undefined &&
    detail !== null &&
    detail !== "" &&
    detail !== false;
  return (
    <div
      {...props}
      role={announce ? "status" : undefined}
      aria-live={announce ? "polite" : undefined}
      data-q-component="EmptyState"
      data-q-part="root"
      data-state="empty"
      className={cx("q-empty-state", className)}
    >
      {icon !== undefined && icon !== null && icon !== "" ? (
        <span
          aria-hidden="true"
          data-q-part="icon"
          className="q-empty-state__icon"
        >
          {icon}
        </span>
      ) : null}
      <Tag data-q-part="title" className="q-empty-state__title">
        {title}
      </Tag>
      {hasDetail ? (
        <p data-q-part="detail" className="q-empty-state__detail">
          {detail}
        </p>
      ) : null}
      {children}
      {actionLabel ? (
        <button
          type="button"
          data-q-part="action"
          className="q-button q-button-secondary q-empty-state__action"
          disabled={actionDisabled}
          onClick={onAction}
        >
          {actionLabel}
        </button>
      ) : null}
    </div>
  );
}

/* Status */

export type StatusProps = Omit<ComponentPropsWithRef<"div">, "children"> & {
  label: string;
  tone?: Tone;
  pending?: boolean;
  live?: boolean;
};

export function Status({
  label,
  tone = "neutral",
  pending = false,
  live = false,
  className,
  ...props
}: StatusProps) {
  const resolved = resolveTone(tone, "neutral");
  return (
    <div
      {...props}
      role={live ? "status" : undefined}
      aria-live={live ? "polite" : undefined}
      aria-atomic={live ? true : undefined}
      aria-busy={pending ? true : undefined}
      data-q-component="Status"
      data-q-part="root"
      data-state={pending ? "pending" : "ready"}
      className={cx("q-status", `q-${resolved}`, className)}
    >
      <span
        aria-hidden="true"
        data-q-part="marker"
        className="q-status__marker"
      />
      <span data-q-part="label" className="q-status__label">
        {label}
      </span>
    </div>
  );
}
