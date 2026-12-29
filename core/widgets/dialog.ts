import * as dialog from "@zag-js/dialog";
import { spec } from "../contract";

/**
 * Dialog (FAB-553) and Drawer (FAB-557): one Zag dialog machine shared by
 * the React, vanilla and declarative-HTML adapters. Drawer is the same
 * machine with edge placement and a pinned header/footer around an
 * independently scrollable body. Adapters render identical parts and own
 * the DOM side of the cancelable-close gate; this module owns machine
 * wiring, element ids, option mapping and the shared specs.
 */
export const dialogMachine: typeof dialog.machine = dialog.machine;
/** Connect fn producing trigger/backdrop/positioner/content/title/description/close props. */
export const dialogConnect = dialog.connect;
export type DialogMachineProps = dialog.Props;
export type DialogService = dialog.Service;
export type DialogApi = dialog.Api;
export type DialogOpenChangeDetails = dialog.OpenChangeDetails;

/** Why a close was requested; carried on `q:closeRequest` and `onOpenChange`. */
export type DialogCloseReason =
  | "escape"
  | "interact-outside"
  | "pointer-down-outside"
  | "focus-outside"
  | "close-trigger"
  | "trigger"
  | "programmatic";

/** Detail of the cancelable `q:closeRequest` event dispatched before a close. */
export interface DialogCloseRequestDetail {
  open: false;
  reason: DialogCloseReason;
}

/** Second argument passed to `onOpenChange`: why the state changed. */
export interface DialogOpenChangeInfo {
  reason: DialogCloseReason | "open" | null;
}

export type DialogOpenChangeHandler = (
  open: boolean,
  info: DialogOpenChangeInfo,
) => void;

/** Handler for the cancelable close request; call preventDefault() on the event to veto. */
export type DialogCloseRequestHandler = (
  event: CustomEvent<DialogCloseRequestDetail>,
) => void;

/** Minimal structural shape of a Zag dismissable event (escape/outside/focus). */
export interface DialogDismissEvent {
  preventDefault(): void;
  readonly defaultPrevented: boolean;
}
export type DialogDismissHandler = (event: DialogDismissEvent) => void;

/** Drawer placement; `start`/`end` resolve in the current writing direction. */
export type DrawerEdge = "start" | "end" | "top" | "bottom";
export type DrawerPhysicalEdge = "left" | "right" | "top" | "bottom";
export const DRAWER_EDGES: readonly DrawerEdge[] = [
  "start",
  "end",
  "top",
  "bottom",
];

/** Validate an edge value, defaulting to `"end"`. */
export function resolveDrawerEdge(
  edge?: DrawerEdge | string | null,
): DrawerEdge {
  return edge === "start" ||
    edge === "top" ||
    edge === "bottom" ||
    edge === "end"
    ? edge
    : "end";
}

/** Resolve a logical drawer edge to the physical side for the current direction. */
export function resolveDrawerPhysicalEdge(
  edge?: DrawerEdge | string | null,
  dir?: string | null,
): DrawerPhysicalEdge {
  const resolved = resolveDrawerEdge(edge);
  if (resolved === "top" || resolved === "bottom") return resolved;
  const rtl = dir === "rtl";
  if (resolved === "start") return rtl ? "right" : "left";
  return rtl ? "left" : "right";
}

/**
 * Framework-agnostic dialog options shared by both adapters. DOM content
 * options (title node, trigger node, children) live on the adapter option
 * types; everything that maps onto the Zag machine lives here.
 */
export interface DialogOptions {
  id?: string;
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
  "aria-label"?: string;
  triggerValue?: string | null;
  defaultTriggerValue?: string | null;
  onOpenChange?: DialogOpenChangeHandler;
  /** Cancelable close gate: preventDefault() on the event vetoes the close. */
  onCloseRequest?: DialogCloseRequestHandler;
  onEscapeKeyDown?: DialogDismissHandler;
  onInteractOutside?: DialogDismissHandler;
  onPointerDownOutside?: DialogDismissHandler;
  onFocusOutside?: DialogDismissHandler;
  onRequestDismiss?: DialogDismissHandler;
  onTriggerValueChange?: (details: {
    value: string | null;
    triggerElement: HTMLElement | null;
  }) => void;
  initialFocusEl?: (() => HTMLElement | null | false) | null;
  finalFocusEl?: (() => HTMLElement | null) | null;
}

/** Drawer options: dialog options plus logical edge placement. */
export interface DrawerOptions extends DialogOptions {
  edge?: DrawerEdge;
}

