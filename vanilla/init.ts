import { factories } from "./generated";
import { createToggle } from "./toggle";
import type { Handle } from "./runtime";

export type InitHandle = Handle<Record<string, unknown>, HTMLElement> & {
  component: string;
};
type Factory = (
  options: Record<string, unknown>,
  element?: HTMLElement,
) => Handle<Record<string, unknown>, HTMLElement>;

const instances = new WeakMap<Element, InitHandle>();
const bindings = new Set<{
  scope: ParentNode;
  el: HTMLElement;
  type: string;
  kind: string;
  listener: EventListener;
}>();
const boundTriggers = new WeakMap<HTMLElement, Set<string>>();

function defaultRoot(): ParentNode | undefined {
  return typeof document !== "undefined" ? document : undefined;
}

function report(
  el: Element,
  message: string,
  component?: string,
  mark = true,
): void {
  if (mark) {
    try {
      el.setAttribute("data-q-invalid", "true");
    } catch {
      /* noop */
    }
  }
  try {
    el.dispatchEvent(
      new CustomEvent("q:error", {
        bubbles: true,
        cancelable: false,
        detail: {
          component:
            component ?? el.getAttribute("data-q-component") ?? undefined,
          error: message,
        },
      }),
    );
  } catch {
    /* noop */
  }
  try {
    console.error(`[quirk] ${message}`, el);
  } catch {
    /* noop */
  }
}

function resolveFactory(
  name: string,
): { key: string; factory: Factory } | undefined {
  const map: Record<string, Factory> = {
    ...(factories as unknown as Record<string, Factory>),
  };
  // Flat reference Toggle lives outside vanilla/widgets/, so generated factories omit it.
  if (typeof map.Toggle !== "function")
    map.Toggle = createToggle as unknown as Factory;
  if (typeof map[name] === "function") return { key: name, factory: map[name] };
  const norm = (s: string) => s.replace(/[^A-Za-z0-9]/g, "").toLowerCase();
  const wanted = norm(name);
  for (const key of Object.keys(map)) {
    if (norm(key) === wanted && typeof map[key] === "function")
      return { key, factory: map[key] };
  }
  return undefined;
}

function isReactOwned(el: Element): boolean {
  return Boolean(el.closest?.("[data-q-react]"));
}

function findById(scope: ParentNode, id: string): Element | undefined {
  if (!id || typeof scope.querySelectorAll !== "function") return undefined;
  for (const node of Array.from(scope.querySelectorAll<HTMLElement>("[id]"))) {
    if (node.id === id) return node;
  }
  const self = scope as unknown as HTMLElement;
  if (
    self &&
    typeof self === "object" &&
    "id" in self &&
    (self as HTMLElement).id === id
  )
    return self as HTMLElement;
  return undefined;
}

function resolveTarget(
  trigger: HTMLElement,
  value: string,
  scope: ParentNode,
): Element | undefined {
  const raw = value.trim();
  if (!raw) return undefined;
  const scopes: ParentNode[] = [];
  const closestRoot = trigger.closest?.("[data-q-component]");
  if (closestRoot) scopes.push(closestRoot);
  if (closestRoot !== scope) scopes.push(scope);
  for (const s of scopes) {
    if (raw.startsWith("#")) {
      const hit = findById(s, raw.slice(1));
      if (hit) return hit;
    } else if (
      raw.startsWith(".") ||
      raw.startsWith("[") ||
      raw.includes(" ")
    ) {
      try {
        const hit = s.querySelector(raw);
        if (hit) return hit;
      } catch {
        /* invalid selector falls through to id lookup */
      }
    } else {
      const hit = findById(s, raw);
      if (hit) return hit;
      try {
        const hit2 = s.querySelector(`[data-q-component="${CSS.escape(raw)}"]`);
        if (hit2) return hit2;
      } catch {
        /* noop */
      }
    }
  }
  return undefined;
}

