import {
  createElement,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { ReactNode } from "react";
import { flushSync } from "react-dom";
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
  ToastUpdateDetail,
  ToasterStore,
  ToasterStoreOptions,
} from "@zpyoung/quirk-core";
import { cx } from "../cx";

export type {
  ToastActionDetail,
  ToastClearDetail,
  ToastCreateDetail,
  ToastDismissDetail,
  ToastUpdateDetail,
} from "@zpyoung/quirk-core";

/**
 * React Toaster.
 *
 * A per-root notification region over the shared core store (see
 * core/widgets/toast.ts). Declarative props seed the first toast(s);
 * external prop updates re-seed that toast silently (no event), while the
 * ref handle (`create`/`update`/`dismiss`/`clear`/`pause`/`resume`)
 * manages toasts imperatively and emits the spec events through the
 * `onCreate`/`onUpdate`/`onDismiss`/`onClear`/`onAction` props. The same
 * imperative API is also mirrored on the root element so non-React
 * hosts and the parity fixture can drive a mounted root.
 * Markup is built with createElement so React and vanilla render exactly
 * the same DOM.
 */

export interface ToasterHandle {
  create(input: ToastInput): string;
  update(id: string, patch: ToastInput): boolean;
  dismiss(id: string, reason?: ToastDismissReason): boolean;
  clear(): void;
  pause(id: string): boolean;
  resume(id: string): boolean;
  getToasts(): readonly ToastItem[];
  getQueued(): readonly ToastItem[];
  getToast(id: string): ToastItem | undefined;
  focus(): void;
}

export type ToasterRef =
  | { current: ToasterHandle | null }
  | ((instance: ToasterHandle | null) => void)
  | null
  | undefined;

export interface ToasterProps {
  ref?: ToasterRef;
  id?: string;
  className?: string;
  label?: string;
  "aria-label"?: string;
  title?: string;
  message?: string;
  description?: string;
  children?: ReactNode;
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
  onCreate?: (detail: ToastCreateDetail) => void;
  onUpdate?: (detail: ToastUpdateDetail) => void;
  onDismiss?: (detail: ToastDismissDetail) => void;
  onClear?: (detail: ToastClearDetail) => void;
  onAction?: (detail: ToastActionDetail) => void;
}

export interface ToastProps {
  toast: ToastItem;
  className?: string;
  onDismiss?: (id: string) => void;
  onAction?: (toast: ToastItem, action: NormalizedToastAction) => void;
  onPause?: (id: string) => void;
  onResume?: (id: string) => void;
}

/** Create an isolated per-root toaster store (headless; see Toaster). */
export function createToaster(options?: ToasterStoreOptions): ToasterStore {
  return createToasterStore(options);
}

function pauseHandlers(
  toast: ToastItem,
  onPause: ToastProps["onPause"],
  onResume: ToastProps["onResume"],
) {
  const pause = (event: { currentTarget: HTMLElement }) => {
    if (onPause) onPause(toast.id);
    event.currentTarget.classList.add("q-toast--paused");
    event.currentTarget.setAttribute("data-state", "paused");
  };
  const resume = (event: { currentTarget: HTMLElement }) => {
    if (onResume) onResume(toast.id);
    event.currentTarget.classList.remove("q-toast--paused");
    event.currentTarget.setAttribute("data-state", "open");
  };
  return { pause, resume };
}

