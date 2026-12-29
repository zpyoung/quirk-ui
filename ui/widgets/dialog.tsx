import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type {
  ButtonHTMLAttributes,
  ComponentPropsWithRef,
  ReactElement,
  ReactNode,
  Ref,
} from "react";
import { createPortal } from "react-dom";
import { mergeProps, normalizeProps, useMachine } from "@zag-js/react";
import {
  acquireOverlay,
  dialogConnect,
  dialogMachine,
  requestDialogClose,
  resolveDrawerEdge,
  toDialogProps,
} from "@zpyoung/quirk-core";
import type {
  DialogApi,
  DialogCloseReason,
  DialogCloseRequestHandler,
  DialogDismissEvent,
  DialogDismissHandler,
  DialogMachineProps,
  DialogOpenChangeHandler,
  DrawerEdge,
} from "@zpyoung/quirk-core";
import { cx } from "../cx";
import { mergeRefs } from "../adapter";

const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

/** Imperative handle exposed through context consumers and part callbacks. */
export interface DialogContextValue {
  api: DialogApi;
  kind: "dialog" | "drawer";
  edge: DrawerEdge;
  slot: HTMLElement | null;
  machineId: string;
  requestClose: (reason: DialogCloseReason) => boolean;
  setOpen: (open: boolean) => void;
}

const DialogContext = /* @__PURE__ */ createContext<DialogContextValue | null>(
  null,
);

/** Read the enclosing Dialog/Drawer root context (api, slot, gated close). */
export function useDialogContext(): DialogContextValue {
  const ctx = useContext(DialogContext);
  if (!ctx) {
    throw new Error(
      "Dialog parts must be used within Dialog.Root (or Drawer.Root)",
    );
  }
  return ctx;
}

export const useDrawerContext = useDialogContext;

export interface DialogRootProps {
  open?: boolean;
  defaultOpen?: boolean;
  modal?: boolean;
  trapFocus?: boolean;
  preventScroll?: boolean;
  restoreFocus?: boolean;
  closeOnEscape?: boolean;
  closeOnInteractOutside?: boolean;
  role?: "dialog" | "alertdialog";
  dir?: string;
  id?: string;
  className?: string;
  container?: HTMLElement | null;
  "aria-label"?: string;
  onOpenChange?: DialogOpenChangeHandler;
  onCloseRequest?: DialogCloseRequestHandler;
  onEscapeKeyDown?: DialogDismissHandler;
  onInteractOutside?: DialogDismissHandler;
  onPointerDownOutside?: DialogDismissHandler;
  onFocusOutside?: DialogDismissHandler;
  onRequestDismiss?: DialogDismissHandler;
  onTriggerValueChange?: DialogMachineProps["onTriggerValueChange"];
  triggerValue?: string | null;
  defaultTriggerValue?: string | null;
  initialFocusEl?: DialogMachineProps["initialFocusEl"];
  finalFocusEl?: DialogMachineProps["finalFocusEl"];
  children?: ReactNode;
  ref?: Ref<HTMLDivElement>;
}

export interface DrawerRootProps extends DialogRootProps {
  edge?: DrawerEdge;
}

interface BaseRootProps extends DialogRootProps {
  kind: "dialog" | "drawer";
  edge?: DrawerEdge;
}

