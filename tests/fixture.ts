import { normalizeToggleEventName, registry } from "../core/index";
import * as vanilla from "../vanilla/index";

// Single source of truth for semantic root tags (scripts/snippets.mjs is
// plain ESM with no imports, so it is safe to load here in the browser;
// never import a node:* module from this fixture).
import { rootTag } from "../scripts/snippets.mjs";

export { rootTag };

export type Target = "react" | "vanilla" | "html";
export type FixtureProps = { [key: string]: unknown };

export interface NormalizedEvent {
  seq: number;
  name: string;
  type: string;
  detail: unknown;
  source: string;
}

export interface FixtureMountRequest {
  target: Target;
  name: string;
  options?: FixtureProps;
  props?: FixtureProps;
  dir?: string;
  lang?: string;
}

export interface FixtureHandleLike {
  element: HTMLElement;
  update: (patch: FixtureProps) => unknown;
  destroy: () => unknown;
  focus: () => void;
  on: (name: string, listener: (detail: any) => void) => unknown;
}

interface CurrentMount {
  target: Target;
  name: string;
  props: FixtureProps;
  eventNames: string[];
  handle: FixtureHandleLike;
  host: HTMLElement;
  unsubs: Array<() => void>;
  destroyed: boolean;
}

const VALID_TARGETS: Target[] = ["react", "vanilla", "html"];
const params = new URLSearchParams(window.location.search);
const requestedTheme = params.get("theme");
const fixtureTheme =
  requestedTheme === "dark" || requestedTheme === "light"
    ? requestedTheme
    : undefined;
const fixtureTokens: Record<string, string> = {};
params.forEach((value, key) => {
  if (/^--[a-z][a-z0-9-]*$/.test(key)) fixtureTokens[key] = value;
});
const traceLog: NormalizedEvent[] = [];
const handles: { [name: string]: unknown } = {};
let current: CurrentMount | null = null;
let seq = 0;
const pendingByKey: {
  [key: string]: { source: string; rawName: string };
} = {};
let cascadeToken = 0;
const seenDomEvents = new WeakSet();

function rootEl(): HTMLElement {
  const el = document.getElementById("q-fixture-root");
  if (!el)
    throw new Error(
      "[quirk-fixture] #q-fixture-root missing from fixture.html",
    );
  return el;
}

export function pascal(name: string): string {
  if (/^[A-Z][A-Za-z0-9]*$/.test(name)) return name;
  return name
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join("");
}

function stripOn(key: string): string {
  if (/^on[A-Z]/.test(key)) return key.charAt(2).toLowerCase() + key.slice(3);
  return key;
}

function callbackPropName(key: string): string {
  if (/^on[A-Z]/.test(key)) return key;
  return "on" + key.charAt(0).toUpperCase() + key.slice(1);
}

export function snapshot(
  value: any,
  depth: number = 0,
  seen: WeakSet<object> = new WeakSet<object>(),
): unknown {
  if (value === null || value === undefined) return value ?? null;
  if (
    typeof value === "number" ||
    typeof value === "boolean" ||
    typeof value === "string"
  )
    return value;
  if (typeof value === "function" || typeof value === "symbol")
    return undefined;
  if (value instanceof CustomEvent)
    return snapshot(value.detail, depth + 1, seen);
  if (value instanceof Event) {
    const out: { [key: string]: unknown } = { type: value.type };
    const target: any = value.target;
    if (target && typeof target === "object" && "value" in target)
      out.value = String(target.value);
    return out;
  }
  if (value instanceof Date) return value.toISOString();
  if (typeof Element !== "undefined" && value instanceof Element) {
    return {
      tagName: value.tagName.toLowerCase(),
      text: (value.textContent ?? "").trim().slice(0, 80),
    };
  }
  if (depth > 5) return undefined;
  if (typeof value === "object") {
    if (seen.has(value)) return undefined;
    seen.add(value);
    if (Array.isArray(value))
      return value.map((item) => snapshot(item, depth + 1, seen));
    const out: { [key: string]: unknown } = {};
    for (const key of Object.keys(value)) {
      const item = snapshot(value[key], depth + 1, seen);
      if (item !== undefined) out[key] = item;
    }
    return out;
  }
  return String(value);
}

