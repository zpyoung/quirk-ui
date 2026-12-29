import { expect } from "@playwright/test";
import type { Locator } from "@playwright/test";
import { scenario } from "./parity";

async function addForm(root: Locator): Promise<void> {
  await root.evaluate((el) => {
    if (!document.getElementById("fields-form")) {
      const form = document.createElement("form");
      form.id = "fields-form";
      el.appendChild(form);
    }
  });
}

async function formEntries(root: Locator): Promise<[string, string][]> {
  return root.evaluate(() => {
    const form = document.getElementById(
      "fields-form",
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
      "fields-form",
    ) as HTMLFormElement | null;
    form?.reset();
  });
}

async function selectedValues(select: Locator) {
  return select.evaluate(function (el) {
    return Array.from((el as HTMLSelectElement).selectedOptions).map(
      function (option) {
        return option.value;
      },
    );
  });
}

scenario(
  "TextField",
  "associates label and hint, keeps a custom id, emits changes and tears down",
  async ({ root, events, destroy }) => {
    const input = root.locator('[data-q-part="control"]').first();
    await expect(input).toHaveAttribute("id", "task-name");
    await expect(input).toHaveAttribute("aria-describedby", /task-name-hint/);
    await expect(root.getByText("Shown in the task list.")).toBeVisible();
    await root.getByText("Task name").first().click();
    await expect(input).toBeFocused();
    await input.fill("Write tests");
    expect(JSON.stringify(await events())).toContain("Write tests");
    await destroy();
    await expect(root.locator("input")).toHaveCount(0);
  },
  {
    label: "Task name",
    name: "task",
    id: "task-name",
    hint: "Shown in the task list.",
    placeholder: "Review launch copy",
  },
);

scenario(
  "TextField",
  "merges external descriptions with hint and error, and clears the error",
  async ({ root, update }) => {
    const input = root.locator('[data-q-part="control"]').first();
    await root.evaluate((el) => {
      const note = document.createElement("p");
      note.id = "external-note";
      note.textContent = "External note";
      el.appendChild(note);
    });
    await update({ describedBy: "external-note", error: "Enter a task name." });
    await expect(input).toHaveAttribute("aria-invalid", "true");
    await expect(input).toHaveAttribute("aria-describedby", /external-note/);
    await expect(input).toHaveAttribute("aria-describedby", /-hint/);
    await expect(input).toHaveAttribute("aria-describedby", /-error$/);
    await expect(root.getByText("Enter a task name.")).toBeVisible();
    await update({ error: "" });
    await expect(input).not.toHaveAttribute("aria-invalid", "true");
    const describedBy = (await input.getAttribute("aria-describedby")) ?? "";
    expect(describedBy).not.toContain("-error");
    expect(describedBy).toContain("-hint");
  },
  { label: "Task name", name: "task", hint: "Shown in the task list." },
);

scenario(
  "TextField",
  "supports above and beside label positions",
  async ({ root, target, update }) => {
    if (target === "html") return;
    const fieldRoot = root.locator('[data-q-component="TextField"]').first();
    await expect(fieldRoot).toHaveAttribute("data-label-position", "beside");
    await update({ labelPosition: "above" });
    await expect(fieldRoot).toHaveAttribute("data-label-position", "above");
    await update({ labelPosition: "inside" });
    await expect(fieldRoot).toHaveAttribute("data-label-position", "inside");
  },
  { label: "Task name", name: "task", labelPosition: "beside" },
);

scenario(
  "TextField",
  "restores defaultValue on form reset and submits the edited value",
  async ({ root, update }) => {
    const input = root.locator('[data-q-part="control"]').first();
    await input.fill("Changed task");
    await addForm(root);
    await update({ form: "fields-form" });
    expect(await formEntries(root)).toContainEqual(["task", "Changed task"]);
    await resetForm(root);
    await expect(input).toHaveValue("Initial task");
    expect(await formEntries(root)).toContainEqual(["task", "Initial task"]);
  },
  { label: "Task name", name: "task", defaultValue: "Initial task" },
);

