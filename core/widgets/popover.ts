import * as popover from "@zag-js/popover";
import * as tooltip from "@zag-js/tooltip";
import { spec } from "../contract";

/** Zag popover machine, shared by the React and vanilla adapters. */
export const popoverMachine: typeof popover.machine = popover.machine;
/** Connect fn producing trigger/positioner/content/arrow/close props. */
export const popoverConnect = popover.connect;
export type PopoverMachineProps = popover.Props;
export type PopoverMachine = popover.Machine;
export type PopoverService = popover.Service;
export type PopoverApi = popover.Api;

/** Zag tooltip machine, shared by the React and vanilla adapters. */
export const tooltipMachine: typeof tooltip.machine = tooltip.machine;
/** Connect fn producing trigger/positioner/content/arrow props. */
export const tooltipConnect = tooltip.connect;
export type TooltipMachineProps = tooltip.Props;
export type TooltipMachine = tooltip.Machine;
export type TooltipService = tooltip.Service;
export type TooltipApi = tooltip.Api;

/** Floating UI placement shared by both machines (12 placements). */
export type PopoverPlacement = popover.Placement;
export type TooltipPlacement = tooltip.Placement;
/** Zag positioning options for either machine. */
export type FloatingPositioningOptions = popover.PositioningOptions;

export const POPOVER_PLACEMENTS: readonly PopoverPlacement[] = [
  "top",
  "top-start",
  "top-end",
  "right",
  "right-start",
  "right-end",
  "bottom",
  "bottom-start",
  "bottom-end",
  "left",
  "left-start",
  "left-end",
] as const;

/** Resolve a placement, falling back to `bottom` for unknown values. */
export function resolvePlacement(
  value: string | null | undefined,
  fallback: PopoverPlacement = "bottom",
): PopoverPlacement {
  return (POPOVER_PLACEMENTS as readonly string[]).includes(value ?? "")
    ? (value as PopoverPlacement)
    : fallback;
}

/** Resolve a non-negative delay in ms, falling back when invalid. */
export function resolveDelay(
  value: number | null | undefined,
  fallback: number,
): number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? value
    : fallback;
}

/** Resolve a finite positioning distance (offset/padding), falling back when invalid. */
export function resolveDistance(
  value: number | null | undefined,
  fallback: number,
): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

/** Where focus lands when a popover opens. `"first"` is the Zag default. */
export type PopoverInitialFocus = "first" | "content" | "trigger" | "none";

export type PopoverOpenChange = (open: boolean) => void;
export type TooltipOpenChange = (open: boolean) => void;

/**
 * Framework-agnostic popover options shared by the React and vanilla
 * adapters and by declarative HTML. `open` controls the popover; omit it
 * for uncontrolled state seeded by `defaultOpen`. External `open` updates
 * never fire the change callbacks. Content fields are plain strings here;
 * adapters widen `trigger`/`children` to nodes.
 */
export interface PopoverOptions {
  id?: string;
  /** Trigger button label when no trigger node/children supplied. */
  label?: string;
  /** Trigger button content (string in JSON/vanilla text form). */
  trigger?: string;
  /** Content body text. In React this is the content children. */
  children?: string;
  /** Alias for `children` body content when children is absent. */
  content?: string;
  title?: string;
  description?: string;
  /** Label for the built-in text field rendered inside the content. */
  fieldLabel?: string;
  /** `name` of the built-in field; submits with an enclosing form. */
  fieldName?: string;
  /** Placeholder of the built-in field. */
  fieldPlaceholder?: string;
  /** Controlled value of the built-in field; omit for uncontrolled typing. */
  fieldValue?: string;
  /** Initial value of the built-in field when uncontrolled. */
  defaultFieldValue?: string;
  /** Label of the nested popover trigger rendered inside the content. */
  nestedTrigger?: string;
  nestedTitle?: string;
  nestedContent?: string;
  nestedDescription?: string;
  nestedFieldLabel?: string;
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
  /** Gap in px between trigger and content (`gutter`). */
  offset?: number;
  /** Minimum viewport padding in px kept around the content (collision). */
  collisionPadding?: number;
  /** Flip to the opposite side on collision (default true). */
  flip?: boolean;
  /** Make the content the same width as the trigger. */
  sameWidth?: boolean;
  onOpenChange?: PopoverOpenChange;
  /** Alias invoked with the same payload as {@link PopoverOptions.onOpenChange}. */
  onChange?: PopoverOpenChange;
}

