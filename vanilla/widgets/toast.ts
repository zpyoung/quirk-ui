import {
  createToasterStore,
  resolveToastPlacement,
  seedToastInputs,
  toastDismissLabel,
  toastRole,
} from "@zpyoung/quirk-core";
import type {
  NormalizedToastAction,
  ToastAction,
  ToastActionDetail,
  ToastChange,
  ToastClearDetail,
  ToastClock,
  ToastCreateDetail,
  ToastDismissDetail,
  ToastDismissReason,
  ToastInput,
  ToastItem,
  ToastPlacement,
  ToastTone,
  ToasterStore,
  ToastUpdateDetail,
} from "@zpyoung/quirk-core";
import { mount, uniqueId } from "../runtime";

/**
 * Vanilla Toaster: enhances (or creates) a root region element and drives
 * it with the shared core store, rendering exactly the markup the React
 * Toaster renders. The returned handle is the standard mount Handle plus
 * the per-root imperative API. Its `update` is overloaded: `update(patch)`
 * applies new options (silent for the seeded toast, like every external
 * update), while `update(id, patch)` patches one live toast and emits the
 * `update` event. Toasts are built with textContent only, never HTML
 * strings, and every timer is cleared on destroy.
 */

export interface ToasterOptions {
  [key: string]: unknown;
  label?: string;
  "aria-label"?: string;
  title?: string;
  message?: string;
  description?: string;
  children?: string | Node;
  tone?: ToastTone;
  placement?: ToastPlacement;
  duration?: number;
  maxVisible?: number;
  urgent?: boolean;
  dismissible?: boolean;
  action?: ToastAction;
  actions?: readonly ToastAction[];
  actionLabel?: string;
  toasts?: readonly ToastInput[];
  clock?: ToastClock;
  className?: string;
  class?: string;
  id?: string;
  onCreate?: (detail: ToastCreateDetail) => void;
  onUpdate?: (detail: ToastUpdateDetail) => void;
  onDismiss?: (detail: ToastDismissDetail) => void;
  onClear?: (detail: ToastClearDetail) => void;
  onAction?: (detail: ToastActionDetail) => void;
}

export interface ToasterHandle {
  element: HTMLElement;
  update(patch: ToasterOptions): void;
  update(id: string, patch: ToastInput): boolean;
  on(name: string, listener: (detail: unknown) => void): () => void;
  destroy(): void;
  focus(): void;
  create(input: ToastInput): string;
  dismiss(id: string, reason?: ToastDismissReason): boolean;
  clear(): void;
  pause(id: string): boolean;
  resume(id: string): boolean;
  getToasts(): readonly ToastItem[];
  getQueued(): readonly ToastItem[];
  getToast(id: string): ToastItem | undefined;
}

interface ToastEntry {
  id: string;
  root: HTMLElement;
  titleEl: HTMLElement | null;
  messageEl: HTMLElement | null;
  actionsWrap: HTMLElement | null;
  dismissBtn: HTMLElement | null;
  fingerprint: string;
}

function makeEl(
  doc: Document,
  tag: string,
  className: string,
  part?: string,
): HTMLElement {
  const node = doc.createElement(tag);
  if (className) node.className = className;
  if (part) node.setAttribute("data-q-part", part);
  return node;
}

function setText(el: HTMLElement, value: string) {
  if (el.textContent !== value) el.textContent = value;
}

