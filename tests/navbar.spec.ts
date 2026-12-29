import { expect } from "@playwright/test";
import { scenario } from "./parity";

const DESKTOP = { width: 1280, height: 800 };
const MOBILE = { width: 390, height: 844 };

async function focusedInfo(page: {
  evaluate: (fn: () => unknown) => Promise<unknown>;
}): Promise<{ tag: string; text: string; width: number } | null> {
  return (await page.evaluate(() => {
    const active = document.activeElement as HTMLElement | null;
    if (!active || active === document.body) return null;
    const rect = active.getBoundingClientRect();
    return {
      tag: active.tagName,
      text: (active.textContent ?? "").trim(),
      width: rect.width,
    };
  })) as { tag: string; text: string; width: number } | null;
}

scenario(
  "Navbar",
  "marks the current route once, changes routes from primary links and the overflow menu",
  async ({ root, page, events }) => {
    await page.setViewportSize(DESKTOP);
    const bar = root.locator('[data-q-component="Navbar"]');
    await expect(
      bar.locator("a.q-navbar__brand", { hasText: "Quirk" }),
    ).toBeVisible();
    const nav = bar.locator('[data-q-part="nav"]');
    await expect(nav.getByRole("link", { name: "Home" })).toBeVisible();
    await expect(nav.getByRole("link", { name: "Docs" })).toBeVisible();
    await expect(nav.getByRole("link", { name: "Pricing" })).toBeVisible();
    await expect(nav.getByRole("link", { name: "About" })).toHaveCount(0);
    await expect(
      bar.locator('[data-q-part="actions"]').getByRole("link", {
        name: "Sign in",
      }),
    ).toBeVisible();

    const currentVisible = bar.locator('[aria-current="page"]:visible');
    await expect(currentVisible).toHaveCount(1);
    await expect(currentVisible).toHaveText(/Home/);

    await nav.getByRole("link", { name: "Docs" }).click();
    expect(JSON.stringify(await events())).toContain("docs");
    await expect(currentVisible).toHaveCount(1);
    await expect(currentVisible).toHaveText(/Docs/);

    const overflow = bar.locator('[data-q-part="overflow"]');
    await overflow.getByRole("button").first().click();
    const aboutItem = page.getByRole("menuitem", { name: "About" });
    await expect(aboutItem).toBeVisible();
    await aboutItem.click();
    expect(JSON.stringify(await events())).toContain("about");
    await expect(aboutItem).toBeHidden();
    await expect(bar.locator('[aria-current="page"]:visible')).toHaveCount(0);
    await expect(overflow).toHaveAttribute("data-state", "current");
    await expect(overflow.getByRole("button").first()).toContainText("About");
  },
);

