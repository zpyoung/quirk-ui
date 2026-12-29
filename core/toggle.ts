import * as toggle from "@zag-js/toggle";
import { spec } from "./contract";

/** The Zag toggle machine, shared by the React and vanilla adapters. */
export const toggleMachine: typeof toggle.machine = toggle.machine;
/** Connect fn producing root/indicator props for a toggle service. */
export const toggleConnect = toggle.connect;
export type ToggleMachineProps = toggle.Props;
export type ToggleService = toggle.Service;
export type ToggleApi = toggle.Api;

/** Lifecycle verbs every machine adapter (current and future) exposes. */
export type MachineLifecycle = "start" | "update" | "reset" | "stop";
export const MACHINE_LIFECYCLES: readonly MachineLifecycle[] = [
  "start",
  "update",
  "reset",
  "stop",
];

/** Zag event types for the toggle machine. `PRESS.SET` carries a boolean `value`. */
export const TOGGLE_EVENTS = {
  toggle: "PRESS.TOGGLE",
  set: "PRESS.SET",
} as const;
export type ToggleEventType =
  (typeof TOGGLE_EVENTS)[keyof typeof TOGGLE_EVENTS];

export type TogglePressedChange = (pressed: boolean) => void;

/**
 * Framework-agnostic toggle options shared by the React and vanilla
 * adapters and by the declarative HTML forms. `pressed` controls the
 * toggle; omit it for uncontrolled state seeded by `defaultPressed`.
 * External `pressed` updates never fire the change callbacks.
 */
export interface ToggleOptions {
  id?: string;
  pressed?: boolean;
  defaultPressed?: boolean;
  disabled?: boolean;
  onPressedChange?: TogglePressedChange;
  /** Alias invoked with the same payload as {@link ToggleOptions.onPressedChange}. */
  onChange?: TogglePressedChange;
}

/**
 * Map shared options to Zag machine props, composing the change callbacks
 * so adapters only ever hand Zag a single `onPressedChange`. A supplied
 * machine `id` is carried through so both adapters scope ids identically.
 */
export function toToggleProps(
  options: ToggleOptions,
  id?: string,
): ToggleMachineProps & { id?: string } {
  const onPressedChange: TogglePressedChange | undefined =
    options.onPressedChange || options.onChange
      ? (pressed) => {
          options.onPressedChange?.(pressed);
          options.onChange?.(pressed);
        }
      : undefined;
  return {
    ...((id ?? options.id) ? { id: id ?? options.id } : {}),
    ...(options.pressed !== undefined ? { pressed: options.pressed } : {}),
    ...(options.defaultPressed !== undefined
      ? { defaultPressed: options.defaultPressed }
      : {}),
    ...(options.disabled !== undefined ? { disabled: options.disabled } : {}),
    ...(onPressedChange ? { onPressedChange } : {}),
  };
}

/** Toggle the pressed state through the machine (pointer/keyboard equivalent). */
export function pressToggle(service: ToggleService): void {
  service.send({ type: TOGGLE_EVENTS.toggle });
}

/** Set the pressed state programmatically; fires change callbacks on a change. */
export function setTogglePressed(
  service: ToggleService,
  pressed: boolean,
): void {
  service.send({ type: TOGGLE_EVENTS.set, value: pressed });
}

/** Current pressed value of a service, controlled or uncontrolled. */
export function togglePressed(service: ToggleService): boolean {
  return service.context.get("pressed");
}

export const toggleSpecs = [
  spec({
    name: "Toggle",
    description:
      "A native button that toggles a pressed state, exposed through aria-pressed and data-state. Built on the Zag toggle machine; the reference fixture for the shared machine lifecycle (start, update, reset, stop) reused by future machines.",
    parts: ["root", "indicator"],
    props: {
      id: "string; button id, also used as the machine scope id; generated when omitted",
      pressed: "boolean; controlled pressed state",
      defaultPressed:
        "boolean; initial pressed state when uncontrolled (default false)",
      disabled: "boolean; disables the button and blocks toggling",
      onPressedChange:
        "function; called with the new pressed boolean when the user toggles",
      onChange:
        "function; alias for onPressedChange with the same boolean payload",
      indicator:
        "string | Node (ReactNode in React); visible content rendered inside the indicator part before the button label (vanilla and HTML: string)",
      label:
        "string; button text content when no children/content supplied (vanilla and HTML)",
      children: "string; button text content (React)",
    },
    defaults: { defaultPressed: false, disabled: false },
    states: ["on", "off"],
    events: {
      onPressedChange:
        "pressed boolean; fired when a user toggle changes the pressed state",
      change:
        "pressed boolean; vanilla q:change CustomEvent detail matching the callback payload",
    },
    methods: ["toggle", "setPressed", "reset"],
    accessibility:
      "Native button with aria-pressed reflecting state; Enter/Space activate through native click behaviour; disabled uses the native disabled attribute. Accessible name comes from button content or aria-label.",
    form: "none",
    tokens: ["--accent", "--ink", "--line", "--surface", "--radius"],
    example: {
      children: "Toggle",
      indicator: "●",
      defaultPressed: false,
      disabled: false,
    },
    assertions: ["render", "a11y", "visual", "cleanup", "keyboard"],
  }),
];