/** Explicit element ids for every dialog part, derived from the machine id. */
export interface DialogElementIds {
  trigger: string;
  backdrop: string;
  positioner: string;
  content: string;
  closeTrigger: string;
  title: string;
  description: string;
}

export function dialogElementIds(id: string): DialogElementIds {
  return {
    trigger: id + "-trigger",
    backdrop: id + "-backdrop",
    positioner: id + "-positioner",
    content: id + "-content",
    closeTrigger: id + "-close",
    title: id + "-title",
    description: id + "-description",
  };
}

/**
 * Dispatch the cancelable `q:closeRequest` event for a pending close.
 * The consumer handler runs first, then the event is dispatched on the
 * root element (bubbling, cancelable); returns false when any listener or
 * the handler called preventDefault(), meaning the close must not happen.
 * Missing/non-DOM targets never block a close.
 */
export function requestDialogClose(
  target: EventTarget | null | undefined,
  reason: DialogCloseReason,
  handler?: DialogCloseRequestHandler | null,
): boolean {
  if (!target || typeof target.dispatchEvent !== "function") return true;
  if (typeof CustomEvent === "undefined") return true;
  const event = new CustomEvent("q:closeRequest", {
    bubbles: true,
    cancelable: true,
    detail: { open: false, reason } satisfies DialogCloseRequestDetail,
  });
  handler?.(event);
  target.dispatchEvent(event);
  return !event.defaultPrevented;
}

/**
 * Adapter-supplied Zag handler overrides. Adapters implement the close
 * gate and reason tracking here so the machine mapping stays identical.
 */
export interface DialogInternalHandlers {
  onOpenChange?: (details: { open: boolean }) => void;
  onEscapeKeyDown?: DialogDismissHandler;
  onInteractOutside?: DialogDismissHandler;
  onPointerDownOutside?: DialogDismissHandler;
  onFocusOutside?: DialogDismissHandler;
  onRequestDismiss?: DialogDismissHandler;
}

/**
 * Map shared options to Zag dialog machine props for both adapters.
 * Undefined options are omitted so Zag defaults apply (modal defaults to
 * true, which also defaults trapFocus/preventScroll/closeOnInteractOutside).
 * Internal handlers, when supplied by an adapter, replace the consumer
 * handlers so the close gate and reason tracking run first.
 */
export function toDialogProps(
  options: DialogOptions,
  id: string,
  internal?: DialogInternalHandlers,
): DialogMachineProps & { id: string } {
  const o = options;
  const onOpenChange =
    internal?.onOpenChange ??
    (o.onOpenChange
      ? ({ open }: { open: boolean }) =>
          o.onOpenChange?.(open, { reason: open ? "open" : null })
      : undefined);
  return {
    id,
    ids: dialogElementIds(id),
    ...(o.open !== undefined ? { open: o.open } : {}),
    ...(o.defaultOpen !== undefined ? { defaultOpen: o.defaultOpen } : {}),
    ...(o.modal !== undefined ? { modal: o.modal } : {}),
    ...(o.trapFocus !== undefined ? { trapFocus: o.trapFocus } : {}),
    ...(o.preventScroll !== undefined
      ? { preventScroll: o.preventScroll }
      : {}),
    ...(o.restoreFocus !== undefined ? { restoreFocus: o.restoreFocus } : {}),
    ...(o.closeOnEscape !== undefined
      ? { closeOnEscape: o.closeOnEscape }
      : {}),
    ...(o.closeOnInteractOutside !== undefined
      ? { closeOnInteractOutside: o.closeOnInteractOutside }
      : {}),
    ...(o.role !== undefined ? { role: o.role } : {}),
    ...(o.dir !== undefined ? { dir: o.dir } : {}),
    ...(o["aria-label"] !== undefined ? { "aria-label": o["aria-label"] } : {}),
    ...(o.triggerValue !== undefined ? { triggerValue: o.triggerValue } : {}),
    ...(o.defaultTriggerValue !== undefined
      ? { defaultTriggerValue: o.defaultTriggerValue }
      : {}),
    ...(o.onTriggerValueChange
      ? { onTriggerValueChange: o.onTriggerValueChange }
      : {}),
    ...(o.initialFocusEl ? { initialFocusEl: o.initialFocusEl } : {}),
    ...(o.finalFocusEl ? { finalFocusEl: o.finalFocusEl } : {}),
    ...(onOpenChange ? { onOpenChange } : {}),
    ...((internal?.onEscapeKeyDown ?? o.onEscapeKeyDown)
      ? { onEscapeKeyDown: internal?.onEscapeKeyDown ?? o.onEscapeKeyDown }
      : {}),
    ...((internal?.onInteractOutside ?? o.onInteractOutside)
      ? {
          onInteractOutside: internal?.onInteractOutside ?? o.onInteractOutside,
        }
      : {}),
    ...((internal?.onPointerDownOutside ?? o.onPointerDownOutside)
      ? {
          onPointerDownOutside:
            internal?.onPointerDownOutside ?? o.onPointerDownOutside,
        }
      : {}),
    ...((internal?.onFocusOutside ?? o.onFocusOutside)
      ? { onFocusOutside: internal?.onFocusOutside ?? o.onFocusOutside }
      : {}),
    ...((internal?.onRequestDismiss ?? o.onRequestDismiss)
      ? { onRequestDismiss: internal?.onRequestDismiss ?? o.onRequestDismiss }
      : {}),
  } as DialogMachineProps & { id: string };
}

