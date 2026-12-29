import { expect } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";
import { scenario } from "./parity";

function palette(root: Locator): Locator {
  return root.locator('[data-q-component="CommandPalette"]');
}

function part(root: Locator, name: string): Locator {
  return palette(root).locator('[data-q-part="' + name + '"]');
}

async function highlightedId(input: Locator) {
  return (await input.getAttribute("aria-activedescendant")) ?? "";
}

scenario(
  "CommandPalette",
  "opens by trigger, filters by alias, skips disabled while navigating, invokes once with Enter and restores focus",
  async ({ root, page, trace }) => {
    const trigger = part(root, "trigger");
    const dialog = part(root, "dialog");
    const input = part(root, "input");
    await expect(trigger).toHaveText("Open commands");
    await expect(dialog).toBeHidden();
    await trigger.click();
    await expect(dialog).toBeVisible();
    await expect(input).toBeFocused();
    await expect(input).toHaveAttribute("aria-expanded", "true");
    await expect(part(root, "option")).toHaveCount(5);
    await expect.poll(() => highlightedId(input)).toContain("option-new-task");
    await input.fill("mail");
    await expect(part(root, "option")).toHaveCount(1);
    await expect(part(root, "option")).toHaveText(/Go to inbox/);
    await input.fill("");
    await expect(part(root, "option")).toHaveCount(5);
    await page.keyboard.press("ArrowDown");
    await expect
      .poll(() => highlightedId(input))
      .toContain("option-go-library");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    await expect.poll(() => highlightedId(input)).toContain("option-new-task");
    await page.keyboard.press("ArrowUp");
    await expect
      .poll(() => highlightedId(input))
      .toContain("option-toggle-theme");
    await page.keyboard.press("Enter");
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();
    const entries = await trace();
    expect(
      entries.filter((e) => e.name === "invoke").map((e) => e.detail),
    ).toEqual(["toggle-theme"]);
    expect(
      entries.filter((e) => e.name === "openChange").map((e) => e.detail),
    ).toEqual([true, false]);
  },
);

scenario(
  "CommandPalette",
  "shows the empty state, ignores Enter and arrows during IME composition, and closes with Escape",
  async ({ root, page, trace }) => {
    const trigger = part(root, "trigger");
    const dialog = part(root, "dialog");
    const input = part(root, "input");
    await trigger.click();
    await expect(dialog).toBeVisible();
    await input.fill("zzzz-no-match");
    await expect(part(root, "option")).toHaveCount(0);
    await expect(part(root, "empty")).toBeVisible();
    await expect(part(root, "empty")).toHaveText(
      "No commands match your search.",
    );
    await page.keyboard.press("Enter");
    await expect(dialog).toBeVisible();
    await input.fill("");
    await expect(part(root, "option")).toHaveCount(5);
    await input.evaluate((el) =>
      el.dispatchEvent(new Event("compositionstart", { bubbles: true })),
    );
    await page.keyboard.press("ArrowDown");
    await expect.poll(() => highlightedId(input)).toContain("option-new-task");
    await page.keyboard.press("Enter");
    await expect(dialog).toBeVisible();
    await input.evaluate((el) =>
      el.dispatchEvent(new Event("compositionend", { bubbles: true })),
    );
    await page.keyboard.press("ArrowDown");
    await expect
      .poll(() => highlightedId(input))
      .toContain("option-go-library");
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();
    const entries = await trace();
    expect(entries.filter((e) => e.name === "invoke")).toEqual([]);
  },
);

