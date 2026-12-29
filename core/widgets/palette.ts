import * as dialog from "@zag-js/dialog";
import { spec } from "../contract";

/**
 * CommandPalette shares the Dialog machine for modal behaviour (focus
 * trap, escape/outside dismissal, focus restoration, stacking) and the
 * Combobox filtering/highlighting/collection logic (query filter over
 * labels, ids, groups, aliases and shortcuts; next-enabled highlighting;
 * grouped listbox options) implemented below. Adapters only render.
 */
export const commandPaletteDialogMachine: typeof dialog.machine =
  dialog.machine;
export const commandPaletteDialogConnect: typeof dialog.connect =
  dialog.connect;
export type CommandPaletteDialogProps = dialog.Props;
export type CommandPaletteDialogService = dialog.Service;
export type CommandPaletteDialogApi = dialog.Api;

export interface PaletteCommand {
  id: string;
  label: string;
  group?: string;
  aliases?: readonly string[];
  keywords?: readonly string[];
  shortcut?: string;
  disabled?: boolean;
}

/** Loose command input: `value`/`name` alias `id`/`label` (Choice-shaped). */
export interface PaletteCommandInput {
  id?: string;
  value?: string;
  label?: string;
  name?: string;
  group?: string;
  aliases?: readonly string[] | string;
  keywords?: readonly string[] | string;
  shortcut?: string;
  disabled?: boolean;
}

export interface NormalizedPaletteCommand {
  id: string;
  label: string;
  group: string | null;
  aliases: readonly string[];
  keywords: readonly string[];
  shortcut: string | null;
  disabled: boolean;
}

export interface PaletteCommandGroup {
  label: string | null;
  commands: NormalizedPaletteCommand[];
}

export type PaletteInvokeHandler = (
  id: string,
  command: NormalizedPaletteCommand,
) => void;

/** Shared, framework-agnostic CommandPalette options. */
export interface CommandPaletteOptions {
  id?: string;
  label?: string;
  description?: string;
  trigger?: string;
  commands?: readonly PaletteCommandInput[];
  items?: readonly PaletteCommandInput[];
  options?: readonly PaletteCommandInput[];
  shortcut?: string;
  open?: boolean;
  defaultOpen?: boolean;
  disabled?: boolean;
  placeholder?: string;
  emptyText?: string;
  onOpenChange?: (open: boolean) => void;
  onInvoke?: PaletteInvokeHandler;
  onSelect?: PaletteInvokeHandler;
}

export interface PaletteElementIds {
  trigger: string;
  backdrop: string;
  positioner: string;
  content: string;
  title: string;
  description: string;
  closeTrigger: string;
}

/** Map shared options to Zag dialog machine props for both adapters. */
export function toCommandPaletteDialogProps(
  options: {
    id: string;
    label?: string;
    open?: boolean;
    defaultOpen?: boolean;
    onOpenChange?: (open: boolean) => void;
  },
  ids: PaletteElementIds,
  initialFocusEl?: () => HTMLElement | null,
): CommandPaletteDialogProps & { id: string } {
  return {
    id: options.id,
    ...(options.open !== undefined ? { open: options.open } : {}),
    ...(options.defaultOpen !== undefined
      ? { defaultOpen: options.defaultOpen }
      : {}),
    modal: true,
    trapFocus: true,
    preventScroll: true,
    restoreFocus: true,
    closeOnEscape: true,
    closeOnInteractOutside: true,
    "aria-label": options.label?.trim() ? options.label : "Command palette",
    ids: { ...ids },
    ...(initialFocusEl ? { initialFocusEl } : {}),
    ...(options.onOpenChange
      ? {
          onOpenChange: ({ open }: { open: boolean }) =>
            options.onOpenChange?.(open),
        }
      : {}),
  };
}

function stringList(value: readonly string[] | string | undefined): string[] {
  if (value == null) return [];
  const list = Array.isArray(value) ? value : [value];
  return list.map((v) => String(v)).filter((v) => v.trim() !== "");
}

