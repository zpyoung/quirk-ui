import { registry } from "../core/index";
import * as vanilla from "../vanilla/index";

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
const traceLog: NormalizedEvent[] = [];
const handles: { [name: string]: unknown } = {};
let current: CurrentMount | null = null;
let seq = 0;
let pendingSyncKey = "";
let pendingSyncToken = 0;
const seenDomEvents = new WeakSet<object>();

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

const ROOT_TAGS: { [name: string]: string } = {
  QuirkProvider: "div",
  Stack: "div",
  Inline: "div",
  Card: "div",
  Button: "button",
  Badge: "span",
  Alert: "div",
  Avatar: "span",
  Sidebar: "nav",
  NavItem: "a",
  InboxRow: "button",
  Field: "div",
  TextField: "div",
  SelectField: "div",
  Switch: "label",
  SegmentedControl: "div",
  Link: "a",
  IconButton: "button",
  Text: "p",
  Separator: "hr",
  Metric: "div",
  Table: "div",
  AreaChart: "figure",
  Workflow: "figure",
  Toggle: "button",
};

/**
 * Root element tag carrying data-q-component/data-q-part for a registry
 * component, after enhancement. Accepts a spec or a PascalCase name;
 * Heading honours props.level (or the registry example level, default 2).
 * Unknown names fall back to the generic enhancing placeholder: div.
 */
export function rootTag(
  nameOrSpec: string | { name: string },
  props?: FixtureProps,
): string {
  const name =
    typeof nameOrSpec === "string" ? pascal(nameOrSpec) : nameOrSpec.name;
  if (name === "Heading") {
    const fromProps = props?.level;
    const fromSpec = registry.find((entry) => entry.name === "Heading")?.example
      .level;
    const level = fromProps ?? fromSpec ?? 2;
    return level === 1 ||
      level === 3 ||
      level === 4 ||
      level === 5 ||
      level === 6
      ? "h" + String(level)
      : "h2";
  }
  return ROOT_TAGS[name] ?? "div";
}

function stripOn(key: string): string {
  if (/^on[A-Z]/.test(key)) return key.charAt(2).toLowerCase() + key.slice(3);
  return key;
}

function callbackPropName(key: string): string {
  if (/^on[A-Z]/.test(key)) return key;
  return "on" + key.charAt(0).toUpperCase() + key.slice(1);
}

function normalizeEventName(raw: string): string {
  return stripOn(raw.replace(/^q:/, ""));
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
  const name = normalizeEventName(rawName);
  const detail = snapshot(rawDetail);
  let detailKey: string;
  try {
    detailKey = String(JSON.stringify(detail));
  } catch {
    detailKey = name + ":unserializable";
  }
  if (detailKey === pendingSyncKey) return null;
  pendingSyncKey = detailKey;
  const token = ++pendingSyncToken;
  queueMicrotask(() => {
    if (pendingSyncToken === token) pendingSyncKey = "";
  });
  seq += 1;
  const entry: NormalizedEvent = { seq, name, type: name, detail, source };
  traceLog.push(entry);
  return entry;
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

function subscribeHandle(
  handle: FixtureHandleLike,
  eventNames: string[],
  source: string,
  unsubs: Array<() => void>,
): void {
  for (const key of eventNames) {
    const off = handle.on(key, (detail: any) => record(source, key, detail));
    if (typeof off === "function") unsubs.push(off as () => void);
  }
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
  pendingSyncKey = "";
  pendingSyncToken += 1;

  if (req.dir) document.documentElement.setAttribute("dir", req.dir);
  if (req.lang) document.documentElement.setAttribute("lang", req.lang);

  const baseProps: FixtureProps = {
    ...(spec.example as FixtureProps),
    ...(req.props ?? {}),
    ...(req.options ?? {}),
  };
  const root = rootEl();
  root.classList.add("q-ui");
  const host = document.createElement("div");
  host.dataset.qFixtureHost = canonical;
  root.append(host);

  const unsubs: Array<() => void> = [];
  unsubs.push(listenDom(root, eventNames, target + "-event"));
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
      handle = (
        factory as (
          options: FixtureProps,
          element: HTMLElement,
        ) => FixtureHandleLike
      )({ ...baseProps, ...callbacks }, host);
      subscribeHandle(handle, eventNames, "vanilla-event", unsubs);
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
      subscribeHandle(handle, eventNames, "html-event", unsubs);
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
  const params = new URLSearchParams(window.location.search);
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
