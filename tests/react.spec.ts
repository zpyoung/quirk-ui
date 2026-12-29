import { expect, test, type Page } from "@playwright/test";
import { createElement, StrictMode } from "react";
import { renderToString } from "react-dom/server";
import {
  Button,
  QuirkProvider,
  SegmentedControl,
  SelectField,
  Switch,
  TextField,
  Toggle,
  theme,
} from "@zpyoung/quirk-ui";
import * as adapter from "@zpyoung/quirk-ui";
import { HydrationRoot } from "./hydration";

test.beforeEach(() => {
  test.setTimeout(60_000);
});

function serverRoot(rootId: "a" | "b"): string {
  return renderToString(
    createElement(StrictMode, null, createElement(HydrationRoot, { rootId })),
    { identifierPrefix: rootId },
  );
}

function serverHtml(): string {
  return (
    '<!doctype html><html lang="en"><head><meta charset="utf-8" />' +
    '<link rel="icon" href="data:," /><link rel="stylesheet" href="/ui/styles.css" /><title>Quirk UI hydration</title></head><body><main>' +
    '<div id="root-a">' +
    serverRoot("a") +
    '</div><div id="root-b">' +
    serverRoot("b") +
    "</div></main>" +
    '<script type="module" src="/tests/hydration.tsx"></script>' +
    "</body></html>"
  );
}

function idsIn(html: string): string[] {
  return [...html.matchAll(/\sid="([^"]+)"/g)].map((match) => match[1]).sort();
}

async function quirkEvents(page: Page): Promise<string[]> {
  return page.evaluate(() => (globalThis as any).__quirkEvents ?? []);
}

async function eventCount(page: Page, prefix: string): Promise<number> {
  const events = await quirkEvents(page);
  return events.filter((event) => event.startsWith(prefix)).length;
}

function root(page: Page, rootId: string) {
  return page.locator('[data-hydration-root="' + rootId + '"]');
}

async function gotoHydrated(page: Page): Promise<void> {
  const consoleErrors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });
  page.on("pageerror", (error) => consoleErrors.push(error.message));
  await page.route("**/tests/hydration.html", (route) =>
    route.fulfill({
      contentType: "text/html; charset=utf-8",
      body: serverHtml(),
    }),
  );
  try {
    await page.goto("/tests/hydration.html");
  } finally {
    await page.unroute("**/tests/hydration.html");
  }
  await expect
    .poll(
      async () =>
        page.evaluate(() => (globalThis as any).__quirkHydratedRoots ?? []),
      {
        timeout: 20_000,
      },
    )
    .toEqual(["a", "b"]);
  await expect
    .poll(async () =>
      page.evaluate(() => (globalThis as any).__quirkErrors ?? []),
    )
    .toEqual([]);
  expect(
    consoleErrors.filter((text) =>
      /hydrat|did not match|didn't match|Text content does not match/i.test(
        text,
      ),
    ),
  ).toEqual([]);
}

test("barrel imports: baseline, toggle and adapter helpers are exported", async () => {
  for (const component of [
    Button,
    QuirkProvider,
    SegmentedControl,
    SelectField,
    Switch,
    TextField,
    Toggle,
  ]) {
    expect(typeof component).toBe("function");
  }
  expect(Object.keys(theme.tokens).length).toBeGreaterThan(0);
  for (const helper of [
    adapter.useControlledState,
    adapter.useControllableState,
    adapter.useQuirkId,
    adapter.useStableId,
    adapter.resolveId,
    adapter.partId,
    adapter.mergeRefs,
    adapter.composeRefs,
    adapter.composeEventHandlers,
    adapter.mergeProps,
    adapter.useLatestCallback,
    adapter.useCallbackRef,
    adapter.Slot,
    adapter.IconSlot,
    adapter.ClientOnly,
    adapter.useHydrated,
    adapter.useIsMounted,
    adapter.useEventListener,
    adapter.partProps,
    adapter.rootProps,
    adapter.dataState,
  ]) {
    expect(typeof helper).toBe("function");
  }
});

