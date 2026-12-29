import { expect } from "@playwright/test";
import type { Locator } from "@playwright/test";
import { scenario } from "./parity";

async function addForm(root: Locator): Promise<void> {
  await root.evaluate((el) => {
    if (!document.getElementById("number-form")) {
      const form = document.createElement("form");
      form.id = "number-form";
      el.appendChild(form);
    }
  });
}

async function formEntries(root: Locator): Promise<[string, string][]> {
  return root.evaluate(() => {
    const form = document.getElementById(
      "number-form",
    ) as HTMLFormElement | null;
    if (!form) return [];
    return Array.from(new FormData(form).entries()).map(
      ([key, value]) => [key, String(value)] as [string, string],
    );
  });
}

async function resetForm(root: Locator): Promise<void> {
  await root.evaluate(() => {
    const form = document.getElementById(
      "number-form",
    ) as HTMLFormElement | null;
    form?.reset();
  });
}

function parts(root: Locator) {
  return {
    input: root.locator('[data-q-part="input"]').first(),
    hidden: root.locator('[data-q-part="value"]').first(),
    increment: root.locator('[data-q-part="incrementTrigger"]').first(),
    decrement: root.locator('[data-q-part="decrementTrigger"]').first(),
  };
}
scenario(
  "NumberInput",
  "formats en-US, submits the normalized value, and restores defaultValue on form reset",
  async ({ root, update, events, page }) => {
    const { input, hidden } = parts(root);
    await expect(
      root.getByRole("spinbutton", { name: "Amount" }),
    ).toBeVisible();
    await expect(input).toHaveValue("12.50");
    await expect(hidden).toHaveValue("12.5");
    await expect(input).toHaveAttribute("aria-valuemin", "0");
    await expect(input).toHaveAttribute("aria-valuemax", "1000");
    await root.getByText("Amount").first().click();
    await expect(input).toBeFocused();
    await addForm(root);
    await update({ form: "number-form" });
    await expect.poll(() => formEntries(root)).toEqual([["amount", "12.5"]]);
    await input.fill("2.5");
    await input.blur();
    await expect.poll(() => input.inputValue()).toBe("2.50");
    await expect.poll(() => hidden.inputValue()).toBe("2.5");
    await expect.poll(() => formEntries(root)).toEqual([["amount", "2.5"]]);
    await expect
      .poll(async () => JSON.stringify(await events()))
      .toContain("2.5");
    await resetForm(root);
    await expect.poll(() => input.inputValue()).toBe("12.50");
    await expect.poll(() => hidden.inputValue()).toBe("12.5");
    await expect.poll(() => formEntries(root)).toEqual([["amount", "12.5"]]);
    void page;
  },
  {
    label: "Amount",
    name: "amount",
    defaultValue: 12.5,
    min: 0,
    max: 1000,
    step: 0.01,
    locale: "en-US",
    hint: "Enter an amount between 0 and 1000.",
  },
);
scenario(
  "NumberInput",
  "edits decimals in de-DE including paste and a transient minus sign, and steps by the large step with Shift",
  async ({ root, page }) => {
    const { input, hidden } = parts(root);
    await expect.poll(() => input.inputValue()).toBe("1,50");
    await expect(hidden).toHaveValue("1.5");
    await input.fill("");
    await expect.poll(() => hidden.inputValue()).toBe("");
    await page.keyboard.type("2,75");
    await input.blur();
    await expect.poll(() => input.inputValue()).toBe("2,75");
    await expect.poll(() => hidden.inputValue()).toBe("2.75");
    await page
      .context()
      .grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.evaluate(() => navigator.clipboard.writeText("3,25"));
    await input.click();
    // Native select-all/paste shortcuts differ by platform (Cmd on macOS,
    // Ctrl elsewhere); Chromium on macOS ignores Control+A/Control+V.
    const modifier = process.platform === "darwin" ? "Meta" : "Control";
    await page.keyboard.press(modifier + "+A");
    await page.keyboard.press(modifier + "+V");
    await input.blur();
    await expect.poll(() => input.inputValue()).toBe("3,25");
    await expect.poll(() => hidden.inputValue()).toBe("3.25");
    await input.fill("");
    await page.keyboard.type("-");
    await expect.poll(() => input.inputValue()).toBe("-");
    await expect.poll(() => hidden.inputValue()).toBe("");
    await input.blur();
    await expect.poll(() => input.inputValue()).toBe("");
    await input.fill("3,25");
    await input.blur();
    await expect.poll(() => input.inputValue()).toBe("3,25");
    await input.focus();
    await page.keyboard.press("Shift+ArrowUp");
    await expect.poll(() => input.inputValue()).toBe("3,35");
    await expect.poll(() => hidden.inputValue()).toBe("3.35");
  },
  {
    label: "Betrag",
    name: "betrag",
    defaultValue: 1.5,
    min: -100,
    max: 100,
    step: 0.01,
    locale: "de-DE",
  },
);
scenario(
  "NumberInput",
  "steps without floating-point artifacts, stops at min/max, repeats while held, and clamps on blur",
  async ({ root, page, events }) => {
    const { input, hidden, increment, decrement } = parts(root);
    await expect.poll(() => input.inputValue()).toBe("0.0");
    await input.focus();
    await page.keyboard.press("ArrowUp");
    await expect.poll(() => input.inputValue()).toBe("0.1");
    await page.keyboard.press("ArrowUp");
    await expect.poll(() => input.inputValue()).toBe("0.2");
    await page.keyboard.press("ArrowUp");
    await expect.poll(() => input.inputValue()).toBe("0.3");
    await expect.poll(() => hidden.inputValue()).toBe("0.3");
    await page.keyboard.press("ArrowUp");
    await expect.poll(() => input.inputValue()).toBe("0.3");
    await decrement.click();
    await expect.poll(() => input.inputValue()).toBe("0.2");
    await increment.click();
    await expect.poll(() => input.inputValue()).toBe("0.3");
    await input.fill("0");
    await input.blur();
    await expect.poll(() => input.inputValue()).toBe("0.0");
    const box = await increment.boundingBox();
    if (!box) throw new Error("increment trigger is not visible");
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    try {
      await expect
        .poll(async () => parseFloat(await hidden.inputValue()), {
          timeout: 5000,
        })
        .toBeGreaterThan(0.1);
    } finally {
      await page.mouse.up();
    }
    await input.focus();
    await page.keyboard.press("Home");
    await expect.poll(() => input.inputValue()).toBe("0.0");
    await page.keyboard.press("End");
    await expect.poll(() => input.inputValue()).toBe("0.3");
    await input.fill("9");
    await input.blur();
    await expect.poll(() => input.inputValue()).toBe("0.3");
    await expect.poll(() => hidden.inputValue()).toBe("0.3");
    await expect
      .poll(async () => JSON.stringify(await events()))
      .toContain("rangeOverflow");
  },
  {
    label: "Ratio",
    name: "ratio",
    defaultValue: 0,
    min: 0,
    max: 0.3,
    step: 0.1,
    locale: "en-US",
  },
);
scenario(
  "NumberInput",
  "clears invalid text on blur and submits an empty normalized value after clearing",
  async ({ root, update }) => {
    const { input, hidden } = parts(root);
    await expect.poll(() => input.inputValue()).toBe("5");
    await input.fill("abc");
    await expect.poll(() => input.inputValue()).toBe("abc");
    await expect.poll(() => hidden.inputValue()).toBe("");
    await input.blur();
    await expect.poll(() => input.inputValue()).toBe("");
    await expect.poll(() => hidden.inputValue()).toBe("");
    await input.fill("7");
    await input.blur();
    await expect.poll(() => input.inputValue()).toBe("7");
    await expect.poll(() => hidden.inputValue()).toBe("7");
    await addForm(root);
    await update({ form: "number-form" });
    await expect.poll(() => formEntries(root)).toEqual([["count", "7"]]);
    await input.fill("");
    await input.blur();
    await expect.poll(() => formEntries(root)).toEqual([["count", ""]]);
  },
  {
    label: "Count",
    name: "count",
    defaultValue: 5,
    min: 0,
    max: 100,
    step: 1,
    locale: "en-US",
  },
);

