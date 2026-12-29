import { Fragment, useEffect, useId, useMemo, useRef } from "react";
import type { ComponentPropsWithRef, ReactNode } from "react";
import { mergeProps, normalizeProps, useMachine } from "@zag-js/react";
import {
  normalizeSplitterPanels,
  roundSplitterSizes,
  splitterConnect,
  splitterHandleLabel,
  splitterMachine,
  splitterTriggerId,
  toSplitterProps,
} from "@zpyoung/quirk-core";
import type {
  SplitterCollapseDetails,
  SplitterMachineProps,
  SplitterOptions,
  SplitterPanel,
  SplitterService,
} from "@zpyoung/quirk-core";
import { cx } from "../cx";

/** A pane for React use: `content` may be any ReactNode. */
export interface SplitterReactPanel extends Omit<SplitterPanel, "content"> {
  content?: ReactNode;
}

type SplitterNativeProps = Omit<
  ComponentPropsWithRef<"div">,
  | "onResize"
  | "onResizeStart"
  | "onResizeEnd"
  | "onCollapse"
  | "onExpand"
  | "dir"
  | "defaultSize"
>;

export interface SplitterProps extends SplitterNativeProps {
  orientation?: "horizontal" | "vertical";
  panels?: readonly SplitterReactPanel[];
  size?: readonly (number | string | null | undefined)[];
  defaultSize?: readonly (number | string | null | undefined)[];
  keyboardResizeBy?: number | null;
  dir?: "ltr" | "rtl";
  disabled?: boolean;
  onResize?: (sizes: number[]) => void;
  onResizeStart?: (sizes: number[]) => void;
  onResizeEnd?: (sizes: number[]) => void;
  onCollapse?: (details: SplitterCollapseDetails) => void;
  onExpand?: (details: SplitterCollapseDetails) => void;
}

export function Splitter({
  orientation,
  panels: panelsProp,
  size,
  defaultSize,
  keyboardResizeBy,
  dir,
  disabled,
  onResize,
  onResizeStart,
  onResizeEnd,
  onCollapse,
  onExpand,
  id,
  className,
  style,
  ref,
  ...rest
}: SplitterProps) {
  const generatedId = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const machineId = id ?? `q-splitter-${generatedId}`;
  const callbacksRef = useRef({
    onResize,
    onResizeStart,
    onResizeEnd,
    onCollapse,
    onExpand,
  });
  callbacksRef.current = {
    onResize,
    onResizeStart,
    onResizeEnd,
    onCollapse,
    onExpand,
  };
  const serviceRef = useRef<SplitterService | null>(null);
  const aliveRef = useRef(true);
  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);
  function fire<A>(fn: ((arg: A) => void) | undefined, arg: A): void {
    if (aliveRef.current) fn?.(arg);
  }
  const panels = useMemo(
    () => normalizeSplitterPanels(panelsProp),
    [panelsProp],
  );
  const machineProps = useMemo<SplitterMachineProps & { id: string }>(
    () =>
      toSplitterProps(
        {
          orientation,
          panels,
          size,
          defaultSize,
          keyboardResizeBy,
          dir,
          onResize: (sizes) => {
            if (aliveRef.current) callbacksRef.current.onResize?.(sizes);
          },
          onResizeStart: (sizes) =>
            fire(callbacksRef.current.onResizeStart, sizes),
          onResizeEnd: (sizes) => fire(callbacksRef.current.onResizeEnd, sizes),
          onCollapse: (details) =>
            fire(callbacksRef.current.onCollapse, details),
          onExpand: (details) => fire(callbacksRef.current.onExpand, details),
        },
        machineId,
        () =>
          serviceRef.current
            ? roundSplitterSizes(
                splitterConnect(serviceRef.current, normalizeProps).getSizes(),
              )
            : [],
      ) as SplitterMachineProps & { id: string },
    [orientation, panels, size, defaultSize, keyboardResizeBy, dir, machineId],
  );
  const service = useMachine(splitterMachine, machineProps);
  serviceRef.current = service;
  const api = splitterConnect(service, normalizeProps);
  const rootDataState = {
    "data-state": api.dragging ? "dragging" : disabled ? "disabled" : "idle",
  };

  return (
    <div
      {...mergeProps(api.getRootProps(), {
        className: cx("q-splitter", className),
        style,
        ...rootDataState,
      })}
      {...rest}
      ref={ref}
      data-q-component="Splitter"
      data-q-part="root"
    >
      {panels.map((panel, index) => {
        const next = panels[index + 1];
        const triggerId = next
          ? splitterTriggerId(panel.id as string, next.id as string)
          : null;
        const collapsed = panel.collapsible
          ? api.isPanelCollapsed(panel.id as string)
          : false;
        const triggerState = triggerId
          ? api.getResizeTriggerState({ id: triggerId, disabled })
          : null;
        const panelDataState = {
          "data-state": panel.collapsible
            ? collapsed
              ? "collapsed"
              : "expanded"
            : undefined,
        };
        const triggerDataState = {
          "data-state": disabled
            ? "disabled"
            : triggerState?.dragging
              ? "dragging"
              : triggerState?.focused
                ? "focused"
                : "idle",
        };
        return (
          <Fragment key={panel.id}>
            <div
              {...mergeProps(api.getPanelProps({ id: panel.id as string }), {
                className: "q-splitter__panel",
                ...panelDataState,
              })}
              data-q-part="panel"
            >
              {panel.content as ReactNode}
            </div>
            {triggerId && next && triggerState ? (
              <div
                {...mergeProps(
                  api.getResizeTriggerProps({ id: triggerId, disabled }),
                  {
                    className: "q-splitter__handle",
                    "aria-label": splitterHandleLabel(panel, next),
                    "aria-disabled": disabled || undefined,
                    ...triggerDataState,
                  },
                )}
                data-q-part="resizeTrigger"
              >
                <span
                  {...mergeProps(
                    api.getResizeTriggerIndicator({
                      id: triggerId,
                      disabled,
                    }),
                    {
                      className: "q-splitter__indicator",
                      "aria-hidden": true,
                    },
                  )}
                  data-q-part="resizeTriggerIndicator"
                />
              </div>
            ) : null}
          </Fragment>
        );
      })}
    </div>
  );
}

export type { SplitterOptions };
