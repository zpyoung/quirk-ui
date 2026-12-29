// Shared vanilla mount/context runtime. No browser globals are touched at import time.

export interface Handle<
  O extends object = Record<string, unknown>,
  E extends HTMLElement = HTMLElement,
> {
  element: E;
  update(patch: Partial<O>): void;
  on(name: string, listener: (detail: any) => void): () => void;
  destroy(): void;
  focus(): void;
}

export interface Context<
  O extends object = Record<string, unknown>,
  E extends HTMLElement = HTMLElement,
> {
  el: E;
  options: O;
  listen(
    target: EventTarget,
    type: string,
    listener: (event: any) => void,
    opts?: AddEventListenerOptions,
  ): void;
  emit(name: string, detail: unknown): boolean;
  onUpdate(fn: (patch: Partial<O>) => void): void;
  onDestroy(fn: () => void): void;
}

type ListenerRec = {
  target: EventTarget;
  type: string;
  listener: EventListener;
  opts?: AddEventListenerOptions;
};
type OwnListenerRec = { type: string; listener: EventListener };

interface Snapshot {
  nodes: Element[];
  attrs: Map<Element, Map<string, string>>;
  children: Map<Element, Node[]>;
  props: Map<Element, Record<string, unknown>>;
}

let idSeq = 0;
const idByEl = new WeakMap<HTMLElement, string>();

