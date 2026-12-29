import { expect } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";
import { scenario } from "./parity";

interface UploadWindow {
  [key: string]: unknown;
}

function comp(root: Locator): Locator {
  return root.locator('[data-q-component="FileUpload"]');
}

function part(root: Locator, name: string): Locator {
  return comp(root).locator(`[data-q-part="${name}"]`);
}

async function addForm(
  root: Locator,
  update: (patch: { [key: string]: unknown }) => unknown,
) {
  await root.evaluate((el) => {
    const doc = el.ownerDocument;
    if (doc.getElementById("upload-form")) return;
    const form = doc.createElement("form");
    form.id = "upload-form";
    el.appendChild(form);
  });
  await update({ form: "upload-form" });
}

async function formEntries(root: Locator) {
  return root.evaluate(() => {
    const form = document.getElementById(
      "upload-form",
    ) as HTMLFormElement | null;
    if (!form) return [];
    return Array.from(new FormData(form).entries()).map(([key, value]) => {
      if (value instanceof File) {
        return {
          name: key,
          file: value.name,
          size: value.size,
          type: value.type,
        };
      }
      return { name: key, file: String(value), size: -1, type: "" };
    });
  });
}

async function formTexts(root: Locator) {
  return root.evaluate(async () => {
    const form = document.getElementById(
      "upload-form",
    ) as HTMLFormElement | null;
    if (!form) return [];
    const files = Array.from(new FormData(form).entries())
      .map((entry) => entry[1])
      .filter((value) => value instanceof File);
    const texts: string[] = [];
    for (const file of files) texts.push(await (file as File).text());
    return texts;
  });
}

async function dispatchDrag(
  root: Locator,
  kind: string,
  files: { name: string; content: string; type: string }[],
) {
  await part(root, "dropzone").evaluate(
    (el, payload: { kind: string; files: typeof files }) => {
      const transfer = new DataTransfer();
      for (const item of payload.files) {
        transfer.items.add(
          new File([item.content], item.name, { type: item.type }),
        );
      }
      const init = { bubbles: true, cancelable: true, dataTransfer: transfer };
      const names =
        payload.kind === "drop"
          ? ["dragenter", "dragover", "drop"]
          : [payload.kind];
      for (const name of names) el.dispatchEvent(new DragEvent(name, init));
    },
    { kind, files },
  );
}

async function urlLog(page: Page) {
  return page.evaluate(() => {
    const win = window as unknown as UploadWindow;
    const box = win.__uploadUrls as
      { created: string[]; revoked: string[] } | undefined;
    return box
      ? { created: [...box.created], revoked: [...box.revoked] }
      : { created: [] as string[], revoked: [] as string[] };
  });
}

scenario(
  "FileUpload",
  "selects files by keyboard through the trigger, accumulates repeats, rejects duplicates, submits real FormData and removes files",
  async ({ page, root, update, trace }) => {
    const upload = comp(root);
    const trigger = part(root, "trigger");
    const input = part(root, "input");
    await expect(upload).toHaveAttribute("data-state", "empty");
    await trigger.focus();
    await expect(trigger).toBeFocused();
    const chooserPromise = page.waitForEvent("filechooser");
    await page.keyboard.press("Enter");
    const chooser = await chooserPromise;
    await chooser.setFiles([
      {
        name: "alpha.txt",
        mimeType: "text/plain",
        buffer: Buffer.from("hello"),
      },
    ]);
    await expect(
      part(root, "fileName").filter({ hasText: "alpha.txt" }),
    ).toBeVisible();
    await input.setInputFiles([
      {
        name: "beta.txt",
        mimeType: "text/plain",
        buffer: Buffer.from("world!"),
      },
    ]);
    await expect(part(root, "item")).toHaveCount(2);
    await expect(upload).toHaveAttribute("data-state", "filled");
    await addForm(root, update);
    expect(await formEntries(root)).toEqual([
      { name: "files", file: "alpha.txt", size: 5, type: "text/plain" },
      { name: "files", file: "beta.txt", size: 6, type: "text/plain" },
    ]);
    expect(await formTexts(root)).toEqual(["hello", "world!"]);
    await input.setInputFiles([
      {
        name: "alpha.txt",
        mimeType: "text/plain",
        buffer: Buffer.from("hello"),
      },
    ]);
    await expect(
      comp(root).getByText("alpha.txt is already selected."),
    ).toBeVisible();
    await expect(part(root, "item")).toHaveCount(2);
    expect(await formEntries(root)).toHaveLength(2);
    const rejectedTrace = (await trace())
      .filter((entry) => entry.name === "rejected")
      .map((entry) => JSON.stringify(entry.detail))
      .join(" ");
    expect(rejectedTrace).toContain('"reason":"duplicate"');
    await comp(root).getByRole("button", { name: "Remove: alpha.txt" }).click();
    await expect(part(root, "item")).toHaveCount(1);
    expect(await formEntries(root)).toEqual([
      { name: "files", file: "beta.txt", size: 6, type: "text/plain" },
    ]);
    const changeTrace = (await trace()).filter(
      (entry) => entry.name === "valueChange",
    );
    expect(changeTrace.length).toBeGreaterThan(2);
  },
  {
    label: "Upload files",
    name: "files",
    hint: "Text files only.",
    accept: ".txt",
    multiple: true,
    maxFiles: 4,
    maxSize: 1024,
  },
);

