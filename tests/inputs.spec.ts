import { expect } from "@playwright/test";
import type { Locator } from "@playwright/test";
import { scenario } from "./parity";

async function addForm(root: Locator, id: string): Promise<void> {
  await root.evaluate((el, formId) => {
    if (!document.getElementById(formId)) {
      const form = document.createElement("form");
      form.id = formId;
      el.appendChild(form);
    }
  }, id);
}

async function formEntries(
  root: Locator,
  id: string,
): Promise<[string, string][]> {
  return root.evaluate((_el, formId) => {
    const form = document.getElementById(formId) as HTMLFormElement | null;
    if (!form) return [];
    return Array.from(new FormData(form).entries()).map(
      ([key, value]) => [key, String(value)] as [string, string],
    );
  }, id);
}

async function resetForm(root: Locator, id: string): Promise<void> {
  await root.evaluate((_el, formId) => {
    const form = document.getElementById(formId) as HTMLFormElement | null;
    form?.reset();
  }, id);
}

/* --- Textarea --- */

scenario(
  "Textarea",
  "associates label and hint, submits multiline text, resets to defaultValue and tears down",
  async ({ root, update, events, destroy }) => {
    const control = root.locator("textarea");
    await expect(control).toHaveAttribute("id", "notes-box");
    await expect(control).toHaveAttribute("aria-describedby", /notes-box-hint/);
    await expect(root.getByText("Markdown is supported.")).toBeVisible();
    await root.getByText("Notes").first().click();
    await expect(control).toBeFocused();
    await control.fill("Alpha\nBeta");
    await expect(control).toHaveValue("Alpha\nBeta");
    expect(JSON.stringify(await events())).toContain("Alpha");
    await addForm(root, "textarea-form");
    await update({ form: "textarea-form" });
    expect(await formEntries(root, "textarea-form")).toContainEqual([
      "notes",
      "Alpha\nBeta",
    ]);
    await resetForm(root, "textarea-form");
    await expect(control).toHaveValue("First line");
    await update({ disabled: true });
    await expect(control).toBeDisabled();
    expect(await formEntries(root, "textarea-form")).not.toContainEqual([
      "notes",
      "First line",
    ]);
    await destroy();
    await expect(root.locator("textarea")).toHaveCount(0);
  },
  {
    label: "Notes",
    name: "notes",
    id: "notes-box",
    hint: "Markdown is supported.",
    placeholder: "Add notes",
    defaultValue: "First line",
  },
);

scenario(
  "Textarea",
  "keeps newline entry from the keyboard and defers valueChange during IME composition",
  async ({ page, root, events }) => {
    const control = root.locator("textarea");
    await control.focus();
    await control.fill("start");
    await page.keyboard.press("Enter");
    await page.keyboard.type("next");
    await expect(control).toHaveValue("start\nnext");
    await control.evaluate((el) => {
      const ta = el as HTMLTextAreaElement;
      ta.focus();
      ta.dispatchEvent(
        new CompositionEvent("compositionstart", { bubbles: true }),
      );
      const setter = Object.getOwnPropertyDescriptor(
        HTMLTextAreaElement.prototype,
        "value",
      )?.set;
      setter?.call(ta, "こんにちは");
      ta.dispatchEvent(
        new InputEvent("input", {
          bubbles: true,
          isComposing: true,
          data: "こんにちは",
        }),
      );
    });
    expect(JSON.stringify(await events())).not.toContain("こんにちは");
    await control.evaluate((el) => {
      (el as HTMLTextAreaElement).dispatchEvent(
        new CompositionEvent("compositionend", {
          bubbles: true,
          data: "こんにちは",
        }),
      );
    });
    expect(JSON.stringify(await events())).toContain("こんにちは");
    await expect(control).toHaveValue("こんにちは");
  },
  { label: "Notes", name: "notes", defaultValue: "" },
);