/** Presentational single-toast display; Toaster supplies the callbacks. */
export function Toast(props: ToastProps) {
  const { toast, className, onDismiss, onAction, onPause, onResume } = props;
  const handlers = pauseHandlers(toast, onPause, onResume);
  const bodyChildren: ReactNode[] = [];
  if (toast.title) {
    bodyChildren.push(
      createElement(
        "span",
        {
          key: "title",
          "data-q-part": "title",
          className: "q-toast__title",
        },
        toast.title,
      ),
    );
  }
  if (toast.message) {
    bodyChildren.push(
      createElement(
        "span",
        {
          key: "message",
          "data-q-part": "message",
          className: "q-toast__message",
        },
        toast.message,
      ),
    );
  }
  const parts: ReactNode[] = [
    createElement(
      "div",
      {
        key: "body",
        "data-q-part": "body",
        className: "q-toast__body",
      },
      bodyChildren,
    ),
  ];
  if (toast.actions.length > 0) {
    parts.push(
      createElement(
        "span",
        { key: "actions", className: "q-toast__actions" },
        toast.actions.map((action) =>
          createElement(
            "button",
            {
              key: action.id,
              type: "button",
              "data-q-part": "action",
              "data-action-id": action.id,
              className: "q-toast__action",
              onClick: () => {
                if (onAction) onAction(toast, action);
              },
            },
            action.label,
          ),
        ),
      ),
    );
  }
  if (toast.dismissible) {
    parts.push(
      createElement(
        "button",
        {
          key: "dismiss",
          type: "button",
          "data-q-part": "dismiss",
          "aria-label": toastDismissLabel(toast),
          className: "q-toast__dismiss",
          onClick: () => {
            if (onDismiss) onDismiss(toast.id);
          },
        },
        createElement("span", { "aria-hidden": "true" }, "×"),
      ),
    );
  }
  return createElement(
    "div",
    {
      "data-q-part": "toast",
      "data-q-toast-id": toast.id,
      "data-state": toast.paused ? "paused" : "open",
      role: toastRole(toast.urgent),
      "aria-live": toast.urgent ? "assertive" : "polite",
      "aria-atomic": "true",
      className: cx(
        "q-toast",
        "q-" + toast.tone,
        toast.urgent ? "q-toast--urgent" : undefined,
        toast.paused ? "q-toast--paused" : undefined,
        className,
      ),
      onMouseEnter: handlers.pause,
      onMouseLeave: handlers.resume,
      onFocus: handlers.pause,
      onBlur: handlers.resume,
    },
    parts,
  );
}

