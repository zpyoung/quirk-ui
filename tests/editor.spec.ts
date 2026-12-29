import { expect } from "@playwright/test";
import type { Locator } from "@playwright/test";
import { scenario } from "./parity";

function content(root: Locator): Locator {
  return root.locator('[data-q-part="content"]').first();
}

async function ready(root: Locator): Promise<Locator> {
  const editor = content(root);
  // Ready means ProseMirror owns this element as its DOM node
  // (view description attached, translate/contenteditable patched
  // by the engine, document blocks rendered, selection synced on
  // focus) -- not the framework-managed ProseMirror class, and not
  // the pre-engine fallback contenteditable.
  await expect
    .poll(
      async () =>
        editor.evaluate((el) => {
          const node = el as HTMLElement & { pmViewDesc?: unknown };
          if (!node.pmViewDesc) return false;
          if (el.getAttribute("translate") !== "no") return false;
          if (!el.hasAttribute("contenteditable")) return false;
          if (!el.querySelector("p, h1, h2, h3, ul, ol")) return false;
          el.focus();
          const selection = el.ownerDocument.defaultView?.getSelection();
          return (
            !!selection &&
            selection.anchorNode !== null &&
            el.contains(selection.anchorNode)
          );
        }),
      { timeout: 15000 },
    )
    .toBe(true);
  return editor;
}

async function addForm(root: Locator): Promise<void> {
  await root.evaluate((el) => {
    if (!document.getElementById("editor-form")) {
      const form = document.createElement("form");
      form.id = "editor-form";
      el.appendChild(form);
    }
  });
}

async function formEntries(root: Locator): Promise<[string, string][]> {
  return root.evaluate(() => {
    const form = document.getElementById(
      "editor-form",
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
      "editor-form",
    ) as HTMLFormElement | null;
    form?.reset();
  });
}

const fixtureDoc = {
  version: 1,
  doc: {
    type: "doc",
    content: [
      {
        type: "heading",
        attrs: { level: 2 },
        content: [{ type: "text", text: "Launch notes" }],
      },
      {
        type: "paragraph",
        content: [
          { type: "text", text: "Hello " },
          { type: "text", text: "world", marks: [{ type: "strong" }] },
          { type: "text", text: " and " },
          {
            type: "text",
            text: "docs",
            marks: [
              {
                type: "link",
                attrs: { href: "https://example.com/docs", title: null },
              },
            ],
          },
          { type: "text", text: "." },
        ],
      },
      {
        type: "bullet_list",
        content: [
          {
            type: "list_item",
            content: [
              {
                type: "paragraph",
                content: [{ type: "text", text: "First item" }],
              },
            ],
          },
        ],
      },
    ],
  },
  html: '<h2>Launch notes</h2><p>Hello <strong>world</strong> and <a href="https://example.com/docs">docs</a>.</p><ul><li><p>First item</p></li></ul>',
  text: "Launch notes\nHello world and docs.\nFirst item",
};

