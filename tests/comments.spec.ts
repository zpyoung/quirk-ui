import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";

const button = (page: Page, name: string | RegExp) =>
  page.getByRole("button", { name, exact: typeof name === "string" });
const select = (page: Page, name: string) =>
  page.getByRole("combobox", { name, exact: true });
const tab = (page: Page, name: string) =>
  page.getByRole("tab", { name, exact: true });
const comment = (page: Page) =>
  page.getByRole("textbox", { name: "Choice comment", exact: true });
const summary = (page: Page) =>
  page.locator("summary").filter({ hasText: /^Choice comments \(\d+\)$/ });
const pick = (page: Page, side: 1 | 2) =>
  button(page, new RegExp(`^Choose ${side}(?::|$)`));

async function openComment(page: Page) {
  await button(page, "Add comment").click();
  const field = comment(page);
  await expect(field).toBeFocused();
  return field;
}

async function addComment(page: Page, text: string) {
  await (await openComment(page)).fill(text);
}

async function downloadText(page: Page, name: string) {
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    button(page, name).click(),
  ]);
  return readFile(await download.path(), "utf8");
}

function expectPrivateExport(text: string, ...comments: string[]) {
  for (const note of comments) expect(text).not.toContain(note);
  expect(text).not.toMatch(/"(?:choiceComments|comments?)"\s*:/);
}

test("a style comment stays with its round and is removed when the choice is undone", async ({
  page,
}) => {
  await page.goto("/");
  await button(page, "Style test").click();
  const round = page.locator(".test-round");
  await expect(round).toContainText("Overall style · Round 1");
  await pick(page, 1).click();
  await expect(round).toContainText("Overall style · Round 2");
  await expect(button(page, "Undo choice")).toBeEnabled();

  await button(page, "Show values").click();
  const choice = await pick(page, 2).getAttribute("aria-label");
  expect(choice).toMatch(/^Choose 2: .+/);
  const field = await openComment(page);
  await field.fill("Private note: layout ");
  for (const key of ["1", "2", "=", "Backspace"]) {
    await page.keyboard.press(key);
    await expect(round).toContainText("Overall style · Round 2");
  }
  const note = "Private note: layout 12";
  await expect(field).toHaveValue(note);
  await pick(page, 2).click();
  await expect(round).toContainText("Overall style · Round 3");
  await expect(comment(page)).toHaveCount(0);
  await expect(await openComment(page)).toHaveValue("");
  await comment(page).fill("Unsubmitted draft");
  await button(page, "View results").click();

  await page.reload();
  await button(page, "Style test").click();
  await expect(summary(page)).toHaveText("Choice comments (1)");
  await expect(page.getByText(note, { exact: true })).toBeHidden();
  await summary(page).click();
  await expect(page.getByText(note, { exact: true })).toBeVisible();
  expect(JSON.parse(await downloadText(page, "Export comments"))).toEqual([
    {
      topic: "Overall style",
      choice: choice?.slice("Choose 2: ".length),
      comment: note,
    },
  ]);
  expectPrivateExport(
    await downloadText(page, "Export style"),
    note,
    "Unsubmitted draft",
  );

  await button(page, "Undo choice").click();
  await expect(round).toContainText("Overall style · Round 2");
  await button(page, "View results").click();
  await expect(summary(page)).toHaveCount(0);
  await expect(button(page, "Export comments")).toHaveCount(0);
});