function record(
  source: string,
  rawName: string,
  rawDetail: any,
  domEvent?: Event,
): NormalizedEvent | null {
  if (domEvent) {
    if (seenDomEvents.has(domEvent)) return null;
    seenDomEvents.add(domEvent);
  }
  // Toggle declares onPressedChange + change for one event; collapse
  // both (and q:-prefixed forms) to the canonical name `change`. All
  // other names pass through with prefix stripping unchanged.
  const name = normalizeToggleEventName(rawName);
  const rawStripped = stripOn(rawName.replace(/^q:/, ""));
  const detail = snapshot(rawDetail);
  let detailKey: string;
  try {
    detailKey = String(JSON.stringify(detail));
  } catch {
    detailKey = name + ":unserializable";
  }
  // One activation may surface on several times under the same canonical
  // name: Toggle's onPressedChange and onChange callbacks plus its
  // q:change DOM event all normalize to `change`. Within one synchronous
  // cascade, suppress every surface whose channel+alias differs from the
  // surface that recorded the event; when that first surface repeats, a
  // fresh activation has begun, so record it (preserving repeated real
  // actions even with identical detail). Distinct names/details differ
  // by key and are unaffected.
  const key = name + "\u0000" + detailKey;
  const seen = pendingByKey[key];
  if (seen) {
    if (seen.source !== source || seen.rawName !== rawStripped) return null;
  }
  pendingByKey[key] = { source, rawName: rawStripped };
  scheduleCascadeReset();
  seq += 1;
  const entry: NormalizedEvent = { seq, name, type: name, detail, source };
  traceLog.push(entry);
  return entry;
}

function scheduleCascadeReset(): void {
  const token = ++cascadeToken;
  queueMicrotask(() => {
    if (cascadeToken === token) {
      for (const key of Object.keys(pendingByKey)) delete pendingByKey[key];
    }
  });
}

function resetCascade(): void {
  for (const key of Object.keys(pendingByKey)) delete pendingByKey[key];
  cascadeToken += 1;
}

function makeCallbackProps(eventNames: string[], source: string): FixtureProps {
  const props: FixtureProps = {};
  for (const key of eventNames) {
    props[callbackPropName(key)] = (arg: any) => {
      if (arg instanceof Event) {
        record(
          source,
          key,
          arg instanceof CustomEvent ? (arg as CustomEvent).detail : arg,
          arg instanceof CustomEvent ? arg : undefined,
        );
      } else {
        record(source, key, arg);
      }
    };
  }
  return props;
}

function listenDom(
  scope: HTMLElement,
  eventNames: string[],
  source: string,
): () => void {
  const names = eventNames.map((key) => "q:" + key);
  const handler = (event: Event) => {
    record(source, event.type, (event as CustomEvent).detail, event);
  };
  for (const name of names)
    scope.addEventListener(name, handler as EventListener);
  return () => {
    for (const name of names)
      scope.removeEventListener(name, handler as EventListener);
  };
}

function nextFrame(): Promise<void> {
  return new Promise<void>((resolve) => {
    if (typeof requestAnimationFrame === "function")
      requestAnimationFrame(() => resolve());
    else setTimeout(resolve, 0);
  });
}

async function settle(): Promise<void> {
  try {
    const fontsReady = (document as any).fonts?.ready as
      Promise<unknown> | undefined;
    if (fontsReady) {
      await Promise.race([
        fontsReady,
        new Promise((resolve) => setTimeout(resolve, 1500)),
      ]);
    }
  } catch {
    // Fonts are best-effort for test stability.
  }
  await nextFrame();
  await nextFrame();
}

function jsonSnapshot(props: FixtureProps): FixtureProps {
  try {
    return JSON.parse(JSON.stringify(props ?? {})) as FixtureProps;
  } catch {
    return { ...(props ?? {}) };
  }
}

function descriptor(cur: CurrentMount | null): { [key: string]: unknown } {
  if (!cur) return { mounted: false };
  return {
    mounted: true,
    target: cur.target,
    name: cur.name,
    props: jsonSnapshot(cur.props),
  };
}