scenario(
  "NumberInput",
  "follows controlled value updates, disabled and readOnly states, and can hide the steppers",
  async ({ root, page, update }) => {
    const { input, hidden, increment, decrement } = parts(root);
    await expect.poll(() => input.inputValue()).toBe("2.50");
    await update({ value: 7.25 });
    await expect.poll(() => input.inputValue()).toBe("7.25");
    await expect.poll(() => hidden.inputValue()).toBe("7.25");
    await addForm(root);
    await update({ form: "number-form" });
    await expect.poll(() => formEntries(root)).toEqual([["amount", "7.25"]]);
    await update({ disabled: true });
    await expect(input).toBeDisabled();
    await expect(increment).toBeDisabled();
    await expect(decrement).toBeDisabled();
    await expect.poll(() => formEntries(root)).toEqual([]);
    await update({ disabled: false, readOnly: true });
    await expect
      .poll(() => input.evaluate((el) => (el as HTMLInputElement).readOnly))
      .toBe(true);
    await input.focus();
    await page.keyboard.press("ArrowUp");
    await expect.poll(() => input.inputValue()).toBe("7.25");
    await update({ readOnly: false, steppers: false });
    await expect(increment).toHaveCount(0);
    await expect(decrement).toHaveCount(0);
    await input.fill("1");
    await input.blur();
    await expect.poll(() => input.inputValue()).toBe("1.00");
    await update({ steppers: true });
    await expect(increment).toHaveCount(1);
    await expect(decrement).toHaveCount(1);
  },
  {
    label: "Amount",
    name: "amount",
    value: 2.5,
    defaultValue: null,
    min: 0,
    max: 100,
    step: 0.01,
    locale: "en-US",
  },
);
scenario(
  "NumberInput",
  "reformats when the locale changes and tears down completely",
  async ({ root, update, destroy }) => {
    const { input, hidden } = parts(root);
    await expect.poll(() => input.inputValue()).toBe("1.50");
    await update({ locale: "de-DE" });
    await expect.poll(() => input.inputValue()).toBe("1,50");
    await expect.poll(() => hidden.inputValue()).toBe("1.5");
    await update({ locale: "en-US" });
    await expect.poll(() => input.inputValue()).toBe("1.50");
    await destroy();
    await expect(root.locator('[data-q-component="NumberInput"]')).toHaveCount(
      0,
    );
    await expect(root.locator("input")).toHaveCount(0);
  },
  {
    label: "Amount",
    name: "amount",
    defaultValue: 1.5,
    min: 0,
    max: 100,
    step: 0.01,
    locale: "en-US",
  },
);

