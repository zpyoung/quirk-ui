import { expect } from "@playwright/test";
import type { Locator } from "@playwright/test";
import { scenario } from "./parity";

function controlOf(root: Locator): Locator {
  return root.locator('[data-q-part="control"]').first();
}

function tagsOf(root: Locator): Locator {
  return root.locator('[data-q-part="tag"]');
}

async function tagTexts(root: Locator): Promise<string[]> {
  return root
    .locator('[data-q-part="tag-text"]')
    .evaluateAll((els) => els.map((el) => el.textContent ?? ""));
}

async function addForm(root: Locator): Promise<void> {
  await root.evaluate((el) => {
    if (!document.getElementById("tags-form")) {
      const form = document.createElement("form");
      form.id = "tags-form";
      el.appendChild(form);
    }
  });
}

async function formEntries(root: Locator): Promise<[string, string][]> {
  return root.evaluate(() => {
    const form = document.getElementById("tags-form") as HTMLFormElement | null;
    if (!form) return [];
    return Array.from(new FormData(form).entries()).map(
      ([key, value]) => [key, String(value)] as [string, string],
    );
  });
}

async function resetForm(root: Locator): Promise<void> {
  await root.evaluate(() => {
    const form = document.getElementById("tags-form") as HTMLFormElement | null;
    form?.reset();
  });
}

scenario(
  "TagsInput",
  "adds with Enter and comma, rejects duplicates and empty input without duplicate events",
  async ({ root, page, trace }) => {
    const input = controlOf(root);
    await expect(root.getByLabel("Tags", { exact: true })).toBeVisible();
    await expect(input).toHaveAttribute("aria-describedby", /-hint$/);
    await expect.poll(() => tagTexts(root)).toEqual(["Design"]);
    await root.getByText("Tags", { exact: true }).click();
    await expect(input).toBeFocused();
    await input.fill("React");
    await page.keyboard.press("Enter");
    await expect.poll(() => tagTexts(root)).toEqual(["Design", "React"]);
    await expect(input).toHaveValue("");
    await input.fill("React");
    await page.keyboard.press("Enter");
    await expect(root.getByText(/already added/)).toBeVisible();
    await expect(input).toHaveAttribute("aria-invalid", "true");
    await expect(input).toHaveValue("React");
    await expect.poll(() => tagTexts(root)).toEqual(["Design", "React"]);
    let changes = (await trace()).filter((e) => e.name === "valueChange");
    expect(changes).toHaveLength(1);
    expect(JSON.stringify(changes[0].detail)).toContain("React");
    await input.fill("");
    await page.keyboard.press("Enter");
    changes = (await trace()).filter((e) => e.name === "valueChange");
    expect(changes).toHaveLength(1);
    await input.click();
    await page.keyboard.type("Vue,");
    await expect.poll(() => tagTexts(root)).toEqual(["Design", "React", "Vue"]);
    await expect(input).toHaveValue("");
  },
  {
    label: "Tags",
    name: "tags",
    placeholder: "Add a tag",
    hint: "Press Enter or comma to add a tag.",
    defaultValue: ["Design"],
  },
);
scenario(
  "TagsInput",
  "splits pasted tags, keeps duplicate leftovers in the draft and enforces maxTags",
  async ({ root, page, trace }) => {
    const input = controlOf(root);
    await input.click();
    await input.evaluate((el) => {
      const data = new DataTransfer();
      data.setData("text/plain", "React,Vue,Design");
      el.dispatchEvent(
        new ClipboardEvent("paste", {
          bubbles: true,
          cancelable: true,
          clipboardData: data,
        }),
      );
    });
    await expect.poll(() => tagTexts(root)).toEqual(["Design", "React", "Vue"]);
    await expect(root.getByText(/already added/)).toBeVisible();
    await expect(input).toHaveValue("Design");
    await input.fill("Extra");
    await page.keyboard.press("Enter");
    await expect(root.getByText(/at most 3 tags/)).toBeVisible();
    await expect.poll(() => tagTexts(root)).toEqual(["Design", "React", "Vue"]);
    const changes = (await trace()).filter((e) => e.name === "valueChange");
    expect(changes).toHaveLength(1);
    expect(JSON.stringify(await trace())).toContain('"reason":"max"');
    expect(JSON.stringify(await trace())).toContain('"reason":"duplicate"');
  },
  {
    label: "Tags",
    name: "tags",
    placeholder: "Add a tag",
    hint: "Press Enter or comma to add a tag.",
    defaultValue: ["Design"],
    maxTags: 3,
  },
);

