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
 * Canonical normalized name for Toggle's single change event. The spec
 * declares both surfaces of that one event — the `onPressedChange`
 * callback prop and the vanilla `q:change` DOM event (callback alias
 * `onChange`) — so reporters must collapse every alias to this one name
 * and count one user action once, not once per surface.
 */
export const TOGGLE_EVENT_NAME = "change" as const;

/** Raw event names (bare, `on`-prefixed, or `q:`-prefixed) for the Toggle change event, mapped to {@link TOGGLE_EVENT_NAME}. */
export const TOGGLE_EVENT_ALIASES: { [name: string]: string } = {
  change: TOGGLE_EVENT_NAME,
  pressedChange: TOGGLE_EVENT_NAME,
  onPressedChange: TOGGLE_EVENT_NAME,
};

/**
 * Collapse any Toggle change alias (`onPressedChange`, `pressedChange`,
 * `change`, each optionally `q:`-prefixed) to the single canonical
 * {@link TOGGLE_EVENT_NAME}; other names pass through stripped of any
 * `q:` / `on` prefix, matching the fixture's generic normalization.
 */
export function normalizeToggleEventName(raw: string): string {
  const bare = raw.replace(/^q:/, "");
  const stripped = /^on[A-Z]/.test(bare)
    ? bare.charAt(2).toLowerCase() + bare.slice(3)
    : bare;
  return TOGGLE_EVENT_ALIASES[stripped] ?? stripped;
}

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
  /**
   * Alias for {@link ToggleOptions.onPressedChange}: the same single
   * change event (canonical normalized name `change`), invoked with the
   * same payload.
   */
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
        "pressed boolean; alias of the single Toggle change event whose canonical normalized name is `change`; fired when a user toggle changes the pressed state",
      change:
        "pressed boolean; canonical normalized name of the Toggle change event; vanilla q:change CustomEvent detail matching the onPressedChange callback payload; onPressedChange and change are the same event and report once per user action",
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
