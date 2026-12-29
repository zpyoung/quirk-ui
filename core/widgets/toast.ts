import { spec } from "../contract";
import type { Tone } from "./base";

/**
 * Shared toast/toaster behavior for every Quirk UI target.
 *
 * `createToasterStore` is the framework-free per-root engine: stable ids,
 * dedupe by id/`dedupeKey`, bounded concurrent display with a FIFO queue,
 * per-toast durations with pause/resume, and timers driven by an injectable
 * clock (the system clock by default). React and vanilla are thin renderers
 * over one store, so behavior, snapshots and event payloads match exactly.
 * Nothing here touches a browser global at import time; the store never
 * moves focus.
 */

export type ToastTone = Tone;

export const TOAST_TONES: readonly ToastTone[] = [
  "info",
  "success",
  "warning",
  "danger",
  "neutral",
];

export type ToastPlacement =
  | "top-start"
  | "top-end"
  | "top-center"
  | "bottom-start"
  | "bottom-end"
  | "bottom-center";

export const TOAST_PLACEMENTS: readonly ToastPlacement[] = [
  "top-start",
  "top-end",
  "top-center",
  "bottom-start",
  "bottom-end",
  "bottom-center",
];

export type ToastDismissReason =
  "manual" | "timeout" | "action" | "programmatic";

/** A typed action rendered as a real button on a toast (e.g. Undo). */
export interface ToastAction {
  id?: string;
  label: string;
  dismiss?: boolean;
  onClick?: () => void;
}

export interface NormalizedToastAction {
  id: string;
  label: string;
  dismiss: boolean;
}

/** Consumer input for creating/updating one toast. */
export interface ToastInput {
  id?: string;
  title?: string;
  message?: string;
  description?: string;
  tone?: ToastTone | string;
  duration?: number;
  urgent?: boolean;
  dismissible?: boolean;
  action?: ToastAction;
  actions?: readonly ToastAction[];
  dedupeKey?: string;
  onAction?: (action: NormalizedToastAction, toast: ToastItem) => void;
}

/** JSON-safe public snapshot of one toast, shared by every adapter. */
export interface ToastItem {
  id: string;
  title: string;
  message: string;
  tone: ToastTone;
  duration: number;
  urgent: boolean;
  dismissible: boolean;
  actions: readonly NormalizedToastAction[];
  dedupeKey: string | null;
  paused: boolean;
}

export interface ToastCreateDetail {
  toast: ToastItem;
  queued: boolean;
}

export interface ToastUpdateDetail {
  toast: ToastItem;
}

export interface ToastDismissDetail {
  toast: ToastItem;
  reason: ToastDismissReason;
}

export interface ToastClearDetail {
  count: number;
}

export interface ToastActionDetail {
  toast: ToastItem;
  action: NormalizedToastAction;
}

/** Clock seam so expiry and pause/resume can run on a controlled clock. */
export interface ToastClock {
  now(): number;
  setTimeout(handler: () => void, delay: number): unknown;
  clearTimeout(handle: unknown): void;
}

/** Default clock; resolves the page globals at call time, never at import. */
export const systemToastClock: ToastClock = {
  now: () => Date.now(),
  setTimeout: (handler, delay) => setTimeout(handler, delay),
  clearTimeout: (handle) => {
    clearTimeout(handle as never);
  },
};

export interface ToasterStoreOptions {
  /** Max concurrently displayed toasts; extras wait in a FIFO queue. */
  maxVisible?: number;
  /** Default per-toast duration in ms (`0` = persistent). */
  defaultDuration?: number;
  clock?: ToastClock;
  /** Prefix for generated stable ids (default "q-toast"). */
  idPrefix?: string;
}

export type ToastChangeType =
  "create" | "update" | "dismiss" | "clear" | "promote" | "configure";

export interface ToastChange {
  type: ToastChangeType;
  toast?: ToastItem;
  queued?: boolean;
  reason?: ToastDismissReason;
  count?: number;
}

export type ToastListener = (
  toasts: readonly ToastItem[],
  change: ToastChange,
) => void;