scenario(
  "Textarea",
  "auto-grows to maxRows, shrinks after deletion and cleans up on teardown",
  async ({ root, update, destroy }) => {
    const control = root.locator("textarea");
    const heightOf = () =>
      control.evaluate(
        (el) => (el as HTMLElement).getBoundingClientRect().height,
      );
    await expect.poll(heightOf).toBeGreaterThan(0);
    const initial = await heightOf();
    await control.fill("one\ntwo\nthree\nfour\nfive\nsix\nseven\neight");
    await expect.poll(heightOf).toBeGreaterThan(initial + 20);
    const grown = await heightOf();
    await control.fill("Short again");
    await expect.poll(heightOf).toBeLessThan(grown - 20);
    await expect.poll(heightOf).toBeLessThanOrEqual(initial + 2);
    await update({ autoGrow: false });
    await expect
      .poll(() => control.evaluate((el) => (el as HTMLElement).style.height))
      .toBe("");
    await destroy();
    await expect(root.locator("textarea")).toHaveCount(0);
    await root.evaluate(() => {
      window.dispatchEvent(new Event("resize"));
    });
  },
  {
    label: "Notes",
    name: "notes",
    autoGrow: true,
    maxRows: 5,
    rows: 2,
    defaultValue: "Short",
  },
);

scenario(
  "Textarea",
  "holds its controlled value until an external update",
  async ({ root, target, update, events }) => {
    const control = root.locator("textarea");
    await expect(control).toHaveValue("Controlled");
    await control.fill("Typed");
    if (target === "react") {
      await expect.poll(async () => control.inputValue()).toBe("Controlled");
    } else {
      await expect(control).toHaveValue("Typed");
    }
    expect(JSON.stringify(await events())).toContain("Typed");
    await update({ value: "Updated" });
    await expect(control).toHaveValue("Updated");
  },
  { label: "Notes", name: "notes", value: "Controlled", defaultValue: null },
);

scenario(
  "Textarea",
  "merges external descriptions with hint and error, validates length and honours read-only and resize",
  async ({ page, root, update }) => {
    const control = root.locator("textarea");
    await expect(control).toHaveAttribute("aria-required", "true");
    await expect(control).toHaveAttribute("required", "");
    await control.focus();
    await page.keyboard.press("ControlOrMeta+A");
    await page.keyboard.type("ab");
    expect(
      await control.evaluate(
        (el) => (el as HTMLTextAreaElement).validity.valid,
      ),
    ).toBe(false);
    await root.evaluate((el) => {
      const note = document.createElement("p");
      note.id = "external-note";
      note.textContent = "External note";
      el.appendChild(note);
    });
    await update({ describedBy: "external-note", error: "Too short." });
    await expect(control).toHaveAttribute("aria-invalid", "true");
    await expect(control).toHaveAttribute("aria-describedby", /external-note/);
    await expect(control).toHaveAttribute("aria-describedby", /-hint/);
    await expect(control).toHaveAttribute("aria-describedby", /-error$/);
    await expect(root.getByText("Too short.")).toBeVisible();
    await update({ error: "", readOnly: true, resize: "none" });
    await expect(control).not.toHaveAttribute("aria-invalid", "true");
    await expect(control).toHaveAttribute("readonly", "");
    const fieldRoot = root.locator('[data-q-component="Textarea"]').first();
    await expect(fieldRoot).toHaveAttribute("data-resize", "none");
    expect(
      await control.evaluate((el) =>
        getComputedStyle(el as HTMLElement)
          .getPropertyValue("resize")
          .trim(),
      ),
    ).toBe("none");
    await update({ labelPosition: "above" });
    await expect(fieldRoot).toHaveAttribute("data-label-position", "above");
  },
  {
    label: "Notes",
    name: "notes",
    hint: "Keep it brief.",
    minLength: 3,
    maxLength: 10,
    required: true,
  },
);

/* --- Checkbox --- */

