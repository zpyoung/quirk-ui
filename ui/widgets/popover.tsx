import {
  useEffect,
  createElement,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { ReactNode, Ref } from "react";
import { createPortal } from "react-dom";
import { mergeProps, normalizeProps, useMachine } from "@zag-js/react";
import {
  acquireOverlay,
  popoverConnect,
  popoverMachine,
  resolvePlacement,
  toPopoverProps,
  toTooltipProps,
  tooltipConnect,
  tooltipMachine,
} from "@zpyoung/quirk-core";
import type {
  PopoverInitialFocus,
  PopoverMachineProps,
  PopoverOpenChange,
  PopoverPlacement,
  TooltipMachineProps,
  TooltipOpenChange,
} from "@zpyoung/quirk-core";
import { cx } from "../cx";

const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

function assignRef(
  ref: Ref<HTMLElement> | undefined,
  el: HTMLElement | null,
): void {
  if (typeof ref === "function") ref(el);
  else if (ref && typeof ref === "object") {
    try {
      ref.current = el;
    } catch {
      /* readonly ref object */
    }
  }
}

/** Acquire the shared themed overlay slot anchored at the trigger element. */
function useOverlaySlot(
  anchorRef: { current: HTMLElement | null },
  container: HTMLElement | undefined,
  modal: boolean,
  restoreFocus: boolean,
): HTMLElement | null {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useIsomorphicLayoutEffect(() => {
    const anchor = anchorRef.current;
    if (!anchor) return;
    const overlay = acquireOverlay(anchor, { container, modal, restoreFocus });
    setSlot(overlay.element);
    return () => {
      overlay.destroy();
      setSlot(null);
    };
  }, [anchorRef, container, modal, restoreFocus]);
  return slot;
}

export interface PopoverProps {
  id?: string;
  trigger?: ReactNode;
  label?: string;
  children?: ReactNode;
  content?: ReactNode;
  title?: ReactNode;
  description?: ReactNode;
  fieldLabel?: ReactNode;
  fieldName?: string;
  fieldPlaceholder?: string;
  fieldValue?: string;
  defaultFieldValue?: string;
  nestedTrigger?: ReactNode;
  nestedTitle?: ReactNode;
  nestedContent?: ReactNode;
  nestedDescription?: ReactNode;
  nestedFieldLabel?: ReactNode;
  open?: boolean;
  defaultOpen?: boolean;
  disabled?: boolean;
  modal?: boolean;
  autoFocus?: boolean;
  restoreFocus?: boolean;
  closeOnEscape?: boolean;
  closeOnInteractOutside?: boolean;
  initialFocus?: PopoverInitialFocus;
  placement?: PopoverPlacement;
  offset?: number;
  collisionPadding?: number;
  flip?: boolean;
  sameWidth?: boolean;
  onOpenChange?: PopoverOpenChange;
  onChange?: PopoverOpenChange;
  container?: HTMLElement;
  className?: string;
  ref?: Ref<HTMLDivElement>;
}

export function Popover(props: PopoverProps) {
  const generatedId = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const machineId = props.id || `q-popover-${generatedId}`;
  const anchorRef: { current: HTMLElement | null } = useRef(null);
  const portalEl = useOverlaySlot(
    anchorRef,
    props.container,
    props.modal ?? false,
    props.restoreFocus ?? true,
  );
  if (!portalEl) {
    return createElement("div", {
      ref: (el: Element | null) => {
        const node = el as HTMLElement | null;
        anchorRef.current = node;
        assignRef(props.ref, node);
      },
      className: cx("q-popover", props.className),
      "data-q-component": "Popover",
      "data-q-part": "root",
      "data-state": "closed",
    });
  }
  return createElement(PopoverInner, {
    ...props,
    machineId,
    portalEl,
    anchorRef,
  });
}
function PopoverInner(
  props: PopoverProps & {
    machineId: string;
    portalEl: HTMLElement;
    anchorRef: { current: HTMLElement | null };
  },
) {
  const {
    trigger,
    label,
    children,
    content,
    title,
    description,
    fieldLabel,
    fieldName,
    fieldPlaceholder,
    fieldValue,
    defaultFieldValue,
    nestedTrigger,
    nestedTitle,
    nestedContent,
    nestedDescription,
    nestedFieldLabel,
    open,
    defaultOpen,
    disabled,
    modal,
    autoFocus,
    restoreFocus,
    closeOnEscape,
    closeOnInteractOutside,
    initialFocus,
    placement,
    offset,
    collisionPadding,
    flip,
    sameWidth,
    onOpenChange,
    onChange,
    container,
    className,
    ref,
    machineId,
    portalEl,
    anchorRef,
  } = props;
  const triggerRef: { current: HTMLElement | null } = useRef(null);
  const contentRef = useRef<HTMLElement | null>(null);
  const onOpenChangeRef = useRef(onOpenChange);
  onOpenChangeRef.current = onOpenChange;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const machineProps = useMemo((): PopoverMachineProps & { id: string } => {
    const base = toPopoverProps(
      {
        open,
        defaultOpen,
        disabled,
        modal,
        autoFocus,
        restoreFocus,
        closeOnEscape,
        closeOnInteractOutside,
        placement: resolvePlacement(placement),
        offset,
        collisionPadding,
        flip,
        sameWidth,
        onOpenChange: (value) => {
          onOpenChangeRef.current?.(value);
          onChangeRef.current?.(value);
        },
      },
      machineId,
    ) as PopoverMachineProps & { id: string };
    if (initialFocus === "content")
      return { ...base, initialFocusEl: () => contentRef.current };
    if (initialFocus === "trigger")
      return { ...base, initialFocusEl: () => triggerRef.current };
    if (initialFocus === "none")
      return { ...base, initialFocusEl: () => false };
    return base;
  }, [
    open,
    defaultOpen,
    disabled,
    modal,
    autoFocus,
    restoreFocus,
    closeOnEscape,
    closeOnInteractOutside,
    placement,
    offset,
    collisionPadding,
    flip,
    sameWidth,
    machineId,
    initialFocus,
  ]);

  const service = useMachine(popoverMachine, machineProps);
  const api = popoverConnect(service, normalizeProps);
  const fieldId = `${machineId}-field`;
  const body = children ?? content;
  const triggerProps = {
    ...mergeProps(api.getTriggerProps(), {
      className: "q-popover__trigger",
      disabled: disabled || undefined,
    }),
    ref: (el: HTMLButtonElement | null) => {
      triggerRef.current = el;
    },
    "data-q-part": "trigger",
  };
  const contentProps = {
    ...mergeProps(api.getContentProps(), {
      className: "q-popover__content",
    }),
    ref: (el: HTMLDivElement | null) => {
      contentRef.current = el;
    },
    "data-q-part": "content",
  };
  const closeProps = {
    ...mergeProps(api.getCloseTriggerProps(), {
      className: "q-popover__close",
    }),
    "data-q-part": "closeTrigger",
  };

  return (
    <div
      ref={(el) => {
        anchorRef.current = el;
        assignRef(ref, el);
      }}
      className={cx("q-popover", className)}
      data-q-component="Popover"
      data-q-part="root"
      data-state={api.open ? "open" : "closed"}
    >
      <button {...triggerProps}>{trigger ?? label ?? "Popover"}</button>
      {portalEl
        ? createPortal(
            <div
              {...api.getPositionerProps()}
              hidden={!api.open}
              className="q-popover__positioner"
              data-q-part="positioner"
            >
              <div {...contentProps}>
                <div
                  {...api.getArrowProps()}
                  className="q-popover__arrow"
                  data-q-part="arrow"
                  aria-hidden="true"
                >
                  <div
                    {...api.getArrowTipProps()}
                    className="q-popover__arrow-tip"
                    data-q-part="arrowTip"
                  />
                </div>
                <button {...closeProps}>×</button>
                {title != null ? (
                  <div
                    {...api.getTitleProps()}
                    className="q-popover__title"
                    data-q-part="title"
                  >
                    {title}
                  </div>
                ) : null}
                {description != null ? (
                  <div
                    {...api.getDescriptionProps()}
                    className="q-popover__description"
                    data-q-part="description"
                  >
                    {description}
                  </div>
                ) : null}
                {body}
                {fieldLabel != null ? (
                  <label className="q-popover__field" htmlFor={fieldId}>
                    <span className="q-popover__field-label">{fieldLabel}</span>
                    <input
                      id={fieldId}
                      className="q-popover__field-control"
                      data-q-part="field"
                      type="text"
                      name={fieldName}
                      placeholder={fieldPlaceholder}
                      {...(fieldValue !== undefined
                        ? { value: fieldValue }
                        : { defaultValue: defaultFieldValue ?? "" })}
                    />
                  </label>
                ) : null}
                {nestedTrigger != null ? (
                  <Popover
                    trigger={nestedTrigger}
                    title={nestedTitle}
                    description={nestedDescription}
                    fieldLabel={nestedFieldLabel}
                    offset={offset}
                    collisionPadding={collisionPadding}
                    flip={flip}
                    sameWidth={sameWidth}
                    container={container}
                  >
                    {nestedContent}
                  </Popover>
                ) : null}
              </div>
            </div>,
            portalEl,
          )
        : null}
    </div>
  );
}

export interface TooltipProps {
  id?: string;
  label?: ReactNode;
  trigger?: ReactNode;
  children?: ReactNode;
  content?: ReactNode;
  focusableWrapper?: boolean;
  open?: boolean;
  defaultOpen?: boolean;
  disabled?: boolean;
  openDelay?: number;
  closeDelay?: number;
  closeOnEscape?: boolean;
  closeOnClick?: boolean;
  closeOnPointerDown?: boolean;
  closeOnScroll?: boolean;
  interactive?: boolean;
  placement?: PopoverPlacement;
  offset?: number;
  collisionPadding?: number;
  flip?: boolean;
  onOpenChange?: TooltipOpenChange;
  onChange?: TooltipOpenChange;
  container?: HTMLElement;
  className?: string;
  ref?: Ref<HTMLDivElement>;
}

export function Tooltip(props: TooltipProps) {
  const generatedId = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const machineId = props.id || `q-tooltip-${generatedId}`;
  const anchorRef: { current: HTMLElement | null } = useRef(null);
  const portalEl = useOverlaySlot(anchorRef, props.container, false, false);
  if (!portalEl) {
    return createElement("div", {
      ref: (el: Element | null) => {
        const node = el as HTMLElement | null;
        anchorRef.current = node;
        assignRef(props.ref, node);
      },
      className: cx("q-tooltip", props.className),
      "data-q-component": "Tooltip",
      "data-q-part": "root",
      "data-state": "closed",
    });
  }
  return createElement(TooltipInner, {
    ...props,
    machineId,
    portalEl,
    anchorRef,
  });
}
function TooltipInner({
  label,
  trigger,
  children,
  content,
  focusableWrapper,
  open,
  defaultOpen,
  disabled,
  openDelay,
  closeDelay,
  closeOnEscape,
  closeOnClick,
  closeOnPointerDown,
  closeOnScroll,
  interactive,
  placement,
  offset,
  collisionPadding,
  flip,
  onOpenChange,
  onChange,
  className,
  ref,
  machineId,
  portalEl,
  anchorRef,
}: TooltipProps & {
  machineId: string;
  portalEl: HTMLElement;
  anchorRef: { current: HTMLElement | null };
}) {
  const triggerRef = useRef<HTMLElement | null>(null);
  const onOpenChangeRef = useRef(onOpenChange);
  onOpenChangeRef.current = onOpenChange;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const machineProps = useMemo((): TooltipMachineProps & { id: string } => {
    return toTooltipProps(
      {
        open,
        defaultOpen,
        disabled,
        focusableWrapper,
        openDelay,
        closeDelay,
        closeOnEscape,
        closeOnClick,
        closeOnPointerDown,
        closeOnScroll,
        interactive,
        placement: resolvePlacement(placement),
        offset,
        collisionPadding,
        flip,
        onOpenChange: (value) => {
          onOpenChangeRef.current?.(value);
          onChangeRef.current?.(value);
        },
      },
      machineId,
    ) as TooltipMachineProps & { id: string };
  }, [
    open,
    defaultOpen,
    disabled,
    focusableWrapper,
    openDelay,
    closeDelay,
    closeOnEscape,
    closeOnClick,
    closeOnPointerDown,
    closeOnScroll,
    interactive,
    placement,
    offset,
    collisionPadding,
    flip,
    machineId,
  ]);

  const service = useMachine(tooltipMachine, machineProps);
  const api = tooltipConnect(service, normalizeProps);
  const triggerContent = children ?? label ?? trigger ?? "Tooltip";
  const tooltipText = content;
  const zagTriggerProps = api.getTriggerProps();

  let triggerNode: ReactNode;
  if (focusableWrapper) {
    const mergedWrapperProps = {
      ...mergeProps(zagTriggerProps, {
        className: "q-tooltip__wrapper",
        tabIndex: 0,
      }),
      ref: (el: HTMLSpanElement | null) => {
        triggerRef.current = el;
      },
      "data-q-part": "wrapper",
    };
    delete mergedWrapperProps.type;
    triggerNode = (
      <span {...mergedWrapperProps}>
        <button
          type="button"
          className="q-tooltip__trigger"
          data-q-part="trigger"
          disabled={disabled || undefined}
        >
          {triggerContent}
        </button>
      </span>
    );
  } else {
    const triggerProps = {
      ...mergeProps(zagTriggerProps, {
        className: "q-tooltip__trigger",
        disabled: disabled || undefined,
      }),
      ref: (el: HTMLButtonElement | null) => {
        triggerRef.current = el;
      },
      "data-q-part": "trigger",
    };
    triggerNode = <button {...triggerProps}>{triggerContent}</button>;
  }

  return (
    <div
      ref={(el) => {
        anchorRef.current = el;
        assignRef(ref, el);
      }}
      className={cx("q-tooltip", className)}
      data-q-component="Tooltip"
      data-q-part="root"
      data-state={api.open ? "open" : "closed"}
    >
      {triggerNode}
      {portalEl
        ? createPortal(
            <div
              {...api.getPositionerProps()}
              hidden={!api.open}
              className="q-tooltip__positioner"
              data-q-part="positioner"
            >
              <div
                {...api.getContentProps()}
                className="q-tooltip__content"
                data-q-part="content"
              >
                <div
                  {...api.getArrowProps()}
                  className="q-tooltip__arrow"
                  data-q-part="arrow"
                  aria-hidden="true"
                >
                  <div
                    {...api.getArrowTipProps()}
                    className="q-tooltip__arrow-tip"
                    data-q-part="arrowTip"
                  />
                </div>
                {tooltipText}
              </div>
            </div>,
            portalEl,
          )
        : null}
    </div>
  );
}