export async function destroyCurrent(): Promise<void> {
  if (!current) return;
  const cur = current;
  current = null;
  cur.destroyed = true;
  resetCascade();
  for (const unsub of cur.unsubs) {
    try {
      unsub();
    } catch {
      // Cleanup must be repeatable.
    }
  }
  if (cur.target === "html") {
    vanilla.destroy(rootEl());
  } else {
    try {
      await cur.handle.destroy();
    } catch {
      // Continue tearing down the DOM even if a widget destroy throws.
    }
  }
  if (cur.host.isConnected) cur.host.remove();
  rootEl().replaceChildren();
  delete handles[cur.name];
  const win: any = window as any;
  if (win.__quirkHandle === cur.handle) delete win.__quirkHandle;
}

export async function mountFixture(
  requestOrTarget: FixtureMountRequest | Target,
  maybeName?: string,
  maybeOptions?: FixtureProps,
): Promise<{ [key: string]: unknown }> {
  const req: FixtureMountRequest =
    typeof requestOrTarget === "string"
      ? {
          target: requestOrTarget,
          name: maybeName ?? "",
          options: maybeOptions,
        }
      : requestOrTarget;
  const target = req.target;
  if (!VALID_TARGETS.includes(target))
    throw new Error("[quirk-fixture] invalid target: " + String(target));
  const canonical = pascal(req.name);
  const spec = registry.find((entry) => entry.name === canonical);
  if (!spec)
    throw new Error(
      '[quirk-fixture] unknown component "' + canonical + '" in core registry',
    );
  const eventNames = Object.keys(spec.events);

  await destroyCurrent();
  traceLog.length = 0;
  seq = 0;
  resetCascade();

  if (req.dir) document.documentElement.setAttribute("dir", req.dir);
  if (req.lang) document.documentElement.setAttribute("lang", req.lang);

  const baseProps: FixtureProps = {
    ...(spec.example as FixtureProps),
    ...(canonical === "QuirkProvider" && fixtureTheme
      ? { theme: fixtureTheme, tokens: fixtureTokens }
      : {}),
    ...(req.props ?? {}),
    ...(req.options ?? {}),
  };
  const root = rootEl();
  root.classList.add("q-ui");
  const host = document.createElement("div");
  host.dataset.qFixtureHost = canonical;
  root.append(host);

  const unsubs: Array<() => void> = [];
  // One authoritative channel per target where possible: React reports via
  // props callbacks; HTML (declarative init, no callbacks) via q:* DOM
  // events; vanilla exposes both surfaces, so both are listened to and the
  // cascade dedup in record() collapses the pair per activation.
  if (target !== "react") {
    unsubs.push(listenDom(root, eventNames, target + "-event"));
  }
  const callbacks = makeCallbackProps(eventNames, target + "-callback");
  let handle: FixtureHandleLike;

  try {
    if (target === "react") {
      const reactMod: any = await import("./reactMount");
      handle = (await reactMod.mountReact(host, canonical, {
        ...baseProps,
        ...callbacks,
      })) as FixtureHandleLike;
    } else if (target === "vanilla") {
      const factoryMap = vanilla.factories as { [key: string]: unknown };
      const factory =
        factoryMap[canonical] ??
        (vanilla as { [key: string]: unknown })["create" + canonical];
      if (typeof factory !== "function") {
        throw new Error(
          '[quirk-fixture] vanilla factory for "' +
            canonical +
            '" is not exported from vanilla/index',
        );
      }
      // Mount on the same native host element the HTML target uses, so
      // factories that assume or morph to a semantic tag behave identically.
      const el = document.createElement(rootTag(canonical, baseProps));
      el.dataset.qComponent = canonical;
      el.dataset.qPart = "root";
      host.append(el);
      handle = (
        factory as (
          options: FixtureProps,
          element: HTMLElement,
        ) => FixtureHandleLike
      )({ ...baseProps, ...callbacks }, el);
    } else {
      const el = document.createElement(rootTag(canonical, baseProps));
      el.dataset.qComponent = canonical;
      el.dataset.qPart = "root";
      el.dataset.qOptions = JSON.stringify(jsonSnapshot(baseProps));
      host.append(el);
      const initHandles = vanilla.init(root);
      const found = initHandles.find((entry) => entry.component === canonical);
      if (!found) {
        throw new Error(
          '[quirk-fixture] vanilla init did not create a "' +
            canonical +
            '" handle (data-q-invalid=' +
            String(el.getAttribute("data-q-invalid")) +
            ")",
        );
      }
      handle = found as unknown as FixtureHandleLike;
    }
  } catch (error) {
    for (const unsub of unsubs) {
      try {
        unsub();
      } catch {
        // Ignore cleanup errors while reporting the mount failure.
      }
    }
    host.remove();
    throw error;
  }

  current = {
    target,
    name: canonical,
    props: { ...baseProps },
    eventNames,
    handle,
    host,
    unsubs,
    destroyed: false,
  };
  handles[canonical] = handle;
  const win: any = window as any;
  win.__quirkHandles = handles;
  win.__quirkHandle = handle;
  win.__quirkEvents = traceLog;
  win.__quirkTrace = traceLog;
  await settle();
  return descriptor(current);
}

