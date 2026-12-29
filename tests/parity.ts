import { test, type JSHandle, type Locator, type Page } from "@playwright/test";
import { TARGETS, registry, type ComponentSpec } from "../core/index";

export { expect } from "@playwright/test";

export type Target = "react" | "vanilla" | "html";

/** Every render target, in registry order. */
export const allTargets: readonly Target[] = TARGETS;

export interface NormalizedEvent {
  seq: number;
  name: string;
  type: string;
  detail: unknown;
  source: string;
}

export interface ScenarioArgs {
  page: Page;
  root: Locator;
  target: Target;
  name: string;
  props: { [key: string]: unknown };
  spec: ComponentSpec;
  update: (patch: { [key: string]: unknown }) => Promise<void>;
  destroy: () => Promise<void>;
  events: () => Promise<unknown[]>;
  trace: () => Promise<NormalizedEvent[]>;
  eventTrace: () => Promise<NormalizedEvent[]>;
  handle: () => Promise<JSHandle>;
  getHandle: () => Promise<JSHandle>;
  handles: () => Promise<{ [key: string]: unknown }>;
}

export type MountArgs = ScenarioArgs;
export type MountResult = ScenarioArgs;
export type ScenarioRun = (args: ScenarioArgs) => Promise<void>;

function pascal(name: string): string {
  if (/^[A-Z][A-Za-z0-9]*$/.test(name)) return name;
  return name
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join("");
}

function specFor(name: string): ComponentSpec {
  const canonical = pascal(name);
  const found = registry.find((entry) => entry.name === canonical);
  if (!found)
    throw new Error(
      '[quirk-parity] unknown component "' + canonical + '" in core registry',
    );
  return found;
}

function sanitize(value: any, seen: Set<object> = new Set<object>()): any {
  if (
    value === null ||
    typeof value === "number" ||
    typeof value === "boolean" ||
    typeof value === "string"
  )
    return value;
  if (
    typeof value === "function" ||
    typeof value === "symbol" ||
    typeof value === "undefined"
  )
    return undefined;
  if (typeof value === "object") {
    if (seen.has(value)) return undefined;
    seen.add(value);
    if (Array.isArray(value)) return value.map((item) => sanitize(item, seen));
    if (value instanceof Date) return value.toISOString();
    const out: { [key: string]: unknown } = {};
    for (const key of Object.keys(value)) {
      const item = sanitize(value[key], seen);
      if (item !== undefined) out[key] = item;
    }
    return out;
  }
  return String(value);
}

function sanitizeProps(props: { [key: string]: unknown } | undefined): {
  [key: string]: unknown;
} {
  return (sanitize(props ?? {}) ?? {}) as { [key: string]: unknown };
}

export async function mount(
  page: Page,
  target: Target,
  name: string,
  options?: { [key: string]: unknown },
): Promise<ScenarioArgs> {
  if (target !== "react" && target !== "vanilla" && target !== "html") {
    throw new Error("[quirk-parity] invalid target: " + String(target));
  }
  const spec = specFor(name);
  const canonical = spec.name;
  const cleanOptions = sanitizeProps(options);
  const merged = sanitizeProps({ ...spec.example, ...cleanOptions });

  const alreadyOnFixture = page.url().includes("/tests/fixture.html");
  if (!alreadyOnFixture) {
    await page.goto("/tests/fixture.html", { waitUntil: "domcontentloaded" });
  }
  await page.waitForFunction(
    () => (window as any).__quirkFixture?.ready === true,
    undefined,
    { timeout: 15_000 },
  );

  const mounted = await page.evaluate(
    async (req: any) => {
      return await (window as any).__quirkFixture.mount(req);
    },
    { target, name: canonical, options: cleanOptions },
  );
  const desc = mounted as {
    mounted?: boolean;
    target?: string;
    name?: string;
  } | null;
  if (
    !desc ||
    desc.mounted !== true ||
    desc.target !== target ||
    desc.name !== canonical
  ) {
    throw new Error(
      "[quirk-parity] mount did not produce fresh " +
        canonical +
        " [" +
        target +
        "] UI (descriptor=" +
        JSON.stringify(desc) +
        ")",
    );
  }
  // Guard against stale or still-in-flight UI from a previous target being
  // mistaken for the requested mount after switching targets on one page.
  await page.waitForFunction(
    (exp: { target: string; name: string }) => {
      const holder = window as unknown as {
        __quirkFixture?: {
          current?: () =>
            { mounted?: boolean; target?: string; name?: string } | undefined;
        };
      };
      const d = holder.__quirkFixture?.current?.();
      return Boolean(
        d &&
        d.mounted === true &&
        d.target === exp.target &&
        d.name === exp.name,
      );
    },
    { target, name: canonical },
    { timeout: 15_000 },
  );

  const root = page.locator("#q-fixture-root");

  const update = async (patch: { [key: string]: unknown }): Promise<void> => {
    const clean = sanitizeProps(patch);
    const updated = await page.evaluate(
      (p: any) => (window as any).__quirkFixture.update(p),
      clean,
    );
    const updatedDesc = updated as {
      mounted?: boolean;
      target?: string;
      name?: string;
    } | null;
    if (
      !updatedDesc ||
      updatedDesc.mounted !== true ||
      updatedDesc.target !== target ||
      updatedDesc.name !== canonical
    ) {
      throw new Error(
        "[quirk-parity] update did not retain fresh " +
          canonical +
          " [" +
          target +
          "] UI (descriptor=" +
          JSON.stringify(updatedDesc) +
          ")",
      );
    }
    Object.assign(merged, clean);
  };

  const destroy = async (): Promise<void> => {
    await page.evaluate(() => (window as any).__quirkFixture.destroy());
  };

  const events = async (): Promise<unknown[]> => {
    return (await page.evaluate(() =>
      (window as any).__quirkFixture.events(),
    )) as unknown[];
  };

  const trace = async (): Promise<NormalizedEvent[]> => {
    return (await page.evaluate(() =>
      (window as any).__quirkFixture.trace(),
    )) as NormalizedEvent[];
  };

  const handle = async (): Promise<JSHandle> => {
    return page.evaluateHandle(() =>
      (window as any).__quirkFixture.getHandle(),
    );
  };

  const handles = async (): Promise<{ [key: string]: unknown }> => {
    return (await page.evaluate(() => {
      const fixture: any = (window as any).__quirkFixture;
      const out: { [key: string]: unknown } = {};
      const record: any = fixture?.handles ?? {};
      for (const key of Object.keys(record)) {
        const item: any = record[key];
        out[key] = {
          present: Boolean(item),
          elementTag: item?.element?.tagName
            ? String(item.element.tagName).toLowerCase()
            : null,
        };
      }
      return out;
    })) as { [key: string]: unknown };
  };

  return {
    page,
    root,
    target,
    name: canonical,
    props: { ...merged },
    spec,
    update,
    destroy,
    events,
    trace,
    eventTrace: trace,
    handle,
    getHandle: handle,
    handles,
  };
}

export function scenario(
  name: string,
  title: string,
  run: ScenarioRun,
  options?: { [key: string]: unknown },
): void {
  const spec = specFor(name);
  for (const target of spec.targets) {
    test(spec.name + " > " + title + " [" + target + "]", async ({ page }) => {
      const args = await mount(page, target, spec.name, options);
      try {
        await run(args);
      } finally {
        await args.destroy().catch(() => undefined);
      }
    });
  }
}

export default scenario;
