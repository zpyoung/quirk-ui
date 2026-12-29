import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { PNG } from "pngjs";
import { darkStudies } from "../dark";
import { isDarkTopic } from "../catalog";
import sessionHistory from "../quirk-style-test.json" with { type: "json" };
import { sessionKey } from "../trials";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });

test("dark mode persists across Library targets and full pages without changing the test history", async ({
  page,
}) => {
  await page.goto("/#library/component/TextField/react");
  await button(page, "Dark mode").click();
  const library = page.locator(".lib");
  await expect(library).toHaveCSS("color-scheme", "dark");
  for (const target of ["react", "vanilla", "html"]) {
    await page.goto(`/#library/component/TextField/${target}`);
    const field = page
      .locator(`iframe[src*="target=${target}"]`)
      .contentFrame()
      .getByRole("textbox");
    await expect(field).toHaveCSS("color-scheme", "dark");
  }
  await page.reload();
  await expect(button(page, "Dark mode")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await button(page, "Compositions").click();
  await expect(page.locator(".qp-page")).toHaveCSS("color-scheme", "dark");
  await button(page, "Dark mode").click();
  await expect(page.locator(".qp-page")).toHaveCSS("color-scheme", "light");
  expect(
    await page.evaluate((key) => localStorage.getItem(key), sessionKey),
  ).toBeNull();
});

test("dark drawer stays above the chart and exposes a legible title on mobile", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await button(page, "Dark mode").click();
  await button(page, "Single").click();
  await button(page, "Open controls").click();
  const panel = page.getByRole("dialog");
  await expect(panel).toHaveCSS("color-scheme", "dark");
  const heading = panel.getByRole("heading", { name: "Style presets" });
  await expect(heading).toHaveCSS(
    "color",
    await panel.evaluate((el) => getComputedStyle(el).color),
  );
  await expect(panel).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(button(page, "Open controls")).toBeFocused();
});

test("the dark round shows distinct dark pairs, resumes in place and exports only the selected dark overrides", async ({
  page,
}) => {
  // Start just before the dark round, retaining the real component and page choices.
  const saved = {
    base: sessionHistory.base,
    votes: sessionHistory.votes.filter((vote) => !isDarkTopic(vote.topic)),
    active: "style",
    review: true,
  };
  await page.setViewportSize({ width: 1280, height: 920 });
  await page.goto("/");
  await page.evaluate(
    ({ key, saved }) => localStorage.setItem(key, JSON.stringify(saved)),
    { key: sessionKey, saved },
  );
  await button(page, "Style test").click();
  await button(page, "Test dark mode").click();
  await expect(button(page, "Undo choice")).toBeDisabled();
  for (const [i, study] of darkStudies.entries()) {
    if (i === 1) {
      await page.reload();
      await button(page, "Style test").click();
    }
    const pair = page.locator(".test-pair");
    await expect(pair).toHaveAttribute("data-topic", study.topic);
    const frames = pair.locator("iframe");
    const images = await Promise.all(
      [0, 1].map(async (index) => {
        const frame = frames.nth(index).contentFrame();
        await expect(frame.locator("html")).toHaveAttribute(
          "data-ready",
          "true",
        );
        await expect(frame.locator(".lab-frame-theme")).toHaveCSS(
          "color-scheme",
          "dark",
        );
        return PNG.sync.read(
          await frames.nth(index).screenshot({ animations: "disabled" }),
        );
      }),
    );
    const [a, b] = images;
    let changed = 0;
    for (let y = 0; y < Math.min(a.height, b.height); y++)
      for (let x = 0; x < Math.min(a.width, b.width); x++) {
        const ai = (y * a.width + x) * 4,
          bi = (y * b.width + x) * 4;
        if (
          Math.abs(a.data[ai] - b.data[bi]) +
            Math.abs(a.data[ai + 1] - b.data[bi + 1]) +
            Math.abs(a.data[ai + 2] - b.data[bi + 2]) >
          24
        )
          changed++;
      }
    expect(changed, study.topic).toBeGreaterThan(80);
    await button(page, "Choose 2").click();
  }
  await expect(page.locator(".test-results")).toBeVisible();
  const session = await page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)!),
    sessionKey,
  );
  expect(session.votes.slice(0, saved.votes.length)).toEqual(saved.votes);
  const file = page.waitForEvent("download");
  await button(page, "Export style").click();
  const profile = JSON.parse(readFileSync(await (await file).path(), "utf8"));
  expect(profile.dark).toBe(true);
  for (const study of darkStudies) {
    expect(profile.variants[study.topic]).toBe(study.options[1][0]);
    expect(profile.tokens[study.token]).toBe(study.options[1][2]);
  }
  await button(page, "Library").click();
  await expect(page.locator(".lib")).toHaveCSS("color-scheme", "light");
  await button(page, "Dark mode").click();
  await expect(page.locator(".lib")).toHaveCSS(
    "background-color",
    "rgb(25, 37, 53)",
  );
});