scenario(
  "RichTextEditor",
  "round-trips the shared fixture with label, hint, formatting, links and lists, and emits valueChange",
  async ({ root, page, events }) => {
    const editor = await ready(root);
    await expect(
      root.getByRole("heading", { name: "Launch notes" }),
    ).toBeVisible();
    await expect(editor.locator("strong", { hasText: "world" })).toBeVisible();
    const link = editor.locator('a[href="https://example.com/docs"]');
    await expect(link).toHaveText("docs");
    await expect(editor.locator("li", { hasText: "First item" })).toBeVisible();
    await expect(root.getByText("Use the toolbar or keyboard.")).toBeVisible();
    await expect(editor).toHaveAttribute("aria-label", "Body");
    await expect(editor).toHaveAttribute("aria-describedby", /-hint$/);
    await expect(root.getByRole("textbox", { name: "Body" })).toHaveCount(1);
    await expect(editor).toHaveAttribute("role", "textbox");
    await expect
      .poll(async () =>
        editor.evaluate(
          (el) =>
            el.getAttribute("role") === "textbox" &&
            el.getAttribute("aria-label") === "Body" &&
            el.getAttribute("data-q-part") === "content",
        ),
      )
      .toBe(true);
    await expect
      .poll(async () =>
        root.locator('[data-q-part="input"]').first().inputValue(),
      )
      .toContain('<a href="https://example.com/docs"');
    await expect
      .poll(async () =>
        root.locator('[data-q-part="input"]').first().inputValue(),
      )
      .toContain("<strong>world</strong>");

    await root.getByText("Body").first().click();
    await expect(editor).toBeFocused();
    await editor.locator("p", { hasText: "docs" }).click();
    await page.keyboard.press("End");
    await page.keyboard.type("!");
    await expect
      .poll(async () => (await editor.textContent()) ?? "")
      .toContain("docs.!");
    expect(JSON.stringify(await events())).toContain("docs.!");
    expect(JSON.stringify(await events())).toContain(
      "https://example.com/docs",
    );
  },
  {
    label: "Body",
    name: "body",
    hint: "Use the toolbar or keyboard.",
    defaultValue: fixtureDoc,
  },
);