scenario(
  "Field",
  "renders a default control wired to its label and hint",
  async ({ root }) => {
    const input = root.locator('[data-q-part="control"]').first();
    await expect(input).toHaveAttribute("placeholder", "Review launch copy");
    await expect(input).toHaveAttribute("aria-describedby", /-hint/);
    await root.getByText("Task name").first().click();
    await expect(input).toBeFocused();
    await input.fill("Write tests");
    await expect(input).toHaveValue("Write tests");
  },
  {
    label: "Task name",
    name: "task",
    placeholder: "Review launch copy",
    hint: "Shown in the task list.",
  },
);

scenario(
  "SelectField",
  "submits multiple default selections, follows native changes and restores them on reset",
  async function ({ root, update }) {
    const select = root.locator("select");
    await expect
      .poll(function () {
        return selectedValues(select);
      })
      .toEqual(["a"]);
    await addForm(root);
    await update({ form: "fields-form" });
    expect(await formEntries(root)).toEqual([["tags", "a"]]);
    await select.selectOption(["a", "b"]);
    await expect
      .poll(function () {
        return selectedValues(select);
      })
      .toEqual(["a", "b"]);
    const entries = await formEntries(root);
    expect(entries).toContainEqual(["tags", "a"]);
    expect(entries).toContainEqual(["tags", "b"]);
    await resetForm(root);
    await expect
      .poll(function () {
        return selectedValues(select);
      })
      .toEqual(["a"]);
    expect(await formEntries(root)).toEqual([["tags", "a"]]);
  },
  {
    label: "Tags",
    name: "tags",
    multiple: true,
    defaultValue: ["a"],
    options: [
      { value: "a", label: "Alpha" },
      { value: "b", label: "Beta" },
      { value: "c", label: "Gamma" },
    ],
  },
);

// defaultValue: null clears the registry example uncontrolled seed in
// the fixture merge; null is treated as absent, leaving this scenario
// purely controlled by its explicit value.
scenario(
  "SelectField",
  "holds its controlled value until an external value update",
  async function ({ root, target, update }) {
    const select = root.locator("select");
    await expect
      .poll(function () {
        return selectedValues(select);
      })
      .toEqual(["a"]);
    await addForm(root);
    await update({ form: "fields-form" });
    await select.selectOption(["a", "b"]);
    if (target === "react") {
      // A controlled prop wins over the native change until the parent
      // updates it; vanilla has no re-render, so update() is that parent.
      await expect
        .poll(function () {
          return selectedValues(select);
        })
        .toEqual(["a"]);
    } else {
      await expect
        .poll(function () {
          return selectedValues(select);
        })
        .toEqual(["a", "b"]);
    }
    await update({ value: ["c"] });
    await expect
      .poll(function () {
        return selectedValues(select);
      })
      .toEqual(["c"]);
    expect(await formEntries(root)).toEqual([["tags", "c"]]);
  },
  {
    label: "Tags",
    name: "tags",
    multiple: true,
    value: ["a"],
    defaultValue: null,
    options: [
      { value: "a", label: "Alpha" },
      { value: "b", label: "Beta" },
      { value: "c", label: "Gamma" },
    ],
  },
);

