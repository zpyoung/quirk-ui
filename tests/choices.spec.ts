import type { Locator } from "@playwright/test";
import { expect, scenario } from "./parity";

async function wrapInForm(root: Locator, component: string): Promise<void> {
  await root.evaluate((el, name) => {
    const comp = el.querySelector(`[data-q-component="${name}"]`);
    if (!comp || comp.closest("form")) return;
    const form = document.createElement("form");
    form.addEventListener("submit", (event) => event.preventDefault());
    comp.parentElement?.insertBefore(form, comp);
    form.appendChild(comp);
  }, component);
}

async function formEntries(
  root: Locator,
  component: string,
): Promise<[string, string][]> {
  return root.evaluate((el, name) => {
    const comp = el.querySelector(`[data-q-component="${name}"]`);
    const form = comp?.closest("form");
    if (!form) return [];
    return Array.from(new FormData(form).entries()).map(
      ([key, value]) => [key, String(value)] as [string, string],
    );
  }, component);
}

async function fruitEntries(root: Locator, component: string) {
  return (await formEntries(root, component)).filter(
    ([key]) => key === "fruit",
  );
}

scenario(
  "Combobox",
  "keyboard, IME-safe Enter, pointer and clear select a key that submits once; free typing submits nothing",
  async ({ root, page, events, trace }) => {
    await wrapInForm(root, "Combobox");
    const input = root.locator('[data-q-part="input"]');
    const items = root.locator('[data-q-part="item"]');
    await expect(input).toHaveValue("Apple");
    expect(await fruitEntries(root, "Combobox")).toEqual([["fruit", "apple"]]);

    await input.click();
    await input.fill("ap");
    await expect(items).toHaveCount(2);
    await expect(
      root.locator('[data-q-part="item"][data-value="carrot"]'),
    ).toHaveCount(0);
    const traceNames = (await trace()).map((entry) => entry.name);
    expect(traceNames).toContain("inputValueChange");
    expect(traceNames).not.toContain("inputChange");
    await page.keyboard.press("ArrowDown");
    await expect(
      root.locator('[data-q-part="item"][data-highlighted]'),
    ).toHaveText("Apricot");

    await input.dispatchEvent("keydown", { key: "Enter", isComposing: true });
    await expect(root.locator('[data-q-part="content"]')).toBeVisible();
    await expect(input).toHaveValue("ap");

    await page.keyboard.press("Enter");
    await expect(input).toHaveValue("Apricot");
    expect(await fruitEntries(root, "Combobox")).toEqual([
      ["fruit", "apricot"],
    ]);
    expect(JSON.stringify(await events())).toContain("apricot");

    await input.fill("zzz");
    expect(await fruitEntries(root, "Combobox")).toEqual([["fruit", ""]]);
    await page.keyboard.press("Escape");
    await expect(root.locator('[data-q-part="content"]')).toBeHidden();
    await page.keyboard.press("Escape");
    await expect(input).toHaveValue("Apricot");

    await input.fill("car");
    await root.locator('[data-q-part="item"][data-value="carrot"]').click();
    await expect(input).toHaveValue("Carrot");
    expect(await fruitEntries(root, "Combobox")).toEqual([["fruit", "carrot"]]);

    await input.fill("cuc");
    // Disabled option: force the click past Playwright's enabled check
    // to prove the click itself is a no-op in the widget.
    await root
      .locator('[data-q-part="item"][data-value="cucumber"]')
      .click({ force: true });
    await expect(input).toHaveValue("cuc");
    expect(await fruitEntries(root, "Combobox")).toEqual([["fruit", ""]]);

    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await root.locator('[data-q-part="clearTrigger"]').click();
    await expect(input).toHaveValue("");
    expect(await fruitEntries(root, "Combobox")).toEqual([["fruit", ""]]);
  },
);

scenario(
  "Combobox",
  "externally supplied results and loading never show stale filtered items; external value and disabled updates apply",
  async ({ root, page, update }) => {
    const input = root.locator('[data-q-part="input"]');
    const items = root.locator('[data-q-part="item"]');
    await input.click();
    await input.fill("ap");
    await expect(items).toHaveCount(2);

    await update({ loading: true });
    await expect(root.locator('[data-q-part="loading"]')).toBeVisible();
    await expect(root.locator('[data-q-part="loading"]')).toHaveText(
      "Loading…",
    );
    await expect(root.locator('[data-q-part="empty"]')).toHaveCount(0);

    await update({
      loading: false,
      options: [
        { value: "apricot", label: "Apricot" },
        { value: "banana", label: "Banana" },
      ],
    });
    await expect(root.locator('[data-q-part="loading"]')).toHaveCount(0);
    await expect(items).toHaveCount(1);
    await expect(items.first()).toHaveText(/Apricot/);

    await input.fill("ban");
    await expect(items).toHaveCount(1);
    await expect(items.first()).toHaveText(/Banana/);

    await input.fill("nothingmatches");
    await expect(root.locator('[data-q-part="empty"]')).toBeVisible();
    await expect(root.locator('[data-q-part="empty"]')).toHaveText(
      "No results",
    );
    await page.keyboard.press("Escape");

    await update({ value: "banana" });
    await expect(input).toHaveValue("Banana");

    await update({ disabled: true });
    await expect(input).toBeDisabled();
    await update({ disabled: false });
    await expect(input).toBeEnabled();
  },
);