export function Toaster(props: ToasterProps) {
  const {
    ref,
    id,
    className,
    label,
    "aria-label": ariaLabel,
    title,
    message,
    description,
    children,
    tone,
    placement,
    duration,
    maxVisible,
    urgent,
    dismissible,
    action,
    actions,
    actionLabel,
    toasts,
    clock,
    onCreate,
    onUpdate,
    onDismiss,
    onClear,
    onAction,
  } = props;
  const generatedId = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const rootId = id ?? "q-toaster-" + generatedId;
  const rootRef = useRef(null) as unknown as {
    current: HTMLDivElement | null;
  };
  const liveRef = useRef(false);
  const seedIdRef = useRef("");
  const seedKeyRef = useRef("");
  const callbacksRef = useRef({
    onCreate,
    onUpdate,
    onDismiss,
    onClear,
    onAction,
  });
  callbacksRef.current = { onCreate, onUpdate, onDismiss, onClear, onAction };

  const [store] = useState(() => {
    const created = createToasterStore({
      maxVisible,
      defaultDuration: duration,
      clock,
      idPrefix: rootId + "-toast",
    });
    const seeds = seedToastInputs({
      title,
      message,
      description,
      children,
      tone,
      duration,
      urgent,
      dismissible,
      action,
      actions,
      actionLabel,
      toasts,
    });
    for (const seed of seeds) {
      const newId = created.create(seed);
      if (!seedIdRef.current) seedIdRef.current = newId;
    }
    if (seeds.length === 1 && !toasts) {
      seedKeyRef.current = JSON.stringify(seeds[0]);
    }
    return created;
  });

  // Imperative mutations flush synchronously so the DOM matches the
  // vanilla handle (which renders in the same call) by the time
  // create/update/dismiss/clear return.
  const [handleObj] = useState(() => ({
    create: (input: ToastInput) => flushSync(() => store.create(input)),
    update: (toastId: string, patch: ToastInput) =>
      flushSync(() => store.update(toastId, patch)),
    dismiss: (toastId: string, reason?: ToastDismissReason) =>
      flushSync(() => store.dismiss(toastId, reason)),
    clear: () =>
      flushSync(() => {
        store.clear();
      }),
    pause: (toastId: string) => store.pause(toastId),
    resume: (toastId: string) => store.resume(toastId),
    getToasts: () => store.getToasts(),
    getQueued: () => store.getQueued(),
    getToast: (toastId: string) => store.getToast(toastId),
    focus: () => {
      if (rootRef.current) rootRef.current.focus();
    },
  }));

  const restoreFocus = (toastId: string) => {
    const rootEl = rootRef.current;
    if (!rootEl) return;
    const active = rootEl.ownerDocument.activeElement;
    if (!active || !rootEl.contains(active)) return;
    const toastEl = rootEl.querySelector('[data-q-toast-id="' + toastId + '"]');
    if (toastEl && toastEl.contains(active)) rootEl.focus();
  };

  const emitChange = (change: ToastChange) => {
    if (!liveRef.current) return;
    const cb = callbacksRef.current;
    if (change.type === "create" && change.toast && cb.onCreate) {
      cb.onCreate({ toast: change.toast, queued: change.queued === true });
    } else if (change.type === "update" && change.toast && cb.onUpdate) {
      cb.onUpdate({ toast: change.toast });
    } else if (change.type === "dismiss" && change.toast) {
      restoreFocus(change.toast.id);
      if (cb.onDismiss) {
        cb.onDismiss({
          toast: change.toast,
          reason: change.reason || "programmatic",
        });
      }
    } else if (change.type === "clear" && cb.onClear) {
      cb.onClear({ count: change.count ?? 0 });
    }
  };

  const [subscribeToStore] = useState(
    () => (onStoreChange: () => void) => store.subscribe(() => onStoreChange()),
  );
  const [getVisible] = useState(() => () => store.getToasts());
  const visible = useSyncExternalStore(subscribeToStore, getVisible);

  useEffect(() => {
    liveRef.current = true;
    const unsubscribe = store.subscribe((_toasts, change) => {
      emitChange(change);
    });
    return () => {
      liveRef.current = false;
      unsubscribe();
      store.destroy();
    };
  }, [store]);

  useEffect(() => {
    store.configure({ maxVisible, defaultDuration: duration });
  });

  useEffect(() => {
    const seedId = seedIdRef.current;
    if (!seedId || toasts) return;
    const current = seedToastInputs({
      title,
      message,
      description,
      children,
      tone,
      duration,
      urgent,
      dismissible,
      action,
      actions,
      actionLabel,
      toasts,
    });
    if (current.length !== 1) return;
    const key = JSON.stringify(current[0]);
    if (key === seedKeyRef.current) return;
    seedKeyRef.current = key;
    const wasLive = liveRef.current;
    liveRef.current = false;
    store.update(seedId, current[0]);
    liveRef.current = wasLive;
  });

  useEffect(() => {
    if (typeof ref === "function") {
      ref(handleObj);
    } else if (ref) {
      ref.current = handleObj;
    }
    const el = rootRef.current as unknown as {
      [key: string]: unknown;
    } | null;
    if (el) {
      el.create = handleObj.create;
      el.update = handleObj.update;
      el.dismiss = handleObj.dismiss;
      el.clear = handleObj.clear;
      el.pause = handleObj.pause;
      el.resume = handleObj.resume;
      el.getToasts = handleObj.getToasts;
      el.getQueued = handleObj.getQueued;
      el.getToast = handleObj.getToast;
    }
    return () => {
      if (typeof ref === "function") {
        ref(null);
      } else if (ref) {
        ref.current = null;
      }
      if (el) {
        delete el.create;
        delete el.update;
        delete el.dismiss;
        delete el.clear;
        delete el.pause;
        delete el.resume;
        delete el.getToasts;
        delete el.getQueued;
        delete el.getToast;
      }
    };
  }, [ref, handleObj]);

  const handleDismiss = (toastId: string) => {
    store.dismiss(toastId, "manual");
  };
  const handleAction = (toast: ToastItem, act: NormalizedToastAction) => {
    const detail = store.activateAction(toast.id, act.id);
    if (!detail) return;
    if (callbacksRef.current.onAction) {
      callbacksRef.current.onAction(detail);
    }
    if (act.dismiss) store.dismiss(toast.id, "action");
  };
  const handlePause = (toastId: string) => {
    store.pause(toastId);
  };
  const handleResume = (toastId: string) => {
    store.resume(toastId);
  };

  return createElement(
    "div",
    {
      ref: (el: HTMLDivElement | null) => {
        rootRef.current = el;
      },
      id: rootId,
      "data-q-component": "Toaster",
      "data-q-part": "root",
      role: "region",
      "aria-label": ariaLabel ?? label ?? "Notifications",
      "data-state": visible.length > 0 ? "ready" : "empty",
      tabIndex: -1,
      className: cx(
        "q-toaster",
        "q-toaster--" + resolveToastPlacement(placement),
        visible.length === 0 ? "q-toaster--empty" : undefined,
        className,
      ),
    },
    visible.map((toast) =>
      createElement(Toast, {
        key: toast.id,
        toast,
        onDismiss: handleDismiss,
        onAction: handleAction,
        onPause: handlePause,
        onResume: handleResume,
      }),
    ),
  );
}