scenario(
  "Switch",
  "toggles by default from its label, submits only when checked, resets to defaultChecked and validates required",
  async function ({ root, target, update, events }) {
    const input = root.locator('input[type="checkbox"]');
    await expect(input).toHaveAttribute("role", "switch");
    await expect(input).not.toBeChecked();
    await addForm(root);
    await update({ form: "fields-form" });
    expect(await formEntries(root)).not.toContainEqual(["remind", "on"]);
    await root.getByText("Remind me tomorrow").click();
    await expect(input).toBeChecked();
    expect(await formEntries(root)).toContainEqual(["remind", "on"]);
    // React surfaces the native change event; vanilla detail is boolean.
    expect(JSON.stringify(await events())).toContain(
      target === "react" ? '"on"' : "true",
    );
    await resetForm(root);
    await expect(input).not.toBeChecked();
    expect(await formEntries(root)).not.toContainEqual(["remind", "on"]);
    await update({ required: true });
    expect(
      await input.evaluate(function (el) {
        return (el as HTMLInputElement).validity.valid;
      }),
    ).toBe(false);
    await root.getByText("Remind me tomorrow").click();
    await expect(input).toBeChecked();
    expect(
      await input.evaluate(function (el) {
        return (el as HTMLInputElement).validity.valid;
      }),
    ).toBe(true);
  },
  {
    label: "Remind me tomorrow",
    name: "remind",
    defaultChecked: false,
  },
);

// defaultChecked: null clears the registry example uncontrolled seed
// in the fixture merge; null is treated as absent, leaving this
// scenario purely controlled by its explicit checked.
scenario(
  "Switch",
  "holds its controlled checked state until an external update and validates required",
  async function ({ root, target, update, events }) {
    const input = root.locator('input[type="checkbox"]');
    await expect(input).toHaveAttribute("role", "switch");
    await expect(input).not.toBeChecked();
    await addForm(root);
    await update({ form: "fields-form" });
    expect(await formEntries(root)).not.toContainEqual(["remind", "on"]);
    await root.getByText("Remind me tomorrow").click();
    if (target === "react") {
      await expect(input).not.toBeChecked();
    } else {
      await expect(input).toBeChecked();
    }
    expect(JSON.stringify(await events())).toContain(
      target === "react" ? '"on"' : "true",
    );
    await update({ checked: true });
    await expect(input).toBeChecked();
    expect(await formEntries(root)).toContainEqual(["remind", "on"]);
    await update({ checked: false, required: true });
    await expect(input).not.toBeChecked();
    const valid = await input.evaluate(function (el) {
      return (el as HTMLInputElement).validity.valid;
    });
    expect(valid).toBe(false);
  },
  {
    label: "Remind me tomorrow",
    name: "remind",
    checked: false,
    defaultChecked: null,
  },
);

scenario(
  "SegmentedControl",
  "selects by label click and arrow keys by default, emits the value and resets to defaultValue",
  async function ({ page, root, update, events }) {
    const radios = root.locator('input[type="radio"]');
    await expect(radios.nth(1)).toBeChecked();
    await addForm(root);
    await update({ form: "fields-form" });
    await expect(radios.nth(1)).toBeChecked();
    expect(await formEntries(root)).toContainEqual(["priority", "normal"]);
    await root.getByText("High").click();
    await expect(radios.nth(2)).toBeChecked();
    expect(JSON.stringify(await events())).toContain("high");
    expect(await formEntries(root)).toContainEqual(["priority", "high"]);
    await radios.nth(2).focus();
    await page.keyboard.press("ArrowLeft");
    await expect(radios.nth(1)).toBeChecked();
    await root.getByText("Low").click();
    await expect(radios.nth(0)).toBeChecked();
    await resetForm(root);
    await expect(radios.nth(1)).toBeChecked();
    expect(await formEntries(root)).toContainEqual(["priority", "normal"]);
  },
  {
    label: "Priority",
    name: "priority",
    defaultValue: "normal",
    options: [
      { value: "low", label: "Low" },
      { value: "normal", label: "Normal" },
      { value: "high", label: "High" },
    ],
  },
);

// defaultValue: null clears the registry example uncontrolled seed in
// the fixture merge; null is treated as absent, leaving this scenario
// purely controlled by its explicit value.
scenario(
  "SegmentedControl",
  "holds its controlled value until an external update",
  async function ({ root, target, update, events }) {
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
    options: [
      { value: "low", label: "Low" },
      { value: "normal", label: "Normal" },
      { value: "high", label: "High" },
    ],
  },
);
