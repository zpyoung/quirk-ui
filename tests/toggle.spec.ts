import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

type Target = "react" | "vanilla";

interface ToggleTrace {
  target: string;
  name: string;
  mounted: boolean;
  pressed: boolean | null;
  disabled: boolean | null;
  dataState: string | null;
  id: string | null;
  text: string | null;
  callbacks: boolean[];
  events: boolean[];
}

const TARGETS: readonly Target[] = ["react", "vanilla"];

function act(
  page: Page,
  target: Target,
  name: string,
  action: "start" | "update" | "reset" | "stop",
  payload?: Record<string, unknown>,
): Promise<ToggleTrace> {
  return page.evaluate(
    (a: { t: string; n: string; fn: string; p: Record<string, unknown> }) => {
      const fixture = (
        window as unknown as {
          __toggle: Record<string, (...a: unknown[]) => ToggleTrace>;
        }
      ).__toggle;
      return fixture[a.fn](a.t, a.n, a.p);
    },
    { t: target, n: name, fn: action, p: payload ?? {} },
  ) as Promise<ToggleTrace>;
}

function trace(page: Page, target: Target, name: string): Promise<ToggleTrace> {
  return page.evaluate(
    (a: { t: string; n: string }) => {
      const fixture = (
        window as unknown as {
          __toggle: Record<string, (...a: unknown[]) => ToggleTrace>;
        }
      ).__toggle;
      return fixture.trace(a.t, a.n);
    },
    { t: target, n: name },
  ) as Promise<ToggleTrace>;
}

function button(page: Page, target: Target, name: string) {
  return page.locator('[data-fixture="' + target + ":" + name + '"] button');
}

async function startBoth(
  page: Page,
  name: string,
  options: Record<string, unknown> = {},
) {
  const reactOptions: Record<string, unknown> = {
    children: "Toggle " + name,
    ...options,
  };
  const vanillaOptions: Record<string, unknown> = {
    label: "Toggle " + name,
    ...options,
  };
  await act(page, "react", name, "start", reactOptions);
  await act(page, "vanilla", name, "start", vanillaOptions);
  for (const target of TARGETS) {
    await expect
      .poll(async () => (await trace(page, target, name)).mounted)
      .toBe(true);
  }
}

test.beforeEach(async ({ page }) => {
  await page.goto("/tests/toggle.html");
});

test.afterEach(async ({ page }) => {
  await page.evaluate(() => {
    const fixture = (
      window as unknown as { __toggle?: { stopAll?: () => void } }
    ).__toggle;
    if (fixture && fixture.stopAll) fixture.stopAll();
  });
});

