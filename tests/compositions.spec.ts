import { expect, test, type Page } from "@playwright/test";
import { pages } from "../compositions/catalog";
import { studies, studyId } from "../lab/studies";
import { migrateSession, sessionKey } from "../trials";
import legacy from "./fixtures/quirk-style-test-v1.json" with { type: "json" };

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const diagram = (page: Page) =>
  page.getByRole("region", { name: "Workflow diagram" });
const layout = (page: Page) =>
  page.getByRole("combobox", { name: "Page layout" });

test("editing before a fork preserves both branches, and undo and preview share the draft", async ({
  page,
}) => {
  await page.goto("/#compositions/workflow-editor");
  const name = page.getByRole("textbox", { name: "Step name" });
  await button(page, "Add step").click();
  await expect(name).toBeFocused();
  await name.fill("Check signatures");
  await name.press("Enter");
  await expect(
    diagram(page).getByRole("button", { name: /^Check signatures,/ }),
  ).toBeVisible();
  await layout(page).selectOption("inspector-below");
  const inspector = page.getByRole("region", { name: "Step inspector" });
  await expect(
    inspector.getByRole("button", { name: /Select step Run tests/ }),
  ).toBeVisible();
  await expect(
    inspector.getByRole("button", { name: /Select step Check types/ }),
  ).toBeVisible();
  await button(page, "Remove step").click();
  await expect(
    diagram(page).getByRole("button", { name: /^Check signatures,/ }),
  ).toHaveCount(0);
  await button(page, "Undo").click();
  await expect(name).toHaveValue("Check signatures");
  await button(page, "Run preview").click();
  await expect(page).toHaveURL(/#compositions\/workflow-status$/);
  await expect(
    diagram(page).getByRole("button", { name: /^Check signatures,/ }),
  ).toBeVisible();
  await page.goBack();
  await expect(
    diagram(page).getByRole("button", { name: /^Check signatures,/ }),
  ).toBeVisible();
});

test("pause holds the run, resume reaches the end, and restart queues downstream work", async ({
  page,
}) => {
  await page.clock.install();
  await page.goto("/#compositions/workflow-status");
  await button(page, "Pause").click();
  const running = diagram(page).getByRole("button", { name: /^Run tests,/ });
  await expect(running).toHaveAccessibleName(/Paused/);
  await page.clock.runFor(3000);
  await expect(running).toHaveAccessibleName(/Paused/);
  await button(page, "Resume").click();
  await page.clock.fastForward(120000);
  const end = diagram(page).getByRole("button", { name: /^Publish,/ });
  await expect(end).toHaveAccessibleName(/Done/);
  await button(page, "Restart").click();
  await expect(end).toHaveAccessibleName(/Queued/);
  await expect(
    diagram(page).getByRole("button", { name: /^Release tag,/ }),
  ).toHaveAccessibleName(/Running/);
});

test("task edits survive a filtered list, switching to board, and reload", async ({
  page,
}) => {
  await page.goto("/#compositions/task-manager");
  await button(page, "New task").click();
  await page
    .getByRole("textbox", { name: "Task title", exact: true })
    .fill("Verify release notes");
  await button(page, "Create task").click();
  await button(page, "Mark done").click();
  const search = page.getByLabel("Search tasks", { exact: true });
  await search.fill("Verify release notes");
  await layout(page).selectOption("board");
  await expect(search).toHaveValue("Verify release notes");
  await expect(
    page.getByRole("button", { name: /Verify release notes/ }),
  ).toBeVisible();
  await page.reload();
  await search.fill("Verify release notes");
  await page
    .getByRole("region", { name: "Task filters" })
    .getByLabel("Status", { exact: true })
    .selectOption({ label: "Done" });
  await expect(
    page.getByRole("button", { name: /Verify release notes/ }),
  ).toBeVisible();
});

test("section links stay inside the reader and preserve the composition URL", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/#compositions/explainer");
  await layout(page).selectOption("inline-outline");
  const link = page.getByRole("link", { name: /Parallel checks/i });
  await link.click();
  await expect(
    page.getByRole("heading", { name: "Why the checks run together" }),
  ).toBeInViewport();
  await expect(page).toHaveURL(/#compositions\/explainer$/);
  await button(page, "Open the live run").click();
  await expect(diagram(page)).toBeVisible();
});

test("a completed round offers just new pages and the chosen layout reaches the live recipe", async ({
  page,
  context,
}) => {
  const saved = migrateSession(legacy);
  const prior = studies.filter((s) => !pages.some((p) => p.name === s.name));
  const topics = prior.map(studyId);
  saved.newOnly = { topics, startVote: saved.votes.length };
  for (const topic of topics)
    saved.votes.push({
      version: 2,
      catalogVersion: 3,
      topic,
      topicId: topic,
      pick: "pass",
      optionId: null,
      retest: false,
    });
  await page.goto("/");
  await page.evaluate(([key, data]) => localStorage.setItem(key, data), [
    sessionKey,
    JSON.stringify(saved),
  ] as const);
  await page.reload();
  await button(page, "Continue new only").click();
  await expect(button(page, "Undo choice")).toBeDisabled();
  await expect(page.locator(".test-pair")).toHaveAttribute(
    "data-topic",
    "composition:workflow-editor",
  );
  await button(page, "Choose 2").click();
  const stored = await page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)!),
    sessionKey,
  );
  expect(stored.newOnly.topics).toEqual(pages.map(studyId));
  expect(stored.votes.slice(0, -1)).toEqual(saved.votes);
  await button(page, "Compositions").click();
  await expect(layout(page)).toHaveValue("inspector-below");
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await button(page, "Design rules").click();
  await button(page, "Copy recipe").click();
  await expect
    .poll(() => page.evaluate(() => navigator.clipboard.readText()))
    .toContain("inspector-below");
  await page.keyboard.press("Escape");
  await expect(button(page, "Design rules")).toBeFocused();
});