scenario(
  "Select",
  "keyboard selection submits the key, groups render, form reset restores the default and disabled updates block opening",
  async ({ root, page, events, update }) => {
    await wrapInForm(root, "Select");
    const trigger = root.locator('[data-q-part="trigger"]');
    const content = root.locator('[data-q-part="content"]');
    await expect(root.locator('[data-q-part="valueText"]')).toHaveText("Apple");
    expect(await fruitEntries(root, "Select")).toEqual([["fruit", "apple"]]);

    await trigger.click();
    await expect(content).toBeVisible();
    await expect(root.locator('[data-q-part="item"]')).toHaveCount(4);
    await expect(root.locator('[data-q-part="itemGroupLabel"]')).toHaveCount(2);
    await expect(
      root.locator('[data-q-part="itemGroupLabel"]').first(),
    ).toHaveText("Fruit");

    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    await expect(root.locator('[data-q-part="valueText"]')).toHaveText(
      "Apricot",
    );
    expect(await fruitEntries(root, "Select")).toEqual([["fruit", "apricot"]]);
    expect(JSON.stringify(await events())).toContain("apricot");

    await trigger.click();
    await page.keyboard.press("Escape");
    await expect(content).toBeHidden();

    await trigger.click();
    await root.locator('[data-q-part="item"][data-value="carrot"]').click();
    await expect(root.locator('[data-q-part="valueText"]')).toHaveText(
      "Carrot",
    );

    await root.evaluate(() => {
      const comp = document.querySelector('[data-q-component="Select"]');
      comp?.closest("form")?.reset();
    });
    await expect(root.locator('[data-q-part="valueText"]')).toHaveText("Apple");
    expect(await fruitEntries(root, "Select")).toEqual([["fruit", "apple"]]);

    await update({ disabled: true });
    await expect(trigger).toBeDisabled();
    await trigger.click({ force: true });
    await expect(content).toBeHidden();
    await update({ disabled: false });
    await expect(trigger).toBeEnabled();
  },
);

scenario(
  "Select",
  "multiple selection, duplicate labels with distinct keys, disabled and dynamically removed choices stay consistent",
  async ({ root, page, events, update }) => {
    await wrapInForm(root, "Select");
    const trigger = root.locator('[data-q-part="trigger"]');
    const valueText = root.locator('[data-q-part="valueText"]');
    const item = (value: string) =>
      root.locator(`[data-q-part="item"][data-value="${value}"]`);
    await expect(valueText).toHaveText("Choose fruit");

    await trigger.click();
    await item("apple").click();
    await expect(root.locator('[data-q-part="content"]')).toBeVisible();
    await item("apricot").click();
    await page.keyboard.press("Escape");
    await expect(valueText).toHaveText("Apple, Apricot");
    expect(await fruitEntries(root, "Select")).toEqual([
      ["fruit", "apple"],
      ["fruit", "apricot"],
    ]);
    expect(JSON.stringify(await events())).toContain('"apricot"');

    await update({
      options: [
        { value: "apple", label: "Apple", group: "Orchard" },
        { value: "apple-2", label: "Apple", group: "Orchard" },
        { value: "pear", label: "Pear", group: "Orchard", disabled: true },
      ],
    });
    await expect(valueText).toHaveText("Apple");
    expect(await fruitEntries(root, "Select")).toEqual([["fruit", "apple"]]);

    await trigger.click();
    await expect(item("pear")).toHaveAttribute("aria-disabled", "true");
    // Disabled option: force past the enabled check; the click is a no-op.
    await item("pear").click({ force: true });
    await page.keyboard.press("Escape");
    await expect(valueText).toHaveText("Apple");

    await trigger.click();
    await expect(item("apple-2")).toBeVisible();
    await item("apple-2").click();
    await page.keyboard.press("Escape");
    await expect(valueText).toHaveText("Apple, Apple");
    expect(await fruitEntries(root, "Select")).toEqual([
      ["fruit", "apple"],
      ["fruit", "apple-2"],
    ]);

    await update({
      options: [
        { value: "apple", label: "Apple", group: "Orchard" },
        { value: "pear", label: "Pear", group: "Orchard", disabled: true },
      ],
    });
    await expect(valueText).toHaveText("Apple");
    expect(await fruitEntries(root, "Select")).toEqual([["fruit", "apple"]]);

    await root.locator('[data-q-part="clearTrigger"]').click();
    await expect(valueText).toHaveText("Choose fruit");
    expect(await fruitEntries(root, "Select")).toEqual([]);
  },
  { multiple: true, defaultValue: [] },
);