test("pointer parity: same state trace and callback counts for both adapters", async ({
  page,
}) => {
  await startBoth(page, "a");
  expect(await trace(page, "react", "a")).toMatchObject({
    pressed: false,
    disabled: false,
    dataState: "off",
    callbacks: [],
  });
  await button(page, "react", "a").click();
  await button(page, "vanilla", "a").click();
  for (const target of TARGETS) {
    await expect
      .poll(async () => (await trace(page, target, "a")).pressed)
      .toBe(true);
  }
  const reactTrace = await trace(page, "react", "a");
  const vanillaTrace = await trace(page, "vanilla", "a");
  expect(reactTrace).toMatchObject({
    pressed: true,
    dataState: "on",
    callbacks: [true],
  });
  expect(vanillaTrace).toMatchObject({
    pressed: true,
    dataState: "on",
    callbacks: [true],
    events: [true],
  });
  expect({
    pressed: vanillaTrace.pressed,
    disabled: vanillaTrace.disabled,
    dataState: vanillaTrace.dataState,
    callbacks: vanillaTrace.callbacks,
  }).toEqual({
    pressed: reactTrace.pressed,
    disabled: reactTrace.disabled,
    dataState: reactTrace.dataState,
    callbacks: reactTrace.callbacks,
  });
  await expect(button(page, "react", "a")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(button(page, "vanilla", "a")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});

test("keyboard and disabled: Space/Enter toggle, disabled blocks and stays silent", async ({
  page,
}) => {
  await startBoth(page, "b");
  for (const target of TARGETS) {
    const btn = button(page, target, "b");
    await btn.focus();
    await page.keyboard.press("Space");
    await expect
      .poll(async () => (await trace(page, target, "b")).pressed)
      .toBe(true);
    await page.keyboard.press("Enter");
    await expect
      .poll(async () => (await trace(page, target, "b")).pressed)
      .toBe(false);
    expect((await trace(page, target, "b")).callbacks).toEqual([true, false]);

    await act(page, target, "b", "update", { disabled: true });
    await expect
      .poll(async () => (await trace(page, target, "b")).disabled)
      .toBe(true);
    await btn.evaluate((el: HTMLElement) => el.click());
    const afterDisabledClick = await trace(page, target, "b");
    expect(afterDisabledClick.pressed).toBe(false);
    expect(afterDisabledClick.callbacks).toEqual([true, false]);
  }
});

test("controlled and programmatic updates: external changes fire no callback", async ({
  page,
}) => {
  await startBoth(page, "a", { pressed: false });
  await button(page, "react", "a").click();
  await button(page, "vanilla", "a").click();
  for (const target of TARGETS) {
    await expect
      .poll(async () => (await trace(page, target, "a")).callbacks)
      .toEqual([true]);
    expect((await trace(page, target, "a")).pressed).toBe(false);
    await act(page, target, "a", "update", { pressed: true });
    await expect
      .poll(async () => (await trace(page, target, "a")).pressed)
      .toBe(true);
    expect((await trace(page, target, "a")).callbacks).toEqual([true]);
    await act(page, target, "a", "update", { pressed: false });
    await expect
      .poll(async () => (await trace(page, target, "a")).pressed)
      .toBe(false);
    expect((await trace(page, target, "a")).callbacks).toEqual([true]);
  }
});

test("reset restores the default through the lifecycle and keeps instances independent", async ({
  page,
}) => {
  await startBoth(page, "a");
  await startBoth(page, "b");
  await button(page, "react", "a").click();
  await expect
    .poll(async () => (await trace(page, "react", "a")).pressed)
    .toBe(true);
  expect((await trace(page, "react", "b")).pressed).toBe(false);
  expect((await trace(page, "vanilla", "a")).pressed).toBe(false);

  for (const target of TARGETS) {
    await act(page, target, "a", "reset");
    await expect
      .poll(async () => (await trace(page, target, "a")).pressed)
      .toBe(false);
  }
  expect((await trace(page, "react", "a")).callbacks).toEqual([true]);
  await button(page, "react", "a").click();
  await expect
    .poll(async () => (await trace(page, "react", "a")).callbacks)
    .toEqual([true, true]);
});

test("two instances per adapter coexist with distinct generated ids", async ({
  page,
}) => {
  await startBoth(page, "a");
  await startBoth(page, "b");
  const ids = new Set<string>();
  for (const target of TARGETS) {
    for (const name of ["a", "b"]) {
      const current = await trace(page, target, name);
      expect(current.id).toBeTruthy();
      ids.add(current.id as string);
    }
  }
  expect(ids.size).toBe(4);
});

test("StrictMode remount and repeated vanilla init/destroy release all subscriptions", async ({
  page,
}) => {
  await startBoth(page, "a");
  for (let round = 0; round !== 3; round += 1) {
    for (const target of TARGETS) {
      await act(page, target, "a", "stop");
      await expect
        .poll(async () => (await trace(page, target, "a")).mounted)
        .toBe(false);
      await act(
        page,
        target,
        "a",
        "start",
        target === "react" ? { children: "Toggle a" } : { label: "Toggle a" },
      );
      await expect
        .poll(async () => (await trace(page, target, "a")).mounted)
        .toBe(true);
    }
  }
  for (const target of TARGETS) {
    const before = (await trace(page, target, "a")).callbacks.length;
    await button(page, target, "a").click();
    await expect
      .poll(async () => (await trace(page, target, "a")).callbacks.length)
      .toBe(before + 1);
    await act(page, target, "a", "stop");
    await expect
      .poll(async () => (await trace(page, target, "a")).mounted)
      .toBe(false);
    await expect(button(page, target, "a")).toHaveCount(0);
  }
});