function BaseRoot(props: BaseRootProps) {
  const {
    kind,
    edge: edgeProp,
    children,
    className,
    container,
    ref,
    id: idProp,
    open,
    defaultOpen,
    modal,
    trapFocus,
    preventScroll,
    restoreFocus,
    closeOnEscape,
    closeOnInteractOutside,
    role,
    dir,
    triggerValue,
    defaultTriggerValue,
    onTriggerValueChange,
    initialFocusEl,
    finalFocusEl,
    "aria-label": ariaLabel,
  } = props;
  const generatedId = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const machineId = idProp ?? `q-${kind}-${generatedId}`;
  const edge = resolveDrawerEdge(edgeProp);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const reasonRef = useRef<DialogCloseReason | null>(null);
  const latest = useRef(props);
  latest.current = props;

  const requestClose = useCallback((reason: DialogCloseReason) => {
    reasonRef.current = reason;
    const allowed = requestDialogClose(
      rootRef.current,
      reason,
      latest.current.onCloseRequest,
    );
    if (!allowed) reasonRef.current = null;
    return allowed;
  }, []);

  const dispatchOpenChange = useCallback((value: boolean) => {
    const el = rootRef.current;
    if (!el || typeof CustomEvent === "undefined") return;
    el.dispatchEvent(
      new CustomEvent("q:openChange", {
        bubbles: true,
        cancelable: true,
        detail: value,
      }),
    );
  }, []);

  const handlers = useMemo(
    () => ({
      onOpenChange: ({ open: next }: { open: boolean }) => {
        const reason = next ? ("open" as const) : reasonRef.current;
        reasonRef.current = null;
        latest.current.onOpenChange?.(next, { reason });
        dispatchOpenChange(next);
      },
      onEscapeKeyDown: (event: DialogDismissEvent) => {
        latest.current.onEscapeKeyDown?.(event);
        if (event.defaultPrevented) return;
        if (!requestClose("escape")) event.preventDefault();
      },
      onInteractOutside: (event: DialogDismissEvent) => {
        latest.current.onInteractOutside?.(event);
        if (event.defaultPrevented) return;
        if (!requestClose("interact-outside")) event.preventDefault();
      },
      onPointerDownOutside: (event: DialogDismissEvent) => {
        latest.current.onPointerDownOutside?.(event);
      },
      onFocusOutside: (event: DialogDismissEvent) => {
        latest.current.onFocusOutside?.(event);
      },
      onRequestDismiss: (event: DialogDismissEvent) => {
        latest.current.onRequestDismiss?.(event);
      },
    }),
    [dispatchOpenChange, requestClose],
  );

  const machineProps = useMemo<DialogMachineProps & { id: string }>(
    () =>
      toDialogProps(
        {
          open,
          defaultOpen,
          modal,
          trapFocus,
          preventScroll,
          restoreFocus,
          closeOnEscape,
          closeOnInteractOutside,
          role,
          dir,
          "aria-label": ariaLabel,
          triggerValue,
          defaultTriggerValue,
          onTriggerValueChange,
          initialFocusEl: initialFocusEl as never,
          finalFocusEl: finalFocusEl as never,
        },
        machineId,
        handlers,
      ),
    [
      open,
      defaultOpen,
      modal,
      trapFocus,
      preventScroll,
      restoreFocus,
      closeOnEscape,
      closeOnInteractOutside,
      role,
      dir,
      ariaLabel,
      triggerValue,
      defaultTriggerValue,
      onTriggerValueChange,
      initialFocusEl,
      finalFocusEl,
      machineId,
      handlers,
    ],
  );

  const service = useMachine(dialogMachine, machineProps);
  const api = dialogConnect(service, normalizeProps);

  const [slot, setSlot] = useState<HTMLElement | null>(null);
  // Layout effect: the slot (and portalled content) must exist before paint
  // and before Zag's deferred effect setup runs, otherwise an initially-open
  // dialog never registers its dismissable layer / focus trap. Zag owns the
  // scroll lock via preventScroll tied to the open state, so the overlay
  // layer itself must not lock scroll for the root's lifetime.
  useIsomorphicLayoutEffect(() => {
    const anchor = rootRef.current;
    if (!anchor) return;
    const overlay = acquireOverlay(anchor, {
      container: container ?? undefined,
    });
    setSlot(overlay.element);
    return () => {
      overlay.destroy();
      setSlot(null);
    };
  }, [container]);

  const value = useMemo<DialogContextValue>(
    () => ({
      api: api as DialogApi,
      kind,
      edge,
      slot,
      machineId,
      requestClose,
      setOpen: (next: boolean) => api.setOpen(next),
    }),
    [api, kind, edge, slot, machineId, requestClose],
  );

  return (
    <div
      ref={mergeRefs(rootRef, ref)}
      id={machineId}
      className={cx(
        kind === "drawer" ? "q-dialog q-drawer" : "q-dialog",
        className,
      )}
      data-q-react=""
      data-q-component={kind === "drawer" ? "Drawer" : "Dialog"}
      data-q-part="root"
      data-state={api.open ? "open" : "closed"}
      {...(kind === "drawer" ? { "data-edge": edge } : {})}
    >
      <DialogContext.Provider value={value}>{children}</DialogContext.Provider>
    </div>
  );
}