/**
 * Framework-agnostic tooltip options. The tooltip content is a
 * non-interactive description linked to the trigger by
 * `aria-describedby`; interactive content belongs in a Popover.
 */
export interface TooltipOptions {
  id?: string;
  /** Trigger button content when no children supplied. */
  label?: string;
  /** Trigger button content (alternative to `label`). */
  trigger?: string;
  /** Tooltip text (the accessible description). Required for a useful tooltip. */
  content?: string;
  /** Trigger button content when label/trigger are absent (vanilla text form). */
  children?: string;
  /**
   * Render a focusable wrapper span around the trigger so a disabled
   * control can still be hovered/focused to show its tooltip. The wrapper
   * carries the trigger handlers and `tabindex="0"`; opt in explicitly.
   */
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
  /** Keep the tooltip open while hovering its content (default false). */
  interactive?: boolean;
  placement?: PopoverPlacement;
  offset?: number;
  collisionPadding?: number;
  flip?: boolean;
  onOpenChange?: TooltipOpenChange;
  onChange?: TooltipOpenChange;
}

/** Shared collision-aware positioning built from the public options. */
export function toPositioning(options: {
  placement?: string | null;
  offset?: number;
  collisionPadding?: number;
  flip?: boolean;
  sameWidth?: boolean;
}): FloatingPositioningOptions {
  return {
    placement: resolvePlacement(options.placement),
    gutter: resolveDistance(options.offset, 8),
    overflowPadding: resolveDistance(options.collisionPadding, 8),
    flip: options.flip ?? true,
    slide: true,
    overlap: false,
    sameWidth: options.sameWidth ?? false,
  };
}

/**
 * Map shared options to Zag popover machine props, composing the change
 * callbacks so adapters only ever hand Zag a single `onOpenChange`.
 * A disabled popover can never be open. Adapters add `initialFocusEl`
 * from element refs when `initialFocus` is not `"first"`.
 */
export function toPopoverProps(
  options: PopoverOptions,
  id?: string,
): Omit<PopoverMachineProps, "id"> & { id?: string } {
  const onOpenChange: PopoverOpenChange | undefined =
    options.onOpenChange || options.onChange
      ? (open) => {
          options.onOpenChange?.(open);
          options.onChange?.(open);
        }
      : undefined;
  const disabled = options.disabled ?? false;
  const resolvedId = id || options.id;
  return {
    ...(resolvedId ? { id: resolvedId } : {}),
    ...(options.open !== undefined
      ? { open: disabled ? false : options.open }
      : {}),
    ...(options.defaultOpen !== undefined
      ? { defaultOpen: disabled ? false : options.defaultOpen }
      : {}),
    ...(options.modal !== undefined ? { modal: options.modal } : {}),
    ...(options.autoFocus !== undefined
      ? { autoFocus: options.autoFocus }
      : {}),
    ...(options.restoreFocus !== undefined
      ? { restoreFocus: options.restoreFocus }
      : {}),
    ...(options.closeOnEscape !== undefined
      ? { closeOnEscape: options.closeOnEscape }
      : {}),
    ...(options.closeOnInteractOutside !== undefined
      ? { closeOnInteractOutside: options.closeOnInteractOutside }
      : {}),
    positioning: toPositioning(options),
    ...(onOpenChange ? { onOpenChange: ({ open }) => onOpenChange(open) } : {}),
  };
}

