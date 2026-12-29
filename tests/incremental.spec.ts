import {
  expect,
  test,
  type Frame,
  type Locator,
  type Page,
} from "@playwright/test";
import { readFileSync } from "node:fs";
import pixelmatch from "pixelmatch";
import { PNG } from "pngjs";
import { registry } from "../core/index";
import {
  isStudyId,
  studies,
  studyById,
  studyId,
  studyIds,
  type StudyId,
} from "../lab/studies";
import type { Study } from "../lab/types";
import { pageByName } from "../compositions/catalog";

const SESSION_KEY = "quirk.style-test.v1";
const seedText = readFileSync(
  new URL("./fixtures/quirk-style-test-v1.json", import.meta.url),
  "utf8",
);
type SeedVote = { topic: string; pick: number | string; retest?: boolean };
type Seed = {
  votes: SeedVote[];
  active: string;
  review?: boolean;
  base: object;
};
const seed = JSON.parse(seedText) as Seed;
const COMPONENT_IDS = studyIds.filter((id) => id.startsWith("component:"));
const COMPOSITION_IDS = studyIds.filter((id) => id.startsWith("composition:"));
const OVERLAY_STUDIES = studies.filter((s) =>
  /Dialog|Drawer|Menu|Popover|Tooltip|Palette|Dropdown|Combobox|Select|Toast|Tour|Overlay|Sheet|Modal/i.test(
    s.name,
  ),
);
type StoredVote = {
  topic?: string;
  topicId: string;
  pick?: number | string;
  optionId?: string | null;
  retest?: boolean;
};
type StoredSession = {
  votes: StoredVote[];
  active?: string;
  review?: boolean;
  newOnly?: { topics: string[]; startVote: number };
  [key: string]: unknown;
};
const styleTest = (page: Page) => page.locator("main.style-test");
const pair = (page: Page) => styleTest(page).locator(".test-pair");
const pickButton = (page: Page, index: 0 | 1) =>
  pair(page).getByRole("button", {
    name: new RegExp(`^Choose ${index + 1}(?::|$)`),
    exact: false,
  });
async function openSeeded(page: Page, sessionText = seedText) {
  await page.goto("/");
  await page.evaluate(([key, value]) => localStorage.setItem(key, value), [
    SESSION_KEY,
    sessionText,
  ] as const);
  await page.getByRole("button", { name: "Style test", exact: true }).click();
}
async function currentTopic(page: Page) {
  await expect(pair(page)).toBeVisible();
  const topic = await pair(page).getAttribute("data-topic");
  expect(topic, "test-pair must carry data-topic").toBeTruthy();
  return topic!;
}
async function waitTopicChanged(page: Page, previous: string) {
  await expect
    .poll(
      async () => {
        const topic = await pair(page)
          .getAttribute("data-topic")
          .catch(() => null);
        return topic !== null && topic !== previous ? topic : null;
      },
      { timeout: 5_000 },
    )
    .not.toBeNull();
  return currentTopic(page);
}
function expectNewTopic(topic: string): asserts topic is StudyId {
  expect(isStudyId(topic), topic).toBeTruthy();
}
async function continueNewOnly(page: Page) {
  const button = styleTest(page).getByRole("button", {
    name: "Continue new only",
    exact: true,
  });
  await expect(button).toBeVisible();
  await button.click();
  const topic = await currentTopic(page);
  expectNewTopic(topic);
  return topic;
}
async function readSession(page: Page) {
  const raw = await page.evaluate(
    (key) => localStorage.getItem(key),
    SESSION_KEY,
  );
  expect(raw, "session must persist to localStorage").toBeTruthy();
  return JSON.parse(raw!) as StoredSession;
}
async function expectVoteCount(page: Page, expected: number) {
  await expect
    .poll(
      async () => {
        const raw = await page
          .evaluate((key) => localStorage.getItem(key), SESSION_KEY)
          .catch(() => null);
        return raw ? (JSON.parse(raw) as StoredSession).votes.length : -1;
      },
      { timeout: 5_000 },
    )
    .toBe(expected);
}
function voteFor(session: StoredSession, id: string) {
  return [...session.votes].reverse().find((v) => v.topicId === id);
}
async function pickRevealed(page: Page, index: 0 | 1) {
  const topic = await currentTopic(page);
  const reveal = styleTest(page)
    .locator(".test-tools")
    .getByRole("button", { name: /^(Show|Hide) values$/ });
  if ((await reveal.getAttribute("aria-pressed").catch(() => null)) !== "true")
    await reveal.click();
  const button = pickButton(page, index);
  await expect(button).toBeVisible();
  const label = (await button.getAttribute("aria-label"))
    ?.split(": ")
    .pop()
    ?.trim();
  expectNewTopic(topic);
  const study = studyById.get(topic)!;
  const option = study.options.find((o) => o.label === label);
  expect(
    option,
    `revealed label must match a study option for ${topic}: ${label}`,
  ).toBeTruthy();
  await button.click();
  return { topic, optionId: option!.id, index };
}
async function setAllTopics(page: Page, on: boolean) {
  if (!on) {
    await continueNewOnly(page);
    return;
  }
  const control = page.getByRole("button", { name: "All topics", exact: true });
  await expect(control).toBeVisible();
  await control.click();
  await expect(
    styleTest(page).getByRole("button", {
      name: "Continue new only",
      exact: true,
    }),
  ).toBeVisible();
}
const topicSelect = (page: Page) =>
  styleTest(page).locator('select[aria-label="Test topic"]');
