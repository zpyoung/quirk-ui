import {
  createElement as h,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import type { Ref } from "react";
import { normalizeProps, useMachine } from "@zag-js/react";
import {
  normalizeTourSteps,
  toTourProps,
  tourConnect,
  tourFooterActions,
  syncTourHighlight,
  tourMachine,
  tourTargetKeys,
  tourTargetLabel,
} from "@zpyoung/quirk-core";
import type { TourOptions, TourStatus } from "@zpyoung/quirk-core";
import { cx } from "../cx";
import { mergeRefs } from "../adapter";

export interface TourProps extends TourOptions {
  id?: string;
  ref?: Ref<HTMLDivElement>;
}

export function Tour(props: TourProps) {
  const {
    label,
    startLabel = "Start tour",
    steps,
    targetTimeout,
    keyboardNavigation,
    closeOnEscape,
    closeOnInteractOutside,
    preventInteraction,
    renderTargets = true,
    className,
    id,
    onStepChange,
    onStatusChange,
    onComplete,
    ref,
  } = props;
  const generatedId = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const machineId = id ?? `q-tour-${generatedId}`;
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [status, setStatus] = useState<TourStatus>("idle");
  const completedRef = useRef(false);
  const cbRef = useRef({ onStepChange, onStatusChange, onComplete });
  cbRef.current = { onStepChange, onStatusChange, onComplete };
  const normalized = useMemo(() => normalizeTourSteps(steps), [steps]);
  const machineProps = useMemo(
    () =>
      toTourProps(
        {
          steps: normalized,
          targetTimeout,
          keyboardNavigation,
          closeOnEscape,
          closeOnInteractOutside,
          preventInteraction,
        },
        machineId,
        () => rootRef.current,
        {
          onStepChange: (d) => cbRef.current.onStepChange?.(d),
          onStatusChange: (d) => {
            setStatus(d.status);
            if (d.status === "started") completedRef.current = false;
            cbRef.current.onStatusChange?.(d);
            if (d.status === "completed" && !completedRef.current) {
              completedRef.current = true;
              cbRef.current.onComplete?.(d);
            }
          },
        },
      ),
    [
      normalized,
      targetTimeout,
      keyboardNavigation,
      closeOnEscape,
      closeOnInteractOutside,
      preventInteraction,
      machineId,
    ],
  );
  const service = useMachine(tourMachine, machineProps);
  const api = tourConnect(service, normalizeProps);
  const keys = tourTargetKeys(normalized);
  // Keep the footer actions mounted (inside the hidden card) before the tour
  // starts so the declared `action` part always exists; once a step is
  // current they reflect that step.
  const actions =
    normalized.length === 0
      ? []
      : api.step
        ? tourFooterActions(api.stepIndex, api.totalSteps)
        : tourFooterActions(0, normalized.length);
  const currentTargetKey =
    api.open && api.step ? normalized[api.stepIndex]?.target : undefined;
  useEffect(() => {
    const highlighted = syncTourHighlight(
      rootRef.current,
      currentTargetKey ?? null,
    );
    return () => {
      highlighted?.removeAttribute("data-tour-highlighted");
    };
  }, [currentTargetKey]);
  const rootProps = {
    id: machineId,
    className: cx("q-tour", className),
    "data-q-component": "Tour",
    "data-q-part": "root",
    "data-state": status,
    "aria-label": label || undefined,
    ref: mergeRefs<HTMLDivElement>(rootRef, ref),
  };
  return h(
    "div",
    rootProps,
    h(
      "button",
      {
        type: "button",
        className: "q-tour__trigger",
        "data-q-part": "trigger",
        disabled: api.open || normalized.length === 0,
        onClick: () => api.start(),
      },
      startLabel,
    ),
    renderTargets
      ? h(
          "div",
          { className: "q-tour__targets", "data-q-part": "targets" },
          ...keys.map((key) =>
            h(
              "button",
              {
                key,
                type: "button",
                className: "q-tour__target",
                "data-q-part": "target",
                "data-q-tour-target": key,
              },
              tourTargetLabel(key),
            ),
          ),
        )
      : null,
    h("div", {
      ...api.getBackdropProps(),
      className: "q-tour__backdrop",
      "data-q-part": "backdrop",
    }),
    h("div", {
      ...api.getSpotlightProps(),
      className: "q-tour__spotlight",
      "data-q-part": "spotlight",
    }),
    h(
      "div",
      {
        ...api.getPositionerProps(),
        className: "q-tour__positioner",
        "data-q-part": "positioner",
      },
      h(
        "div",
        {
          ...api.getArrowProps(),
          className: "q-tour__arrow",
          "data-q-part": "arrow",
        },
        h("div", {
          ...api.getArrowTipProps(),
          className: "q-tour__arrow-tip",
          "data-q-part": "arrowTip",
        }),
      ),
      h(
        "div",
        {
          ...api.getContentProps(),
          className: "q-tour__content",
          "data-q-part": "content",
        },
        h(
          "div",
          { className: "q-tour__header", "data-q-part": "header" },
          h(
            "h2",
            {
              ...api.getTitleProps(),
              className: "q-tour__title",
              "data-q-part": "title",
            },
            api.step ? String(api.step.title ?? "") : "",
          ),
          h(
            "button",
            {
              ...api.getCloseTriggerProps(),
              className: "q-tour__close",
              "data-q-part": "close",
            },
            "×",
          ),
        ),
        h(
          "p",
          {
            ...api.getDescriptionProps(),
            className: "q-tour__description",
            "data-q-part": "description",
          },
          api.step ? String(api.step.description ?? "") : "",
        ),
        h(
          "div",
          { className: "q-tour__footer", "data-q-part": "footer" },
          h(
            "span",
            {
              ...api.getProgressTextProps(),
              className: "q-tour__progress",
              "data-q-part": "progress",
            },
            api.step ? api.getProgressText() : "",
          ),
          h(
            "div",
            { className: "q-tour__actions", "data-q-part": "actions" },
            ...actions.map((d) =>
              h(
                "button",
                {
                  key: d.kind,
                  ...api.getActionTriggerProps({ action: d.zagAction }),
                  className: cx("q-tour__action", "q-tour__action--" + d.kind),
                  "data-q-part": "action",
                  "data-action": d.kind,
                },
                d.label,
              ),
            ),
          ),
        ),
      ),
    ),
  );
}
