import { expect, type Locator } from "@playwright/test";
import { scenario } from "./parity";
import type * as OverlayCore from "../core/widgets/overlay";

const panelOf = (root: Locator): Locator =>
  root.locator('[data-q-part="panel"]');
const triggerOf = (root: Locator): Locator =>
  root.locator('[data-q-part="trigger"]');

scenario(
  "Overlay",
  "opens by default, toggles from the trigger and close button, Escape closes and restores focus",
  async ({ root, page, events, destroy }) => {
    const panel = panelOf(root);
    const trigger = triggerOf(root);
    await expect(panel).toBeVisible();
    await expect(trigger).toHaveAttribute("aria-expanded", "true");
    await expect(trigger).toHaveAttribute("aria-controls", /-panel$/);
    await expect(panel).toHaveAttribute("aria-labelledby", /-title$/);
    expect(await events()).toEqual([]);
    await expect(root.locator('[data-q-part="close"]')).toBeFocused();

    await root.locator('[data-q-part="close"]').click();
    await expect(panel).toHaveCount(0);
    await expect(trigger).toBeFocused();
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect((await events()).filter((entry) => entry === false)).toHaveLength(1);

    await trigger.click();
    await expect(panel).toBeVisible();
    expect((await events()).filter((entry) => entry === true)).toHaveLength(1);

    await page.keyboard.press("Escape");
    await expect(panel).toHaveCount(0);
    await expect(trigger).toBeFocused();

    await destroy();
    await expect(root.locator(".q-overlay-host")).toHaveCount(0);
    await expect(panelOf(root)).toHaveCount(0);
  },
  {
    label: "Details",
    title: "Details panel",
    children: "Extra context about this item.",
    defaultOpen: true,
  },
);

scenario(
  "Overlay",
  "modal locks scroll and traps Tab; nested popover in a second themed root closes first on Escape",
  async ({ root, page, destroy }) => {
    const panel = panelOf(root);
    const trigger = triggerOf(root);
    await expect(panel).toBeVisible();
    await expect(panel).toHaveAttribute("aria-modal", "true");
    const overflowLocked = await page.evaluate(
      () => document.documentElement.style.overflow,
    );
    expect(overflowLocked).toBe("hidden");

    await page.keyboard.press("Tab");
    await expect(root.locator('[data-q-part="close"]')).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(root.locator('[data-q-part="close"]')).toBeFocused();

    const inner = await root.evaluate(async (el) => {
      // Dynamic import is required: the host must load in the browser page,
      // which a static Node-side import in this spec cannot do. The dist
      // URL is the exact module the adapters resolve for
      // "@zpyoung/quirk-core", so inner and outer layers share one stack.
      const coreUrl: string = "/core/dist/index.js";
      const core = (await import(
        /* @vite-ignore */ coreUrl
      )) as unknown as typeof OverlayCore;
      const body = el.querySelector('[data-q-part="body"]') as HTMLElement;
      const themed = document.createElement("div");
      themed.className = "q-ui";
      themed.style.setProperty("--surface", "rgb(18, 52, 86)");
      const innerTrigger = document.createElement("button");
      innerTrigger.type = "button";
      innerTrigger.id = "inner-trigger";
      innerTrigger.textContent = "Inner";
      themed.appendChild(innerTrigger);
      body.appendChild(themed);
      themed.dataset.innerEscapes = "0";
      const handle = core.acquireOverlay(innerTrigger, {
        modal: false,
        restoreFocus: true,
        onEscape: () => {
          themed.dataset.innerEscapes = String(
            Number(themed.dataset.innerEscapes ?? 0) + 1,
          );
          handle.destroy();
          themed.querySelector("[data-inner-panel]")?.remove();
        },
      });
      (themed as unknown as { __handle?: OverlayCore.OverlayHandle }).__handle =
        handle;
      const innerPanel = document.createElement("div");
      innerPanel.dataset.innerPanel = "";
      innerPanel.className = "q-overlay__panel";
      innerPanel.textContent = "Inner popover";
      const innerButton = document.createElement("button");
      innerButton.type = "button";
      innerButton.textContent = "Inner action";
      innerPanel.appendChild(innerButton);
      handle.element.appendChild(innerPanel);
      core.placeOverlay(innerTrigger, handle.element, {
        placement: "bottom",
      });
      innerButton.focus();
      return {
        isTop: handle.isTop(),
        background: getComputedStyle(innerPanel).backgroundColor,
      };
    });
    expect(inner.isTop).toBe(true);
    expect(inner.background).toBe("rgb(18, 52, 86)");
    await expect(page.locator("[data-inner-panel]")).toBeVisible();

    await page.keyboard.press("Escape");
    await expect(page.locator("[data-inner-panel]")).toHaveCount(0);
    await expect(panel).toBeVisible();
    const afterInnerEscape = await page.evaluate(() => ({
      escapes: Number(
        document
          .querySelector("[data-inner-escapes]")
          ?.getAttribute("data-inner-escapes") ?? -1,
      ),
      activeId: (document.activeElement as HTMLElement | null)?.id ?? "",
      overflow: document.documentElement.style.overflow,
    }));
    expect(afterInnerEscape.escapes).toBe(1);
    expect(afterInnerEscape.activeId).toBe("inner-trigger");
    expect(afterInnerEscape.overflow).toBe("hidden");

    await page.keyboard.press("Escape");
    await expect(panel).toHaveCount(0);
    const afterOuterEscape = await page.evaluate(() => ({
      activePart:
        (document.activeElement as HTMLElement | null)?.dataset.qPart ?? "",
      overflow: document.documentElement.style.overflow,
    }));
    expect(afterOuterEscape.activePart).toBe("trigger");
    expect(afterOuterEscape.overflow).toBe("");

    await page.evaluate(() => {
      const themed = document.querySelector("[data-inner-escapes]");
      const handle = (
        themed as unknown as { __handle?: OverlayCore.OverlayHandle } | null
      )?.__handle;
      handle?.destroy();
    });
    await destroy();
    await expect(root.locator(".q-overlay-host")).toHaveCount(0);
  },
  {
    label: "Details",
    title: "Modal panel",
    children: "Modal body.",
    defaultOpen: true,
    modal: true,
  },
);