/** Normalize loose command input; duplicate ids keep the first entry. */
export function normalizePaletteCommands(
  input?: readonly PaletteCommandInput[] | null,
): NormalizedPaletteCommand[] {
  const out: NormalizedPaletteCommand[] = [];
  const seen = new Set<string>();
  for (const raw of input ?? []) {
    if (!raw || typeof raw !== "object") continue;
    const id = String(
      raw.id ?? raw.value ?? raw.label ?? raw.name ?? "",
    ).trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const groupText =
      raw.group == null || String(raw.group).trim() === ""
        ? null
        : String(raw.group);
    const shortcutText =
      raw.shortcut == null || String(raw.shortcut).trim() === ""
        ? null
        : String(raw.shortcut).trim();
    out.push({
      id,
      label: String(raw.label ?? raw.name ?? id),
      group: groupText,
      aliases: stringList(raw.aliases),
      keywords: stringList(raw.keywords),
      shortcut: shortcutText,
      disabled: Boolean(raw.disabled),
    });
  }
  return out;
}

export function resolvePaletteCommands(options: {
  commands?: readonly PaletteCommandInput[];
  items?: readonly PaletteCommandInput[];
  options?: readonly PaletteCommandInput[];
}): NormalizedPaletteCommand[] {
  return normalizePaletteCommands(
    options.commands ?? options.items ?? options.options ?? [],
  );
}

/** Combobox-style filter: every query token must match some field. */
export function filterPaletteCommands(
  commands: readonly NormalizedPaletteCommand[],
  query: string,
): NormalizedPaletteCommand[] {
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return [...commands];
  return commands.filter((command) => {
    const haystack = [
      command.label,
      command.id,
      command.group ?? "",
      command.shortcut ?? "",
      ...command.aliases,
      ...command.keywords,
    ]
      .join(" ")
      .toLowerCase();
    return tokens.every((token) => haystack.includes(token));
  });
}

/** Preserve first-appearance group order over the filtered commands. */
export function groupPaletteCommands(
  commands: readonly NormalizedPaletteCommand[],
): PaletteCommandGroup[] {
  const groups: PaletteCommandGroup[] = [];
  const byLabel = new Map<string, PaletteCommandGroup>();
  for (const command of commands) {
    const key = command.group ?? "";
    let group = byLabel.get(key);
    if (!group) {
      group = { label: command.group, commands: [] };
      byLabel.set(key, group);
      groups.push(group);
    }
    group.commands.push(command);
  }
  return groups;
}

export function firstEnabledPaletteCommand(
  commands: readonly NormalizedPaletteCommand[],
): NormalizedPaletteCommand | null {
  return commands.find((command) => !command.disabled) ?? null;
}

export function lastEnabledPaletteCommand(
  commands: readonly NormalizedPaletteCommand[],
): NormalizedPaletteCommand | null {
  for (let i = commands.length - 1; i >= 0; i--) {
    if (!commands[i].disabled) return commands[i];
  }
  return null;
}

/** Next enabled command id in `direction`, wrapping; skips disabled. */
export function nextPaletteCommandId(
  commands: readonly NormalizedPaletteCommand[],
  currentId: string | null,
  direction: 1 | -1,
): string | null {
  const enabled = commands.filter((command) => !command.disabled);
  if (enabled.length === 0) return null;
  const index = enabled.findIndex((command) => command.id === currentId);
  if (index === -1) {
    return (direction > 0 ? enabled[0] : enabled[enabled.length - 1]).id;
  }
  return enabled[(index + direction + enabled.length) % enabled.length].id;
}