scenario(
  "FileUpload",
  "drops mixed valid and rejected files with type, size and count reasons",
  async ({ root, update, trace }) => {
    await dispatchDrag(root, "dragenter", []);
    await expect(comp(root)).toHaveAttribute("data-state", "dragging");
    await dispatchDrag(root, "drop", [
      { name: "ok.txt", content: "12345", type: "text/plain" },
      { name: "bad.exe", content: "xx", type: "application/x-msdownload" },
      { name: "big.txt", content: "12345678901234567890", type: "text/plain" },
    ]);
    await expect(part(root, "item")).toHaveCount(1);
    await expect(
      part(root, "fileName").filter({ hasText: "ok.txt" }),
    ).toBeVisible();
    await expect(comp(root)).toHaveAttribute("data-state", "filled");
    await expect(
      comp(root).getByText("bad.exe has an unsupported file type."),
    ).toBeVisible();
    await expect(
      comp(root).getByText("big.txt exceeds the maximum file size of 10 B."),
    ).toBeVisible();
    await dispatchDrag(root, "drop", [
      { name: "second.txt", content: "abc", type: "text/plain" },
      { name: "third.txt", content: "def", type: "text/plain" },
    ]);
    await expect(part(root, "item")).toHaveCount(2);
    await expect(
      comp(root).getByText("third.txt exceeds the maximum of 2 files."),
    ).toBeVisible();
    await expect(
      comp(root).getByText("bad.exe has an unsupported file type."),
    ).toHaveCount(0);
    const rejectedTrace = (await trace())
      .filter((entry) => entry.name === "rejected")
      .map((entry) => JSON.stringify(entry.detail))
      .join(" ");
    expect(rejectedTrace).toContain('"reason":"type"');
    expect(rejectedTrace).toContain('"reason":"size"');
    expect(rejectedTrace).toContain('"reason":"count"');
    await addForm(root, update);
    expect((await formEntries(root)).map((entry) => entry.file)).toEqual([
      "ok.txt",
      "second.txt",
    ]);
  },
  {
    label: "Upload files",
    name: "files",
    accept: "text/plain,.pdf",
    multiple: true,
    maxFiles: 2,
    maxSize: 10,
  },
);

scenario(
  "FileUpload",
  "resets to empty on form reset, selects again afterwards, and ignores drops while disabled",
  async ({ root, update, events }) => {
    const input = part(root, "input");
    const trigger = part(root, "trigger");
    await input.setInputFiles([
      { name: "a.txt", mimeType: "text/plain", buffer: Buffer.from("a") },
    ]);
    await input.setInputFiles([
      { name: "b.txt", mimeType: "text/plain", buffer: Buffer.from("bb") },
    ]);
    await expect(part(root, "item")).toHaveCount(2);
    await addForm(root, update);
    expect(await formEntries(root)).toHaveLength(2);
    await root.evaluate(() => {
      const form = document.getElementById(
        "upload-form",
      ) as HTMLFormElement | null;
      form?.reset();
    });
    await expect(part(root, "item")).toHaveCount(0);
    await expect(comp(root)).toHaveAttribute("data-state", "empty");
    expect(await formEntries(root)).toEqual([]);
    await expect
      .poll(async () =>
        input.evaluate((el) => (el as HTMLInputElement).files?.length ?? -1),
      )
      .toBe(0);
    const afterReset = await events();
    expect(JSON.stringify(afterReset[afterReset.length - 1])).toBe("[]");
    await input.setInputFiles([
      { name: "c.txt", mimeType: "text/plain", buffer: Buffer.from("ccc") },
    ]);
    await expect(part(root, "item")).toHaveCount(1);
    await update({ disabled: true });
    await expect(comp(root)).toHaveAttribute("data-state", "disabled");
    await expect(trigger).toBeDisabled();
    await expect(input).toBeDisabled();
    await expect(part(root, "remove")).toBeDisabled();
    await dispatchDrag(root, "drop", [
      { name: "d.txt", content: "d", type: "text/plain" },
    ]);
    await expect(part(root, "item")).toHaveCount(1);
    await update({ disabled: false });
    await expect(part(root, "remove")).toBeEnabled();
    await part(root, "remove").click();
    await expect(part(root, "item")).toHaveCount(0);
  },
  {
    label: "Upload files",
    name: "files",
    accept: ".txt",
    multiple: true,
    maxFiles: 4,
  },
);