export function DialogRoot(props: DialogRootProps) {
  return <BaseRoot kind="dialog" {...props} />;
}

export function DrawerRoot(props: DrawerRootProps) {
  return <BaseRoot kind="drawer" {...props} />;
}

export interface DialogTriggerProps extends Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  "type"
> {
  value?: string;
  children?: ReactNode;
  ref?: Ref<HTMLButtonElement>;
}

export function DialogTrigger(props: DialogTriggerProps) {
  const { value, onClick, className, children, ref, ...rest } = props;
  const ctx = useDialogContext();
  const api = ctx.api as DialogApi;
  const zagProps = api.getTriggerProps(
    value !== undefined ? { value } : undefined,
  );
  const handleClick = (event: { defaultPrevented: boolean }) => {
    onClick?.(event as never);
    if (event.defaultPrevented) return;
    if (value !== undefined) {
      (zagProps as { onClick?: (e: never) => void }).onClick?.(event as never);
      return;
    }
    if (api.open) {
      if (ctx.requestClose("trigger")) api.setOpen(false);
    } else {
      api.setOpen(true);
    }
  };
  return (
    <button
      {...zagProps}
      {...rest}
      ref={ref}
      onClick={handleClick as never}
      className={cx("q-dialog__trigger", className)}
      data-q-part="trigger"
    >
      {children ?? (ctx.kind === "drawer" ? "Open drawer" : "Open dialog")}
    </button>
  );
}

export type DialogBackdropProps = ComponentPropsWithRef<"div">;

export function DialogBackdrop(props: DialogBackdropProps) {
  const { className, children, ref, ...rest } = props;
  const ctx = useDialogContext();
  const zagProps = (ctx.api as DialogApi).getBackdropProps();
  if (!ctx.slot) return null;
  return createPortal(
    <div
      {...mergeProps(zagProps, rest)}
      ref={ref}
      className={cx("q-dialog__backdrop", className)}
      data-q-part="backdrop"
      data-state={ctx.api.open ? "open" : "closed"}
    >
      {children}
    </div>,
    ctx.slot,
  );
}

export type DialogPositionerProps = ComponentPropsWithRef<"div">;

export function DialogPositioner(props: DialogPositionerProps) {
  const { className, children, ref, ...rest } = props;
  const ctx = useDialogContext();
  const zagProps = (ctx.api as DialogApi).getPositionerProps();
  if (!ctx.slot) return null;
  return createPortal(
    <div
      {...mergeProps(zagProps, rest)}
      ref={ref}
      className={cx(
        "q-dialog__positioner",
        ctx.kind === "drawer" && "q-drawer__positioner",
        className,
      )}
      data-q-part="positioner"
      hidden={!ctx.api.open}
    >
      {children}
    </div>,
    ctx.slot,
  );
}

export type DialogContentProps = ComponentPropsWithRef<"div">;