scenario(
  "TagsInput",
  "navigates tokens with arrows, edits inline with Escape and Enter, removes with neighbour focus",
  async ({ root, page, trace }) => {
    const input = controlOf(root);
    const tags = tagsOf(root);
    const editor = root.locator('[data-q-part="tag-editor"]');
    await input.click();
    await page.keyboard.press("ArrowLeft");
    await expect(tags.nth(2)).toBeFocused();
    await page.keyboard.press("ArrowLeft");
    await expect(tags.nth(1)).toBeFocused();
    await page.keyboard.press("Home");
    await expect(tags.nth(0)).toBeFocused();
    await page.keyboard.press("End");
    await expect(tags.nth(2)).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(editor).toHaveValue("Gamma");
    await editor.fill("GammaX");
    await page.keyboard.press("Escape");
    await expect(editor).toHaveCount(0);
    await expect.poll(() => tagTexts(root)).toEqual(["Alpha", "Beta", "Gamma"]);
    await expect(tags.nth(2)).toBeFocused();
    await page.keyboard.press("Enter");
    await editor.fill("Delta");
    await page.keyboard.press("Enter");
    await expect.poll(() => tagTexts(root)).toEqual(["Alpha", "Beta", "Delta"]);
    await expect(tags.nth(2)).toBeFocused();
    let changes = (await trace()).filter((e) => e.name === "valueChange");
    expect(changes).toHaveLength(1);
    await page.keyboard.press("Backspace");
    await expect.poll(() => tagTexts(root)).toEqual(["Alpha", "Beta"]);
    await expect(tags.nth(1)).toBeFocused();
    await expect(root.locator('[data-q-part="live"]')).toHaveText(
      /Removed tag: Delta/,
    );
    changes = (await trace()).filter((e) => e.name === "valueChange");
    expect(changes).toHaveLength(2);
    await page.keyboard.press("Escape");
    await expect(input).toBeFocused();
  },
  {
    label: "Tags",
    name: "tags",
    placeholder: "Add a tag",
    hint: "Press Enter or comma to add a tag.",
    defaultValue: ["Alpha", "Beta", "Gamma"],
  },
);
scenario(
  "TagsInput",
  "removes via the named button, moves focus to the neighbour and ignores Backspace on empty",
  async ({ root, page, trace }) => {
    const input = controlOf(root);
    const tags = tagsOf(root);
    await root.getByRole("button", { name: "Remove tag One" }).click();
    await expect.poll(() => tagTexts(root)).toEqual(["Two"]);
    await expect(tags.nth(0)).toBeFocused();
    await expect(root.locator('[data-q-part="live"]')).toHaveText(
      /Removed tag: One/,
    );
    await page.keyboard.press("Backspace");
    await expect.poll(() => tagTexts(root)).toEqual([]);
    await expect(input).toBeFocused();
    await page.keyboard.press("Backspace");
    await expect.poll(() => tagTexts(root)).toEqual([]);
    await expect(root.locator('[data-q-part="live"]')).toHaveText(
      /Removed tag: Two/,
    );
    const changes = (await trace()).filter((e) => e.name === "valueChange");
    expect(changes).toHaveLength(2);
  },
  {
    label: "Tags",
    name: "tags",
    placeholder: "Add a tag",
    hint: "Press Enter or comma to add a tag.",
    defaultValue: ["One", "Two"],
  },
);