scenario(
  "Navbar",
  "mobile drawer mirrors the model, closes on Escape and link activation, and closes on resize to desktop",
  async ({ root, page, events }) => {
    await page.setViewportSize(MOBILE);
    const bar = root.locator('[data-q-component="Navbar"]');
    const nav = bar.locator('[data-q-part="nav"]');
    await expect(nav.getByRole("link", { name: "Home" })).toBeHidden();
    const trigger = bar
      .locator('[data-q-part="mobile"]')
      .getByRole("button")
      .first();
    await expect(trigger).toBeVisible();

    await trigger.click();
    const drawerNav = page.locator('[data-q-part="drawer-nav"]');
    await expect(drawerNav).toBeVisible();
    // The hidden overflow Menu also renders a `content` part, so address the
    // drawer by its dialog role — named by the nav label and containing this
    // drawer-nav — rather than by the shared part name alone.
    const dialog = page
      .getByRole("dialog", { name: "Primary" })
      .filter({ has: drawerNav });
    await expect(dialog).toBeVisible();
    const drawerDescription = dialog.locator('[data-q-part="description"]');
    await expect(drawerDescription).toBeVisible();
    await expect(drawerDescription).toContainText("Primary navigation");
    const describedBy = await dialog.getAttribute("aria-describedby");
    expect(describedBy).toBeTruthy();
    await expect(drawerDescription).toHaveId(describedBy ?? "");
    const labelledBy = await dialog.getAttribute("aria-labelledby");
    expect(labelledBy).toBeTruthy();
    await expect(dialog.locator('[data-q-part="title"]')).toHaveId(
      labelledBy ?? "",
    );
    await expect(dialog.locator('[data-q-part="title"]')).toContainText(
      "Primary",
    );
    for (const name of ["Home", "Docs", "Pricing", "About"]) {
      await expect(drawerNav.getByRole("link", { name })).toBeVisible();
    }
    const drawerCurrent = drawerNav.locator('[aria-current="page"]');
    await expect(drawerCurrent).toHaveCount(1);
    await expect(drawerCurrent).toHaveText(/Home/);
    expect(JSON.stringify(await events())).toContain("true");

    await page.keyboard.press("Escape");
    await expect(drawerNav).toBeHidden();
    await expect(trigger).toBeFocused();
    const afterEscape = await focusedInfo(page);
    expect(afterEscape).not.toBeNull();
    expect(afterEscape?.width).toBeGreaterThan(0);

    await trigger.click();
    await expect(drawerNav).toBeVisible();
    await drawerNav.getByRole("link", { name: "Docs" }).click();
    expect(JSON.stringify(await events())).toContain("docs");
    await expect(drawerNav).toBeHidden();
    const afterLink = await focusedInfo(page);
    expect(afterLink).not.toBeNull();
    expect(afterLink?.width).toBeGreaterThan(0);

    await page.setViewportSize(MOBILE);
    await expect(trigger).toBeVisible();
    await trigger.click();
    await expect(drawerNav).toBeVisible();
    await page.setViewportSize(DESKTOP);
    await expect(drawerNav).toBeHidden();
    await expect(nav.getByRole("link", { name: "Docs" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(nav.getByRole("link", { name: "Docs" })).toBeVisible();
    const afterResize = await focusedInfo(page);
    expect(afterResize).not.toBeNull();
    expect(afterResize?.width).toBeGreaterThan(0);
  },
);

scenario(
  "Navbar",
  "RTL mirrors brand and actions and places the mobile drawer at the inline-start edge",
  async ({ root, page }) => {
    await page.setViewportSize(DESKTOP);
    await page.evaluate(() => {
      document.documentElement.setAttribute("dir", "rtl");
    });
    const bar = root.locator('[data-q-component="Navbar"]');
    await expect(bar).toBeVisible();
    const direction = await bar.evaluate(
      (el) => getComputedStyle(el).direction,
    );
    expect(direction).toBe("rtl");
    const brandBox = await bar.locator("a.q-navbar__brand").boundingBox();
    const actionBox = await bar
      .locator('[data-q-part="actions"] a')
      .first()
      .boundingBox();
    expect(brandBox).not.toBeNull();
    expect(actionBox).not.toBeNull();
    expect(brandBox?.x).toBeGreaterThan(actionBox?.x ?? 0);

    await page.setViewportSize(MOBILE);
    const trigger = bar
      .locator('[data-q-part="mobile"]')
      .getByRole("button")
      .first();
    await expect(trigger).toBeVisible();
    await trigger.click();
    const drawerNav = page.locator('[data-q-part="drawer-nav"]');
    await expect(drawerNav).toBeVisible();
    await expect(
      drawerNav.getByRole("link", { name: "Pricing" }),
    ).toBeVisible();
    const navBox = await drawerNav.boundingBox();
    expect(navBox).not.toBeNull();
    expect((navBox?.x ?? 0) + (navBox?.width ?? 0)).toBeGreaterThan(
      MOBILE.width - 48,
    );
    await page.keyboard.press("Escape");
    await expect(drawerNav).toBeHidden();
    await page.evaluate(() => {
      document.documentElement.removeAttribute("dir");
    });
  },
);

scenario(
  "Navbar",
  "keyboard reaches links and the overflow menu, Escape returns focus, external updates stay silent, disabled links never activate, teardown removes portals",
  async ({ root, page, events, update, destroy }) => {
    await page.setViewportSize(DESKTOP);
    const bar = root.locator('[data-q-component="Navbar"]');
    const nav = bar.locator('[data-q-part="nav"]');
    const docs = nav.getByRole("link", { name: "Docs" });

    let reached = false;
    for (let step = 0; step < 14 && !reached; step += 1) {
      await page.keyboard.press("Tab");
      reached = await docs.evaluate((el) => el === document.activeElement);
    }
    expect(reached).toBe(true);
    await page.keyboard.press("Enter");
    expect(JSON.stringify(await events())).toContain("docs");
    await expect(docs).toHaveAttribute("aria-current", "page");

    const overflow = bar.locator('[data-q-part="overflow"]');
    const overflowButton = overflow.getByRole("button").first();
    await overflowButton.click();
    const aboutItem = page.getByRole("menuitem", { name: "About" });
    await expect(aboutItem).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(aboutItem).toBeHidden();
    await expect(overflowButton).toBeFocused();

    const before = (await events()).length;
    await update({ value: "pricing" });
    await expect(nav.getByRole("link", { name: "Pricing" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect((await events()).length).toBe(before);

    await update({
      links: [
        { value: "home", label: "Home", href: "#home" },
        { value: "docs", label: "Docs", href: "#docs", disabled: true },
        { value: "pricing", label: "Pricing", href: "#pricing" },
      ],
    });
    const disabledDocs = nav.getByRole("link", { name: "Docs" });
    await expect(
      nav.locator('[aria-disabled="true"]', { hasText: "Docs" }),
    ).toBeVisible();
    await expect(disabledDocs).toHaveCount(0);
    const eventCount = (await events()).length;
    await nav.locator('[aria-disabled="true"]').click();
    expect((await events()).length).toBe(eventCount);
    await expect(nav.getByRole("link", { name: "Pricing" })).toHaveAttribute(
      "aria-current",
      "page",
    );

    await destroy();
    await expect(root.locator('[data-q-component="Navbar"]')).toHaveCount(0);
    await expect(page.locator('[data-q-part="drawer-nav"]')).toHaveCount(0);
  },
);