async function jumpWithMobileSelect(page: Page, id: StudyId) {
  const select = topicSelect(page);
  await expect(select).toBeVisible();
  await select.selectOption(id);
  await expect
    .poll(async () => await pair(page).getAttribute("data-topic"), {
      timeout: 5_000,
    })
    .toBe(id);
}
async function jumpWithSidebar(page: Page, title: string, group: string) {
  const headings = page.locator("nav.subjects button.topic-heading");
  const findHeading = async () => {
    for (const heading of await headings.all()) {
      const text = (await heading.innerText()).replace(/\s+/g, " ").trim();
      const escaped = group.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      if (text === group || new RegExp(`^${escaped}\\s+\\d+/\\d+$`).test(text))
        return heading;
    }
    return null;
  };
  const findLinks = async () => {
    const heading = await findHeading();
    if (!heading) return [];
    const links = heading.locator("..").locator("button.topic-link");
    const matches: Locator[] = [];
    for (const link of await links.all()) {
      const text = (await link.innerText())
        .trim()
        .split("\n")[0]!
        .trim()
        .replace(/\s*✓$/, "");
      if (text === title) matches.push(link);
    }
    return matches;
  };
  if ((await findLinks()).length === 0) {
    const heading = await findHeading();
    expect(heading, `topic group heading must exist: ${group}`).not.toBeNull();
    await heading!.click();
    await expect
      .poll(async () => (await findLinks()).length, { timeout: 5_000 })
      .toBe(1);
  }
  const matches = await findLinks();
  expect(
    matches,
    `exactly one sidebar link for ${title} in ${group}`,
  ).toHaveLength(1);
  await matches[0]!.click();
}
function reshapePng(src: PNG, width: number, height: number): PNG {
  const out = new PNG({ width, height });
  const copyWidth = Math.min(src.width, width);
  const copyHeight = Math.min(src.height, height);
  for (const y of Array.from({ length: copyHeight }, (_, i) => i)) {
    src.data.copy(
      out.data,
      y * width * 4,
      y * src.width * 4,
      y * src.width * 4 + copyWidth * 4,
    );
  }
  return out;
}
async function assertPreviewReady(page: Page, study: Study, index: 0 | 1) {
  const variantId = study.options[index].id;
  const iframe = pair(page)
    .locator(".test-option")
    .nth(index)
    .locator("iframe");
  await expect(iframe).toBeVisible();
  const handle = await iframe.elementHandle();
  const frame = await handle?.contentFrame();
  expect(frame, "preview iframe must load").not.toBeNull();
  await expect(frame!.locator("html")).toHaveAttribute("data-ready", "true", {
    timeout: 15_000,
  });
  await frame!.evaluate(async () => {
    await document.fonts.ready;
  });
  await frame!.evaluate(() => {
    const style = document.createElement("style");
    style.textContent =
      "html{scrollbar-width:none!important}::-webkit-scrollbar{display:none!important}";
    document.head.append(style);
  });
  if (pageByName.has(study.name)) {
    // Full-page compositions render as one real page, not one lab
    // cell per registry part, so assert the page and its real
    // components instead of the generic cell layout.
    const pageEl = frame!.locator(
      `.qp-page[data-composition="${study.name}"][data-layout="${variantId}"]`,
    );
    await expect(pageEl).toBeVisible();
    await expect(pageEl.locator("[data-q-component]").first()).toBeVisible();
    await expect
      .poll(
        async () =>
          frame!.evaluate(
            (args) => {
              const root = document.querySelector(
                `.qp-page[data-composition="${args.name}"][data-layout="${args.layout}"]`,
              );
              if (!root) return 0;
              return [...root.querySelectorAll("[data-q-component]")].filter(
                (el) => {
                  const rect = el.getBoundingClientRect();
                  const style = getComputedStyle(el);
                  return (
                    rect.width > 0 &&
                    rect.height > 0 &&
                    style.display !== "none" &&
                    style.visibility !== "hidden"
                  );
                },
              ).length;
            },
            { name: study.name, layout: variantId },
          ),
        { timeout: 5_000 },
      )
      .toBeGreaterThanOrEqual(3);
    await expect(pageEl).toContainText(/\S/);
    return { iframe, frame: frame! };
  }
  if (study.parts?.length) {
    const cells = frame!.locator(
      `[data-composition="${study.name}"][data-layout="${variantId}"] .lab-cell, .lab-cell[data-composition="${study.name}"][data-layout="${variantId}"]`,
    );
    await expect(cells).toHaveCount(study.parts.length);
    for (const [i, part] of study.parts.entries()) {
      const cell = cells.nth(i);
      await expect(cell).toHaveAttribute("data-cell", part.slot);
      const root = cell.locator("[data-q-component]").first();
      await expect(root).toBeVisible();
      const box = await root.boundingBox();
      expect(box?.width ?? 0).toBeGreaterThan(0);
      expect(box?.height ?? 0).toBeGreaterThan(0);
    }
  } else {
    const cell = frame!.locator(
      `.lab-cell[data-study="${study.name}"][data-variant="${variantId}"]`,
    );
    await expect(cell).toBeVisible();
    const root = cell.locator("[data-q-component]").first();
    await expect(root).toBeVisible();
    const box = await root.boundingBox();
    expect(box?.width ?? 0).toBeGreaterThan(0);
    expect(box?.height ?? 0).toBeGreaterThan(0);
  }
  return { iframe, frame: frame! };
}
async function stableSize(iframe: Locator) {
  let previous = "";
  let stableReads = 0;
  await expect
    .poll(
      async () => {
        const box = await iframe.boundingBox().catch(() => null);
        const key = box
          ? `${Math.round(box.width)}x${Math.round(box.height)}`
          : "";
        if (key && key === previous) stableReads += 1;
        else {
          stableReads = 0;
          previous = key;
        }
        return stableReads >= 2;
      },
      { timeout: 10_000 },
    )
    .toBeTruthy();
  const box = await iframe.boundingBox();
  expect(box, "preview iframe must have a box").not.toBeNull();
  return { width: Math.round(box!.width), height: Math.round(box!.height) };
}
const POSITIONER_SELECTORS: { [name: string]: string } = {
  DatePicker: ".q-dates__positioner",
  Menu: ".q-menu__positioner",
  Popover: ".q-popover__positioner",
  Select: ".q-choice__positioner",
  Tour: ".q-tour__positioner",
};

