import { expect, test, type Page } from "@playwright/test";

async function selectSingle(page: Page) {
  // The playground lands on Library; the controls panel lives in Single.
  await page.getByRole("button", { name: "Single" }).click();
}

// Real-browser coverage for the playground shell itself (not the fixture
// registry): desktop keeps an inline sidebar, mobile gets the real Drawer
// for the same controls, and the radius editors are live Slider examples.

test.describe("playground controls", () => {
  test("desktop sidebar and live radius sliders", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/");
    await selectSingle(page);

    const panel = page.locator("aside");
    await expect(
      panel.getByRole("heading", { name: "Style presets" }),
    ).toBeVisible();
    await expect(page.getByRole("dialog")).toBeHidden();

    const radius = page.getByRole("slider", { name: "Corner radius" });
    await expect(radius).toHaveAttribute("aria-valuenow", "12");
    await expect(radius).toHaveAttribute("aria-valuetext", "12px");
    await expect(page.locator(".q-slider__value-text")).toHaveText("12px");

    await radius.focus();
    await page.keyboard.press("ArrowRight");
    await expect(radius).toHaveAttribute("aria-valuenow", "13");
    await expect(radius).toHaveAttribute("aria-valuetext", "13px");

    await page.keyboard.press("Home");
    await expect(radius).toHaveAttribute("aria-valuenow", "0");
    await page.keyboard.press("End");
    await expect(radius).toHaveAttribute("aria-valuenow", "24");
    await expect(radius).toHaveAttribute("aria-valuemax", "24");

    // Button radius follows the corner radius while linked ("Auto").
    const buttonRadius = page.getByRole("slider", {
      name: "Button radius",
    });
    await expect(buttonRadius).toHaveAttribute("aria-valuenow", "17");

    // Hiding and reopening the desktop sidebar still works.
    await panel.getByRole("button", { name: "Hide controls" }).click();
    await expect(panel).toBeHidden();
    await page.getByRole("button", { name: "Open controls" }).click();
    await expect(
      panel.getByRole("heading", { name: "Style presets" }),
    ).toBeVisible();
  });

  test("mobile drawer opens, Escape closes and restores focus to the trigger", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await selectSingle(page);

    await expect(page.locator("aside")).toHaveCount(0);
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeHidden();

    const trigger = page.getByRole("button", { name: "Open controls" });
    await trigger.click();
    await expect(dialog).toBeVisible();
    await expect(
      dialog.getByRole("heading", { name: "Style presets" }),
    ).toBeVisible();

    // The same live Slider editor works inside the drawer.
    const radius = dialog.getByRole("slider", { name: "Corner radius" });
    await radius.focus();
    await page.keyboard.press("ArrowRight");
    await expect(radius).toHaveAttribute("aria-valuenow", "13");

    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();
    // Page is usable again after the modal closes.
    await expect(
      page.getByRole("button", { name: "Open controls" }),
    ).toBeEnabled();
  });

  test("mobile drawer closes from the backdrop and its close button", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await selectSingle(page);
    const dialog = page.getByRole("dialog");

    await page.getByRole("button", { name: "Open controls" }).click();
    await expect(dialog).toBeVisible();
    await page.mouse.click(382, 422);
    await expect(dialog).toBeHidden();

    await page.getByRole("button", { name: "Open controls" }).click();
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Close dialog" }).click();
    await expect(dialog).toBeHidden();
  });

  test("resizing across the breakpoint swaps drawer and sidebar without losing state", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await selectSingle(page);

    await page.getByRole("button", { name: "Open controls" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();

    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(page.getByRole("dialog")).toBeHidden();
    await expect(
      page.locator("aside").getByRole("heading", { name: "Style presets" }),
    ).toBeVisible();

    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.locator("aside")).toHaveCount(0);
    await expect(dialog).toBeVisible();
  });

  test("start-edge drawer flips to the right in RTL", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await selectSingle(page);

    // Set the writing direction on the loaded document, before opening.
    // An addInitScript assignment runs before the html element exists on
    // navigation and silently never applies, leaving the drawer at the
    // left edge. Setting it here, before opening, is what the logical
    // inset-inline-start placement in main.css resolves against.
    await page.evaluate(() => {
      document.documentElement.setAttribute("dir", "rtl");
    });
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    const trigger = page.getByRole("button", { name: "Open controls" });
    await expect(trigger).toHaveCSS("direction", "rtl");

    await trigger.click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveCSS("direction", "rtl");

    // Logical "start" placement: in RTL the panel hugs the right edge.
    await expect
      .poll(async () => {
        const box = await dialog.boundingBox();
        return box ? Math.round(box.x + box.width) : -1;
      })
      .toBe(390);
    const box = await dialog.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x).toBeGreaterThan(0);

    // Wide layout restores the inline sidebar; returning to narrow
    // restores the same right-edge drawer, still in RTL.
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(page.getByRole("dialog")).toBeHidden();
    await expect(
      page.locator("aside").getByRole("heading", { name: "Style presets" }),
    ).toBeVisible();

    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.locator("aside")).toHaveCount(0);
    await expect(dialog).toBeVisible();
    await expect
      .poll(async () => {
        const box = await dialog.boundingBox();
        return box ? Math.round(box.x + box.width) : -1;
      })
      .toBe(390);
  });
});