scenario(
  "Overlay",
  "controlled updates never emit, user requests emit once, and outside presses request close",
  async ({ root, page, update, events }) => {
    const panel = panelOf(root);
    await expect(panel).toBeVisible();
    await update({ open: false });
    await expect(panel).toHaveCount(0);
    expect(await events()).toEqual([]);
    await update({ open: true });
    await expect(panel).toBeVisible();
    expect(await events()).toEqual([]);

    await triggerOf(root).click();
    expect((await events()).filter((entry) => entry === false)).toHaveLength(1);
    await expect(panel).toBeVisible();
    await update({ open: false });
    await expect(panel).toHaveCount(0);

    await update({ open: true });
    await expect(panel).toBeVisible();
    await page.mouse.click(8, 8);
    expect((await events()).filter((entry) => entry === false)).toHaveLength(2);
  },
  {
    label: "Details",
    title: "Controlled panel",
    children: "Controlled body.",
    defaultOpen: true,
  },
);

scenario(
  "Overlay",
  "flips placement for an off-screen anchor and removes the portal host on destroy",
  async ({ root, page, destroy }) => {
    await page.evaluate(() => {
      const fixtureRoot = document.getElementById(
        "q-fixture-root",
      ) as HTMLElement;
      fixtureRoot.style.marginTop = `${window.innerHeight + 200}px`;
      const trigger = fixtureRoot.querySelector(
        '[data-q-part="trigger"]',
      ) as HTMLButtonElement;
      trigger.click();
    });
    const slot = root.locator('[data-q-part="slot"]');
    await expect(slot).toHaveAttribute("data-placement", "top");
    const rect = await panelOf(root).evaluate((el) => {
      const box = el.getBoundingClientRect();
      return { top: box.top, bottom: box.bottom, height: box.height };
    });
    expect(rect.top).toBeGreaterThanOrEqual(0);
    expect(rect.bottom).toBeLessThanOrEqual(800);

    await destroy();
    await expect(root.locator(".q-overlay-host")).toHaveCount(0);
    await page.evaluate(() => {
      const fixtureRoot = document.getElementById(
        "q-fixture-root",
      ) as HTMLElement;
      fixtureRoot.style.marginTop = "";
    });
  },
  {
    label: "Details",
    title: "Offscreen panel",
    children: "Offscreen body.",
    defaultOpen: false,
  },
);

scenario(
  "Overlay",
  "destroying after the trigger was removed cleans the portal and restores scroll",
  async ({ root, page, destroy }) => {
    await expect(panelOf(root)).toBeVisible();
    await root.evaluate((el) => {
      el.querySelector('[data-q-part="trigger"]')?.remove();
    });
    await destroy();
    await expect(root.locator(".q-overlay-host")).toHaveCount(0);
    await expect(panelOf(root)).toHaveCount(0);
    const overflow = await page.evaluate(
      () => document.documentElement.style.overflow,
    );
    expect(overflow).toBe("");
  },
  {
    label: "Details",
    title: "Teardown panel",
    children: "Teardown body.",
    defaultOpen: true,
    modal: true,
  },
);