async function assertPositionerFullyVisible(
  frame: Frame,
  study: Study,
  index: 0 | 1,
) {
  const selector = POSITIONER_SELECTORS[study.name];
  if (!selector) return;
  const readVisiblePositioners = () =>
    frame.evaluate((sel) => {
      const frameHeight = window.innerHeight;
      return [...document.querySelectorAll<HTMLElement>(sel)]
        .filter((el) => {
          if (el.hidden) return false;
          const style = getComputedStyle(el);
          if (
            style.display === "none" ||
            style.visibility === "hidden" ||
            Number(style.opacity) === 0
          )
            return false;
          const rect = el.getBoundingClientRect();
          return rect.width > 0 && rect.height > 0;
        })
        .map((el) => {
          const rect = el.getBoundingClientRect();
          const content =
            el.querySelector<HTMLElement>('[data-q-part="content"]') ?? el;
          const contentRect = content.getBoundingClientRect();
          const contentStyle = getComputedStyle(content);
          return {
            top: rect.top,
            bottom: rect.bottom,
            width: rect.width,
            height: rect.height,
            frameHeight,
            contentTop: contentRect.top,
            contentBottom: contentRect.bottom,
            contentVisible:
              contentRect.width > 0 &&
              contentRect.height > 0 &&
              contentStyle.display !== "none" &&
              contentStyle.visibility !== "hidden" &&
              Number(contentStyle.opacity) !== 0,
            text: (el.textContent ?? "").replace(/\s+/g, " ").trim(),
          };
        });
    }, selector);
  // Zag positioning settles asynchronously; wait for a visible
  // positioner whose geometry (and frame height) stops moving.
  let boxes: Awaited<ReturnType<typeof readVisiblePositioners>> = [];
  let previous = "";
  let stableReads = 0;
  await expect
    .poll(
      async () => {
        boxes = await readVisiblePositioners().catch(() => []);
        if (boxes.length === 0) {
          previous = "";
          stableReads = 0;
          return false;
        }
        const key = boxes
          .map((box) =>
            [
              box.top,
              box.bottom,
              box.width,
              box.height,
              box.frameHeight,
              box.contentTop,
              box.contentBottom,
            ]
              .map((value) => Math.round(value))
              .join(","),
          )
          .join("|");
        if (key === previous) stableReads += 1;
        else {
          previous = key;
          stableReads = 0;
        }
        return stableReads >= 2;
      },
      { timeout: 15_000 },
    )
    .toBeTruthy();
  const label = `${study.name} variant ${index}`;
  expect(boxes.length, label + " must show a positioner").toBeGreaterThan(0);
  for (const box of boxes) {
    expect(box.top, label + " positioner top").toBeGreaterThanOrEqual(-1);
    expect(box.bottom, label + " positioner bottom").toBeLessThanOrEqual(
      box.frameHeight + 1,
    );
    expect(
      box.contentVisible,
      label + " positioner content must be visible",
    ).toBeTruthy();
    expect(box.text.length, label + " positioner content text").toBeGreaterThan(
      0,
    );
    expect(box.contentTop, label + " content top").toBeGreaterThanOrEqual(-1);
    expect(box.contentBottom, label + " content bottom").toBeLessThanOrEqual(
      box.frameHeight + 1,
    );
  }
}
async function capturePairDifferences(page: Page, study: Study) {
  const previews = [];
  for (const index of [0, 1] as const)
    previews.push(await assertPreviewReady(page, study, index));
  for (const [index, preview] of previews.entries())
    await assertPositionerFullyVisible(preview.frame, study, index as 0 | 1);
  const buffers: Buffer[] = [];
  for (const preview of previews) {
    await preview.iframe.scrollIntoViewIfNeeded();
    const size = await stableSize(preview.iframe);
    expect(size.width).toBeGreaterThan(0);
    expect(size.height).toBeGreaterThan(0);
    buffers.push(await preview.iframe.screenshot({ animations: "disabled" }));
  }
  const a = PNG.sync.read(buffers[0]!);
  const b = PNG.sync.read(buffers[1]!);
  expect(a.width).toBeGreaterThan(0);
  expect(a.height).toBeGreaterThan(0);
  expect(b.width).toBeGreaterThan(0);
  expect(b.height).toBeGreaterThan(0);
  const withinRounding =
    !(Math.abs(a.width - b.width) > 2) && !(Math.abs(a.height - b.height) > 2);
  const width = withinRounding
    ? Math.min(a.width, b.width)
    : Math.max(a.width, b.width);
  const height = withinRounding
    ? Math.min(a.height, b.height)
    : Math.max(a.height, b.height);
  const left = reshapePng(a, width, height);
  const right = reshapePng(b, width, height);
  const diff = new PNG({ width, height });
  return pixelmatch(left.data, right.data, diff.data, width, height, {
    threshold: 0.1,
    includeAA: false,
    alpha: 0.15,
  });
}
test.describe("incremental style test", () => {
  test("study catalog covers the typed registry without a fixed total", () => {
    expect(new Set(studyIds).size).toBe(studyIds.length);
    expect(COMPONENT_IDS.length).toBeGreaterThanOrEqual(56);
    expect(COMPOSITION_IDS.length).toBeGreaterThanOrEqual(8);
    expect(OVERLAY_STUDIES.length).toBeGreaterThan(0);
    const registryNames = new Set(registry.map((entry) => entry.name));
    for (const study of studies) {
      const id = studyId(study);
      expect(study.options).toHaveLength(2);
      expect(study.options[0]!.id, id).not.toBe(study.options[1]!.id);
      expect(study.options[0]!.label, id).not.toBe(study.options[1]!.label);
      expect(study.options[0]!.label.trim(), id).toBeTruthy();
      if (id.startsWith("component:")) {
        expect(
          registryNames.has(study.name),
          `${id} must name a registry component`,
        ).toBeTruthy();
      }
      for (const part of study.parts ?? []) {
        expect(
          registryNames.has(part.component),
          `${id}/${part.slot} must name a registry component`,
        ).toBeTruthy();
      }
    }
  });
  test("desktop new-only skips legacy topics and keyboard voting advances new topics", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await openSeeded(page);
    const first = await continueNewOnly(page);
    await pickButton(page, 0).click();
    const second = await waitTopicChanged(page, first);
    expectNewTopic(second);
    expect(second).not.toBe(first);
    await page.keyboard.press("2");
    const third = await waitTopicChanged(page, second);
    expectNewTopic(third);
    expect(third).not.toBe(second);
    await expectVoteCount(page, seed.votes.length + 2);
    const session = await readSession(page);
    expect(session.votes).toHaveLength(seed.votes.length + 2);
    expect(voteFor(session, first)?.pick).toBe(0);
    expect(voteFor(session, second)?.pick).toBe(1);
  });
  test("desktop new choices accumulate and persist across reload", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await openSeeded(page);
    await continueNewOnly(page);
    const firstPick = await pickRevealed(page, 0);
    const secondTopic = await waitTopicChanged(page, firstPick.topic);
    expectNewTopic(secondTopic);
    const secondPick = await pickRevealed(page, 1);
    await waitTopicChanged(page, secondPick.topic);
    await expectVoteCount(page, seed.votes.length + 2);
    await page.reload();
    await page.getByRole("button", { name: "Style test", exact: true }).click();
    const resumed = await currentTopic(page);
    expectNewTopic(resumed);
    expect(resumed).not.toBe(firstPick.topic);
    expect(resumed).not.toBe(secondPick.topic);
    const session = await readSession(page);
    expect(session.votes).toHaveLength(seed.votes.length + 2);
    expect(voteFor(session, firstPick.topic)?.optionId).toBe(
      firstPick.optionId,
    );
    expect(voteFor(session, secondPick.topic)?.optionId).toBe(
      secondPick.optionId,
    );
    expect(
      session.votes.slice(0, seed.votes.length).map((v) => [v.topicId, v.pick]),
    ).toEqual(seed.votes.map((v) => [v.topic, v.pick]));
  });
  test("desktop undo stops at the new-only boundary and preserves legacy votes", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await openSeeded(page);
    const first = await continueNewOnly(page);
    await pickButton(page, 0).click();
    await waitTopicChanged(page, first);
    await expectVoteCount(page, seed.votes.length + 1);
    const undo = page.getByRole("button", { name: "Undo choice", exact: true });
    await expect(undo).toBeEnabled();
    await undo.click();
    await expect
      .poll(async () => await pair(page).getAttribute("data-topic"))
      .toBe(first);
    await expectVoteCount(page, seed.votes.length);
    const session = await readSession(page);
    expect(session.votes).toHaveLength(seed.votes.length);
    expect(voteFor(session, first)).toBeUndefined();
    await expect(undo).toBeDisabled();
    expect(
      session.votes.slice(0, seed.votes.length).map((v) => [v.topicId, v.pick]),
    ).toEqual(seed.votes.map((v) => [v.topic, v.pick]));
  });
  test("mobile topic select jumps between new topics and lists every new study", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openSeeded(page);
    await continueNewOnly(page);
    const select = topicSelect(page);
    await expect(select).toBeVisible();
    const values = await select
      .locator("option")
      .evaluateAll((els) => els.map((el) => (el as HTMLOptionElement).value));
    expect(values).toContain("results");
    const topicValues = values.filter((v) => v !== "results");
    expect(topicValues).toHaveLength(studyIds.length);
    expect(new Set(topicValues)).toEqual(new Set(studyIds));
    const target = COMPOSITION_IDS[0]!;
    await jumpWithMobileSelect(page, target);
    await pickButton(page, 0).click();
    const next = await waitTopicChanged(page, target);
    expectNewTopic(next);
    await expect.poll(async () => await select.inputValue()).toBe(next);
    await expectVoteCount(page, seed.votes.length + 1);
    const session = await readSession(page);
    expect(voteFor(session, target)?.pick).toBe(0);
  });
  test("mobile choosing the last composition first does not end the new-only session", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openSeeded(page);
    await continueNewOnly(page);
    const target = COMPOSITION_IDS[COMPOSITION_IDS.length - 1]!;
    expect(studyIds.indexOf(target)).toBeGreaterThan(0);
    await jumpWithMobileSelect(page, target);
    await pickButton(page, 0).click();
    const next = await waitTopicChanged(page, target);
    expectNewTopic(next);
    expect(next).not.toBe(target);
    await expectVoteCount(page, seed.votes.length + 1);
    const session = await readSession(page);
    expect(session.review).toBeFalsy();
    expect(voteFor(session, target)?.pick).toBe(0);
    await expect
      .poll(async () => await topicSelect(page).inputValue())
      .toBe(next);
  });
  test("desktop no preference advances and is shown in review", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await openSeeded(page);
    const first = await continueNewOnly(page);
    const title = studyById.get(first)!.title;
    await styleTest(page)
      .locator(".test-tools")
      .getByRole("button", { name: /No preference/ })
      .click();
    const next = await waitTopicChanged(page, first);
    expectNewTopic(next);
    await expectVoteCount(page, seed.votes.length + 1);
    let session = await readSession(page);
    expect(voteFor(session, first)?.pick).toBe("pass");
    expect(voteFor(session, first)?.optionId).toBeNull();
    await page
      .getByRole("button", { name: "View results", exact: true })
      .click();
    const results = page.locator(".test-results");
    await expect(results).toBeVisible();
    await expect
      .poll(
        async () => {
          const texts = await results
            .locator(".result-values button")
            .evaluateAll((els) =>
              els.map((el) => {
                const parts = [...el.querySelectorAll("span,b")]
                  .map((n) => (n.textContent ?? "").trim())
                  .filter(Boolean);
                return parts.length ? parts.join("\n") : (el.textContent ?? "");
              }),
            )
            .catch(() => []);
          return texts.filter((t) => {
            const lines = t.split("\n").map((s) => s.trim());
            return lines.includes(title) && lines.includes("No preference");
          }).length;
        },
        { timeout: 5_000 },
      )
      .toBe(1);
    session = await readSession(page);
    expect(voteFor(session, first)?.pick).toBe("pass");
  });
  test("desktop switching to all topics and back preserves new and legacy choices", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await openSeeded(page);
    const first = await continueNewOnly(page);
    await pickButton(page, 0).click();
    await waitTopicChanged(page, first);
    await expectVoteCount(page, seed.votes.length + 1);
    await setAllTopics(page, true);
    await jumpWithSidebar(page, "Overall style", "Look and feel");
    await expect
      .poll(async () => await pair(page).getAttribute("data-topic"))
      .toBe("style");
    await page.keyboard.press("1");
    await expectVoteCount(page, seed.votes.length + 2);
    let session = await readSession(page);
    expect(voteFor(session, first)?.pick).toBe(0);
    expect(
      session.votes.slice(0, seed.votes.length).map((v) => [v.topicId, v.pick]),
    ).toEqual(seed.votes.map((v) => [v.topic, v.pick]));
    const legacyVote = [...session.votes]
      .reverse()
      .find((v) => v.topicId === "style" && v.retest);
    expect(legacyVote).toBeTruthy();
    await setAllTopics(page, false);
    const back = await currentTopic(page);
    expectNewTopic(back);
    session = await readSession(page);
    expect(voteFor(session, first)?.pick).toBe(0);
    expect(session.votes).toHaveLength(seed.votes.length + 2);
  });
  test("desktop scoped results opening a legacy row leaves scope with votes intact", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await openSeeded(page);
    const first = await continueNewOnly(page);
    await pickButton(page, 0).click();
    await waitTopicChanged(page, first);
    await expectVoteCount(page, seed.votes.length + 1);
    let session = await readSession(page);
    expect(session.newOnly).toBeTruthy();
    await page
      .getByRole("button", { name: "View results", exact: true })
      .click();
    const results = page.locator(".test-results");
    await expect(results).toBeVisible();
    const allResults = results.getByRole("button", {
      name: "All results",
      exact: true,
    });
    await expect(allResults).toBeVisible();
    await allResults.click();
    await expect(
      results.getByRole("button", { name: "New topics only", exact: true }),
    ).toBeVisible();
    const legacyRow = results
      .locator(".result-values button")
      .filter({ hasText: "Overall style" });
    await expect(legacyRow).toHaveCount(1);
    if (!(await legacyRow.isVisible())) {
      // Standalone summary locator: nesting `results.locator("summary")`
      // inside `.filter({ has })` resolves relative to each details
      // element, so it would look for .test-results inside every details.
      const summary = page.locator(".test-results summary", {
        hasText: "Look and feel",
      });
      await expect(summary).toHaveCount(1);
      await summary.click();
      await expect(legacyRow).toBeVisible();
    }
    await legacyRow.click();
    await expect
      .poll(async () => await pair(page).getAttribute("data-topic"))
      .toBe("style");
    expect(await currentTopic(page)).toBe("style");
    await expect(page.locator(".test-results")).toHaveCount(0);
    await expect
      .poll(
        async () => {
          const raw = await page
            .evaluate((key) => localStorage.getItem(key), SESSION_KEY)
            .catch(() => null);
          return raw
            ? !("newOnly" in (JSON.parse(raw) as StoredSession))
            : false;
        },
        { timeout: 5_000 },
      )
      .toBe(true);
    await expect(
      styleTest(page).getByRole("button", {
        name: "Continue new only",
        exact: true,
      }),
    ).toBeVisible();
    await expectVoteCount(page, seed.votes.length + 1);
    session = await readSession(page);
    expect(session.newOnly).toBeUndefined();
    expect(session.votes).toHaveLength(seed.votes.length + 1);
    expect(voteFor(session, first)?.pick).toBe(0);
    // trials.ts migrateVotes normalizes a v1 vote to topicId = vote.topic
    // (and topic = vote.topic), so the original history stays comparable
    // through either field after the app persists the migrated session.
    expect(
      session.votes.slice(0, seed.votes.length).map((v) => [v.topicId, v.pick]),
    ).toEqual(seed.votes.map((v) => [v.topic, v.pick]));
    expect(
      session.votes.slice(0, seed.votes.length).map((v) => [v.topic, v.pick]),
    ).toEqual(seed.votes.map((v) => [v.topic, v.pick]));
  });
  test("desktop all caught up when every new topic is already answered", async ({
    page,
  }) => {
    const completeVotes = studies.map((s) => ({
      version: 2,
      topic: studyId(s),
      topicId: studyId(s),
      pick: 0,
      optionId: s.options[0]!.id,
      retest: false,
    }));
    const caughtUpText = JSON.stringify({
      ...seed,
      votes: [...seed.votes, ...completeVotes],
      active: studyIds[studyIds.length - 1],
      review: true,
      newOnly: { topics: studyIds, startVote: seed.votes.length },
    });
    await page.setViewportSize({ width: 1280, height: 800 });
    await openSeeded(page, caughtUpText);
    await expect(page.locator(".test-results")).toBeVisible();
    await expect(pair(page)).toHaveCount(0);
    await expect(styleTest(page).locator(".scope-bar")).toContainText(
      /caught up/i,
    );
    await expect(
      styleTest(page).getByRole("button", {
        name: "Continue new only",
        exact: true,
      }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "All topics", exact: true }),
    ).toBeVisible();
  });
  test("desktop export carries new variant picks alongside legacy tokens", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await openSeeded(page);
    await continueNewOnly(page);
    const firstPick = await pickRevealed(page, 0);
    await waitTopicChanged(page, firstPick.topic);
    const secondPick = await pickRevealed(page, 1);
    await waitTopicChanged(page, secondPick.topic);
    await expectVoteCount(page, seed.votes.length + 2);
    await page
      .getByRole("button", { name: "View results", exact: true })
      .click();
    await expect(page.locator(".test-results")).toBeVisible();
    const downloadPromise = page.waitForEvent("download");
    await page
      .locator(".test-results")
      .getByRole("button", { name: "Export style", exact: true })
      .click();
    const download = await downloadPromise;
    const path = await download.path();
    expect(path).toBeTruthy();
    const exported = JSON.parse(readFileSync(path!, "utf8")) as {
      [key: string]: unknown;
    };
    const variants = exported.variants as { [key: string]: unknown } | null;
    const tokens = exported.tokens as { [key: string]: unknown } | null;
    expect(variants, "exported variants must be an object").not.toBeNull();
    expect(typeof variants).toBe("object");
    expect(Array.isArray(variants)).toBe(false);
    expect(variants![firstPick.topic]).toBe(firstPick.optionId);
    expect(variants![secondPick.topic]).toBe(secondPick.optionId);
    expect(tokens, "exported tokens must be an object").not.toBeNull();
    expect(typeof tokens).toBe("object");
    expect(Array.isArray(tokens)).toBe(false);
    expect(tokens!["--ink"]).toBeTruthy();
    expect(tokens!["--accent"]).toBeTruthy();
    expect(tokens!["--bg"]).toBeTruthy();
    for (const key of [
      "name",
      "font",
      "accent",
      "radius",
      "density",
      "depth",
      "dark",
      "tone",
    ]) {
      expect(exported[key], key).toBeDefined();
    }
  });
});
test.describe("preview keyboard isolation", () => {
  for (const study of OVERLAY_STUDIES) {
    const id = studyId(study);
    test(`overlay preview does not steal voting keys: ${id}`, async ({
      page,
    }) => {
      test.setTimeout(60_000);
      await page.setViewportSize({ width: 390, height: 844 });
      await openSeeded(page);
      await continueNewOnly(page);
      await jumpWithMobileSelect(page, id);
      // No click on the preview: .test-pick:after covers the whole preview
      // by design, so clicking its centre would itself cast vote 1.
      // Wait for BOTH frames, then assert focus is outside the select and
      // every frame before pressing "2" (that press must be the vote).
      const frames: Frame[] = [];
      let firstIframe: Locator | undefined;
      for (const index of [0, 1] as const) {
        const iframe = pair(page)
          .locator(".test-option")
          .nth(index)
          .locator("iframe");
        if (index === 0) firstIframe = iframe;
        await expect(iframe).toBeVisible();
        const handle = await iframe.elementHandle();
        const frame = await handle?.contentFrame();
        expect(frame, `preview frame ${index} must load`).not.toBeNull();
        await expect(frame!.locator("html")).toHaveAttribute(
          "data-ready",
          "true",
          { timeout: 15_000 },
        );
        frames.push(frame!);
      }
      await firstIframe!.scrollIntoViewIfNeeded();
      // The select blurs itself on change, so outer focus must sit on BODY
      // (outside SELECT/IFRAME) and no preview document may hold focus.
      await expect
        .poll(
          async () =>
            page.evaluate(() => document.activeElement?.tagName ?? ""),
          { timeout: 5_000 },
        )
        .toBe("BODY");
      const outerFocus = await page.evaluate(
        () => document.activeElement?.tagName ?? "",
      );
      expect(
        outerFocus,
        "focus must be outside the topic select and preview frames",
      ).not.toBe("SELECT");
      expect(
        outerFocus,
        "focus must be outside the topic select and preview frames",
      ).not.toBe("IFRAME");
      for (const frame of frames) {
        const innerFocus = await frame.evaluate(
          () => document.activeElement?.tagName ?? "",
        );
        expect(
          innerFocus,
          `preview frame ${frames.indexOf(frame)} must not hold focus`,
        ).toBe("BODY");
      }
      await expectVoteCount(page, seed.votes.length);
      await page.keyboard.press("2");
      const next = await waitTopicChanged(page, id);
      expectNewTopic(next);
      await expectVoteCount(page, seed.votes.length + 1);
      const session = await readSession(page);
      expect(voteFor(session, id)?.pick).toBe(1);
    });
  }
});
test.describe("new pair visual differences", () => {
  for (const study of studies) {
    const id = studyId(study);
    test(`variants differ visually: ${id}`, async ({ page }, testInfo) => {
      test.setTimeout(60_000);
      await page.setViewportSize({ width: 390, height: 844 });
      await openSeeded(page);
      await continueNewOnly(page);
      await jumpWithMobileSelect(page, id);
      const mismatched = await capturePairDifferences(page, study);
      if (!(mismatched > 20)) {
        await testInfo.attach("differing pixels", {
          body: Buffer.from(id + ": " + String(mismatched)),
          contentType: "text/plain",
        });
      }
      expect(mismatched, id + " variants render identically").toBeGreaterThan(
        20,
      );
    });
  }
});