scenario(
  "Checkbox",
  "shows indeterminate as a DOM property and emits exactly one valueChange per toggle by label click and Space",
  async ({ root, update, events, destroy }) => {
    const input = root.locator('input[type="checkbox"]');
    const indeterminateOf = () =>
      input.evaluate((el) => (el as HTMLInputElement).indeterminate);
    await expect(input).not.toBeChecked();
    await expect.poll(indeterminateOf).toBe(false);
    await update({ indeterminate: true });
    await expect.poll(indeterminateOf).toBe(true);
    await expect(input).not.toBeChecked();
    await root.getByText("Subscribe to updates").click();
    await expect(input).toBeChecked();
    await expect.poll(indeterminateOf).toBe(false);
    let seen = (await events()) as unknown[];
    expect(seen.filter((v) => v === true)).toHaveLength(1);
    await input.focus();
    await input.press("Space");
    await expect(input).not.toBeChecked();
    seen = (await events()) as unknown[];
    expect(seen.filter((v) => v === false)).toHaveLength(1);
    await destroy();
    await expect(root.locator('input[type="checkbox"]')).toHaveCount(0);
  },
  {
    label: "Subscribe to updates",
    name: "subscribe",
    hint: "You can unsubscribe anytime.",
    defaultChecked: false,
  },
);

scenario(
  "Checkbox",
  "submits only when checked and enabled, resets to defaultChecked and validates required",
  async ({ root, update }) => {
    const input = root.locator('input[type="checkbox"]');
    await expect(input).toBeChecked();
    await addForm(root, "checkbox-form");
    await update({ form: "checkbox-form" });
    expect(await formEntries(root, "checkbox-form")).toContainEqual([
      "subscribe",
      "yes",
    ]);
    await root.getByText("Subscribe to updates").click();
    await expect(input).not.toBeChecked();
    expect(await formEntries(root, "checkbox-form")).not.toContainEqual([
      "subscribe",
      "yes",
    ]);
    await resetForm(root, "checkbox-form");
    await expect(input).toBeChecked();
    expect(await formEntries(root, "checkbox-form")).toContainEqual([
      "subscribe",
      "yes",
    ]);
    await update({ required: true, checked: false });
    await expect(input).not.toBeChecked();
    expect(
      await input.evaluate((el) => (el as HTMLInputElement).validity.valid),
    ).toBe(false);
    await update({ checked: true });
    expect(
      await input.evaluate((el) => (el as HTMLInputElement).validity.valid),
    ).toBe(true);
    await update({ disabled: true });
    await expect(input).toBeDisabled();
    expect(await formEntries(root, "checkbox-form")).not.toContainEqual([
      "subscribe",
      "yes",
    ]);
  },
  {
    label: "Subscribe to updates",
    name: "subscribe",
    value: "yes",
    defaultChecked: true,
  },
);

scenario(
  "Checkbox",
  "holds its controlled checked and indeterminate state until external updates",
  async ({ root, target, update, events }) => {
    const input = root.locator('input[type="checkbox"]');
    await expect(input).not.toBeChecked();
    await root.getByText("Subscribe to updates").click();
    if (target === "react") {
      await expect(input).not.toBeChecked();
    } else {
      await expect(input).toBeChecked();
    }
    expect(
      ((await events()) as unknown[]).filter((v) => v === true),
    ).toHaveLength(1);
    await update({ checked: true, indeterminate: true });
    await expect(input).toBeChecked();
    await expect
      .poll(() =>
        input.evaluate((el) => (el as HTMLInputElement).indeterminate),
      )
      .toBe(true);
    await update({ checked: false, indeterminate: false });
    await expect(input).not.toBeChecked();
    await expect
      .poll(() =>
        input.evaluate((el) => (el as HTMLInputElement).indeterminate),
      )
      .toBe(false);
  },
  {
    label: "Subscribe to updates",
    name: "subscribe",
    value: "yes",
    checked: false,
    defaultChecked: null,
  },
);