export function DialogContent(props: DialogContentProps) {
  const { className, children, ref, ...rest } = props;
  const ctx = useDialogContext();
  const zagProps = (ctx.api as DialogApi).getContentProps();
  return (
    <div
      {...mergeProps(zagProps, rest)}
      ref={ref}
      className={cx(
        "q-dialog__content",
        ctx.kind === "drawer" && "q-drawer__content",
        className,
      )}
      data-q-part="content"
      data-state={ctx.api.open ? "open" : "closed"}
      {...(ctx.kind === "drawer" ? { "data-edge": ctx.edge } : {})}
    >
      {children}
    </div>
  );
}

export type DialogTitleProps = ComponentPropsWithRef<"h2">;

export function DialogTitle(props: DialogTitleProps) {
  const { className, children, ref, ...rest } = props;
  const ctx = useDialogContext();
  const zagProps = (ctx.api as DialogApi).getTitleProps();
  return (
    <h2
      {...mergeProps(zagProps, rest)}
      ref={ref}
      className={cx("q-dialog__title", className)}
      data-q-part="title"
    >
      {children}
    </h2>
  );
}

export type DialogDescriptionProps = ComponentPropsWithRef<"p">;

export function DialogDescription(props: DialogDescriptionProps) {
  const { className, children, ref, ...rest } = props;
  const ctx = useDialogContext();
  const zagProps = (ctx.api as DialogApi).getDescriptionProps();
  return (
    <p
      {...mergeProps(zagProps, rest)}
      ref={ref}
      className={cx("q-dialog__description", className)}
      data-q-part="description"
    >
      {children}
    </p>
  );
}

export interface DialogCloseProps extends Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  "type"
> {
  children?: ReactNode;
  ref?: Ref<HTMLButtonElement>;
}

export function DialogClose(props: DialogCloseProps) {
  const {
    onClick,
    className,
    children,
    ref,
    "aria-label": ariaLabel,
    ...rest
  } = props;
  const ctx = useDialogContext();
  const api = ctx.api as DialogApi;
  const zagProps = api.getCloseTriggerProps();
  const handleClick = (event: {
    defaultPrevented: boolean;
    stopPropagation(): void;
  }) => {
    onClick?.(event as never);
    if (event.defaultPrevented) return;
    event.stopPropagation();
    if (ctx.requestClose("close-trigger")) api.setOpen(false);
  };
  return (
    <button
      {...zagProps}
      {...rest}
      ref={ref}
      onClick={handleClick as never}
      className={cx("q-dialog__close", className)}
      data-q-part="close"
      aria-label={ariaLabel ?? "Close dialog"}
    >
      {children ?? "×"}
    </button>
  );
}

export type DrawerHeaderProps = ComponentPropsWithRef<"div">;

export function DrawerHeader(props: DrawerHeaderProps) {
  const { className, children, ref, ...rest } = props;
  useDialogContext();
  return (
    <div
      {...rest}
      ref={ref}
      className={cx("q-drawer__header", className)}
      data-q-part="header"
    >
      {children}
    </div>
  );
}

export type DrawerBodyProps = ComponentPropsWithRef<"div">;

export function DrawerBody(props: DrawerBodyProps) {
  const { className, children, ref, ...rest } = props;
  useDialogContext();
  return (
    <div
      {...rest}
      ref={ref}
      className={cx("q-drawer__body", className)}
      data-q-part="body"
    >
      {children}
    </div>
  );
}

export type DrawerFooterProps = ComponentPropsWithRef<"div">;

export function DrawerFooter(props: DrawerFooterProps) {
  const { className, children, ref, ...rest } = props;
  useDialogContext();
  return (
    <div
      {...rest}
      ref={ref}
      className={cx("q-drawer__footer", className)}
      data-q-part="footer"
    >
      {children}
    </div>
  );
}

export interface DialogProps extends Omit<DialogRootProps, "children"> {
  title: ReactNode;
  description?: ReactNode;
  trigger?: ReactNode | null;
  children?: ReactNode;
  disabled?: boolean;
}