scenario(
  "CommandPalette",
  "opens and closes with its scoped shortcut, ignores editable fields, and resets the query on reopen",
  async ({ root, page, trace }) => {
    const dialog = part(root, "dialog");
    const input = part(root, "input");
    await root.evaluate((el) => {
      const field = document.createElement("input");
      field.type = "text";
      field.setAttribute("aria-label", "Notes");
      el.appendChild(field);
    });
    const notes = root.locator('input[aria-label="Notes"]');
    await notes.focus();
    await page.keyboard.press("Control+k");
    await expect(dialog).toBeHidden();
    await notes.evaluate((el) => el.blur());
    await page.keyboard.press("Control+k");
    await expect(dialog).toBeVisible();
    await expect(input).toBeFocused();
    await input.fill("mail");
    await expect(part(root, "option")).toHaveCount(1);
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await page.keyboard.press("Control+k");
    await expect(dialog).toBeVisible();
    await expect(input).toHaveValue("");
    await expect(part(root, "option")).toHaveCount(5);
    await page.keyboard.press("Control+k");
    await expect(dialog).toBeHidden();
    const entries = await trace();
    expect(
      entries.filter((e) => e.name === "openChange").map((e) => e.detail),
    ).toEqual([true, false, true, false]);
    expect(entries.filter((e) => e.name === "invoke")).toEqual([]);
  },
);

scenario(
  "CommandPalette",
  "invokes a clicked option once, ignores disabled options, and closes on outside click",
  async ({ root, page, trace }) => {
    const trigger = part(root, "trigger");
    const dialog = part(root, "dialog");
    await trigger.click();
    await expect(dialog).toBeVisible();
    await part(root, "option")
      .filter({ hasText: "Archive completed" })
      .click({ force: true });
    await expect(dialog).toBeVisible();
    expect((await trace()).filter((e) => e.name === "invoke")).toEqual([]);
    await part(root, "option").filter({ hasText: "Go to library" }).click();
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();
    expect(
      (await trace()).filter((e) => e.name === "invoke").map((e) => e.detail),
    ).toEqual(["go-library"]);
    await trigger.click();
    await expect(dialog).toBeVisible();
    await page.mouse.click(8, 8);
    await expect(dialog).toBeHidden();
    expect(
      (await trace()).filter((e) => e.name === "invoke").map((e) => e.detail),
    ).toEqual(["go-library"]);
  },
);

scenario(
  "CommandPalette",
  "honors controlled open updates without events, replaces commands, and blocks shortcuts while disabled",
  async ({ root, page, trace, update }) => {
    const trigger = part(root, "trigger");
    const dialog = part(root, "dialog");
    await update({ open: true });
    await expect(dialog).toBeVisible();
    expect((await trace()).filter((e) => e.name === "openChange")).toEqual([]);
    await update({ open: false });
    await expect(dialog).toBeHidden();
    expect((await trace()).filter((e) => e.name === "openChange")).toEqual([]);
    await update({ commands: [{ id: "only", label: "Only command" }] });
    await update({ open: true });
    await expect(dialog).toBeVisible();
    await expect(part(root, "option")).toHaveCount(1);
    await expect(part(root, "option")).toHaveText(/Only command/);
    await update({ open: false });
    await expect(dialog).toBeHidden();
    expect((await trace()).filter((e) => e.name === "openChange")).toEqual([]);
    await update({ disabled: true });
    await expect(trigger).toBeDisabled();
    await page.keyboard.press("Control+k");
    await expect(dialog).toBeHidden();
    await update({ disabled: false });
    await expect(trigger).toBeEnabled();
  },
);

scenario(
  "CommandPalette",
  "traps focus while open, releases it on close, and unregisters shortcuts on destroy",
  async ({ root, page, destroy }) => {
    const trigger = part(root, "trigger");
    const dialog = part(root, "dialog");
    const input = part(root, "input");
    const close = part(root, "close");
    await trigger.focus();
    await trigger.click();
    await expect(dialog).toBeVisible();
    await expect(input).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(close).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(input).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();
    await page.keyboard.press("Tab");
    const activePart = await page.evaluate(() => {
      const active = document.activeElement as HTMLElement | null;
      return active?.getAttribute("data-q-part") ?? active?.tagName ?? "";
    });
    expect(activePart).not.toBe("input");
    expect(activePart).not.toBe("close");
    await destroy();
    await expect(palette(root)).toHaveCount(0);
    await page.keyboard.press("Control+k");
    await expect(palette(root)).toHaveCount(0);
  },
);
