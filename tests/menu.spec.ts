import { expect } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";
import { scenario } from "./parity";

function trigger(root: Locator) {
  return root.locator('[data-q-part="trigger"]').first();
}

function content(root: Locator, index = 0) {
  return root.locator('[data-q-part="content"]').nth(index);
}

function positioner(root: Locator, index = 0) {
  return root.locator('[data-q-part="positioner"]').nth(index);
}

function highlightedText(root: Locator) {
  return root.locator('[data-q-part="item"][data-highlighted]').first();
}

interface CheckedChangeDetail {
  id: string;
  checked: boolean;
  checkedItems: string[];
}

async function openedMenu(page: Page, root: Locator) {
  await trigger(root).click();
  await expect(content(root)).toBeVisible();
  await expect(positioner(root)).toBeVisible();
  await expect(root.locator('[data-q-component="Menu"]')).toHaveAttribute(
    "data-state",
    "open",
  );
}

scenario(
  "Menu",
  "opens on the trigger, skips disabled items with arrows/Home/End/typeahead, selects once and returns focus",
  async ({ page, root, trace }) => {
    await expect(trigger(root)).toHaveText(/File actions/);
    await expect(content(root)).toBeHidden();
    await expect(positioner(root)).toBeHidden();
    await expect(
      root.locator('[data-q-part="item"][data-value="rename"]'),
    ).toHaveAttribute("aria-disabled", "true");

    await openedMenu(page, root);

    await page.keyboard.press("ArrowDown");
    await expect(highlightedText(root)).toHaveText(/New document/);
    await page.keyboard.press("ArrowDown");
    await expect(highlightedText(root)).toHaveText(/Wrap text/);
    await page.keyboard.press("End");
    await expect(highlightedText(root)).toHaveText(/Share/);
    await page.keyboard.press("Home");
    await expect(highlightedText(root)).toHaveText(/New document/);
    await page.keyboard.press("s");
    await expect(highlightedText(root)).toHaveText(/Share/);
    // Zag buffers rapid keystrokes into one search string for 350ms;
    // wait for the buffer to expire so "w" is a fresh typeahead search.
    await page.waitForTimeout(400);
    await page.keyboard.press("w");
    await expect(highlightedText(root)).toHaveText(/Wrap text/);

    await page.keyboard.press("Home");
    await page.keyboard.press("Enter");
    await expect(content(root)).toBeHidden();
    await expect(positioner(root)).toBeHidden();
    await expect(trigger(root)).toBeFocused();

    const selects = (await trace()).filter((event) => event.name === "select");
    expect(selects).toHaveLength(1);
    expect(selects[0].detail).toBe("new");
    const checked = (await trace()).filter(
      (event) => event.name === "checkedChange",
    );
    expect(checked).toHaveLength(0);
    const opens = (await trace()).filter(
      (event) => event.name === "openChange",
    );
    expect(opens.map((event) => event.detail)).toEqual([true, false]);
  },
);

scenario(
  "Menu",
  "toggles checkbox and selects radio exclusively through checkedChange without firing select",
  async ({ page, root, trace }) => {
    await openedMenu(page, root);
    const wrap = root.locator('[data-q-part="item"][data-value="wrap"]');
    const compact = root.locator('[data-q-part="item"][data-value="compact"]');
    const comfortable = root.locator(
      '[data-q-part="item"][data-value="comfortable"]',
    );
    await expect(wrap).toHaveAttribute("aria-checked", "true");
    await expect(comfortable).toHaveAttribute("aria-checked", "true");
    await expect(wrap).toHaveAttribute("role", "menuitemcheckbox");
    await expect(compact).toHaveAttribute("role", "menuitemradio");

    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    await expect(highlightedText(root)).toHaveText(/Wrap text/);
    await page.keyboard.press("Enter");
    await expect(wrap).toHaveAttribute("aria-checked", "false");
    await expect(content(root)).toBeVisible();

    await page.keyboard.press("ArrowDown");
    await expect(highlightedText(root)).toHaveText(/Compact density/);
    await page.keyboard.press("Enter");
    await expect(compact).toHaveAttribute("aria-checked", "true");
    await expect(comfortable).toHaveAttribute("aria-checked", "false");
    await expect(content(root)).toBeVisible();

    const changes = (await trace()).filter(
      (event) => event.name === "checkedChange",
    );
    expect(changes).toHaveLength(2);
    const firstChange = changes[0].detail as CheckedChangeDetail;
    const secondChange = changes[1].detail as CheckedChangeDetail;
    expect(firstChange).toMatchObject({ id: "wrap", checked: false });
    expect(firstChange.checkedItems).toEqual(["comfortable"]);
    expect(secondChange).toMatchObject({ id: "compact", checked: true });
    expect(secondChange.checkedItems).toEqual(
      expect.arrayContaining(["compact"]),
    );
    expect(secondChange.checkedItems).not.toContain("comfortable");

    const selects = (await trace()).filter((event) => event.name === "select");
    expect(selects).toHaveLength(0);

    await page.keyboard.press("Escape");
    await expect(content(root)).toBeHidden();
    await expect(trigger(root)).toBeFocused();
  },
);