export async function updateCurrent(
  patch: FixtureProps,
): Promise<{ [key: string]: unknown }> {
  if (!current)
    throw new Error("[quirk-fixture] update called with no mounted component");
  const cur = current;
  const cleanPatch: FixtureProps = { ...(patch ?? {}) };
  cur.props = { ...cur.props, ...cleanPatch };
  await cur.handle.update(cleanPatch);
  await nextFrame();
  await nextFrame();
  return descriptor(current);
}

function focusCurrent(): void {
  if (current) current.handle.focus();
}

export const fixture = {
  version: 1,
  ready: false,
  readyPromise: Promise.resolve(),
  mount: (...args: any[]) => (mountFixture as any)(...args),
  update: (patch: FixtureProps) => updateCurrent(patch),
  destroy: () => destroyCurrent(),
  events: () => traceLog.map((entry) => entry.detail),
  trace: () => traceLog.map((entry) => ({ ...entry })),
  current: () => descriptor(current),
  eventTrace: () => traceLog.map((entry) => ({ ...entry })),
  getHandle: (name?: string) => {
    if (name) return handles[pascal(name)] ?? handles[name] ?? null;
    return current?.handle ?? null;
  },
  handles,
  getHandles: () => handles,
  focus: () => focusCurrent(),
};

export const mount = mountFixture;
export const update = updateCurrent;
export const destroy = destroyCurrent;

const win: any = window as any;
win.__quirkFixture = fixture;
win.__quirkHandles = handles;
win.__quirkEvents = traceLog;
win.__quirkTrace = traceLog;

async function autoMount(): Promise<void> {
  const root = rootEl();
  if (fixtureTheme) root.dataset.theme = fixtureTheme;
  for (const [key, value] of Object.entries(fixtureTokens)) {
    root.style.setProperty(key, value);
  }
  const dir = params.get("dir");
  const lang = params.get("lang");
  if (dir) document.documentElement.setAttribute("dir", dir);
  if (lang) document.documentElement.setAttribute("lang", lang);
  const target = params.get("target") as Target | null;
  const name = params.get("name") ?? params.get("component");
  if (!target || !name || !VALID_TARGETS.includes(target)) return;
  let options: FixtureProps = {};
  const rawOptions = params.get("options") ?? params.get("props");
  if (rawOptions) {
    try {
      options = JSON.parse(rawOptions) as FixtureProps;
    } catch {
      options = {};
    }
  }
  await mountFixture({
    target,
    name,
    options,
    dir: dir ?? undefined,
    lang: lang ?? undefined,
  });
}

const readyPromise = (async () => {
  try {
    await autoMount();
  } catch (error) {
    console.error("[quirk-fixture] auto-mount failed", error);
    win.__quirkFixtureError =
      error instanceof Error ? error.message : String(error);
  } finally {
    fixture.ready = true;
  }
})();
fixture.readyPromise = readyPromise;