function bindTriggers(scope: ParentNode): void {
  if (typeof scope.querySelectorAll !== "function") return;
  const found = new Set<HTMLElement>();
  const self = scope as unknown as HTMLElement;
  if (
    self &&
    typeof self.getAttribute === "function" &&
    (self.getAttribute("data-q-open") || self.getAttribute("data-q-close"))
  )
    found.add(self);
  for (const node of Array.from(
    scope.querySelectorAll<HTMLElement>("[data-q-open],[data-q-close]"),
  ))
    found.add(node);
  for (const el of found) {
    if (isReactOwned(el)) continue;
    for (const attr of ["data-q-open", "data-q-close"]) {
      const value = el.getAttribute(attr);
      if (value == null) continue;
      const kind = attr === "data-q-open" ? "open" : "close";
      let seen = boundTriggers.get(el);
      if (!seen) {
        seen = new Set();
        boundTriggers.set(el, seen);
      }
      if (seen.has(kind)) continue;
      seen.add(kind);
      const listener = ((event: Event) => {
        const targetEl = resolveTarget(el, value, scope);
        if (!targetEl) {
          report(
            el,
            `quirk: ${attr} target "${value}" not found in scope`,
            el.getAttribute("data-q-component") ?? undefined,
            false,
          );
          return;
        }
        const handle =
          instances.get(targetEl) ??
          (targetEl.closest?.("[data-q-component]")
            ? instances.get(targetEl.closest("[data-q-component]")!)
            : undefined);
        if (!handle) {
          report(
            targetEl,
            `quirk: ${attr} target is not initialized`,
            targetEl.getAttribute("data-q-component") ?? undefined,
          );
          return;
        }
        event.preventDefault();
        const method = (handle as unknown as Record<string, unknown>)[kind];
        if (typeof method === "function") (method as () => void).call(handle);
        else
          handle.update({ open: kind === "open" } as Partial<
            Record<string, unknown>
          >);
      }) as EventListener;
      el.addEventListener("click", listener);
      bindings.add({ scope, el, type: "click", kind, listener });
    }
  }
}

export function getInstance(el: Element): InitHandle | undefined {
  return instances.get(el);
}

export function isInitialized(el: Element): boolean {
  return instances.has(el);
}