scenario(
  "Checkbox",
  "associates hint and error descriptions with a custom id and clears the error",
  async ({ root, update }) => {
    const input = root.locator('input[type="checkbox"]');
    await expect(input).toHaveAttribute("id", "subscribe-box");
    await expect(input).toHaveAttribute(
      "aria-describedby",
      /subscribe-box-hint/,
    );
    await root.evaluate((el) => {
      const note = document.createElement("p");
      note.id = "external-note";
      note.textContent = "External note";
      el.appendChild(note);
    });
    await update({ describedBy: "external-note", error: "Please subscribe." });
    await expect(input).toHaveAttribute("aria-invalid", "true");
    await expect(input).toHaveAttribute("aria-describedby", /external-note/);
    await expect(input).toHaveAttribute("aria-describedby", /-error$/);
    await expect(root.getByText("Please subscribe.")).toBeVisible();
    await update({ error: "" });
    await expect(input).not.toHaveAttribute("aria-invalid", "true");
    const describedBy = (await input.getAttribute("aria-describedby")) ?? "";
    expect(describedBy).not.toContain("-error");
    expect(describedBy).toContain("-hint");
  },
  {
    label: "Subscribe to updates",
    name: "subscribe",
    id: "subscribe-box",
    hint: "You can unsubscribe anytime.",
  },
);

/* --- RadioGroup --- */

const radioOptions = [
  { value: "low", label: "Low", description: "Earliest delivery" },
  { value: "normal", label: "Normal", description: "Standard delivery" },
  { value: "high", label: "High", description: "Urgent delivery" },
];

scenario(
  "RadioGroup",
  "names the group with its legend, submits one value, moves with arrow keys and resets",
  async ({ page, root, update, events, destroy }) => {
    const radios = root.locator('input[type="radio"]');
    await expect(root.getByText("Priority").first()).toBeVisible();
    expect(
      await root
        .locator("legend")
        .first()
        .evaluate((el) => el.textContent?.trim()),
    ).toContain("Priority");
    await expect(radios.nth(1)).toBeChecked();
    await expect(root.getByText("Standard delivery")).toBeVisible();
    await addForm(root, "radio-form");
    await update({ form: "radio-form" });
    expect(await formEntries(root, "radio-form")).toEqual([
      ["priority", "normal"],
    ]);
    await root.getByText("High").click();
    await expect(radios.nth(2)).toBeChecked();
    expect(JSON.stringify(await events())).toContain("high");
    const entries = await formEntries(root, "radio-form");
    expect(entries.filter(([k]) => k === "priority")).toEqual([
      ["priority", "high"],
    ]);
    await radios.nth(2).focus();
    await page.keyboard.press("ArrowLeft");
    await expect(radios.nth(1)).toBeChecked();
    await root.getByText("Low").click();
    await expect(radios.nth(0)).toBeChecked();
    await resetForm(root, "radio-form");
    await expect(radios.nth(1)).toBeChecked();
    expect(await formEntries(root, "radio-form")).toEqual([
      ["priority", "normal"],
    ]);
    await destroy();
    await expect(root.locator('input[type="radio"]')).toHaveCount(0);
  },
  {
    label: "Priority",
    name: "priority",
    defaultValue: "normal",
    hint: "Choose one.",
    options: radioOptions,
  },
);

scenario(
  "RadioGroup",
  "holds its controlled selection until an external update",
  async ({ root, target, update, events }) => {
    const radios = root.locator('input[type="radio"]');
    await expect(radios.nth(1)).toBeChecked();
    await root.getByText("High").click();
    if (target === "react") {
      await expect(radios.nth(1)).toBeChecked();
      await expect(radios.nth(2)).not.toBeChecked();
    } else {
      await expect(radios.nth(2)).toBeChecked();
    }
    expect(JSON.stringify(await events())).toContain("high");
    await update({ value: "low" });
    await expect(radios.nth(0)).toBeChecked();
  },
  {
    label: "Priority",
    name: "priority",
    value: "normal",
    defaultValue: null,
    options: radioOptions,
  },
);