/** Drawer shares the dialog machine mapping; `edge` is render-side only. */
export function toDrawerProps(
  options: DrawerOptions,
  id: string,
  internal?: DialogInternalHandlers,
): DialogMachineProps & { id: string } {
  return toDialogProps(options, id, internal);
}

const dialogProps: Record<string, string> = {
  title:
    "string | Node (ReactNode in React); required heading rendered in the title part and used as the dialog accessible name",
  description:
    "string | Node; optional text rendered in the description part and referenced by aria-describedby",
  children: "string | Node (ReactNode in React); dialog body content",
  trigger:
    "string | Node | element (ReactNode in React) | null; standalone trigger content or element. String/undefined renders a native button (default label when omitted); null renders no trigger and the dialog is opened by code or composition",
  open: "boolean; controlled open state",
  defaultOpen: "boolean; initial open state when uncontrolled (default false)",
  modal:
    "boolean (default true); modal traps focus, prevents scroll and aria-hides content below. Non-modal dialogs do not trap focus or close on outside interaction by default",
  trapFocus:
    "boolean; defaults to the modal value; traps Tab/Shift+Tab inside the content while open",
  preventScroll:
    "boolean; defaults to the modal value; locks body scroll while open",
  restoreFocus:
    "boolean (default true); returns focus to the trigger (or previously focused element) on close",
  closeOnEscape:
    "boolean (default true); Escape requests close through the cancelable gate",
  closeOnInteractOutside:
    "boolean; defaults to true for modal and false for non-modal; outside pointer interaction requests close through the cancelable gate",
  role: "'dialog' (default) | 'alertdialog'; alertdialog focuses the close trigger first and never closes on outside interaction",
  "aria-label":
    "string; accessible name used when no title part is rendered (composition)",
  id: "string; machine id scoping every part id (trigger, content, title, ...)",
  dir: "string; writing direction passed to the Zag machine (inherited from the DOM when omitted)",
  disabled: "boolean; disables the standalone trigger button",
  className: "string; extra classes appended to the root element",
  container:
    "HTMLElement (React/vanilla options only, never JSON); element the overlay portal host is created in, defaults to the closest .q-ui ancestor or the document body",
  onOpenChange:
    "function (React/vanilla options only); called once per user/programmatic open-state change with (open, {reason}); never called for external controlled updates",
  onCloseRequest:
    "function (React/vanilla options only); called with the cancelable q:closeRequest CustomEvent before any close; preventDefault() vetoes the close",
  onEscapeKeyDown:
    "function (React/vanilla options only); called with the Zag escape event; preventDefault() vetoes the escape close",
  onInteractOutside:
    "function (React/vanilla options only); called with the Zag outside-interaction event; preventDefault() vetoes the outside close",
  onPointerDownOutside:
    "function (React/vanilla options only); called with the Zag pointer-down-outside event",
  onFocusOutside:
    "function (React/vanilla options only); called with the Zag focus-outside event",
  onRequestDismiss:
    "function (React/vanilla options only); called with the Zag dismiss-request event; preventDefault() vetoes dismissal",
  initialFocusEl:
    "function returning an element or false (options only); overrides the element focused on open",
  finalFocusEl:
    "function returning an element (options only); overrides the element focused on close",
};

const dialogEvents: Record<string, string> = {
  openChange:
    "boolean; the new open state. React onOpenChange(open, info) and vanilla q:openChange carry the same payload; external controlled updates emit nothing",
  closeRequest:
    "{open:false, reason}; cancelable CustomEvent q:closeRequest dispatched on the root before any close (escape, outside, close trigger, trigger toggle, programmatic). preventDefault() vetoes the close in every target",
};