scenario(
  "RichTextEditor",
  "formats from the toolbar without losing the selection, supports keyboard-only editing, undo and redo",
  async ({ root, page }) => {
    const editor = await ready(root);
    await editor.getByText("world").dblclick();
    await root.getByRole("button", { name: "Bold" }).click();
    await expect(editor.locator("strong", { hasText: "world" })).toBeVisible();
    await expect(root.getByRole("button", { name: "Bold" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    await page.keyboard.press("ControlOrMeta+z");
    await expect.poll(async () => editor.locator("strong").count()).toBe(0);
    await page.keyboard.press("ControlOrMeta+Shift+z");
    await expect
      .poll(async () => editor.locator("strong", { hasText: "world" }).count())
      .toBe(1);

    await editor.getByText("Hello").click();
    await root.getByRole("button", { name: "Heading 2" }).click();
    await expect(editor.locator("h2", { hasText: "Hello" })).toBeVisible();
    await root.getByRole("button", { name: "Paragraph" }).click();
    await expect.poll(async () => editor.locator("h2").count()).toBe(0);
    await root.getByRole("button", { name: "Bullet list" }).click();
    await expect.poll(async () => editor.locator("ul li").count()).toBe(1);

    // Keyboard-only: toggle a mark from the toolbar with Space, then type.
    await editor.focus();
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.press("ArrowRight");
    const bold = root.getByRole("button", { name: "Bold" });
    const before = (await bold.getAttribute("aria-pressed")) === "true";
    await bold.focus();
    await page.keyboard.press("Space");
    await expect
      .poll(async () => (await bold.getAttribute("aria-pressed")) === "true")
      .toBe(!before);
    await page.keyboard.type("!");
    await expect
      .poll(async () => (await editor.textContent()) ?? "")
      .toContain("!");
  },
  { label: "Body", name: "body", defaultValue: "<p>Hello world</p>" },
);

scenario(
  "RichTextEditor",
  "adds a safe link from the toolbar prompt and removes it on the next activation",
  async ({ root, page }) => {
    const editor = await ready(root);
    await editor.getByText("guide").dblclick();
    page.once("dialog", async (dialog) => {
      expect(dialog.type()).toBe("prompt");
      await dialog.accept("https://example.org/guide");
    });
    await root.getByRole("button", { name: "Link" }).click();
    await expect
      .poll(async () =>
        editor.locator('a[href="https://example.org/guide"]').count(),
      )
      .toBe(1);
    await expect(editor.locator("a", { hasText: "guide" })).toBeVisible();
    await expect(root.getByRole("button", { name: "Link" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    await editor.getByText("guide").dblclick();
    await root.getByRole("button", { name: "Link" }).click();
    await expect.poll(async () => editor.locator("a").count()).toBe(0);
  },
  { label: "Body", name: "body", defaultValue: "<p>Read the guide</p>" },
);

scenario(
  "RichTextEditor",
  "removes unsupported and unsafe markup from imports and pastes while keeping safe content",
  async ({ root, page }) => {
    const editor = await ready(root);
    await expect
      .poll(async () => (await editor.textContent()) ?? "")
      .toContain("Safe text bad good");
    await expect(root.locator("script")).toHaveCount(0);
    await expect(root.locator("img")).toHaveCount(0);
    await expect(root.locator("[onclick]")).toHaveCount(0);
    await expect(editor.locator('a[href^="javascript:"]')).toHaveCount(0);
    await expect(
      editor.locator('a[href="https://example.com/safe"]'),
    ).toHaveText("good");

    await editor.click();
    await page.keyboard.press("ControlOrMeta+End");
    await editor.evaluate((el) => {
      const data = new DataTransfer();
      data.setData(
        "text/html",
        '<p>Pasted <strong>bold</strong></p><script>alert(2)</script><p><a href="javascript:alert(3)">evil link</a></p>',
      );
      data.setData("text/plain", "Pasted bold");
      el.dispatchEvent(
        new ClipboardEvent("paste", {
          bubbles: true,
          cancelable: true,
          clipboardData: data,
        }),
      );
    });
    await expect
      .poll(async () => (await editor.textContent()) ?? "")
      .toContain("Pasted");
    await expect(editor.locator("strong", { hasText: "bold" })).toBeVisible();
    await expect
      .poll(async () => (await editor.textContent()) ?? "")
      .toContain("evil link");
    await expect(root.locator("script")).toHaveCount(0);
    await expect(editor.locator('a[href^="javascript:"]')).toHaveCount(0);
  },
  {
    label: "Body",
    name: "body",
    defaultValue:
      '<p onclick="alert(1)">Safe <script>alert(1)</script><span style="color:red">text</span> <a href="javascript:alert(1)">bad</a> <a href="https://example.com/safe">good</a></p><img src="x" onerror="alert(1)">',
  },
);

scenario(
  "RichTextEditor",
  "holds a controlled value until an external update, accepting edits only as events",
  async ({ root, page, events }) => {
    const editor = await ready(root);
    await editor.click();
    await page.keyboard.press("End");
    await page.keyboard.type("X");
    await expect
      .poll(async () => JSON.stringify(await events()))
      .toContain("LockedX");
    await expect
      .poll(async () => (await editor.textContent()) ?? "")
      .toContain("Locked");
    await expect
      .poll(async () => ((await editor.textContent()) ?? "").trim())
      .toBe("Locked");
  },
  { label: "Body", name: "body", value: "<p>Locked</p>" },
);

scenario(
  "RichTextEditor",
  "replaces a controlled document on external update",
  async ({ root, update }) => {
    const editor = await ready(root);
    await expect
      .poll(async () => (await editor.textContent()) ?? "")
      .toContain("First");
    await update({ value: "<p>Second external</p>" });
    await expect
      .poll(async () => (await editor.textContent()) ?? "")
      .toContain("Second external");
    await update({
      value: {
        version: 1,
        doc: {
          type: "doc",
          content: [
            {
              type: "paragraph",
              content: [
                { type: "text", text: "Third " },
                { type: "text", text: "value", marks: [{ type: "em" }] },
              ],
            },
          ],
        },
        html: "<p>Third <em>value</em></p>",
        text: "Third value",
      },
    });
    await expect(editor.locator("em", { hasText: "value" })).toBeVisible();
  },
  { label: "Body", name: "body", value: "<p>First</p>" },
);

scenario(
  "RichTextEditor",
  "submits sanitised HTML to FormData and restores defaultValue on form reset",
  async ({ root, page, update }) => {
    const editor = await ready(root);
    await addForm(root);
    await update({ form: "editor-form" });
    expect(await formEntries(root)).toEqual([["body", "<p>Initial</p>"]]);
    await editor.click();
    await page.keyboard.press("End");
    await page.keyboard.type(" changed");
    await expect
      .poll(async () =>
        (await formEntries(root)).some(
          ([key, val]) => key === "body" && val.includes("changed"),
        ),
      )
      .toBe(true);
    await resetForm(root);
    await expect
      .poll(async () => (await editor.textContent()) ?? "")
      .toContain("Initial");
    expect(((await editor.textContent()) ?? "").trim()).not.toContain(
      "changed",
    );
    await expect
      .poll(async () => formEntries(root))
      .toEqual([["body", "<p>Initial</p>"]]);
  },
  { label: "Body", name: "body", defaultValue: "<p>Initial</p>" },
);

scenario(
  "RichTextEditor",
  "keeps composition input intact, honours read-only updates and tears down",
  async ({ root, page, update, destroy }) => {
    const editor = await ready(root);
    await editor.click();
    await page.keyboard.press("End");
    await editor.evaluate((el) => {
      el.dispatchEvent(
        new CompositionEvent("compositionstart", { bubbles: true, data: "" }),
      );
    });
    await page.keyboard.type("かな");
    await editor.evaluate((el) => {
      el.dispatchEvent(
        new CompositionEvent("compositionupdate", {
          bubbles: true,
          data: "かな",
        }),
      );
      el.dispatchEvent(
        new CompositionEvent("compositionend", { bubbles: true, data: "かな" }),
      );
    });
    await expect
      .poll(async () => (await editor.textContent()) ?? "")
      .toContain("かな");

    await update({ readOnly: true });
    await expect
      .poll(async () => editor.getAttribute("contenteditable"))
      .toBe("false");
    await expect(root.getByRole("button", { name: "Bold" })).toBeDisabled();
    await editor.click();
    await page.keyboard.type("X");
    expect(((await editor.textContent()) ?? "").trim()).not.toContain("かなX");

    await update({ readOnly: false });
    await expect
      .poll(async () => editor.getAttribute("contenteditable"))
      .toBe("true");
    await editor.click();
    await page.keyboard.type("!");
    await expect
      .poll(async () => (await editor.textContent()) ?? "")
      .toContain("!");

    await destroy();
    await expect(root.locator('[data-q-part="content"]')).toHaveCount(0);
  },
  { label: "Body", name: "body", defaultValue: "<p>Start</p>" },
);

scenario(
  "RichTextEditor",
  "wires hint, error, required and placeholder into the editing surface",
  async ({ root }) => {
    const editor = await ready(root);
    await expect(editor).toHaveAttribute("aria-invalid", "true");
    await expect(editor).toHaveAttribute("aria-required", "true");
    await expect(editor).toHaveAttribute("aria-describedby", /-hint/);
    await expect(editor).toHaveAttribute("aria-describedby", /-error/);
    await expect(root.getByRole("alert")).toHaveText("Body is required");
    await expect(root.locator('[data-q-part="label"]')).toContainText("*");
    await expect(editor).toHaveAttribute("data-placeholder", "Start writing…");
    const pseudo = await editor.evaluate((el) => {
      const view = el.ownerDocument.defaultView;
      return view ? view.getComputedStyle(el, "::before").content : "";
    });
    expect(pseudo).toContain("Start writing");
    await expect
      .poll(async () =>
        root.locator('[data-q-part="input"]').first().inputValue(),
      )
      .toBe("<p></p>");
  },
  {
    label: "Body",
    name: "body",
    hint: "A sentence or two.",
    error: "Body is required",
    required: true,
    placeholder: "Start writing…",
    defaultValue: "",
  },
);

scenario(
  "TextField",
  "never loads the ProseMirror editor package for an ordinary input",
  async ({ root, page }) => {
    await expect(root.locator("input").first()).toBeVisible();
    const loaded = await page.evaluate(() =>
      performance
        .getEntriesByType("resource")
        .map((entry) => entry.name)
        .filter((name) => name.includes("prosemirror-")),
    );
    expect(loaded).toEqual([]);
    await expect(root.locator('[data-q-part="content"]')).toHaveCount(0);
  },
  { label: "Task name", name: "task", placeholder: "Review launch copy" },
);
