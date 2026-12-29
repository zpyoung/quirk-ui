import { expect, test, type Locator, type Page } from "@playwright/test";
import { registry, TARGETS } from "../core/index";
import darkTheme from "../dark-theme.json" with { type: "json" };
import type { fixture, FixtureMountRequest } from "./fixture";

type FixtureWindow = Window &
  typeof globalThis & { __quirkFixture: typeof fixture };

const root = "#q-fixture-root";
const palette = {
  "--bg": darkTheme["--bg"],
  "--ink": darkTheme["--ink"],
  "--accent": darkTheme["--accent"],
};

async function mount(page: Page, request: FixtureMountRequest) {
  await page.evaluate(
    (req) => (window as FixtureWindow).__quirkFixture.mount(req),
    request,
  );
}

// Sample flat text/control surfaces only. Composite transparent backgrounds
// through their ancestors and let Chromium resolve computed colors (including color-mix).
async function readContrast(locator: Locator) {
  return locator.evaluate((element) => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
    const paint = (color: string) => {
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, 1, 1);
    };
    const luminance = () => {
      const [r, g, b] = Array.from(
        ctx.getImageData(0, 0, 1, 1).data,
        (byte) => {
          const channel = byte / 255;
          return channel <= 0.04045
            ? channel / 12.92
            : ((channel + 0.055) / 1.055) ** 2.4;
        },
      );
      return r * 0.2126 + g * 0.7152 + b * 0.0722;
    };
    ctx.globalCompositeOperation = "destination-over";
    for (
      let ancestor: Element | null = element;
      ancestor;
      ancestor = ancestor.parentElement
    ) {
      paint(getComputedStyle(ancestor).backgroundColor);
      if (ctx.getImageData(0, 0, 1, 1).data[3] === 255) break;
    }
    paint("white");
    const background = luminance();
    ctx.globalCompositeOperation = "source-over";
    paint(getComputedStyle(element).color);
    const foreground = luminance();
    return {
      background,
      ratio:
        (Math.max(foreground, background) + 0.05) /
        (Math.min(foreground, background) + 0.05),
    };
  });
}

async function expectReadable(locator: Locator) {
  await expect(locator).toBeVisible();
  expect(
    (await readContrast(locator)).ratio,
    `${locator} text contrast`,
  ).toBeGreaterThanOrEqual(4.5);
}

function rgb(hex: string) {
  return `rgb(${[1, 3, 5].map((offset) => parseInt(hex.slice(offset, offset + 2), 16)).join(", ")})`;
}

test.use({ colorScheme: "light", reducedMotion: "reduce" });