scenario(
  "RadioGroup",
  "validates a required selection, lays out inline, disables the group and follows dynamic options",
  async ({ root, update }) => {
    const radios = root.locator('input[type="radio"]');
    await expect(radios.nth(0)).not.toBeChecked();
    await expect(radios.nth(1)).not.toBeChecked();
    await expect(radios.nth(2)).not.toBeChecked();
    await addForm(root, "radio-form-2");
    await update({ form: "radio-form-2" });
    expect(
      await radios
        .first()
        .evaluate((el) => (el as HTMLInputElement).validity.valid),
    ).toBe(false);
    await root.getByText("Normal").click();
    await expect(radios.nth(1)).toBeChecked();
    expect(
      await radios
        .first()
        .evaluate((el) => (el as HTMLInputElement).validity.valid),
    ).toBe(true);
    await update({ orientation: "inline" });
    const group = root.locator('[data-q-component="RadioGroup"]').first();
    await expect(group).toHaveAttribute("data-orientation", "inline");
    expect(
      await root
        .locator('[data-q-part="options"]')
        .evaluate((el) => getComputedStyle(el as HTMLElement).flexDirection),
    ).toBe("row");
    await update({ disabled: true });
    await expect
      .poll(() =>
        radios.evaluateAll(
          (els) => els.filter((el) => (el as HTMLInputElement).disabled).length,
        ),
      )
      .toBe(3);
    await update({
      disabled: false,
      options: [
        { value: "low", label: "Low" },
        { value: "gamma", label: "Gamma", description: "New option" },
        { value: "blocked", label: "Blocked", disabled: true },
      ],
    });
    await expect(root.getByText("Gamma")).toBeVisible();
    await expect(root.getByText("New option")).toBeVisible();
    await expect(radios.nth(2)).toBeDisabled();
    await root.getByText("Gamma").click();
    await expect(radios.nth(1)).toBeChecked();
    expect(await formEntries(root, "radio-form-2")).toEqual([
      ["priority", "gamma"],
    ]);
    await resetForm(root, "radio-form-2");
    await expect(radios.nth(1)).not.toBeChecked();
  },
  {
    label: "Priority",
    name: "priority",
    required: true,
    defaultValue: null,
    orientation: "vertical",
    options: radioOptions,
  },
);

scenario(
  "RadioGroup",
  "keeps independent groups with the same name separate in different forms",
  async ({ root, update }) => {
    await addForm(root, "radio-form-a");
    await update({ form: "radio-form-a" });
    const result = await root.evaluate(async (el) => {
      const p = "/vanilla/index.ts";
      const modContent: any = await import(/* @vite-ignore */ p);
      const formB = document.createElement("form");
      formB.id = "radio-form-b";
      const host = document.createElement("div");
      formB.appendChild(host);
      el.appendChild(formB);
      const handle = modContent.createRadioGroup(
        {
          label: "Size",
          name: "priority",
          defaultValue: "large",
          options: [
            { value: "small", label: "Small" },
            { value: "large", label: "Large" },
          ],
        },
        host,
      );
      const small = formB.querySelectorAll(
        'input[type="radio"]',
      )[0] as HTMLInputElement;
      small.click();
      const read = (id: string) => {
        const form = document.getElementById(id) as HTMLFormElement;
        return Array.from(new FormData(form).entries()).map(([k, v]) => [
          k,
          String(v),
        ]);
      };
      const out = { a: read("radio-form-a"), b: read("radio-form-b") };
      handle.destroy();
      formB.remove();
      return out;
    });
    expect(result.a).toEqual([["priority", "normal"]]);
    expect(result.b).toEqual([["priority", "small"]]);
  },
  {
    label: "Priority",
    name: "priority",
    defaultValue: "normal",
    options: radioOptions,
  },
);