test("server render hydrates two roots with matching, disjoint ids and isolated state", async ({
  page,
}) => {
  const serverIds = { a: idsIn(serverRoot("a")), b: idsIn(serverRoot("b")) };
  expect(serverIds.a.some((id) => id.startsWith("q-field-"))).toBe(true);
  expect(serverIds.a.filter((id) => serverIds.b.includes(id))).toEqual([]);

  await gotoHydrated(page);

  for (const rootId of ["a", "b"] as const) {
    const domIds = await root(page, rootId)
      .locator("[id]")
      .evaluateAll((elements) => elements.map((element) => element.id).sort());
    expect(domIds).toEqual(serverIds[rootId]);
  }
  const allIds = await page
    .locator("[data-hydration-root] [id]")
    .evaluateAll((elements) => elements.map((element) => element.id));
  expect(new Set(allIds).size).toBe(allIds.length);

  await expect(page.getByLabel("Name A", { exact: true })).toHaveValue("Ada");
  await expect(page.getByLabel("Name B", { exact: true })).toHaveValue("Grace");
  await expect(
    root(page, "a").locator('input[type="radio"][value="week"]'),
  ).toBeChecked();
  await expect(
    root(page, "b").locator('input[type="radio"][value="day"]'),
  ).toBeChecked();

  await root(page, "a").getByText("Day", { exact: true }).click();
  await expect(
    root(page, "a").locator('input[type="radio"][value="day"]'),
  ).toBeChecked();
  await expect(
    root(page, "b").locator('input[type="radio"][value="day"]'),
  ).toBeChecked();
  expect(await eventCount(page, "a:segmented:")).toBe(1);
  expect(await eventCount(page, "b:segmented:")).toBe(0);
});

test("exactly one native callback per user action under StrictMode", async ({
  page,
}) => {
  await gotoHydrated(page);

  await root(page, "a").getByRole("button", { name: "Save A" }).click();
  await expect.poll(() => eventCount(page, "a:button")).toBe(1);

  await page.getByLabel("Name A", { exact: true }).fill("Marie Curie");
  await expect.poll(() => eventCount(page, "a:text:")).toBe(1);
  expect(
    (await quirkEvents(page)).filter((e) => e.startsWith("a:text:")),
  ).toEqual(["a:text:Marie Curie"]);

  await page.getByLabel("Plan A", { exact: true }).selectOption("free");
  await expect.poll(() => eventCount(page, "a:select:")).toBe(1);

  await root(page, "a").getByText("Day", { exact: true }).click();
  await expect.poll(() => eventCount(page, "a:segmented:")).toBe(1);

  await root(page, "b").getByLabel("Alerts B", { exact: true }).click();
  await expect.poll(() => eventCount(page, "b:switch:")).toBe(1);
  expect(
    (await quirkEvents(page)).filter((e) => e.startsWith("b:switch:")),
  ).toEqual(["b:switch:true"]);

  expect(await eventCount(page, "b:button")).toBe(0);
  expect(await eventCount(page, "b:text:")).toBe(0);
  expect(await eventCount(page, "b:select:")).toBe(0);
  await expect(root(page, "a").locator('input[type="checkbox"]')).toBeChecked();
});