scenario(
  "TagsInput",
  "submits repeated values in tag order and restores defaultValue on form reset",
  async ({ root, page, trace, update }) => {
    const input = controlOf(root);
    await addForm(root);
    await update({ form: "tags-form" });
    await input.fill("Vue");
    await page.keyboard.press("Enter");
    await expect.poll(() => tagTexts(root)).toEqual(["Design", "React", "Vue"]);
    expect(await formEntries(root)).toEqual([
      ["tags", "Design"],
      ["tags", "React"],
      ["tags", "Vue"],
    ]);
    await input.fill("React");
    await page.keyboard.press("Enter");
    await expect(root.getByText(/already added/)).toBeVisible();
    await resetForm(root);
    await expect.poll(() => tagTexts(root)).toEqual(["Design", "React"]);
    await expect(input).toHaveValue("");
    await expect(root.locator('[data-q-part="error"]')).toHaveText("");
    expect(await formEntries(root)).toEqual([
      ["tags", "Design"],
      ["tags", "React"],
    ]);
    const changes = (await trace()).filter((e) => e.name === "valueChange");
    expect(JSON.stringify(changes[changes.length - 1]?.detail)).toContain(
      "Design",
    );
    expect(JSON.stringify(changes[changes.length - 1]?.detail)).toContain(
      "React",
    );
    expect(JSON.stringify(changes[changes.length - 1]?.detail)).not.toContain(
      "Vue",
    );
    await expect(root.locator('[data-q-part="live"]')).toHaveText(/restored/);
  },
  {
    label: "Tags",
    name: "tags",
    placeholder: "Add a tag",
    hint: "Press Enter or comma to add a tag.",
    defaultValue: ["Design", "React"],
  },
);
scenario(
  "TagsInput",
  "does not commit while IME composition is active, then commits after compositionend",
  async ({ root, page, trace }) => {
    const input = controlOf(root);
    await input.click();
    await input.evaluate((el) => {
      el.dispatchEvent(
        new CompositionEvent("compositionstart", { bubbles: true }),
      );
    });
    await page.keyboard.type("にほん");
    await page.keyboard.press("Enter");
    await expect.poll(() => tagTexts(root)).toEqual([]);
    await expect(input).toHaveValue("にほん");
    await input.evaluate((el) => {
      el.dispatchEvent(
        new CompositionEvent("compositionend", { bubbles: true }),
      );
    });
    await page.keyboard.press("Enter");
    await expect.poll(() => tagTexts(root)).toEqual(["にほん"]);
    const changes = (await trace()).filter((e) => e.name === "valueChange");
    expect(changes).toHaveLength(1);
  },
  {
    label: "Tags",
    name: "tags",
    placeholder: "Add a tag",
    hint: "Press Enter or comma to add a tag.",
    defaultValue: [],
  },
);

// defaultValue: null clears the registry example uncontrolled seed; null is
// treated as absent, leaving this scenario purely controlled by value.
scenario(
  "TagsInput",
  "holds its controlled value until an external update and emits no event for it",
  async ({ root, page, trace, update }) => {
    const input = controlOf(root);
    await input.fill("Beta");
    await page.keyboard.press("Enter");
    await expect.poll(() => tagTexts(root)).toEqual(["Alpha"]);
    let changes = (await trace()).filter((e) => e.name === "valueChange");
    expect(changes).toHaveLength(1);
    expect(JSON.stringify(changes[0].detail)).toContain("Beta");
    await update({ value: ["Alpha", "Beta"] });
    await expect.poll(() => tagTexts(root)).toEqual(["Alpha", "Beta"]);
    changes = (await trace()).filter((e) => e.name === "valueChange");
    expect(changes).toHaveLength(1);
  },
  {
    label: "Tags",
    name: "tags",
    placeholder: "Add a tag",
    hint: "Press Enter or comma to add a tag.",
    value: ["Alpha"],
    defaultValue: null,
  },
);

scenario(
  "TagsInput",
  "disabled blocks editing and removal; read-only hides remove buttons and blocks adds",
  async ({ root, page, update }) => {
    const input = controlOf(root);
    const component = root.locator('[data-q-component="TagsInput"]').first();
    await expect(input).toBeEnabled();
    await update({ disabled: true });
    await expect(input).toBeDisabled();
    await expect(root.locator('[data-q-part="remove"]').first()).toBeDisabled();
    await expect(component).toHaveAttribute("data-state", "disabled");
    await update({ disabled: false, readOnly: true });
    await expect(root.locator('[data-q-part="remove"]')).toHaveCount(0);
    await expect(input).toHaveJSProperty("readOnly", true);
    await input.click();
    await page.keyboard.type("Nope");
    await page.keyboard.press("Enter");
    await expect.poll(() => tagTexts(root)).toEqual(["Alpha"]);
  },
  {
    label: "Tags",
    name: "tags",
    placeholder: "Add a tag",
    hint: "Press Enter or comma to add a tag.",
    defaultValue: ["Alpha"],
  },
);
