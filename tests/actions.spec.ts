import { expect } from "@playwright/test";
import { scenario } from "./parity";

scenario(
  "IconButton",
  "renders a labeled square close action, activates once per pointer Enter and Space, and honours variant icon and disabled",
  async ({ root, page, target, handle, trace, update }) => {
    const button = root.locator('[data-q-component="IconButton"]').first();
    await expect(button).toHaveCount(1);
    expect(await button.evaluate((el) => el.tagName)).toBe("BUTTON");
    await expect(button).toHaveAttribute("type", "button");
    await expect(button).toHaveAttribute("aria-label", "Close dialog");
    await expect(button).toHaveClass(/q-button-secondary/);
    await expect(button).toHaveClass(/q-icon-button/);
    await expect(
      root.getByRole("button", { name: "Close dialog" }),
    ).toBeVisible();

    const icon = button.locator('[data-q-part="icon"]').first();
    await expect(icon).toHaveAttribute("aria-hidden", "true");
    await expect(icon.locator("svg")).toHaveCount(1);
    await expect(icon.locator("svg")).toBeVisible();

    const box = await button.boundingBox();
    expect(box).toBeTruthy();
    expect(Math.abs(box!.width - 32)).toBeLessThanOrEqual(1);
    expect(Math.abs(box!.width - box!.height)).toBeLessThanOrEqual(1);

    await root.evaluate((el) => {
      el.style.setProperty("--button-icon", "none");
    });
    const iconDisplay = await icon.evaluate(
      (el) => getComputedStyle(el).display,
    );
    expect(iconDisplay).not.toBe("none");
    await expect(icon.locator("svg")).toBeVisible();
    await root.evaluate((el) => {
      el.style.removeProperty("--button-icon");
    });

    await root.evaluate(() => {
      (document.activeElement as HTMLElement | null)?.blur?.();
    });
    await page.keyboard.press("Tab");
    await expect(button).toBeFocused();
    const outline = await button.evaluate((el) => {
      const cs = getComputedStyle(el);
      return { style: cs.outlineStyle, width: cs.outlineWidth };
    });
    expect(outline.style).not.toBe("none");
    expect(outline.width).not.toBe("0px");

    expect(await trace()).toHaveLength(0);
    await button.click();
    const afterClick = (await trace()).length;
    expect(afterClick).toBeGreaterThan(0);
    await button.click();
    expect((await trace()).length).toBe(afterClick * 2);

    await page.keyboard.press("Enter");
    expect((await trace()).length).toBe(afterClick * 3);
    await page.keyboard.press("Space");
    expect((await trace()).length).toBe(afterClick * 4);

    await update({ close: false, icon: "⚙", variant: "danger" });
    await expect(button).toHaveClass(/q-button-danger/);
    await expect(icon).toHaveText("⚙");
    await expect(button).toHaveAttribute("aria-label", "Close dialog");

    if (target !== "react") {
      const jsHandle = await handle();
      await page.evaluate((hd: any) => {
        const span = document.createElement("span");
        span.className = "node-icon";
        span.textContent = "◆";
        hd.update({ icon: span });
      }, jsHandle as any);
      await expect(button.locator(".node-icon")).toHaveText("◆");
    }

    const beforeDisabled = (await trace()).length;
    await update({ disabled: true });
    await expect(button).toBeDisabled();
    await button.evaluate((el) => (el as HTMLButtonElement).click());
    await page.keyboard.press("Enter");
    expect((await trace()).length).toBe(beforeDisabled);
    await update({ disabled: false });
    await expect(button).toBeEnabled();
    await button.click();
    expect((await trace()).length).toBeGreaterThan(beforeDisabled);

    const formType = await button.evaluate((el) => {
      const form = document.createElement("form");
      el.parentNode?.insertBefore(form, el);
      form.appendChild(el);
      return (el as HTMLButtonElement).type;
    });
    expect(formType).toBe("button");
  },
  { label: "Close dialog", close: true, variant: "secondary" },
);