scenario(
  "FileUpload",
  "revokes preview object URLs on removal and on destroy",
  async ({ page, root, destroy }) => {
    await page.evaluate(() => {
      const win = window as unknown as UploadWindow;
      const created: string[] = [];
      const revoked: string[] = [];
      const create = URL.createObjectURL.bind(URL);
      const revoke = URL.revokeObjectURL.bind(URL);
      URL.createObjectURL = (file) => {
        const url = create(file);
        created.push(url);
        return url;
      };
      URL.revokeObjectURL = (url) => {
        revoked.push(url);
        revoke(url);
      };
      win.__uploadUrls = { created, revoked };
    });
    const png = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=",
      "base64",
    );
    const input = part(root, "input");
    await input.setInputFiles([
      { name: "dot.png", mimeType: "image/png", buffer: png },
    ]);
    await expect(part(root, "preview")).toBeVisible();
    let log = await urlLog(page);
    expect(log.created).toHaveLength(1);
    expect(log.revoked).toEqual([]);
    await part(root, "remove").click();
    await expect(part(root, "preview")).toHaveCount(0);
    await expect
      .poll(async () => (await urlLog(page)).revoked)
      .toEqual([log.created[0]]);
    await input.setInputFiles([
      { name: "dot.png", mimeType: "image/png", buffer: png },
    ]);
    await expect(part(root, "preview")).toBeVisible();
    log = await urlLog(page);
    expect(log.created).toHaveLength(2);
    await destroy();
    await expect
      .poll(async () => (await urlLog(page)).revoked)
      .toEqual(log.created);
  },
  {
    label: "Upload files",
    name: "files",
    accept: "image/png",
    showPreview: true,
  },
);

scenario(
  "FileUpload",
  "shows externally controlled files without emitting, and clears on an external empty value",
  async ({ page, root, update, trace }) => {
    await addForm(root, update);
    const before = (await trace()).length;
    await page.evaluate(async () => {
      const win = window as unknown as UploadWindow;
      const fixture = win.__quirkFixture as {
        update: (patch: { [key: string]: unknown }) => unknown;
      };
      const file = new File(["controlled"], "ctrl.txt", {
        type: "text/plain",
      });
      await fixture.update({ value: [file] });
    });
    await expect(
      part(root, "fileName").filter({ hasText: "ctrl.txt" }),
    ).toBeVisible();
    expect((await trace()).length).toBe(before);
    expect(await formEntries(root)).toEqual([
      { name: "files", file: "ctrl.txt", size: 10, type: "text/plain" },
    ]);
    expect(await formTexts(root)).toEqual(["controlled"]);
    await page.evaluate(async () => {
      const win = window as unknown as UploadWindow;
      const fixture = win.__quirkFixture as {
        update: (patch: { [key: string]: unknown }) => unknown;
      };
      await fixture.update({ value: [] });
    });
    await expect(part(root, "item")).toHaveCount(0);
    expect(await formEntries(root)).toEqual([]);
  },
  {
    label: "Upload files",
    name: "files",
    accept: ".txt",
    multiple: true,
  },
);

scenario(
  "FileUpload",
  "replaces the selection instead of accumulating when multiple is false",
  async ({ root, update }) => {
    const input = part(root, "input");
    await input.setInputFiles([
      { name: "one.txt", mimeType: "text/plain", buffer: Buffer.from("one") },
    ]);
    await expect(part(root, "item")).toHaveCount(1);
    await input.setInputFiles([
      { name: "two.txt", mimeType: "text/plain", buffer: Buffer.from("two") },
    ]);
    await expect(part(root, "item")).toHaveCount(1);
    await expect(
      part(root, "fileName").filter({ hasText: "two.txt" }),
    ).toBeVisible();
    await expect(
      part(root, "fileName").filter({ hasText: "one.txt" }),
    ).toHaveCount(0);
    await addForm(root, update);
    expect(await formEntries(root)).toEqual([
      { name: "files", file: "two.txt", size: 3, type: "text/plain" },
    ]);
  },
  {
    label: "Upload files",
    name: "files",
    accept: ".txt",
    multiple: false,
  },
);