export function createToaster(
  options: ToasterOptions,
  element?: HTMLElement,
): ToasterHandle {
  const rootEl = element ?? document.createElement("div");
  const doc = rootEl.ownerDocument;
  let store: ToasterStore | null = null;
  let live = false;
  let seedId = "";
  let seedKey = "";
  const entries: ToastEntry[] = [];

  const entryFor = (id: string) => entries.find((e) => e.id === id);

  const restoreFocus = (toastId: string) => {
    const active = doc.activeElement;
    if (!active || !rootEl.contains(active)) return;
    const toastEl = rootEl.querySelector('[data-q-toast-id="' + toastId + '"]');
    if (toastEl && toastEl.contains(active)) rootEl.focus();
  };

  const syncToast = (entry: ToastEntry, toast: ToastItem) => {
    const root = entry.root;
    root.setAttribute("data-q-toast-id", toast.id);
    root.setAttribute("data-state", toast.paused ? "paused" : "open");
    root.setAttribute("role", toastRole(toast.urgent));
    root.setAttribute("aria-live", toast.urgent ? "assertive" : "polite");
    root.setAttribute("aria-atomic", "true");
    root.className =
      "q-toast q-" +
      toast.tone +
      (toast.urgent ? " q-toast--urgent" : "") +
      (toast.paused ? " q-toast--paused" : "");
    if (toast.title) {
      if (!entry.titleEl) {
        entry.titleEl = makeEl(doc, "span", "q-toast__title", "title");
        const bodyEl = entry.root.firstElementChild;
        if (bodyEl) bodyEl.insertBefore(entry.titleEl, bodyEl.firstChild);
      }
      setText(entry.titleEl, toast.title);
    } else if (entry.titleEl) {
      entry.titleEl.remove();
      entry.titleEl = null;
    }
    if (toast.message) {
      if (!entry.messageEl) {
        entry.messageEl = makeEl(doc, "span", "q-toast__message", "message");
        const body = entry.root.querySelector('[data-q-part="body"]');
        if (body) body.appendChild(entry.messageEl);
      }
      setText(entry.messageEl, toast.message);
    } else if (entry.messageEl) {
      entry.messageEl.remove();
      entry.messageEl = null;
    }
    const fingerprint = JSON.stringify(toast.actions);
    if (fingerprint !== entry.fingerprint) {
      entry.fingerprint = fingerprint;
      if (entry.actionsWrap) entry.actionsWrap.remove();
      entry.actionsWrap = null;
      if (toast.actions.length > 0) {
        const wrap = makeEl(doc, "span", "q-toast__actions");
        for (const act of toast.actions) {
          const btn = doc.createElement("button");
          btn.type = "button";
          btn.className = "q-toast__action";
          btn.setAttribute("data-q-part", "action");
          btn.setAttribute("data-action-id", act.id);
          btn.textContent = act.label;
          wrap.appendChild(btn);
        }
        entry.actionsWrap = wrap;
        if (entry.dismissBtn) entry.root.insertBefore(wrap, entry.dismissBtn);
        else entry.root.appendChild(wrap);
      }
    }
    if (toast.dismissible) {
      if (!entry.dismissBtn) {
        const btn = doc.createElement("button");
        btn.type = "button";
        btn.className = "q-toast__dismiss";
        btn.setAttribute("data-q-part", "dismiss");
        const glyph = doc.createElement("span");
        glyph.setAttribute("aria-hidden", "true");
        glyph.textContent = "×";
        btn.appendChild(glyph);
        entry.dismissBtn = btn;
        entry.root.appendChild(btn);
      }
      entry.dismissBtn.setAttribute("aria-label", toastDismissLabel(toast));
    } else if (entry.dismissBtn) {
      entry.dismissBtn.remove();
      entry.dismissBtn = null;
    }
  };

  const buildEntry = (toast: ToastItem): ToastEntry => {
    const root = makeEl(doc, "div", "", "toast");
    const body = makeEl(doc, "div", "q-toast__body", "body");
    root.appendChild(body);
    const entry: ToastEntry = {
      id: toast.id,
      root,
      titleEl: null,
      messageEl: null,
      actionsWrap: null,
      dismissBtn: null,
      fingerprint: "",
    };
    if (toast.title) {
      entry.titleEl = makeEl(doc, "span", "q-toast__title", "title");
      entry.titleEl.textContent = toast.title;
      body.appendChild(entry.titleEl);
    }
    if (toast.message) {
      entry.messageEl = makeEl(doc, "span", "q-toast__message", "message");
      entry.messageEl.textContent = toast.message;
      body.appendChild(entry.messageEl);
    }
    syncToast(entry, toast);
    return entry;
  };

  const renderToasts = () => {
    if (!store) return;
    const visible = store.getToasts();
    const wanted = new Set(visible.map((t) => t.id));
    for (let i = entries.length - 1; i >= 0; i -= 1) {
      const entry = entries[i];
      if (!entry || wanted.has(entry.id)) continue;
      const active = doc.activeElement;
      if (active && entry.root.contains(active)) rootEl.focus();
      entry.root.remove();
      entries.splice(i, 1);
    }
    for (const toast of visible) {
      let entry = entryFor(toast.id);
      if (!entry) {
        entry = buildEntry(toast);
        entries.push(entry);
        rootEl.appendChild(entry.root);
      } else {
        syncToast(entry, toast);
      }
    }
    const order = Array.from(rootEl.children).map((child) =>
      child.getAttribute("data-q-toast-id"),
    );
    const desired = visible.map((t) => t.id);
    const inOrder =
      order.length === desired.length &&
      order.every((value, index) => value === desired[index]);
    if (!inOrder) {
      for (const toast of visible) {
        const entry = entryFor(toast.id);
        if (entry) rootEl.appendChild(entry.root);
      }
    }
    rootEl.setAttribute("data-state", visible.length > 0 ? "ready" : "empty");
    rootEl.classList.toggle("q-toaster--empty", visible.length === 0);
  };

  const renderAttrs = (opts: ToasterOptions) => {
    const placement = resolveToastPlacement(opts.placement);
    const extra = [opts.className, opts.class]
      .filter((v) => typeof v === "string" && v)
      .join(" ");
    rootEl.className =
      "q-toaster q-toaster--" + placement + (extra ? " " + extra : "");
    rootEl.classList.toggle(
      "q-toaster--empty",
      !store || store.getToasts().length === 0,
    );
    rootEl.setAttribute("data-q-component", "Toaster");
    rootEl.setAttribute("data-q-part", "root");
    rootEl.setAttribute("role", "region");
    rootEl.setAttribute(
      "aria-label",
      typeof opts["aria-label"] === "string"
        ? opts["aria-label"]
        : typeof opts.label === "string" && opts.label
          ? opts.label
          : "Notifications",
    );
    rootEl.setAttribute("tabindex", "-1");
    if (typeof opts.id === "string" && opts.id) rootEl.id = opts.id;
  };

  const seedFrom = (opts: ToasterOptions) =>
    seedToastInputs({
      title: opts.title,
      message: opts.message,
      description: opts.description,
      children: opts.children,
      tone: opts.tone,
      duration: opts.duration,
      urgent: opts.urgent,
      dismissible: opts.dismissible,
      action: opts.action,
      actions: opts.actions,
      actionLabel: opts.actionLabel,
      toasts: opts.toasts,
    });

  const syncSeed = (opts: ToasterOptions) => {
    if (!store || !seedId || Array.isArray(opts.toasts)) return;
    const current = seedFrom(opts);
    if (current.length !== 1) return;
    const key = JSON.stringify(current[0]);
    if (key === seedKey) return;
    seedKey = key;
    const wasLive = live;
    live = false;
    store.update(seedId, current[0]);
    live = wasLive;
  };

  const handle = mount(rootEl, options, !element, (ctx) => {
    while (rootEl.firstChild) rootEl.removeChild(rootEl.firstChild);
    uniqueId(rootEl, "q-toaster");
    store = createToasterStore({
      maxVisible: ctx.options.maxVisible,
      defaultDuration: ctx.options.duration,
      clock: ctx.options.clock,
      idPrefix: rootEl.id + "-toast",
    });
    const seeds = seedFrom(ctx.options);
    for (const seed of seeds) {
      const newId = store.create(seed);
      if (!seedId) seedId = newId;
    }
    if (seeds.length === 1 && !Array.isArray(ctx.options.toasts)) {
      seedKey = JSON.stringify(seeds[0]);
    }

    const emitChange = (change: ToastChange) => {
      if (!live) return;
      const opts = ctx.options;
      if (change.type === "create" && change.toast) {
        const detail: ToastCreateDetail = {
          toast: change.toast,
          queued: change.queued === true,
        };
        if (opts.onCreate) opts.onCreate(detail);
        ctx.emit("create", detail);
      } else if (change.type === "update" && change.toast) {
        const detail: ToastUpdateDetail = { toast: change.toast };
        if (opts.onUpdate) opts.onUpdate(detail);
        ctx.emit("update", detail);
      } else if (change.type === "dismiss" && change.toast) {
        const detail: ToastDismissDetail = {
          toast: change.toast,
          reason: change.reason || "programmatic",
        };
        if (opts.onDismiss) opts.onDismiss(detail);
        ctx.emit("dismiss", detail);
      } else if (change.type === "clear") {
        const detail: ToastClearDetail = { count: change.count ?? 0 };
        if (opts.onClear) opts.onClear(detail);
        ctx.emit("clear", detail);
      }
    };

    store.subscribe((_visible, change) => {
      if (change.type === "dismiss" && change.toast) {
        restoreFocus(change.toast.id);
      }
      renderToasts();
      emitChange(change);
    });

    const toastIdOf = (target: EventTarget | null): string => {
      const node = target as HTMLElement | null;
      if (!node || typeof node.closest !== "function") return "";
      const toastEl = node.closest("[data-q-toast-id]");
      return toastEl ? toastEl.getAttribute("data-q-toast-id") || "" : "";
    };
    const pauseEl = (target: EventTarget | null) => {
      if (!store) return;
      const id = toastIdOf(target);
      if (!id) return;
      store.pause(id);
      const toastEl = rootEl.querySelector('[data-q-toast-id="' + id + '"]');
      if (toastEl) {
        toastEl.classList.add("q-toast--paused");
        toastEl.setAttribute("data-state", "paused");
      }
    };
    const resumeEl = (
      target: EventTarget | null,
      related: EventTarget | null,
    ) => {
      if (!store) return;
      const id = toastIdOf(target);
      if (!id) return;
      if (related && toastIdOf(related) === id) return;
      store.resume(id);
      const toastEl = rootEl.querySelector('[data-q-toast-id="' + id + '"]');
      if (toastEl) {
        toastEl.classList.remove("q-toast--paused");
        toastEl.setAttribute("data-state", "open");
      }
    };

    ctx.listen(rootEl, "mouseover", (event: MouseEvent) => {
      pauseEl(event.target);
    });
    ctx.listen(rootEl, "mouseout", (event: MouseEvent) => {
      resumeEl(event.target, event.relatedTarget);
    });
    ctx.listen(rootEl, "focusin", (event: FocusEvent) => {
      pauseEl(event.target);
    });
    ctx.listen(rootEl, "focusout", (event: FocusEvent) => {
      resumeEl(event.target, event.relatedTarget);
    });
    ctx.listen(rootEl, "click", (event: MouseEvent) => {
      if (!store) return;
      const target = event.target as HTMLElement | null;
      if (!target || typeof target.closest !== "function") return;
      const actionBtn = target.closest('[data-q-part="action"]');
      if (actionBtn) {
        const id = toastIdOf(actionBtn);
        const actionId = actionBtn.getAttribute("data-action-id") || "";
        const detail = store.activateAction(id, actionId);
        if (detail) {
          if (ctx.options.onAction) ctx.options.onAction(detail);
          ctx.emit("action", detail);
          if (detail.action.dismiss) store.dismiss(id, "action");
        }
        return;
      }
      const dismissBtn = target.closest('[data-q-part="dismiss"]');
      if (dismissBtn) {
        store.dismiss(toastIdOf(dismissBtn), "manual");
      }
    });

    ctx.onUpdate(() => {
      if (!store) return;
      store.configure({
        maxVisible: ctx.options.maxVisible,
        defaultDuration: ctx.options.duration,
      });
      syncSeed(ctx.options);
      renderAttrs(ctx.options);
      renderToasts();
    });
    ctx.onDestroy(() => {
      live = false;
      if (store) store.destroy();
      entries.length = 0;
    });

    renderAttrs(ctx.options);
    renderToasts();
    live = true;
  });

  // Capture the mount handle's update before Object.assign replaces it
  // below; calling handle.update(patch) here would recurse into the
  // enriched overload indefinitely.
  const baseUpdate = handle.update;
  const optionsUpdate = (patch: ToasterOptions) => {
    baseUpdate(patch);
  };

  const enriched = Object.assign(handle, {
    update: (first: string | ToasterOptions, second?: ToastInput) => {
      if (typeof first === "string") {
        return store ? store.update(first, second || {}) : false;
      }
      optionsUpdate(first);
      return undefined;
    },
    create: (input: ToastInput) => (store ? store.create(input) : ""),
    dismiss: (id: string, reason?: ToastDismissReason) =>
      store ? store.dismiss(id, reason) : false,
    clear: () => {
      if (store) store.clear();
    },
    pause: (id: string) => (store ? store.pause(id) : false),
    resume: (id: string) => (store ? store.resume(id) : false),
    getToasts: () => (store ? store.getToasts() : []),
    getQueued: () => (store ? store.getQueued() : []),
    getToast: (id: string) => (store ? store.getToast(id) : undefined),
  });
  return enriched as unknown as ToasterHandle;
}
