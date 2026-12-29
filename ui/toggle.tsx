import { useId, useMemo, useRef } from "react";
import type { ComponentPropsWithRef, ReactNode } from "react";
import { mergeProps, normalizeProps, useMachine } from "@zag-js/react";
import {
  toggleConnect,
  toggleMachine,
  toToggleProps,
} from "@zpyoung/quirk-core";
import type {
  ToggleMachineProps,
  TogglePressedChange,
} from "@zpyoung/quirk-core";
import { cx } from "./cx";

type ToggleButtonProps = Omit<
  ComponentPropsWithRef<"button">,
  "type" | "onChange"
>;

export interface ToggleProps extends ToggleButtonProps {
  pressed?: boolean;
  defaultPressed?: boolean;
  onPressedChange?: TogglePressedChange;
  indicator?: ReactNode;
  children?: ReactNode;
}

export function Toggle({
  pressed,
  defaultPressed,
  disabled,
  onPressedChange,
  indicator,
  children,
  id,
  className,
  ref,
  ...rest
}: ToggleProps) {
  const generatedId = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const machineId = id ?? `q-toggle-${generatedId}`;
  const changeRef = useRef(onPressedChange);
  changeRef.current = onPressedChange;
  const machineProps = useMemo<ToggleMachineProps & { id: string }>(
    () =>
      toToggleProps(
        {
          pressed,
          defaultPressed,
          disabled,
          onPressedChange: (value) => changeRef.current?.(value),
        },
        machineId,
      ) as ToggleMachineProps & { id: string },
    [pressed, defaultPressed, disabled, machineId],
  );
  const service = useMachine(toggleMachine, machineProps);
  const api = toggleConnect(service, normalizeProps);
  const merged = mergeProps(api.getRootProps(), rest);
  return (
    <button
      {...merged}
      ref={ref}
      id={machineId}
      type="button"
      disabled={api.disabled}
      className={cx("q-toggle", className)}
      data-q-component="Toggle"
      data-q-part="root"
      data-state={api.pressed ? "on" : "off"}
    >
      {indicator ? (
        <span
          {...api.getIndicatorProps()}
          className="q-toggle__indicator"
          data-q-part="indicator"
        >
          {indicator}
        </span>
      ) : null}
      {children ?? "Toggle"}
    </button>
  );
}