test("refs are forwarded and composed onto the underlying elements", async ({
  page,
}) => {
  await gotoHydrated(page);

  const tags = await page.evaluate(() => {
    const refs = (globalThis as any).__quirkRefs ?? {};
    const tag = (key: string) => {
      const el = refs[key];
      if (!el || typeof el.tagName !== "string") return "";
      const value =
        typeof el.value === "string" && el.value
          ? el.value
          : (el.textContent ?? "");
      return el.tagName + "|" + value;
    };
    return {
      save: tag("a-save"),
      saveObject: tag("a-save-object"),
      text: tag("a-text"),
      textObject: tag("a-text-object"),
    };
  });
  expect(tags.save).toContain("BUTTON");
  expect(tags.save).toContain("Save A");
  expect(tags.saveObject).toContain("BUTTON");
  expect(tags.text).toBe("INPUT|Ada");
  expect(tags.textObject).toBe("INPUT|Ada");

  await page.evaluate(() => {
    (globalThis as any).__quirkRefs?.["a-save"]?.focus();
  });
  await expect
    .poll(async () =>
      page.evaluate(
        () =>
          document.activeElement ===
          ((globalThis as any).__quirkRefs?.["a-save"] ?? null),
      ),
    )
    .toBe(true);
  await expect
    .poll(async () =>
      page.evaluate(() => document.activeElement?.textContent ?? ""),
    )
    .toContain("Save A");

  await page.evaluate(() => {
    (globalThis as any).__quirkRefs?.["a-text"]?.focus();
  });
  await expect
    .poll(async () =>
      page.evaluate(
        () =>
          document.activeElement ===
          ((globalThis as any).__quirkRefs?.["a-text"] ?? null),
      ),
    )
    .toBe(true);
  await expect(page.getByLabel("Name A", { exact: true })).toBeFocused();
  await page.evaluate(() => {
    // Fixture installs forwarded DOM refs on globalThis.__quirkRefs.
    const holder = globalThis as unknown as {
      __quirkRefs?: { [key: string]: HTMLInputElement };
    };
    const input = holder.__quirkRefs?.["a-text"];
    input?.setSelectionRange(input.value.length, input.value.length);
  });
  await page.keyboard.type("X");
  await expect(page.getByLabel("Name A", { exact: true })).toHaveValue("AdaX");
  await expect.poll(() => eventCount(page, "a:text:AdaX")).toBe(1);
});

test("controlled state updates externally without a callback; uncontrolled keeps its own", async ({
  page,
}) => {
  await gotoHydrated(page);

  await expect(page.getByTestId("a-adapter-value")).toHaveText(
    "controlled:off",
  );
  await expect(page.getByTestId("b-adapter-value")).toHaveText(
    "uncontrolled:on",
  );

  await page
    .getByTestId("a-adapter")
    .getByRole("button", { name: "Controlled off", exact: true })
    .click();
  await expect(page.getByTestId("a-adapter-value")).toHaveText("controlled:on");
  await expect.poll(() => eventCount(page, "a:adapter:")).toBe(1);

  await page.getByTestId("a-external").click();
  await expect(page.getByTestId("a-adapter-value")).toHaveText(
    "controlled:off",
  );
  expect(await eventCount(page, "a:adapter:")).toBe(1);

  await page
    .getByTestId("b-adapter")
    .getByRole("button", { name: "Uncontrolled on", exact: true })
    .click();
  await expect(page.getByTestId("b-adapter-value")).toHaveText(
    "uncontrolled:off",
  );
  await expect.poll(() => eventCount(page, "b:adapter:")).toBe(1);
  await expect(
    page
      .getByTestId("b-adapter")
      .getByRole("button", { name: "Uncontrolled off", exact: true }),
  ).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByTestId("a-adapter-value")).toHaveText(
    "controlled:off",
  );
  await expect(page.getByTestId("b-external")).toHaveCount(0);
});

test("Slot merges class and handler from the slot onto its child", async ({
  page,
}) => {
  await gotoHydrated(page);

  const slotButton = root(page, "a").getByRole("button", { name: "Slot A" });
  const className = (await slotButton.getAttribute("class")) ?? "";
  expect(className).toContain("slot-child");
  expect(className).toContain("q-from-slot");

  await slotButton.click();
  await expect.poll(() => eventCount(page, "a:slot")).toBe(1);
  expect(await eventCount(page, "b:slot")).toBe(0);
});

test("fixture also renders standalone from Vite without server markup", async ({
  page,
}) => {
  await page.goto("/tests/hydration.html");
  await expect
    .poll(
      async () =>
        page.evaluate(() => (globalThis as any).__quirkHydratedRoots ?? []),
      {
        timeout: 20_000,
      },
    )
    .toEqual(["a", "b"]);
  await expect
    .poll(async () =>
      page.evaluate(() => (globalThis as any).__quirkErrors ?? []),
    )
    .toEqual([]);

  await root(page, "b").getByRole("button", { name: "Save B" }).click();
  await expect.poll(() => eventCount(page, "b:button")).toBe(1);
});