export interface ToasterStore {
  create(input: ToastInput): string;
  update(id: string, patch: ToastInput): boolean;
  dismiss(id: string, reason?: ToastDismissReason): boolean;
  clear(): void;
  pause(id: string): boolean;
  resume(id: string): boolean;
  configure(options: ToasterStoreOptions): void;
  getToasts(): readonly ToastItem[];
  getQueued(): readonly ToastItem[];
  getToast(id: string): ToastItem | undefined;
  activateAction(id: string, actionId: string): ToastActionDetail | undefined;
  subscribe(listener: ToastListener): () => void;
  destroy(): void;
}

export const DEFAULT_TOAST_DURATION = 5000;
export const DEFAULT_TOAST_MAX_VISIBLE = 3;
export const DEFAULT_TOAST_PLACEMENT: ToastPlacement = "bottom-end";

export function resolveToastTone(value: unknown): ToastTone {
  return typeof value === "string" &&
    (TOAST_TONES as readonly string[]).includes(value)
    ? (value as ToastTone)
    : "info";
}

export function resolveToastPlacement(value: unknown): ToastPlacement {
  return typeof value === "string" &&
    (TOAST_PLACEMENTS as readonly string[]).includes(value)
    ? (value as ToastPlacement)
    : DEFAULT_TOAST_PLACEMENT;
}

export function resolveToastDuration(value: unknown, fallback: number): number {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value > 0 ? value : 0;
  }
  const safe = Number.isFinite(fallback) ? fallback : DEFAULT_TOAST_DURATION;
  return safe > 0 ? safe : 0;
}

export function resolveMaxVisible(value: unknown): number {
  if (value === Infinity) return Infinity;
  if (typeof value !== "number" || !Number.isFinite(value) || 1 > value) {
    return DEFAULT_TOAST_MAX_VISIBLE;
  }
  return Math.max(1, Math.floor(value));
}

export function toastRole(urgent: boolean): "status" | "alert" {
  return urgent ? "alert" : "status";
}

export function toastDismissLabel(toast: { title: string }): string {
  return toast.title ? "Dismiss " + toast.title : "Dismiss notification";
}

export function normalizeToastActions(
  input: ToastInput,
): NormalizedToastAction[] {
  const out: NormalizedToastAction[] = [];
  const seen: string[] = [];
  const add = (action: ToastAction | undefined) => {
    if (!action || typeof action.label !== "string") return;
    const label = action.label.trim();
    if (!label) return;
    const id =
      typeof action.id === "string" && action.id.trim()
        ? action.id.trim()
        : "action";
    if (seen.includes(id)) return;
    seen.push(id);
    out.push({ id, label, dismiss: action.dismiss === true });
  };
  const list = Array.isArray(input.actions) ? input.actions : [];
  for (const item of list) add(item);
  add(input.action);
  return out;
}

export interface NormalizeToastOptions {
  id?: string;
  defaultDuration?: number;
}

export function normalizeToast(
  input: ToastInput,
  options?: NormalizeToastOptions,
): ToastItem {
  const message =
    typeof input.message === "string"
      ? input.message
      : typeof input.description === "string"
        ? input.description
        : "";
  return {
    id: options && typeof options.id === "string" ? options.id : "",
    title: typeof input.title === "string" ? input.title : "",
    message,
    tone: resolveToastTone(input.tone),
    duration: resolveToastDuration(
      input.duration,
      options && typeof options.defaultDuration === "number"
        ? options.defaultDuration
        : DEFAULT_TOAST_DURATION,
    ),
    urgent: input.urgent === true,
    dismissible: input.dismissible !== false,
    actions: normalizeToastActions(input),
    dedupeKey:
      typeof input.dedupeKey === "string" && input.dedupeKey
        ? input.dedupeKey
        : null,
    paused: false,
  };
}

/** Options shape shared by both adapters for the declarative seed toast(s). */
export interface ToastSeedOptions {
  title?: string;
  message?: string;
  description?: string;
  label?: string;
  children?: unknown;
  tone?: ToastTone | string;
  duration?: number;
  urgent?: boolean;
  dismissible?: boolean;
  action?: ToastAction;
  actions?: readonly ToastAction[];
  actionLabel?: string;
  toasts?: readonly ToastInput[];
}