export function uniqueId(el: HTMLElement, prefix: string): string {
  const cached = idByEl.get(el);
  if (cached) return cached;
  if (el.id) {
    idByEl.set(el, el.id);
    return el.id;
  }
  const base =
    (prefix || "q").replace(/[^A-Za-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "") ||
    "q";
  const doc = (el as Element).ownerDocument;
  let id = "";
  do {
    id = `${base}-${++idSeq}`;
  } while (doc && doc.getElementById(id) && doc.getElementById(id) !== el);
  el.id = id;
  idByEl.set(el, id);
  return id;
}

export function content(
  el: Element,
  value: Node | string | number | null | undefined,
): void {
  while (el.firstChild) el.removeChild(el.firstChild);
  if (value == null) return;
  if (typeof value === "string" || typeof value === "number") {
    el.appendChild(el.ownerDocument.createTextNode(String(value)));
    return;
  }
  if (typeof Node !== "undefined" && value instanceof Node) {
    el.appendChild(value);
    return;
  }
  if (typeof value === "boolean") return;
  el.appendChild(el.ownerDocument.createTextNode(String(value as unknown)));
}

export function attrs(el: Element, values: Record<string, unknown>): void {
  if (!values) return;
  for (const [rawKey, value] of Object.entries(values)) {
    const key =
      rawKey === "className" ? "class" : rawKey === "htmlFor" ? "for" : rawKey;
    const target = el as unknown as Record<string, unknown>;
    if (key === "value" && "value" in target) {
      target.value =
        value == null || value === false ? "" : String(value as never);
    }
    if (key === "checked" && "checked" in target)
      target.checked = Boolean(value);
    if (key === "selected" && "selected" in target)
      target.selected = Boolean(value);
    if (value == null || value === false) {
      el.removeAttribute(key);
    } else if (value === true) {
      el.setAttribute(key, "");
    } else if (Array.isArray(value)) {
      el.setAttribute(key, value.map(String).join(" "));
    } else if (typeof value === "string" || typeof value === "number") {
      el.setAttribute(key, String(value));
    }
    // Functions/objects are not attributes; never stringify them into markup.
  }
}

function capture(root: HTMLElement): Snapshot {
  const nodes: Element[] = [root, ...Array.from(root.querySelectorAll("*"))];
  const attrMap = new Map<Element, Map<string, string>>();
  const childMap = new Map<Element, Node[]>();
  const propMap = new Map<Element, Record<string, unknown>>();
  for (const node of nodes) {
    const m = new Map<string, string>();
    for (const a of Array.from(node.attributes)) m.set(a.name, a.value);
    attrMap.set(node, m);
    childMap.set(node, Array.from(node.childNodes));
    const rec: Record<string, unknown> = {};
    const t = node as unknown as Record<string, unknown>;
    if (
      "value" in t &&
      (node.tagName === "INPUT" ||
        node.tagName === "TEXTAREA" ||
        node.tagName === "SELECT")
    )
      rec.value = t.value;
    if ("checked" in t && node.tagName === "INPUT") rec.checked = t.checked;
    if ("selectedIndex" in t && node.tagName === "SELECT")
      rec.selectedIndex = t.selectedIndex;
    if (Object.keys(rec).length) propMap.set(node, rec);
  }
  return { nodes, attrs: attrMap, children: childMap, props: propMap };
}

function restore(snap: Snapshot): void {
  for (const [node, rec] of snap.props) {
    const t = node as unknown as Record<string, unknown>;
    if ("value" in rec) t.value = rec.value;
    if ("checked" in rec) t.checked = rec.checked;
    if ("selectedIndex" in rec) t.selectedIndex = rec.selectedIndex;
  }
  for (const node of snap.nodes) {
    const want = snap.attrs.get(node)!;
    for (const a of Array.from(node.attributes))
      if (!want.has(a.name)) node.removeAttribute(a.name);
    for (const [name, value] of want) node.setAttribute(name, value);
  }
  // Deepest parents first so moved original nodes settle in their original parent.
  for (let i = snap.nodes.length - 1; i >= 0; i--) {
    const parent = snap.nodes[i];
    while (parent.firstChild) parent.removeChild(parent.firstChild);
    for (const child of snap.children.get(parent)!) parent.appendChild(child);
  }
}

const FOCUSABLE_TAGS = new Set(["BUTTON", "INPUT", "SELECT", "TEXTAREA", "A"]);

export function mount<O extends object, E extends HTMLElement>(
  el: E,
  options: O,
  owned: boolean,
  setup: (ctx: Context<O, E>) => void,
): Handle<O, E> {
  if (!el || typeof (el as HTMLElement).addEventListener !== "function") {
    throw new TypeError("mount: element must be an HTMLElement");
  }
  if (typeof setup !== "function")
    throw new TypeError("mount: setup must be a function");
  const opts: O = options ?? ({} as O);
  const snap = owned ? null : capture(el);
  let destroyed = false;
  const listeners = new Set<ListenerRec>();
  const ownListeners = new Set<OwnListenerRec>();
  const updateFns: Array<(patch: Partial<O>) => void> = [];
  const destroyFns: Array<() => void> = [];

  const cleanup = () => {
    for (const rec of listeners) {
      try {
        rec.target.removeEventListener(
          rec.type,
          rec.listener as EventListener,
          rec.opts,
        );
      } catch {
        /* detached target */
      }
    }
    listeners.clear();
    for (const rec of ownListeners) {
      try {
        el.removeEventListener(rec.type, rec.listener);
      } catch {
        /* noop */
      }
    }
    ownListeners.clear();
  };

  const handle: Handle<O, E> = {
    element: el,
    update(patch) {
      if (destroyed || !patch || typeof patch !== "object") return;
      Object.assign(opts, patch);
      for (const fn of [...updateFns]) fn(patch);
    },
    on(name, listener) {
      if (destroyed || typeof listener !== "function" || !name) return () => {};
      const type = name.startsWith("q:") ? name : `q:${name}`;
      const handler = ((event: Event) =>
        listener((event as CustomEvent).detail)) as EventListener;
      el.addEventListener(type, handler);
      const rec: OwnListenerRec = { type, listener: handler };
      ownListeners.add(rec);
      return () => {
        if (ownListeners.delete(rec)) el.removeEventListener(type, handler);
      };
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      let firstError: unknown;
      for (let i = destroyFns.length - 1; i >= 0; i--) {
        try {
          destroyFns[i]();
        } catch (e) {
          if (firstError === undefined) firstError = e;
        }
      }
      destroyFns.length = 0;
      updateFns.length = 0;
      cleanup();
      if (snap) restore(snap);
      else {
        try {
          el.remove();
        } catch {
          /* noop */
        }
      }
      if (firstError !== undefined) throw firstError;
    },
    focus() {
      if (destroyed) return;
      const t = el as unknown as Record<string, unknown>;
      try {
        if (typeof t.focus !== "function") return;
        const selfFocusable =
          (typeof el.tabIndex === "number" && el.tabIndex >= 0) ||
          FOCUSABLE_TAGS.has(el.tagName) ||
          el.hasAttribute("tabindex");
        if (selfFocusable) {
          (t.focus as () => void).call(el);
          return;
        }
        const cand = el.querySelector(
          "button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),a[href],[tabindex]",
        ) as HTMLElement | null;
        if (cand) {
          cand.focus();
          return;
        }
        (t.focus as () => void).call(el);
      } catch {
        /* focus is best-effort */
      }
    },
  };

  const ctx: Context<O, E> = {
    el,
    options: opts,
    listen(target, type, listener, listenOpts) {
      if (destroyed || !target || typeof listener !== "function" || !type)
        return;
      const fn = listener as EventListener;
      target.addEventListener(type, fn, listenOpts);
      listeners.add({ target, type, listener: fn, opts: listenOpts });
    },
    emit(name, detail) {
      if (destroyed || !name) return false;
      const type = name.startsWith("q:") ? name : `q:${name}`;
      const event = new CustomEvent(type, {
        bubbles: true,
        cancelable: true,
        detail,
      });
      return el.dispatchEvent(event);
    },
    onUpdate(fn) {
      if (destroyed || typeof fn !== "function") return;
      updateFns.push(fn);
    },
    onDestroy(fn) {
      if (typeof fn !== "function") return;
      if (destroyed) {
        fn();
        return;
      }
      destroyFns.push(fn);
    },
  };

  try {
    setup(ctx);
  } catch (e) {
    destroyed = true;
    for (let i = destroyFns.length - 1; i >= 0; i--) {
      try {
        destroyFns[i]();
      } catch {
        /* preserve original error */
      }
    }
    destroyFns.length = 0;
    cleanup();
    if (snap) {
      try {
        restore(snap);
      } catch {
        /* preserve original error */
      }
    }
    throw e;
  }
  return handle;
}