const dialogMethods: readonly string[] = [
  "open",
  "close",
  "setOpen",
  "getOpen",
  "update",
  "focus",
  "destroy",
];

const dialogTokens: readonly string[] = [
  "--surface",
  "--ink",
  "--muted",
  "--border",
  "--radius",
  "--shadow",
  "--gap",
  "--line",
  "--accent",
];

export const dialogSpecs = [
  spec({
    name: "Dialog",
    description:
      "Modal or non-modal dialog on the Zag dialog machine: native trigger button, portalled backdrop/positioner/content, labelled title and description, gated close button, focus trap with return focus, Escape and outside dismissal, and a cancelable close gate. Compose with Dialog.Root plus Trigger/Backdrop/Positioner/Content/Title/Description/Close, or use the standalone title/trigger/children props. Vanilla and declarative HTML accept the same options; declarative data-q-open triggers bind by the root id within their scope.",
    parts: [
      "root",
      "trigger",
      "backdrop",
      "positioner",
      "content",
      "title",
      "description",
      "close",
    ],
    props: dialogProps,
    defaults: {
      modal: true,
      trapFocus: true,
      preventScroll: true,
      restoreFocus: true,
      closeOnEscape: true,
      closeOnInteractOutside: true,
      role: "dialog",
      trigger: "Open dialog",
    },
    slots: ["trigger", "title", "description", "children", "close"],
    states: ["open", "closed", "disabled"],
    events: dialogEvents,
    methods: dialogMethods,
    accessibility:
      "Content has role dialog (or alertdialog) with aria-modal reflecting modal, aria-labelledby pointing at the rendered title and aria-describedby at the rendered description. Modal dialogs trap focus, focus the first focusable element (or the content) on open and return focus to the trigger on close; Escape and outside interaction close unless vetoed through the cancelable close gate. The close trigger is a native button named Close dialog.",
    form: "none",
    tokens: dialogTokens,
    preferences: ["radius", "depth"],
    assertions: [
      "render",
      "a11y",
      "visual",
      "cleanup",
      "focus",
      "keyboard",
      "rtl",
      "reduced-motion",
    ],
    example: {
      title: "Notification settings",
      description: "Choose how Quirk alerts you about new activity.",
      children: "Email alerts for mentions and direct messages.",
      trigger: "Open notification settings",
    },
  }),
  spec({
    name: "Drawer",
    description:
      "Edge-anchored dialog composed on the Dialog machine: logical start/end/top/bottom placement resolved in the current writing direction, responsive width or height, a pinned header (title, description, close) and pinned footer, and an independently scrollable body. Reuses the Dialog focus trap, backdrop, Escape/outside dismissal and cancelable close gate; closing restores focus and unlocks page scroll.",
    parts: [
      "root",
      "trigger",
      "backdrop",
      "positioner",
      "content",
      "header",
      "title",
      "description",
      "close",
      "body",
      "footer",
    ],
    props: {
      ...dialogProps,
      edge: "'start' | 'end' | 'top' | 'bottom' (default 'end'); logical placement resolved against the writing direction, rendered as data-edge on root and content",
      footer:
        "string | Node (ReactNode in React); optional pinned footer content below the scrollable body",
    },
    defaults: {
      modal: true,
      trapFocus: true,
      preventScroll: true,
      restoreFocus: true,
      closeOnEscape: true,
      closeOnInteractOutside: true,
      role: "dialog",
      edge: "end",
      trigger: "Open drawer",
    },
    slots: [
      "trigger",
      "header",
      "title",
      "description",
      "children",
      "body",
      "footer",
      "close",
    ],
    states: ["open", "closed", "disabled"],
    events: dialogEvents,
    methods: dialogMethods,
    accessibility:
      "Same dialog semantics as Dialog: role dialog with aria-modal, aria-labelledby to the header title and aria-describedby to the description. The panel is anchored to a viewport edge (logical start/end flip in RTL), the body scrolls independently under the pinned header and footer, focus is trapped and returned to the trigger, and reduced-motion media disables the entrance animation.",
    form: "none",
    tokens: dialogTokens,
    preferences: ["radius", "depth", "density"],
    assertions: [
      "render",
      "a11y",
      "visual",
      "cleanup",
      "focus",
      "keyboard",
      "rtl",
      "reduced-motion",
      "viewport",
    ],
    example: {
      title: "Playground controls",
      description: "Style preferences for the preview.",
      children: "Density, radius and motion controls live in this panel.",
      trigger: "Open controls",
      edge: "end",
      footer: "Changes apply instantly",
    },
  }),
];