for (const target of TARGETS) {
  test(`${target} widgets honor dark scopes and open layers follow theme changes`, async ({
    page,
  }) => {
    await page.goto("/tests/fixture.html?theme=dark", {
      waitUntil: "domcontentloaded",
    });
    await page.waitForFunction(
      () => (window as FixtureWindow).__quirkFixture?.ready,
    );
    const scope = page.locator(root);
    await expect(scope).toHaveCSS("color-scheme", "dark");
    await expect(scope).toHaveCSS("background-color", rgb(darkTheme["--bg"]));

    await test.step("Every registry example resolves the dark palette on its widget root", async () => {
      const names = registry
        .filter((spec) => spec.targets.includes(target))
        .map(({ name }) => name);
      expect(names.length).toBeGreaterThan(0);
      const problems = await page.evaluate(
        async ({ target, names, palette }) => {
          const fixture = (window as FixtureWindow).__quirkFixture;
          const failures: string[] = [];
          try {
            for (const name of names) {
              try {
                await fixture.mount({
                  target,
                  name,
                  options:
                    name === "QuirkProvider" ? { theme: "dark" } : undefined,
                });
                const host = document.querySelector(
                  `[data-q-fixture-host="${name}"]`,
                );
                const widget = host?.querySelector(
                  `[data-q-component="${name}"][data-q-part="root"]`,
                );
                if (!widget) {
                  failures.push(`${name}: missing widget root`);
                  continue;
                }
                const css = getComputedStyle(widget);
                if (css.colorScheme !== "dark")
                  failures.push(`${name}: color-scheme is ${css.colorScheme}`);
                for (const [token, expected] of Object.entries(palette)) {
                  const actual = css.getPropertyValue(token).trim();
                  if (actual !== expected)
                    failures.push(
                      `${name}: ${token} is ${actual || "unset"}, expected ${expected}`,
                    );
                }
              } catch (error) {
                failures.push(`${name}: ${String(error)}`);
              }
            }
          } finally {
            await fixture.destroy();
          }
          return failures;
        },
        { target, names, palette },
      );
      expect(problems).toEqual([]);
    });

    await test.step("Buttons, status tones and active controls have legible labels", async () => {
      await mount(page, { target, name: "Button" });
      const primary = page.getByRole("button", {
        name: "Add reviewer",
        exact: false,
      });
      await expect(primary).toHaveCSS(
        "background-color",
        rgb(darkTheme["--accent"]),
      );
      await expectReadable(primary);

      await mount(page, {
        target,
        name: "Button",
        options: { variant: "danger", pending: true },
      });
      const pending = page.getByRole("button", {
        name: "Add reviewer",
        exact: false,
      });
      await expect(pending).toHaveAttribute("aria-busy", "true");
      await expectReadable(pending);

      await mount(page, { target, name: "Badge" });
      await expectReadable(page.getByText("Ready", { exact: true }));

      await mount(page, {
        target,
        name: "Tabs",
        options: { appearance: "line" },
      });
      const overview = page.getByRole("tab", { name: "Overview" });
      const activity = page.getByRole("tab", { name: "Activity" });
      await expect(overview).toHaveAttribute("aria-selected", "true");
      await expectReadable(overview);
      await expectReadable(activity);
      await activity.click();
      await expect(activity).toHaveAttribute("aria-selected", "true");
      await expect(overview).toHaveAttribute("aria-selected", "false");
      await expectReadable(activity);
    });

    await test.step("An explicit provider resets a surrounding scope of the opposite mode", async () => {
      await mount(page, {
        target,
        name: "QuirkProvider",
        options: { theme: "light" },
      });
      const provider = scope.locator(
        '[data-q-component="QuirkProvider"][data-q-part="root"]',
      );
      await expect(provider).toHaveText("Team inbox");
      await expect(scope).toHaveCSS("color-scheme", "dark");
      await expect(provider).toHaveCSS("color-scheme", "light");
      expect((await readContrast(provider)).background).toBeGreaterThan(0.5);
      await expectReadable(provider);

      await scope.evaluate((el) => el.setAttribute("data-theme", "light"));
      try {
        await mount(page, {
          target,
          name: "QuirkProvider",
          options: { theme: "dark" },
        });
        await expect(scope).toHaveCSS("color-scheme", "light");
        await expect(provider).toHaveCSS("color-scheme", "dark");
        await expect(provider).toHaveCSS(
          "background-color",
          rgb(darkTheme["--bg"]),
        );
        await expectReadable(provider);
      } finally {
        await scope.evaluate((el) => el.setAttribute("data-theme", "dark"));
      }
    });

    await test.step("An open popover and its input switch to light and back without closing", async () => {
      await mount(page, { target, name: "Popover" });
      const trigger = page.getByRole("button", { name: "Share", exact: true });
      const dialog = page
        .locator(".q-overlay-host")
        .getByRole("dialog", { name: "Share link" });
      const field = dialog.getByRole("textbox", { name: "Link name" });
      const description = dialog.getByText(
        "Anyone with this link can view the document.",
      );
      await trigger.click();
      try {
        await expect(dialog).toBeVisible();
        await expect(dialog).toHaveCSS(
          "background-color",
          rgb(darkTheme["--surface"]),
        );
        await expect(field).toHaveCSS("color-scheme", "dark");
        await expectReadable(description);
        await expectReadable(field);
        await field.fill("Release link");

        await scope.evaluate((el) => el.setAttribute("data-theme", "light"));
        await expect(field).toHaveCSS("color-scheme", "light");
        await expect
          .poll(async () => (await readContrast(dialog)).background)
          .toBeGreaterThan(0.5);
        await expect(trigger).toHaveAttribute("aria-expanded", "true");
        await expect(field).toHaveValue("Release link");
        await expectReadable(description);

        await scope.evaluate((el) => el.setAttribute("data-theme", "dark"));
        await expect(dialog).toHaveCSS(
          "background-color",
          rgb(darkTheme["--surface"]),
        );
        await expect(field).toHaveCSS("color-scheme", "dark");
        await expect(field).toHaveValue("Release link");
        await expect(dialog).toBeVisible();
      } finally {
        await page.evaluate(() =>
          (window as FixtureWindow).__quirkFixture.destroy(),
        );
      }
    });
  });
}