scenario(
  "IconButton",
  "pending suppresses duplicate activation once, keeps focus and width, and restores icon aria and disabled state",
  async ({ root, page, trace, update }) => {
    const button = root.locator('[data-q-component="IconButton"]').first();
    await expect(button).toHaveAttribute("aria-label", "Save changes");
    await expect(button.locator('[data-q-part="icon"]')).toHaveText("★");
    expect(await trace()).toHaveLength(0);
    await button.click();
    const perPress = (await trace()).length;
    expect(perPress).toBeGreaterThan(0);

    await button.focus();
    await expect(button).toBeFocused();
    const widthBefore = (await button.boundingBox())!.width;

    await update({ pending: true });
    const atPending = (await trace()).length;
    await expect(button).toHaveAttribute("data-state", "pending");
    await expect(button).toHaveAttribute("aria-busy", "true");
    await expect(button).toHaveAttribute("aria-disabled", "true");
    // Pending sets aria-disabled, which Playwright's toBeEnabled treats
    // as disabled; the native disabled state must stay untouched so the
    // button keeps focus. Assert that directly instead.
    expect(
      await button.evaluate((el) => (el as HTMLButtonElement).disabled),
    ).toBe(false);
    expect(await button.getAttribute("disabled")).toBeNull();
    await expect(button).toBeFocused();
    await expect(button).toHaveAttribute("aria-label", "Loading: Save changes");
    await expect(
      root.getByRole("button", { name: "Loading: Save changes" }),
    ).toBeVisible();
    const spinner = button.locator('[data-q-part="spinner"]').first();
    await expect(spinner).toHaveClass(/q-spinner/);
    await expect(spinner).toHaveClass(/q-button-icon/);
    await expect(spinner).toHaveAttribute("aria-hidden", "true");
    await expect(button.locator('[data-q-part="icon"]')).toHaveCount(0);
    const loadingCount = await button.evaluate(
      (el) => el.textContent?.split("Loading:").length ?? 0,
    );
    expect(loadingCount).toBe(2);
    const widthPending = (await button.boundingBox())!.width;
    expect(Math.abs(widthPending - widthBefore)).toBeLessThanOrEqual(1);

    // Force past the aria-disabled enabled check; the pending handler
    // still suppresses the activation.
    await button.click({ force: true });
    await page.keyboard.press("Enter");
    await page.keyboard.press("Space");
    expect((await trace()).length).toBe(atPending);

    await update({ pending: false });
    expect((await trace()).length).toBe(atPending);
    await expect(button).toHaveAttribute("aria-label", "Save changes");
    expect(await button.getAttribute("aria-busy")).toBeNull();
    expect(await button.getAttribute("aria-disabled")).toBeNull();
    expect(await button.getAttribute("data-state")).toBeNull();
    await expect(button.locator('[data-q-part="spinner"]')).toHaveCount(0);
    await expect(button.locator('[data-q-part="icon"]')).toHaveText("★");
    await button.click();
    expect((await trace()).length).toBe(atPending + perPress);

    await update({ disabled: true, pending: true });
    await expect(button).toBeDisabled();
    await expect(button).toHaveAttribute("aria-disabled", "true");
    const atDisabledPending = (await trace()).length;
    await button.evaluate((el) => (el as HTMLButtonElement).click());
    expect((await trace()).length).toBe(atDisabledPending);
    await update({ pending: false });
    await expect(button).toBeDisabled();
    expect(await button.getAttribute("aria-busy")).toBeNull();
    expect(await button.getAttribute("aria-disabled")).toBeNull();
    expect(await button.getAttribute("data-state")).toBeNull();
    await update({ disabled: false });
    await expect(button).toBeEnabled();
    await button.click();
    expect((await trace()).length).toBe(atDisabledPending + perPress);
  },
  {
    label: "Save changes",
    icon: "★",
    close: false,
    pending: false,
    variant: "primary",
  },
);

scenario(
  "IconButton",
  "fails instead of rendering without an accessible name",
  async ({ root, target, update }) => {
    const button = root.locator('[data-q-component="IconButton"]').first();
    await expect(button).toHaveAttribute("aria-label", "Close dialog");
    if (target === "react") {
      await update({ label: "   " }).catch(() => undefined);
      await expect
        .poll(
          async () => root.locator('[data-q-component="IconButton"]').count(),
          { timeout: 5000 },
        )
        .toBe(0);
    } else {
      await expect(update({ label: "" })).rejects.toThrow(/label/);
      await expect(button).toHaveAttribute("aria-label", "Close dialog");
    }
  },
  { label: "Close dialog", close: true },
);

scenario(
  "IconButton",
  "tears down cleanly on destroy",
  async ({ root, destroy }) => {
    await expect(root.locator('[data-q-component="IconButton"]')).toHaveCount(
      1,
    );
    await destroy();
    await expect(root.locator('[data-q-component="IconButton"]')).toHaveCount(
      0,
    );
    await destroy();
  },
  { label: "Dismiss notice", close: true },
);