/** Map shared options to Zag tooltip machine props (see {@link toPopoverProps}). */
export function toTooltipProps(
  options: TooltipOptions,
  id?: string,
): Omit<TooltipMachineProps, "id"> & { id?: string } {
  const onOpenChange: TooltipOpenChange | undefined =
    options.onOpenChange || options.onChange
      ? (open) => {
          options.onOpenChange?.(open);
          options.onChange?.(open);
        }
      : undefined;
  // With a focusable wrapper the wrapper (not the disabled button) carries
  // the Zag trigger handlers, so the machine itself must stay enabled; the
  // adapter still renders the inner button with the native disabled attr.
  const machineDisabled =
    (options.disabled ?? false) && !options.focusableWrapper;
  const resolvedId = id || options.id;
  return {
    ...(resolvedId ? { id: resolvedId } : {}),
    ...(options.open !== undefined
      ? { open: machineDisabled ? false : options.open }
      : {}),
    ...(options.defaultOpen !== undefined
      ? { defaultOpen: machineDisabled ? false : options.defaultOpen }
      : {}),
    ...(options.disabled !== undefined ? { disabled: machineDisabled } : {}),
    openDelay: resolveDelay(options.openDelay, 400),
    closeDelay: resolveDelay(options.closeDelay, 150),
    ...(options.closeOnEscape !== undefined
      ? { closeOnEscape: options.closeOnEscape }
      : {}),
    ...(options.closeOnClick !== undefined
      ? { closeOnClick: options.closeOnClick }
      : {}),
    ...(options.closeOnPointerDown !== undefined
      ? { closeOnPointerDown: options.closeOnPointerDown }
      : {}),
    ...(options.closeOnScroll !== undefined
      ? { closeOnScroll: options.closeOnScroll }
      : {}),
    ...(options.interactive !== undefined
      ? { interactive: options.interactive }
      : {}),
    positioning: toPositioning(options),
    ...(onOpenChange ? { onOpenChange: ({ open }) => onOpenChange(open) } : {}),
  };
}

/** Open or close a popover service (same event the Zag connect fn sends). */
export function setPopoverOpen(service: PopoverService, open: boolean): void {
  service.send({ type: open ? "OPEN" : "CLOSE", replaces: "open" } as never);
}

/** Open or close a tooltip service (same event the Zag connect fn sends). */
export function setTooltipOpen(service: TooltipService, open: boolean): void {
  service.send({ type: open ? "open" : "close", replaces: "open" } as never);
}

/** Current open state of a popover service. */
export function popoverIsOpen(service: PopoverService): boolean {
  return service.state.matches("open");
}

/** Current open state of a tooltip service. */
export function tooltipIsOpen(service: TooltipService): boolean {
  return service.state.matches("open", "closing");
}

const tokens = [
  "--accent",
  "--bg",
  "--button-height",
  "--button-radius",
  "--font",
  "--gap",
  "--ink",
  "--line",
  "--muted",
  "--radius",
  "--shadow",
  "--surface",
  "--focus-ring",
  "--subtle",
] as const;