/** Stable DOM id for a command option inside one palette instance. */
export function paletteOptionId(baseId: string, commandId: string): string {
  const clean = commandId
    .replace(/[^A-Za-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return baseId + "-option-" + (clean || "command");
}

export interface ParsedPaletteShortcut {
  key: string;
  ctrl: boolean;
  meta: boolean;
  alt: boolean;
  shift: boolean;
  mod: boolean;
}

export interface PaletteShortcutEventLike {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
  repeat?: boolean;
  isComposing?: boolean;
  target?: unknown;
}

const MODIFIER_ALIASES = {
  ctrl: "ctrl",
  control: "ctrl",
  "⌃": "ctrl",
  meta: "meta",
  cmd: "meta",
  command: "meta",
  "⌘": "meta",
  alt: "alt",
  option: "alt",
  "⌥": "alt",
  shift: "shift",
  "⇧": "shift",
  mod: "mod",
} as const;

const KEY_ALIASES: Record<string, string> = {
  esc: "Escape",
  escape: "Escape",
  enter: "Enter",
  return: "Enter",
  arrowdown: "ArrowDown",
  down: "ArrowDown",
  arrowup: "ArrowUp",
  up: "ArrowUp",
  arrowleft: "ArrowLeft",
  left: "ArrowLeft",
  arrowright: "ArrowRight",
  right: "ArrowRight",
  home: "Home",
  end: "End",
  pageup: "PageUp",
  pagedown: "PageDown",
  delete: "Delete",
  del: "Delete",
  backspace: "Backspace",
  tab: "Tab",
  " ": " ",
  space: " ",
};

function normalizeShortcutKey(key: string): string {
  if (key.length === 1) return key.toLowerCase();
  return KEY_ALIASES[key.toLowerCase()] ?? key;
}

/** Parse "Mod+K", "Control+Shift+P", "Alt+1" or "Escape" style shortcuts. */
export function parsePaletteShortcut(
  shortcut: string,
): ParsedPaletteShortcut | null {
  const parts = shortcut
    .split("+")
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length === 0) return null;
  const parsed: ParsedPaletteShortcut = {
    key: "",
    ctrl: false,
    meta: false,
    alt: false,
    shift: false,
    mod: false,
  };
  for (const part of parts.slice(0, parts.length - 1)) {
    const alias =
      MODIFIER_ALIASES[part.toLowerCase() as keyof typeof MODIFIER_ALIASES];
    if (alias === "ctrl") parsed.ctrl = true;
    else if (alias === "meta") parsed.meta = true;
    else if (alias === "alt") parsed.alt = true;
    else if (alias === "shift") parsed.shift = true;
    else if (alias === "mod") parsed.mod = true;
  }
  parsed.key = normalizeShortcutKey(parts[parts.length - 1]);
  if (!parsed.key) return null;
  return parsed;
}

/** Whether a keyboard event matches a shortcut string or parsed shortcut. */
export function paletteShortcutMatches(
  event: PaletteShortcutEventLike,
  shortcut: string | ParsedPaletteShortcut,
): boolean {
  const parsed =
    typeof shortcut === "string" ? parsePaletteShortcut(shortcut) : shortcut;
  if (!parsed) return false;
  if (normalizeShortcutKey(event.key) !== parsed.key) return false;
  const modOk = parsed.mod
    ? Boolean(event.metaKey || event.ctrlKey)
    : Boolean(event.metaKey) === parsed.meta &&
      Boolean(event.ctrlKey) === parsed.ctrl;
  return (
    modOk &&
    Boolean(event.altKey) === parsed.alt &&
    Boolean(event.shiftKey) === parsed.shift
  );
}

const NON_EDITABLE_INPUT_TYPES: { [key: string]: boolean } = {
  hidden: true,
  button: true,
  submit: true,
  reset: true,
  image: true,
  checkbox: true,
  radio: true,
  file: true,
  color: true,
  range: true,
};

/** True for text-entry targets where a bare shortcut must not hijack keys. */
export function isPaletteEditableTarget(target: unknown): boolean {
  if (!target || typeof target !== "object") return false;
  const el = target as {
    tagName?: string;
    type?: string;
    isContentEditable?: boolean;
    getAttribute?: (name: string) => string | null;
  };
  if (el.isContentEditable) return true;
  const editableAttr = el.getAttribute?.("contenteditable");
  if (editableAttr != null && editableAttr.toLowerCase() !== "false")
    return true;
  if (el.tagName === "TEXTAREA" || el.tagName === "SELECT") return true;
  if (el.tagName === "INPUT") {
    return !NON_EDITABLE_INPUT_TYPES[String(el.type ?? "text").toLowerCase()];
  }
  return false;
}

export interface PaletteShortcutScope {
  addEventListener: (type: string, listener: (event: never) => void) => void;
  removeEventListener: (type: string, listener: (event: never) => void) => void;
}

export interface RegisterPaletteShortcutOptions {
  allowEditable?: boolean;
  allowRepeat?: boolean;
}

/**
 * Register a shortcut on a scope (document or element). Returns an
 * explicit unregister function. IME composition and key repeat are
 * ignored, and editable targets are ignored unless allowEditable.
 */
export function registerPaletteShortcut(
  scope: PaletteShortcutScope,
  shortcut: string,
  handler: (event: PaletteShortcutEventLike) => void,
  options?: RegisterPaletteShortcutOptions,
): () => void {
  const parsed = parsePaletteShortcut(shortcut);
  if (!parsed || !scope) return () => undefined;
  let removed = false;
  const listener = (event: PaletteShortcutEventLike) => {
    if (removed) return;
    if (event.repeat && !options?.allowRepeat) return;
    if (event.isComposing) return;
    if (!paletteShortcutMatches(event, parsed)) return;
    if (!options?.allowEditable && isPaletteEditableTarget(event.target))
      return;
    handler(event);
  };
  scope.addEventListener("keydown", listener as (event: never) => void);
  return () => {
    if (removed) return;
    removed = true;
    scope.removeEventListener("keydown", listener as (event: never) => void);
  };
}

export const paletteSpecs = [
  spec({
    name: "CommandPalette",
    description:
      "A modal command palette composing the Dialog machine with Combobox filtering, highlighting and collection logic. Commands are exposed with ids, labels, aliases, groups, disabled states and shortcuts; selecting one fires the invocation callback and the host executes the action.",
    parts: [
      "root",
      "trigger",
      "backdrop",
      "positioner",
      "dialog",
      "title",
      "description",
      "input",
      "close",
      "listbox",
      "group",
      "group-label",
      "option",
      "shortcut",
      "empty",
      "footer",
    ],
    props: {
      id: "string; base id for trigger, dialog, input and options; generated when omitted",
      label:
        "string; accessible name of the dialog and search input (default 'Command palette')",
      description:
        "string; screen-reader description referenced by the dialog aria-describedby (default 'Find and run a command.')",
      trigger:
        "string; trigger button text, or ReactNode/Node children in React/vanilla (default 'Open command palette')",
      commands:
        "array of {id,label,group?,aliases?,keywords?,shortcut?,disabled?}; value/name alias id/label; items and options are accepted aliases",
      items: "alias for commands",
      options:
        "alias for commands (Choice-shaped {value,label,disabled?} also accepted)",
      shortcut:
        "string; keyboard shortcut that toggles the palette, e.g. 'Mod+K'; ignored while typing in an editable field outside the palette",
      open: "boolean; controlled open state",
      defaultOpen:
        "boolean; initial open state when uncontrolled (default false)",
      disabled:
        "boolean; disables the trigger and blocks opening shortcuts and invocation",
      placeholder: "string; search input placeholder",
      emptyText:
        "string; text shown when no commands match (default 'No commands match your search.')",
      className: "string; extra classes on the root",
      onOpenChange:
        "function; called with the new open boolean on user open/close (never on external updates)",
      onInvoke:
        "function; called once per selection with (commandId, normalized command); the host executes the action",
      onSelect:
        "function; alias for onInvoke with the same (commandId, command) payload",
    },
    defaults: { defaultOpen: false, disabled: false },
    slots: ["trigger"],
    states: ["open", "closed", "disabled", "highlighted"],
    events: {
      openChange:
        "boolean; fired when a user interaction opens or closes the palette",
      invoke:
        "string; id of the invoked command, fired exactly once per selection",
    },
    methods: ["open", "close", "toggle", "registerShortcut"],
    accessibility:
      "role=dialog with aria-modal, an accessible name from label and an aria-describedby description; the search input uses role=combobox with aria-expanded, aria-controls and aria-activedescendant pointing at the highlighted option in a role=listbox. Arrow keys, Home and End move the highlight across enabled options only; Enter invokes the highlighted command and is ignored during IME composition; Escape closes through the dialog layer. Focus is trapped while open and restored on close.",
    form: "none",
    tokens: [
      "--surface",
      "--ink",
      "--muted",
      "--line",
      "--accent",
      "--tint",
      "--subtle",
      "--radius",
      "--button-radius",
      "--button-height",
      "--border",
      "--shadow",
      "--focus-ring",
      "--font",
      "--gap",
    ],
    example: {
      id: "command-palette",
      label: "Search commands",
      trigger: "Open commands",
      shortcut: "Mod+K",
      placeholder: "Search commands",
      commands: [
        {
          id: "new-task",
          label: "New task",
          group: "Actions",
          aliases: ["create", "todo"],
          shortcut: "Alt+1",
        },
        {
          id: "go-library",
          label: "Go to library",
          group: "Navigate",
          aliases: ["books"],
          shortcut: "Alt+2",
        },
        {
          id: "go-inbox",
          label: "Go to inbox",
          group: "Navigate",
          aliases: ["mail"],
          shortcut: "Alt+3",
        },
        {
          id: "toggle-theme",
          label: "Toggle theme",
          group: "View",
          aliases: ["dark", "light"],
        },
        {
          id: "archive-done",
          label: "Archive completed",
          group: "Actions",
          disabled: true,
          shortcut: "Alt+4",
        },
      ],
    },
  }),
];