scenario(
  "NumberInput",
  "wires required and error states into aria and clears them on update",
  async ({ root, update }) => {
    const numberRoot = root.locator('[data-q-component="NumberInput"]').first();
    const { input, hidden } = parts(root);
    await expect.poll(() => input.inputValue()).toBe("2.00");
    await expect(input).toHaveAttribute("aria-required", "true");
    await expect(hidden).not.toHaveAttribute("required", "true");
    await update({ error: "Too small." });
    await expect(input).toHaveAttribute("aria-invalid", "true");
    await expect(numberRoot).toHaveAttribute("data-state", "error");
    await expect(root.getByRole("alert")).toHaveText("Too small.");
    await expect(input).toHaveAttribute("aria-describedby", /-error$/);
    await update({ error: "" });
    await expect
      .poll(() => numberRoot.getAttribute("data-state"))
      .toBe("valid");
    const describedBy = (await input.getAttribute("aria-describedby")) ?? "";
    expect(describedBy).not.toContain("-error");
    await input.fill("");
    await expect
      .poll(() =>
        input.evaluate((el) => (el as HTMLInputElement).validity.valid),
      )
      .toBe(false);
  },
  {
    label: "Amount",
    name: "amount",
    defaultValue: 2,
    required: true,
    min: 0,
    max: 10,
    step: 0.01,
    locale: "en-US",
  },
);