scenario(
  "Menu",
  "opens a nested submenu, dismisses it first on Escape, then closes the root and refocuses the trigger",
  async ({ page, root, trace }) => {
    await openedMenu(page, root);
    for (let i = 0; i < 5; i += 1) await page.keyboard.press("ArrowDown");
    await expect(highlightedText(root)).toHaveText(/Export/);
    await expect(content(root, 1)).toBeHidden();

    await page.keyboard.press("ArrowRight");
    await expect(content(root, 1)).toBeVisible();
    await expect(content(root, 0)).toBeVisible();
    await expect(
      content(root, 1)
        .locator('[data-q-part="item"][data-highlighted]')
        .first(),
    ).toHaveText(/Export as PDF/);

    await page.keyboard.press("Escape");
    await expect(content(root, 1)).toBeHidden();
    await expect(positioner(root, 1)).toBeHidden();
    await expect(content(root, 0)).toBeVisible();
    await expect(positioner(root, 0)).toBeVisible();
    await expect(highlightedText(root)).toHaveText(/Export/);

    await page.keyboard.press("Escape");
    await expect(content(root, 0)).toBeHidden();
    await expect(trigger(root)).toBeFocused();
    expect(
      (await trace()).filter((event) => event.name === "select"),
    ).toHaveLength(0);
  },
);

scenario(
  "Menu",
  "in RTL opens the submenu with ArrowLeft and closes it with ArrowRight",
  async ({ page, root }) => {
    await openedMenu(page, root);
    for (let i = 0; i < 5; i += 1) await page.keyboard.press("ArrowDown");
    await expect(highlightedText(root)).toHaveText(/Export/);
    await page.keyboard.press("ArrowLeft");
    await expect(content(root, 1)).toBeVisible();
    await page.keyboard.press("ArrowRight");
    await expect(content(root, 1)).toBeHidden();
    await expect(content(root, 0)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(trigger(root)).toBeFocused();
  },
  { dir: "rtl" },
);

scenario(
  "Menu",
  "honours controlled open and checkedItems updates without firing events for external changes",
  async ({ page, root, trace, update }) => {
    const wrap = root.locator('[data-q-part="item"][data-value="wrap"]');
    await update({ trigger: "Actions", checkedItems: ["wrap"] });
    await expect(trigger(root)).toHaveText(/Actions/);
    await update({ open: true });
    await expect(content(root)).toBeVisible();
    await expect(wrap).toHaveAttribute("aria-checked", "true");
    await expect(
      root.locator('[data-q-part="item"][data-value="comfortable"]'),
    ).toHaveAttribute("aria-checked", "false");

    await content(root).focus();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    await expect(wrap).toHaveAttribute("aria-checked", "true");
    const changes = (await trace()).filter(
      (event) => event.name === "checkedChange",
    );
    expect(changes).toHaveLength(1);
    expect(changes[0].detail).toMatchObject({ id: "wrap", checked: false });

    await update({ checkedItems: [] });
    await expect(wrap).toHaveAttribute("aria-checked", "false");
    expect(
      (await trace()).filter((event) => event.name === "checkedChange"),
    ).toHaveLength(1);

    await update({ open: false });
    await expect(content(root)).toBeHidden();
  },
);