export function init(root?: ParentNode | null): InitHandle[] {
  const scope = root ?? defaultRoot();
  if (!scope || typeof scope.querySelectorAll !== "function") return [];
  const candidates: HTMLElement[] = [];
  const seenEls = new Set<Element>();
  const self = scope as unknown as HTMLElement;
  if (
    self &&
    typeof self.matches === "function" &&
    self.matches("[data-q-component]")
  ) {
    candidates.push(self);
    seenEls.add(self);
  }
  for (const node of Array.from(
    scope.querySelectorAll<HTMLElement>("[data-q-component]"),
  )) {
    if (!seenEls.has(node)) {
      candidates.push(node);
      seenEls.add(node);
    }
  }
  // Duplicate candidate root ids in this scope are invalid markup; isolate them.
  const rootIdCount = new Map<string, number>();
  for (const el of candidates)
    if (el.id) rootIdCount.set(el.id, (rootIdCount.get(el.id) ?? 0) + 1);

  const created: Array<{ index: number; handle: InitHandle }> = [];
  // Deepest/latest first so nested roots initialise before ancestors enhance around them.
  for (let i = candidates.length - 1; i >= 0; i--) {
    const el = candidates[i];
    if (instances.has(el) || isReactOwned(el)) continue;
    const name = el.getAttribute("data-q-component")?.trim() ?? "";
    if (!name) {
      report(el, "quirk: missing data-q-component name");
      continue;
    }
    if (el.id && (rootIdCount.get(el.id) ?? 0) > 1) {
      report(el, `quirk: duplicate id "${el.id}"`, name);
      continue;
    }
    // Duplicate ids inside this root make scoped targets/parts ambiguous.
    const innerSeen = new Set<string>();
    let dupId: string | undefined;
    for (const node of [
      el,
      ...Array.from(el.querySelectorAll<HTMLElement>("[id]")),
    ]) {
      if (!node.id) continue;
      // Ids owned by a nested root belong to that root's scope, not this one.
      if (node !== el && node.closest?.("[data-q-component]") !== el) continue;
      if (innerSeen.has(node.id)) {
        dupId = node.id;
        break;
      }
      innerSeen.add(node.id);
    }
    if (dupId) {
      report(el, `quirk: duplicate id "${dupId}"`, name);
      continue;
    }
    const resolved = resolveFactory(name);
    if (!resolved) {
      report(el, `quirk: unknown component "${name}"`, name);
      continue;
    }
    let options: Record<string, unknown> = {};
    const raw = el.getAttribute("data-q-options");
    if (raw != null && raw.trim() !== "") {
      try {
        const parsed: unknown = JSON.parse(raw);
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
          throw new TypeError("data-q-options must be a JSON object");
        options = parsed as Record<string, unknown>;
      } catch (e) {
        report(
          el,
          `quirk: invalid data-q-options for ${resolved.key}: ${e instanceof Error ? e.message : String(e)}`,
          resolved.key,
        );
        continue;
      }
    }
    try {
      const rawHandle = resolved.factory(options, el) as Handle<
        Record<string, unknown>,
        HTMLElement
      >;
      if (
        !rawHandle ||
        typeof rawHandle.destroy !== "function" ||
        !rawHandle.element
      ) {
        report(
          el,
          `quirk: factory for ${resolved.key} did not return a handle`,
          resolved.key,
        );
        continue;
      }
      const handle = rawHandle as InitHandle;
      try {
        (handle as unknown as Record<string, unknown>).component = resolved.key;
      } catch {
        /* frozen handle */
      }
      instances.set(el, handle);
      if (rawHandle.element !== el) instances.set(rawHandle.element, handle);
      created.push({ index: i, handle });
    } catch (e) {
      report(
        el,
        `quirk: failed to initialise ${resolved.key}: ${e instanceof Error ? e.message : String(e)}`,
        resolved.key,
      );
    }
  }
  bindTriggers(scope);
  created.sort((a, b) => a.index - b.index);
  return created.map((c) => c.handle);
}

export function destroy(root?: ParentNode | null): void {
  const scope = root ?? defaultRoot();
  if (!scope || typeof scope.querySelectorAll !== "function") return;
  for (const b of [...bindings]) {
    const inside =
      b.scope === scope ||
      b.el === (scope as unknown) ||
      (typeof Node !== "undefined" &&
        scope instanceof Node &&
        scope.contains(b.el));
    if (inside) {
      try {
        b.el.removeEventListener(b.type, b.listener);
      } catch {
        /* noop */
      }
      bindings.delete(b);
      boundTriggers.get(b.el)?.delete(b.kind);
    }
  }
  // Two passes: destroying an outer root restores original children, which may
  // resurface a nested root that an outer render had detached.
  for (let pass = 0; pass < 2; pass++) {
    const candidates: HTMLElement[] = [];
    const seenEls = new Set<Element>();
    const self = scope as unknown as HTMLElement;
    if (
      self &&
      typeof self.matches === "function" &&
      self.matches("[data-q-component]")
    ) {
      candidates.push(self);
      seenEls.add(self);
    }
    for (const node of Array.from(
      scope.querySelectorAll<HTMLElement>("[data-q-component]"),
    )) {
      if (!seenEls.has(node)) {
        candidates.push(node);
        seenEls.add(node);
      }
    }
    let destroyedAny = false;
    for (let i = candidates.length - 1; i >= 0; i--) {
      const el = candidates[i];
      const handle = instances.get(el);
      if (!handle) continue;
      destroyedAny = true;
      instances.delete(el);
      if (handle.element && handle.element !== el)
        instances.delete(handle.element);
      try {
        handle.destroy();
      } catch (e) {
        report(
          el,
          `quirk: destroy failed: ${e instanceof Error ? e.message : String(e)}`,
          el.getAttribute("data-q-component") ?? undefined,
        );
      }
    }
    if (!destroyedAny) break;
  }
}