export function seedToastInputs(options: ToastSeedOptions): ToastInput[] {
  if (Array.isArray(options.toasts) && options.toasts.length > 0) {
    return options.toasts.filter((item) => item && typeof item === "object");
  }
  const childText =
    typeof options.children === "string" || typeof options.children === "number"
      ? String(options.children)
      : "";
  const title = typeof options.title === "string" ? options.title : "";
  const message =
    typeof options.message === "string"
      ? options.message
      : typeof options.description === "string"
        ? options.description
        : childText;
  if (!title && !message) return [];
  const seed: ToastInput = {
    title,
    message,
    tone: resolveToastTone(options.tone),
    duration: options.duration,
    urgent: options.urgent === true,
    dismissible: options.dismissible !== false,
  };
  if (
    options.action ||
    (Array.isArray(options.actions) && options.actions.length > 0)
  ) {
    seed.action = options.action;
    seed.actions = options.actions;
  } else if (
    typeof options.actionLabel === "string" &&
    options.actionLabel.trim()
  ) {
    seed.action = { label: options.actionLabel, dismiss: false };
  }
  return [seed];
}

interface ToastRecord {
  item: ToastItem;
  timer: unknown;
  hasTimer: boolean;
  deadline: number;
  remaining: number;
  queued: boolean;
  clicks: { id: string; fn: () => void }[];
  onAction: ToastInput["onAction"];
}

function snapshotOf(rec: ToastRecord): ToastItem {
  return {
    id: rec.item.id,
    title: rec.item.title,
    message: rec.item.message,
    tone: rec.item.tone,
    duration: rec.item.duration,
    urgent: rec.item.urgent,
    dismissible: rec.item.dismissible,
    actions: rec.item.actions.map((a) => ({
      id: a.id,
      label: a.label,
      dismiss: a.dismiss,
    })),
    dedupeKey: rec.item.dedupeKey,
    paused: rec.item.paused,
  };
}

function collectClicks(input: ToastInput): { id: string; fn: () => void }[] {
  const out: { id: string; fn: () => void }[] = [];
  const normalized = normalizeToastActions(input);
  const sources: ToastAction[] = [];
  if (Array.isArray(input.actions)) sources.push(...input.actions);
  if (input.action) sources.push(input.action);
  for (const action of normalized) {
    const src = sources.find((s) => {
      const sid =
        s && typeof s.id === "string" && s.id.trim() ? s.id.trim() : "action";
      return (
        sid === action.id &&
        typeof s.label === "string" &&
        s.label.trim() === action.label
      );
    });
    if (src && typeof src.onClick === "function") {
      out.push({ id: action.id, fn: src.onClick });
    }
  }
  return out;
}

/**
 * Create one isolated toaster store. Timers start when a toast becomes
 * visible, pause without losing remaining time, and are all cleared by
 * `destroy()`. Subscribers receive the visible snapshot plus the change.
 */