test("dark results scope comments until All results is selected", async ({
  page,
}) => {
  await page.goto("/");
  await button(page, "Style test").click();
  const lightNote = "Light comparison: less visual noise.";
  const darkNote = "Dark comparison: the inbox is easier to scan.";
  await addComment(page, lightNote);
  await pick(page, 1).click();

  await button(page, "Test dark mode").click();
  await expect(page.locator(".test-pair")).toHaveAttribute(
    "data-topic",
    "dark:canvas",
  );
  await addComment(page, darkNote);
  await pick(page, 2).click();
  await button(page, "View results").click();
  await expect(summary(page)).toHaveText("Choice comments (1)");
  await summary(page).click();
  await expect(page.getByText(darkNote, { exact: true })).toBeVisible();
  await expect(page.getByText(lightNote, { exact: true })).toHaveCount(0);
  expect(JSON.parse(await downloadText(page, "Export comments"))).toEqual([
    { topic: "Canvas tone", choice: "Blue slate", comment: darkNote },
  ]);

  await button(page, "All results").click();
  await expect(summary(page)).toHaveText("Choice comments (2)");
  if (!(await button(page, "Export comments").isVisible()))
    await summary(page).click();
  await expect(page.getByText(lightNote, { exact: true })).toBeVisible();
  await expect(page.getByText(darkNote, { exact: true })).toBeVisible();
});

test("profile comments record keep and use choices without keeping skipped drafts or sharing across profiles", async ({
  page,
}) => {
  await page.goto("/#profiles");
  const profile = select(page, "Design profile");
  await expect(profile).toHaveValue("personal");
  await button(page, "New profile").click();
  await page.getByLabel("Profile name", { exact: true }).fill("Reading room");
  await select(page, "Profile type").selectOption("app");
  await select(page, "Starting point").selectOption({ label: "My design" });
  await button(page, "Create profile").click();
  await expect(
    page.getByRole("heading", { name: "Reading room", exact: true }),
  ).toBeVisible();

  await tab(page, "Refine").click();
  await select(page, "Test mode").selectOption("specific");
  await select(page, "Topic").selectOption("radius");
  const current = page
    .locator(".pf-refine-label")
    .filter({ hasText: "Current winner" });
  const keepChoice = await current.locator("span").innerText();
  const keepNote = "The current corners suit the cards.";
  await addComment(page, keepNote);
  await button(page, "Keep current").click();
  await expect(
    page.getByRole("heading", { name: "Round complete" }),
  ).toBeVisible();

  await select(page, "Topic").selectOption("density");
  const skipped = "This draft should go away when I skip.";
  await addComment(page, skipped);
  await button(page, "Skip").click();
  await expect(
    page.getByRole("heading", { name: "Round complete" }),
  ).toBeVisible();
  await button(page, "Start another round").click();
  await expect(await openComment(page)).toHaveValue("");
  const alternative = page
    .locator(".pf-refine-label")
    .filter({ hasText: "Alternative" });
  const useChoice = await alternative.locator("span").innerText();
  const useTopic = await select(page, "Topic")
    .locator("option:checked")
    .innerText();
  const useNote = "The alternative gives the rows enough room.";
  await comment(page).fill(useNote);
  await button(page, "Use alternative").click();
  await expect(
    page.getByRole("heading", { name: "Round complete" }),
  ).toBeVisible();

  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Reading room", exact: true }),
  ).toBeVisible();
  await tab(page, "History").click();
  const history = page.getByRole("tabpanel", { name: "History" });
  await expect(summary(page)).toHaveText("Choice comments (2)");
  await summary(page).click();
  await expect(
    history.getByText(keepNote, { exact: true }).first(),
  ).toBeVisible();
  await expect(
    history.getByText(useNote, { exact: true }).first(),
  ).toBeVisible();
  await expect(history.getByText(skipped, { exact: true })).toHaveCount(0);
  const exported: unknown = JSON.parse(
    await downloadText(page, "Export comments"),
  );
  expect(exported).toHaveLength(2);
  expect(exported).toEqual(
    expect.arrayContaining([
      { topic: "Card corners", choice: keepChoice, comment: keepNote },
      { topic: useTopic, choice: useChoice, comment: useNote },
    ]),
  );
  expectPrivateExport(
    await downloadText(page, "Export package"),
    keepNote,
    useNote,
    skipped,
  );

  await profile.selectOption("personal");
  if (!(await history.isVisible())) await tab(page, "History").click();
  await expect(history).toBeVisible();
  await expect(history.getByText(keepNote, { exact: true })).toHaveCount(0);
  await expect(history.getByText(useNote, { exact: true })).toHaveCount(0);
  await expect(summary(page)).toHaveCount(0);
});