export const popoverSpecs = [
  spec({
    name: "Popover",
    description:
      "A themed-portal popup anchored to a trigger button, built on the Zag popover machine: placement with flip/shift collision handling, Escape and outside dismissal, focus management, an optional arrow and close button, a built-in labelled field and an optional nested popover. Content lives in the shared overlay portal host (`.q-ui` themed) so it is never clipped by ancestors.",
    parts: [
      "root",
      "trigger",
      "positioner",
      "content",
      "arrow",
      "arrowTip",
      "title",
      "description",
      "closeTrigger",
      "field",
    ],
    props: {
      id: "string; root/trigger id base, also the machine scope id; generated when omitted",
      trigger: "string | Node (ReactNode in React); trigger button content",
      label: "string; trigger button label when no trigger/children supplied",
      children: "string | Node (ReactNode in React); popover body content",
      content:
        "string | Node; alias for the body content when children is absent",
      title: "string; heading referenced from content via aria-labelledby",
      description: "string; text referenced from content via aria-describedby",
      fieldLabel: "string; renders a labelled text field inside the content",
      fieldName:
        "string; name of the built-in field (submits with an enclosing form)",
      fieldPlaceholder: "string; placeholder of the built-in field",
      fieldValue:
        "string; controlled value of the built-in field (omit for uncontrolled typing)",
      defaultFieldValue:
        "string; initial value of the built-in field when uncontrolled",
      nestedTrigger:
        "string; label of a nested popover trigger rendered inside the content",
      nestedTitle: "string; title of the nested popover",
      nestedContent: "string; body text of the nested popover",
      nestedDescription: "string; description of the nested popover",
      nestedFieldLabel: "string; labelled field inside the nested popover",
      open: "boolean; controlled open state",
      defaultOpen:
        "boolean; initial open state when uncontrolled (default false)",
      disabled: "boolean; disables the trigger and forces the popover closed",
      modal:
        "boolean; trap focus, block scroll/outside interaction (default false)",
      autoFocus:
        "boolean; focus the first focusable content when opened (default true)",
      restoreFocus:
        "boolean; restore focus to the previously focused element on close (default true)",
      closeOnEscape:
        "boolean; close on Escape (default true); a nested popover closes before its parent",
      closeOnInteractOutside:
        "boolean; close on outside pointer/focus interaction (default true)",
      initialFocus:
        "'first'|'content'|'trigger'|'none'; element focused on open (default 'first')",
      placement:
        "Placement; preferred placement, flipped/shifted on collision (default 'bottom')",
      offset: "number; gap in px between trigger and content (default 8)",
      collisionPadding:
        "number; minimum viewport padding in px around the content (default 8)",
      flip: "boolean; flip to the opposite side when the preferred placement overflows (default true)",
      sameWidth:
        "boolean; make the content the same width as the trigger (default false)",
      onOpenChange:
        "function; called with the new open boolean when the user opens or dismisses",
      onChange:
        "function; alias for onOpenChange with the same boolean payload",
      container:
        "HTMLElement; explicit portal container (React/vanilla only, not JSON); defaults to the nearest .q-ui root via the shared overlay host",
      className: "string; extra class on the root element",
    },
    defaults: {
      defaultOpen: false,
      disabled: false,
      modal: false,
      autoFocus: true,
      restoreFocus: true,
      closeOnEscape: true,
      closeOnInteractOutside: true,
      initialFocus: "first",
      placement: "bottom",
      offset: 8,
      collisionPadding: 8,
      flip: true,
      sameWidth: false,
    },
    slots: ["trigger", "children", "field", "nested"],
    states: ["open", "closed"],
    events: {
      openChange:
        "boolean; fired when a user open/dismiss changes the open state (vanilla q:openChange detail matches)",
    },
    methods: ["open", "close", "toggle", "getOpen", "focus"],
    accessibility:
      "Trigger is a native button with aria-haspopup=dialog, aria-expanded and aria-controls pointing at the content. Content has role=dialog, aria-modal from `modal`, aria-labelledby to the title part and aria-describedby to the description part when rendered. Escape and outside interaction dismiss via the Zag layer stack (nested layers close first); focus moves into the content per initialFocus/autoFocus and is restored on close per restoreFocus. The close button is labelled 'close'.",
    form: "Not a form control itself (trigger is type=button and submits nothing). The optional built-in field is a native text input: it participates in FormData when fieldName is set, honours an enclosing form, and keeps its typed value across open/close cycles and re-renders when uncontrolled.",
    tokens: [...tokens],
    preferences: ["radius", "depth", "density"],
    example: {
      trigger: "Share",
      title: "Share link",
      description: "Anyone with this link can view the document.",
      children: "Copy the link or name it for your team.",
      fieldLabel: "Link name",
      fieldName: "link-name",
      defaultFieldValue: "Launch brief",
      nestedTrigger: "More options",
      nestedTitle: "More options",
      nestedContent: "Nested popover content.",
      defaultOpen: false,
      placement: "bottom",
      offset: 8,
      collisionPadding: 8,
    },
  }),
  spec({
    name: "Tooltip",
    description:
      "A non-interactive accessible description for a trigger button, built on the Zag tooltip machine: the content is linked to the trigger by aria-describedby only while open, with configurable open/close delays, pointer and keyboard-focus activation, Escape/blur/pointer-down dismissal and collision-aware placement in the shared themed overlay portal. Interactive content belongs in a Popover; set focusableWrapper to describe a disabled control.",
    parts: [
      "root",
      "wrapper",
      "trigger",
      "positioner",
      "content",
      "arrow",
      "arrowTip",
    ],
    props: {
      id: "string; root/trigger id base, also the machine scope id; generated when omitted",
      label: "string | Node (ReactNode in React); trigger button content",
      trigger: "string | Node; alias for the trigger button content",
      children:
        "Node (ReactNode in React); trigger button content when label/trigger absent",
      content:
        "string | Node; tooltip text shown as the accessible description",
      focusableWrapper:
        "boolean; render a focusable wrapper span around the trigger so a disabled control can still show the tooltip (default false)",
      open: "boolean; controlled open state",
      defaultOpen:
        "boolean; initial open state when uncontrolled (default false)",
      disabled: "boolean; disables the trigger and forces the tooltip closed",
      openDelay:
        "number; ms before hover/focus opens the tooltip (default 400; 0 opens immediately)",
      closeDelay:
        "number; ms before the tooltip closes after blur/pointer leave (default 150)",
      closeOnEscape: "boolean; close on Escape (default true)",
      closeOnClick: "boolean; close on trigger click (default true)",
      closeOnPointerDown:
        "boolean; close on trigger pointer down (default true)",
      closeOnScroll: "boolean; close when the document scrolls (default true)",
      interactive:
        "boolean; keep open while hovering the content (default false; content stays non-interactive)",
      placement:
        "Placement; preferred placement, flipped/shifted on collision (default 'bottom')",
      offset: "number; gap in px between trigger and tooltip (default 8)",
      collisionPadding:
        "number; minimum viewport padding in px around the tooltip (default 8)",
      flip: "boolean; flip to the opposite side on collision (default true)",
      onOpenChange:
        "function; called with the new open boolean when hover/focus/dismissal changes state",
      onChange:
        "function; alias for onOpenChange with the same boolean payload",
      container:
        "HTMLElement; explicit portal container (React/vanilla only, not JSON); defaults to the nearest .q-ui root via the shared overlay host",
      className: "string; extra class on the root element",
    },
    defaults: {
      defaultOpen: false,
      disabled: false,
      focusableWrapper: false,
      openDelay: 400,
      closeDelay: 150,
      closeOnEscape: true,
      closeOnClick: true,
      closeOnPointerDown: true,
      closeOnScroll: true,
      interactive: false,
      placement: "bottom",
      offset: 8,
      collisionPadding: 8,
      flip: true,
    },
    slots: ["trigger", "children", "content"],
    states: ["open", "closed"],
    events: {
      openChange:
        "boolean; fired when hover, focus or dismissal changes the open state (vanilla q:openChange detail matches)",
    },
    methods: ["open", "close", "toggle", "getOpen", "focus"],
    accessibility:
      "While open (and only while open) the trigger carries aria-describedby pointing at the single role=tooltip content element, so there is never a duplicate or stale description and focus is never captured. Hover and keyboard focus (focus-visible) open it after openDelay; blur, Escape, click, pointer-down and scroll close it per the closeOn* options. Content is pointer-events:none unless interactive is set. With focusableWrapper, a wrapper span (tabindex=0) around a disabled trigger carries the handlers and the description link.",
    form: "none (trigger is a native type=button button; it submits nothing)",
    tokens: [...tokens],
    preferences: ["radius", "depth", "density"],
    example: {
      label: "Save changes",
      content: "Save this draft and continue later",
      disabled: true,
      focusableWrapper: true,
      defaultOpen: false,
      openDelay: 0,
      closeDelay: 0,
      placement: "top",
      offset: 8,
      collisionPadding: 8,
    },
  }),
];