scenario(
  "Spinner",
  "announces named loading once, switches to decorative mode, and sizes from tokens",
  async ({ root, update }) => {
    const spinner = root.locator('[data-q-component="Spinner"]').first();
    await expect(spinner).toHaveCount(1);
    expect(await spinner.evaluate((el) => el.tagName)).toBe("SPAN");
    await expect(spinner).toHaveClass(/q-spinner-md/);
    await expect(spinner).toHaveAttribute("role", "status");
    await expect(spinner).toHaveAttribute("aria-label", "Loading releases");
    expect(await spinner.getAttribute("aria-hidden")).toBeNull();
    await expect(
      root.getByRole("status", { name: "Loading releases" }),
    ).toBeVisible();
    await expect(root.locator('[role="status"]')).toHaveCount(1);
    // The spinner rotates, so boundingBox() returns the axis-aligned
    // rect of the rotated box; offsetWidth/offsetHeight are the
    // intrinsic layout size this assertion is about.
    let box = await spinner.evaluate((el) => ({
      width: el instanceof HTMLElement ? el.offsetWidth : 0,
      height: el instanceof HTMLElement ? el.offsetHeight : 0,
    }));
    expect(Math.abs(box.width - 16)).toBeLessThanOrEqual(1);
    expect(Math.abs(box.width - box.height)).toBeLessThanOrEqual(1);

    await update({ decorative: true });
    await expect(spinner).toHaveAttribute("aria-hidden", "true");
    expect(await spinner.getAttribute("role")).toBeNull();
    expect(await spinner.getAttribute("aria-label")).toBeNull();
    await expect(root.locator('[role="status"]')).toHaveCount(0);
    await expect(spinner).toBeVisible();

    await update({ decorative: false, size: "lg" });
    await expect(spinner).toHaveClass(/q-spinner-lg/);
    await expect(spinner).toHaveAttribute("role", "status");
    await expect(spinner).toHaveAttribute("aria-label", "Loading releases");
    box = await spinner.evaluate((el) => ({
      width: el instanceof HTMLElement ? el.offsetWidth : 0,
      height: el instanceof HTMLElement ? el.offsetHeight : 0,
    }));
    expect(Math.abs(box.width - 24)).toBeLessThanOrEqual(1);

    await update({ size: "sm" });
    await expect(spinner).toHaveClass(/q-spinner-sm/);
    box = await spinner.evaluate((el) => ({
      width: el instanceof HTMLElement ? el.offsetWidth : 0,
      height: el instanceof HTMLElement ? el.offsetHeight : 0,
    }));
    expect(Math.abs(box.width - 12)).toBeLessThanOrEqual(1);

    await update({ size: "huge" });
    await expect(spinner).toHaveClass(/q-spinner-md/);
    box = await spinner.evaluate((el) => ({
      width: el instanceof HTMLElement ? el.offsetWidth : 0,
      height: el instanceof HTMLElement ? el.offsetHeight : 0,
    }));
    expect(Math.abs(box.width - 16)).toBeLessThanOrEqual(1);

    await update({ label: "" });
    await expect(spinner).toHaveAttribute("aria-hidden", "true");
    expect(await spinner.getAttribute("role")).toBeNull();
    await expect(root.locator('[role="status"]')).toHaveCount(0);
  },
  { label: "Loading releases", size: "md" },
);

scenario(
  "Spinner",
  "is a still visible indicator under reduced motion",
  async ({ root, page }) => {
    const spinner = root.locator('[data-q-component="Spinner"]').first();
    await expect(spinner).toBeVisible();
    await page.emulateMedia({ reducedMotion: "reduce" });
    const motion = await spinner.evaluate((el) => {
      const cs = getComputedStyle(el);
      return { animationName: cs.animationName, width: cs.width };
    });
    expect(motion.animationName).toBe("none");
    expect(motion.width).toBe("16px");
    await expect(spinner).toBeVisible();
  },
  { label: "Loading releases", size: "md" },
);

scenario(
  "Spinner",
  "tears down cleanly on destroy",
  async ({ root, destroy }) => {
    await expect(root.locator('[data-q-component="Spinner"]')).toHaveCount(1);
    await destroy();
    await expect(root.locator('[data-q-component="Spinner"]')).toHaveCount(0);
    await destroy();
  },
  { label: "Loading releases" },
);