function DialogStandalone(props: DialogProps) {
  const { title, description, trigger, children, disabled, ...root } = props;
  const showDescription =
    description !== undefined &&
    description !== null &&
    description !== false &&
    description !== "";
  return (
    <DialogRoot {...root}>
      {trigger !== null ? (
        <DialogTrigger disabled={disabled}>
          {trigger ?? "Open dialog"}
        </DialogTrigger>
      ) : null}
      <DialogBackdrop />
      <DialogPositioner>
        <DialogContent>
          <DialogTitle>{title}</DialogTitle>
          {showDescription ? (
            <DialogDescription>{description}</DialogDescription>
          ) : null}
          <div className="q-dialog__children">{children}</div>
          <DialogClose />
        </DialogContent>
      </DialogPositioner>
    </DialogRoot>
  );
}

export interface DrawerProps extends Omit<DrawerRootProps, "children"> {
  title: ReactNode;
  description?: ReactNode;
  trigger?: ReactNode | null;
  footer?: ReactNode | null;
  children?: ReactNode;
  disabled?: boolean;
}

function DrawerStandalone(props: DrawerProps) {
  const { title, description, trigger, footer, children, disabled, ...root } =
    props;
  const showDescription =
    description !== undefined &&
    description !== null &&
    description !== false &&
    description !== "";
  const showFooter =
    footer !== undefined && footer !== null && footer !== false;
  return (
    <DrawerRoot {...root}>
      {trigger !== null ? (
        <DialogTrigger disabled={disabled}>
          {trigger ?? "Open drawer"}
        </DialogTrigger>
      ) : null}
      <DialogBackdrop />
      <DialogPositioner>
        <DialogContent>
          <DrawerHeader>
            <div>
              <DialogTitle>{title}</DialogTitle>
              {showDescription ? (
                <DialogDescription>{description}</DialogDescription>
              ) : null}
            </div>
            <DialogClose />
          </DrawerHeader>
          <DrawerBody>{children}</DrawerBody>
          {showFooter ? <DrawerFooter>{footer}</DrawerFooter> : null}
        </DialogContent>
      </DialogPositioner>
    </DrawerRoot>
  );
}

export interface DialogComponent {
  (props: DialogProps): ReactElement;
  Root: typeof DialogRoot;
  Trigger: typeof DialogTrigger;
  Backdrop: typeof DialogBackdrop;
  Positioner: typeof DialogPositioner;
  Content: typeof DialogContent;
  Title: typeof DialogTitle;
  Description: typeof DialogDescription;
  Close: typeof DialogClose;
}

export const Dialog: DialogComponent = /* @__PURE__ */ Object.assign(
  DialogStandalone,
  {
    Root: DialogRoot,
    Trigger: DialogTrigger,
    Backdrop: DialogBackdrop,
    Positioner: DialogPositioner,
    Content: DialogContent,
    Title: DialogTitle,
    Description: DialogDescription,
    Close: DialogClose,
  },
);

export interface DrawerComponent {
  (props: DrawerProps): ReactElement;
  Root: typeof DrawerRoot;
  Trigger: typeof DialogTrigger;
  Backdrop: typeof DialogBackdrop;
  Positioner: typeof DialogPositioner;
  Content: typeof DialogContent;
  Header: typeof DrawerHeader;
  Title: typeof DialogTitle;
  Description: typeof DialogDescription;
  Body: typeof DrawerBody;
  Footer: typeof DrawerFooter;
  Close: typeof DialogClose;
}

export const Drawer: DrawerComponent = /* @__PURE__ */ Object.assign(
  DrawerStandalone,
  {
    Root: DrawerRoot,
    Trigger: DialogTrigger,
    Backdrop: DialogBackdrop,
    Positioner: DialogPositioner,
    Content: DialogContent,
    Header: DrawerHeader,
    Title: DialogTitle,
    Description: DialogDescription,
    Body: DrawerBody,
    Footer: DrawerFooter,
    Close: DialogClose,
  },
);