export function createToasterStore(
  options?: ToasterStoreOptions,
): ToasterStore {
  const clock: ToastClock =
    options && options.clock ? options.clock : systemToastClock;
  const prefix =
    options && typeof options.idPrefix === "string" && options.idPrefix
      ? options.idPrefix
      : "q-toast";
  let maxVisible = resolveMaxVisible(options ? options.maxVisible : undefined);
  let defaultDuration =
    options && typeof options.defaultDuration === "number"
      ? resolveToastDuration(options.defaultDuration, DEFAULT_TOAST_DURATION)
      : DEFAULT_TOAST_DURATION;
  let destroyed = false;
  let seq = 0;
  const records: ToastRecord[] = [];
  const listeners: ToastListener[] = [];
  let visibleCache: readonly ToastItem[] = [];

  const refresh = () => {
    visibleCache = records.filter((r) => !r.queued).map(snapshotOf);
  };
  const notify = (change: ToastChange) => {
    refresh();
    const visible = visibleCache;
    for (const listener of listeners.slice()) listener(visible, change);
  };
  const byId = (id: string) => records.find((r) => r.item.id === id);
  const visibleCount = () => records.filter((r) => !r.queued).length;

  const clearTimer = (rec: ToastRecord) => {
    if (rec.hasTimer) {
      clock.clearTimeout(rec.timer);
      rec.hasTimer = false;
      rec.timer = undefined;
    }
  };
  const startTimer = (rec: ToastRecord, delay: number) => {
    clearTimer(rec);
    if (0 >= delay) return;
    rec.deadline = clock.now() + delay;
    rec.remaining = delay;
    rec.timer = clock.setTimeout(() => {
      rec.hasTimer = false;
      removeRecord(rec, "timeout");
    }, delay);
    rec.hasTimer = true;
  };

  function promoteNext(): boolean {
    let promoted = false;
    while (maxVisible > visibleCount()) {
      const next = records.find((r) => r.queued);
      if (!next) break;
      next.queued = false;
      next.item.paused = false;
      startTimer(next, next.item.duration);
      promoted = true;
    }
    return promoted;
  }

  function removeRecord(rec: ToastRecord, reason: ToastDismissReason) {
    const index = records.indexOf(rec);
    if (0 > index) return;
    clearTimer(rec);
    const snap = snapshotOf(rec);
    const wasQueued = rec.queued;
    records.splice(index, 1);
    if (!wasQueued) promoteNext();
    notify({ type: "dismiss", toast: snap, reason });
  }

  function mergeInput(rec: ToastRecord, patch: ToastInput) {
    const hadDuration = patch.duration !== undefined;
    if (patch.title !== undefined) rec.item.title = String(patch.title);
    const nextMessage =
      patch.message !== undefined ? patch.message : patch.description;
    if (nextMessage !== undefined) rec.item.message = String(nextMessage);
    if (patch.tone !== undefined) rec.item.tone = resolveToastTone(patch.tone);
    if (patch.urgent !== undefined) rec.item.urgent = patch.urgent === true;
    if (patch.dismissible !== undefined) {
      rec.item.dismissible = patch.dismissible !== false;
    }
    if (patch.dedupeKey !== undefined) {
      rec.item.dedupeKey = patch.dedupeKey ? String(patch.dedupeKey) : null;
    }
    if (patch.action !== undefined || patch.actions !== undefined) {
      rec.item.actions = normalizeToastActions(patch);
      rec.clicks = collectClicks(patch);
    }
    if (patch.onAction !== undefined) rec.onAction = patch.onAction;
    if (hadDuration) {
      rec.item.duration = resolveToastDuration(patch.duration, defaultDuration);
    }
    // Any in-place update restarts expiry from the full (possibly patched)
    // duration, matching the dedupe-on-create path; queued toasts start
    // their timer when promoted.
    if (!rec.queued) {
      if (rec.item.paused) {
        rec.remaining = rec.item.duration;
      } else {
        startTimer(rec, rec.item.duration);
      }
    }
  }

  const store: ToasterStore = {
    create(input) {
      if (destroyed || !input || typeof input !== "object") return "";
      const wantedId =
        typeof input.id === "string" && input.id.trim() ? input.id.trim() : "";
      const wantedKey =
        typeof input.dedupeKey === "string" && input.dedupeKey
          ? input.dedupeKey
          : null;
      const existing =
        records.find((r) => wantedId && r.item.id === wantedId) ||
        records.find((r) => wantedKey && r.item.dedupeKey === wantedKey);
      if (existing) {
        mergeInput(existing, input);
        notify({
          type: "update",
          toast: snapshotOf(existing),
          queued: existing.queued,
        });
        return existing.item.id;
      }
      let id = wantedId;
      while (!id || byId(id)) {
        seq += 1;
        id = prefix + "-" + String(seq);
      }
      const item = normalizeToast(input, { id, defaultDuration });
      const queued = visibleCount() >= maxVisible;
      const rec: ToastRecord = {
        item,
        timer: undefined,
        hasTimer: false,
        deadline: 0,
        remaining: item.duration,
        queued,
        clicks: collectClicks(input),
        onAction: input.onAction,
      };
      records.push(rec);
      if (!queued) startTimer(rec, item.duration);
      notify({ type: "create", toast: snapshotOf(rec), queued });
      return id;
    },
    update(id, patch) {
      if (destroyed) return false;
      const rec = byId(id);
      if (!rec || !patch || typeof patch !== "object") return false;
      mergeInput(rec, patch);
      notify({
        type: "update",
        toast: snapshotOf(rec),
        queued: rec.queued,
      });
      return true;
    },
    dismiss(id, reason) {
      if (destroyed) return false;
      const rec = byId(id);
      if (!rec) return false;
      removeRecord(rec, reason || "programmatic");
      return true;
    },
    clear() {
      if (destroyed) return;
      const count = records.length;
      for (const rec of records) clearTimer(rec);
      records.length = 0;
      notify({ type: "clear", count });
    },
    pause(id) {
      if (destroyed) return false;
      const rec = byId(id);
      if (!rec || rec.queued || rec.item.paused || !rec.hasTimer) {
        return false;
      }
      rec.remaining = Math.max(0, rec.deadline - clock.now());
      clearTimer(rec);
      rec.item.paused = true;
      refresh();
      return true;
    },
    resume(id) {
      if (destroyed) return false;
      const rec = byId(id);
      if (!rec || rec.queued || !rec.item.paused) return false;
      rec.item.paused = false;
      startTimer(rec, rec.remaining);
      refresh();
      return true;
    },
    configure(next) {
      if (destroyed || !next || typeof next !== "object") return;
      let changed = false;
      if (next.maxVisible !== undefined) {
        const resolved = resolveMaxVisible(next.maxVisible);
        if (resolved !== maxVisible) {
          maxVisible = resolved;
          changed = true;
        }
      }
      if (next.defaultDuration !== undefined) {
        const resolved = resolveToastDuration(
          next.defaultDuration,
          defaultDuration,
        );
        if (resolved !== defaultDuration) {
          defaultDuration = resolved;
          changed = true;
        }
      }
      if (!changed) return;
      while (visibleCount() > maxVisible) {
        const visible = records.filter((r) => !r.queued);
        const last = visible[visible.length - 1];
        if (!last) break;
        clearTimer(last);
        last.item.paused = false;
        last.queued = true;
      }
      promoteNext();
      notify({ type: "configure" });
    },
    getToasts() {
      return visibleCache;
    },
    getQueued() {
      return records.filter((r) => r.queued).map(snapshotOf);
    },
    getToast(id) {
      const rec = byId(id);
      return rec ? snapshotOf(rec) : undefined;
    },
    activateAction(id, actionId) {
      if (destroyed) return undefined;
      const rec = byId(id);
      if (!rec) return undefined;
      const action = rec.item.actions.find((a) => a.id === actionId);
      if (!action) return undefined;
      const toast = snapshotOf(rec);
      const detail: ToastActionDetail = {
        toast,
        action: { id: action.id, label: action.label, dismiss: action.dismiss },
      };
      const click = rec.clicks.find((c) => c.id === action.id);
      if (click) click.fn();
      if (rec.onAction) rec.onAction(detail.action, toast);
      return detail;
    },
    subscribe(listener) {
      if (destroyed || typeof listener !== "function") return () => {};
      listeners.push(listener);
      return () => {
        const index = listeners.indexOf(listener);
        if (index >= 0) listeners.splice(index, 1);
      };
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      for (const rec of records) clearTimer(rec);
      records.length = 0;
      listeners.length = 0;
      visibleCache = [];
    },
  };
  refresh();
  return store;
}

export const toastSpecs = [
  spec({
    name: "Toaster",
    description:
      "Per-root notification region (`div.q-toaster`) driven by one shared store with stable ids, dedupe by id or dedupeKey, bounded concurrent display (maxVisible) with a FIFO queue, per-toast duration (0 = persistent), and pause-on-hover/focus expiry. Toasts are seeded declaratively from title/message/tone/actionLabel (or a `toasts` list) and managed imperatively through create/update/dismiss/clear/pause/resume, which emit matching events in every target. Placement aligns toasts within the mountable region. The registry example is persistent (duration 0) so it stays on screen.",
    parts: ["root", "toast", "body", "title", "message", "action", "dismiss"],
    props: {
      label:
        "string; aria-label for the notification region (default 'Notifications'); `aria-label` wins when both are supplied",
      "aria-label": "string; accessible-name override for the region",
      title:
        "string; seeded toast heading (also the `title` prop, never the HTML title attribute)",
      message:
        "string; seeded toast body text; `description` and string `children` are fallbacks",
      description: "string; alias for message",
      children:
        "string (ReactNode in React); string children seed the message when message is omitted",
      tone: "'info' | 'success' | 'warning' | 'danger' | 'neutral' (default 'info'); maps to the q-tone class for the seeded toast",
      placement:
        "'top-start' | 'top-end' | 'top-center' | 'bottom-start' | 'bottom-end' | 'bottom-center' (default 'bottom-end'); alignment of toasts inside the region",
      duration:
        "number; milliseconds before a toast expires (default 5000, 0 = persistent); also the default for imperatively created toasts",
      maxVisible:
        "number; max concurrently displayed toasts (default 3); extras queue FIFO and promote on dismissal",
      urgent:
        "boolean; seeded toast announces assertively via role=alert (default false, polite role=status)",
      dismissible:
        "boolean; render the named dismissal button on the seeded toast (default true)",
      action:
        "object {id?,label,dismiss?,onClick?}; typed action button for the seeded toast (React/vanilla callbacks never come from JSON)",
      actions:
        "array of action objects like `action`; rendered in order before the single `action`",
      actionLabel:
        "string; shorthand for one non-dismissing action {label} on the seeded toast",
      toasts:
        "array of toast inputs {id?,title?,message?,tone?,duration?,urgent?,dismissible?,action?,actions?,dedupeKey?}; initial toasts seeded in order, wins over the single-toast seed props",
      clock:
        "object {now,setTimeout,clearTimeout}; controlled clock for expiry (React/vanilla only, never JSON)",
      className: "string; extra classes appended to q-toaster",
      id: "string; id applied to the region",
      onCreate:
        "function (React/vanilla options only); called with {toast, queued} after a toast is created",
      onUpdate:
        "function; called with {toast} after an imperative update (never for external prop updates)",
      onDismiss:
        "function; called with {toast, reason} where reason is manual | timeout | action | programmatic",
      onClear:
        "function; called with {count} after clear() removes every live toast",
      onAction:
        "function; called with {toast, action} when an action button is activated",
    },
    defaults: {
      label: "Notifications",
      placement: "bottom-end",
      tone: "info",
      duration: 5000,
      maxVisible: 3,
      urgent: false,
      dismissible: true,
    },
    slots: [],
    states: ["ready", "empty", "open", "paused"],
    events: {
      create:
        "{toast, queued} - a toast was created; queued=true when it waits behind maxVisible",
      update:
        "{toast} - a live toast was updated imperatively (create with a known id or dedupeKey, or update())",
      dismiss:
        "{toast, reason} - a toast left the stack; reason is manual, timeout, action or programmatic",
      clear: "{count} - clear() removed count live toasts (visible and queued)",
      action:
        "{toast, action} - an action button was activated; dismissing actions follow with a dismiss event",
    },
    methods: [
      "create",
      "update",
      "dismiss",
      "clear",
      "pause",
      "resume",
      "getToasts",
      "getQueued",
      "getToast",
      "focus",
      "destroy",
    ],
    accessibility:
      "Region (role=region) named by label/aria-label. Each toast is a live region: role=status with polite announcement by default, role=alert with assertive announcement when urgent; arrival never moves focus. Every toast has a named Dismiss button (aria-label from its title) and typed action buttons are real buttons, reachable in DOM order. Expiry pauses while a toast is hovered or contains focus and resumes with the remaining time; dismissing the focused toast returns focus to the region. Not a modal: no focus trap.",
    form: "none (not a form control; action and dismiss buttons are type=button and never submit)",
    tokens: [
      "--surface",
      "--ink",
      "--muted",
      "--line",
      "--accent",
      "--positive",
      "--danger",
      "--tone",
      "--radius",
      "--gap",
      "--shadow",
      "--font",
      "--leading",
      "--focus-ring",
    ],
    preferences: ["alert", "tone"],
    example: {
      label: "Notifications",
      title: "Saved",
      message: "Your changes are live.",
      tone: "success",
      placement: "bottom-end",
      duration: 0,
      maxVisible: 3,
      urgent: false,
      dismissible: true,
      actionLabel: "Undo",
    },
  }),
];
