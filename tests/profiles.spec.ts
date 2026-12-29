import { expect, test, type Locator, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { PNG } from "pngjs";
import type { Bundle, Screen } from "../profiles/types";
import { sessionKey } from "../trials";

const button = (page: Page, name: string | RegExp) =>
  page.getByRole("button", { name, exact: typeof name === "string" });
const select = (page: Page, name: string) =>
  page.getByRole("combobox", { name, exact: true });
const profile = (page: Page) => select(page, "Design profile");
const tab = (page: Page, name: "Refine" | "History" | "Permissions") =>
  page.getByRole("tab", { name, exact: true });
const currentSample = (page: Page) => page.locator(".sample-view").first();
const token = (preview: Locator, key: string) =>
  preview.evaluate(
    (el, name) => getComputedStyle(el).getPropertyValue(name).trim(),
    key,
  );

async function startProfile(
  page: Page,
  name: string,
  kind: "app" | "user",
  start: string,
) {
  await button(page, "New profile").click();
  await page.getByLabel("Profile name", { exact: true }).fill(name);
  await select(page, "Profile type").selectOption(kind);
  await select(page, "Starting point").selectOption({ label: start });
}

async function createApp(page: Page, name: string) {
  await startProfile(page, name, "app", "My design");
  await button(page, "Create profile").click();
  await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
}

async function topic(page: Page, field: string) {
  await tab(page, "Refine").click();
  const mode = select(page, "Test mode");
  if ((await mode.inputValue()) !== "specific")
    await mode.selectOption("specific");
  await select(page, "Topic").selectOption(field);
}

const useAlternativeName = /^Use alternative(?: 2)?$/;

async function useAlternative(page: Page, property: string) {
  const values = await page
    .locator(".sample-view")
    .evaluateAll(
      (previews, name) =>
        previews.map((el) =>
          getComputedStyle(el).getPropertyValue(name).trim(),
        ),
      property,
    );
  expect(values).toHaveLength(2);
  expect(values[1]).not.toBe(values[0]);
  await button(page, useAlternativeName).click();
  return values[1];
}

async function downloadPackageFile(page: Page): Promise<Buffer> {
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    button(page, "Export package").click(),
  ]);
  expect(download.suggestedFilename()).toBe("profile.json");
  return readFile(await download.path());
}

type DownloadedBundle = Bundle & { reference?: Screen };

async function downloadPackage(page: Page): Promise<DownloadedBundle> {
  return JSON.parse(
    (await downloadPackageFile(page)).toString("utf8"),
  ) as DownloadedBundle;
}

function referencePng(screen: Screen | undefined, failure: string): PNG {
  expect(screen?.image, failure).toMatch(/^data:image\/png;base64,/);
  return PNG.sync.read(Buffer.from(screen!.image!.split(",", 2)[1], "base64"));
}

function expectMeaningfulReference(png: PNG) {
  expect(png.width).toBeGreaterThan(100);
  expect(png.height).toBeGreaterThan(100);
  const first = png.data.readUInt32BE(0);
  expect(
    png.data.some((_, i) => i % 4 === 0 && png.data.readUInt32BE(i) !== first),
  ).toBe(true);
}

test("forking My design isolates one choice and exports a usable design package after reload", async ({
  page,
}) => {
  await page.goto("/#profiles");
  await expect(profile(page)).toHaveValue("personal");
  await topic(page, "radius");
  const parentRadius = await token(currentSample(page), "--radius");
  const parentGap = await token(currentSample(page), "--gap");
  await createApp(page, "Field notes");
  await topic(page, "radius");
  await expect(currentSample(page)).toHaveCSS("--radius", parentRadius);
  const appRadius = await useAlternative(page, "--radius");

  await profile(page).selectOption("personal");
  await topic(page, "radius");
  await expect(currentSample(page)).toHaveCSS("--radius", parentRadius);
  await profile(page).selectOption({ label: "Field notes (App profile)" });
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Field notes", exact: true }),
  ).toBeVisible();
  await topic(page, "radius");
  await expect(currentSample(page)).toHaveCSS("--radius", appRadius);
  await expect(currentSample(page)).toHaveCSS("--gap", parentGap);
  expect(
    await page.evaluate((key) => localStorage.getItem(key), sessionKey),
  ).toBeNull();

  const bundle = await downloadPackage(page);
  expect(bundle).toMatchObject({
    format: "quirk-design/1",
    name: "Field notes",
    kind: "app",
    style: { radius: Number.parseFloat(appRadius) },
    overrides: { radius: Number.parseFloat(appRadius) },
  });
  expect(Object.keys(bundle.overrides)).toEqual(["radius"]);
  expect(bundle.instructions).toMatch(/decision|preference|choice|override/i);
  expect(bundle.instructions).toMatch(/parent|inherit|baseline|reference/i);
  expectMeaningfulReference(
    referencePng(
      bundle.screens.find((screen) =>
        screen.image?.startsWith("data:image/png;base64,"),
      ),
      "a no-import profile should still include a reference PNG",
    ),
  );
});

test("a locked user can set spacing, inherits later app choices, and can restore inheritance", async ({
  page,
}) => {
  await page.goto("/#profiles");
  await createApp(page, "Team schedule");
  await topic(page, "density");
  const appGap = await token(currentSample(page), "--gap");
  const appAccent = await token(currentSample(page), "--accent");

  await startProfile(page, "My schedule", "user", "Team schedule (app)");
  await button(page, "Create profile").click();
  await topic(page, "accent");
  await expect(
    page.getByRole("heading", { name: "Accent color is locked" }),
  ).toBeVisible();
  await expect(button(page, useAlternativeName)).toHaveCount(0);
  await topic(page, "density");
  await expect(currentSample(page)).toHaveCSS("--accent", appAccent);
  await expect(currentSample(page)).toHaveCSS("--gap", appGap);
  const userGap = await useAlternative(page, "--gap");

  await profile(page).selectOption({ label: "Team schedule (App profile)" });
  await topic(page, "density");
  await expect(currentSample(page)).toHaveCSS("--gap", appGap);
  await topic(page, "radius");
  const appRadius = await useAlternative(page, "--radius");

  await profile(page).selectOption({ label: "My schedule (User profile)" });
  await topic(page, "density");
  await expect(currentSample(page)).toHaveCSS("--radius", appRadius);
  await expect(currentSample(page)).toHaveCSS("--gap", userGap);
  await tab(page, "History").click();
  await select(page, "Version").selectOption({ label: "Initial version" });
  await button(page, "Restore version").click();
  await topic(page, "density");
  await expect(currentSample(page)).toHaveCSS("--gap", appGap);
  await expect(currentSample(page)).toHaveCSS("--radius", appRadius);
});

test("promoting an app choice updates the parent and leaves other choices alone", async ({
  page,
}) => {
  await page.goto("/#profiles");
  await topic(page, "radius");
  const parentRadius = await token(currentSample(page), "--radius");
  const parentGap = await token(currentSample(page), "--gap");
  await createApp(page, "Release board");
  await topic(page, "radius");
  const appRadius = await useAlternative(page, "--radius");
  await tab(page, "History").click();
  await select(page, "Choice to promote").selectOption("radius");
  await button(page, "Promote").click();
  await profile(page).selectOption("personal");
  await topic(page, "radius");
  await expect(currentSample(page)).toHaveCSS("--radius", appRadius);
  await expect(currentSample(page)).toHaveCSS("--gap", parentGap);
  await tab(page, "History").click();
  await select(page, "Version").selectOption({ label: "Initial version" });
  await button(page, "Restore version").click();
  await topic(page, "radius");
  await expect(currentSample(page)).toHaveCSS("--radius", parentRadius);
  await profile(page).selectOption({ label: "Release board (App profile)" });
  await topic(page, "radius");
  await expect(currentSample(page)).toHaveCSS("--radius", parentRadius);
});

test("imported HTML and CSS show a real contextual comparison without scripts or network", async ({
  page,
}) => {
  await page.goto("/#profiles");
  const forbidden = new URL("/profiles-import-probe/", page.url()).href;
  const requests: string[] = [];
  await page.route(`${forbidden}**`, async (route) => {
    requests.push(route.request().url());
    await route.abort();
  });
  await startProfile(page, "Imported dispatch", "app", "Existing app");
  await page.getByLabel("App files", { exact: true }).setInputFiles([
    {
      name: "dispatch.html",
      mimeType: "text/html",
      buffer: Buffer.from(`<!doctype html><html><body>
        <section class="card" aria-label="Dispatch overview">
          <h2>Dispatch queue</h2><p>Three routes ready for review</p>
          <button onclick="this.textContent = 'Handler ran'">Review routes</button>
          <img src="${forbidden}image.png" alt="">
          <form>
            <input type="password" name="password" value="dispatch-private-password">
            <input type="hidden" name="token" value="dispatch-private-token">
          </form>
        </section>
        <script>document.querySelector('h2').textContent = 'Script ran'; fetch('${forbidden}script');</script>
        </body></html>`),
    },
    {
      name: "dispatch.css",
      mimeType: "text/css",
      buffer: Buffer.from(`
        :root { --radius: 9px; --accent: #4e1b9e; --pad: 13px; }
        .card { border-radius: var(--radius); border-top: 3px solid rgb(11, 33, 55); }
        .card p { background-image: url('${forbidden}background.png'); }
        button { background: var(--accent); color: white; padding: var(--pad); }
      `),
    },
  ]);
  await button(page, "Create profile").click();
  await expect(
    page.getByRole("heading", { name: "Imported dispatch", exact: true }),
  ).toBeVisible();
  await topic(page, "radius");
  await expect(
    select(page, "Preview context").locator("option:checked"),
  ).not.toHaveText("Auto: topic sample");
  const frames = page.locator("iframe");
  await expect(frames).toHaveCount(2);
  // The imported document is inert, so its elements are intentionally outside the accessibility tree.
  const card = (index: number) =>
    frames.nth(index).contentFrame().locator("section.card");
  for (const i of [0, 1]) {
    const heading = card(i).locator("h2");
    await expect(heading).toBeVisible();
    await expect(heading).toHaveText("Dispatch queue");
    await expect(card(i)).toHaveCSS("border-top", "3px solid rgb(11, 33, 55)");
    const routeButton = card(i).locator("button");
    await expect(routeButton).toHaveCSS("background-color", "rgb(78, 27, 158)");
    await expect(routeButton).toHaveCSS("padding", "13px");
  }
  const currentRadius = await card(0).evaluate(
    (el) => getComputedStyle(el).borderTopLeftRadius,
  );
  expect(Number.parseFloat(currentRadius)).toBe(9);
  const alternativeRadius = await card(1).evaluate(
    (el) => getComputedStyle(el).borderTopLeftRadius,
  );
  expect(Number.parseFloat(alternativeRadius)).not.toBe(
    Number.parseFloat(currentRadius),
  );
  const importedButton = card(1).locator("button");
  await importedButton.dispatchEvent("click");
  await expect(importedButton).toHaveText("Review routes");
  await button(page, useAlternativeName).click();
  await button(page, "Start another round").click();
  await expect(card(0)).toHaveCSS("border-top-left-radius", alternativeRadius);
  const bundle = await downloadPackage(page);
  expect(bundle.screens).toMatchObject([{ name: "dispatch.html" }]);
  const exportedAssets = JSON.stringify(bundle);
  expect(exportedAssets).not.toContain("dispatch-private-password");
  expect(exportedAssets).not.toContain("dispatch-private-token");
  expectMeaningfulReference(
    referencePng(
      bundle.reference,
      "an HTML import should export a raster reference",
    ),
  );
  expect(requests).toEqual([]);
});

test("CSS tokens and TSX choices survive app import without HTML", async ({
  page,
}) => {
  await page.goto("/#profiles");
  const width = 240;
  const height = 160;
  const screenshot = new PNG({ width, height });
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const inCard = x > 24 && x < 216 && y > 52 && y < 130;
      const pixel = y < 30 ? 0x284c78ff : inCard ? 0xffffffff : 0xe5ebf3ff;
      screenshot.data.writeUInt32BE(pixel, (y * width + x) * 4);
    }
  }
  await startProfile(page, "Support console", "app", "Existing app");
  await page.getByLabel("App files", { exact: true }).setInputFiles([
    {
      name: "tokens.css",
      mimeType: "text/css",
      buffer: Buffer.from(":root { --radius: 11px; }"),
    },
    {
      name: "SupportConsole.tsx",
      mimeType: "text/plain",
      buffer: Buffer.from(`
        import { Button } from "@quirk/ui";
        export function SupportConsole() {
          return <main><h1>Support console</h1><Button variant="outline">Assign ticket</Button></main>;
        }
      `),
    },
    {
      name: "support-console.png",
      mimeType: "image/png",
      buffer: PNG.sync.write(screenshot),
    },
  ]);
  await button(page, "Create profile").click();
  await expect(
    page.getByRole("heading", { name: "Support console", exact: true }),
  ).toBeVisible();
  const bundle = await downloadPackage(page);
  expect(bundle).toMatchObject({
    overrides: { radius: 11, buttonStyle: "outline" },
    style: { radius: 11, buttonStyle: "outline" },
    screens: [{ name: "support-console.png", width, height }],
  });
  const { image } = bundle.screens[0];
  expect(image).toMatch(/^data:image\/(?:png|jpeg|webp);base64,/);
  const pixels = await page.evaluate(async (src) => {
    const img = new Image();
    img.src = src!;
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(img, 0, 0);
    return {
      width: canvas.width,
      height: canvas.height,
      headerRed: ctx.getImageData(120, 15, 1, 1).data[0],
      cardRed: ctx.getImageData(120, 80, 1, 1).data[0],
    };
  }, image);
  expect(pixels).toMatchObject({ width, height });
  expect(pixels.headerRed).toBeLessThan(60);
  expect(pixels.cardRed).toBeGreaterThan(240);
});

test("re-importing a downloaded profile retains its component variant and appearance", async ({
  page,
}) => {
  await page.goto("/#profiles");
  await startProfile(page, "Night console", "app", "Fresh start");
  await button(page, "Create profile").click();
  await topic(page, "component:Slider");
  await button(page, useAlternativeName).click();
  await topic(page, "dark");
  await expect(currentSample(page)).toHaveCSS("color-scheme", "light");
  await button(page, useAlternativeName).click();

  const file = await downloadPackageFile(page);
  const original = JSON.parse(file.toString("utf8")) as Bundle;
  expect(original.style).toMatchObject({
    dark: true,
    variants: { "component:Slider": "slim-slider" },
  });

  await startProfile(page, "Restored console", "app", "Existing app");
  await page.getByLabel("App files", { exact: true }).setInputFiles({
    name: "profile.json",
    mimeType: "application/json",
    buffer: file,
  });
  await button(page, "Create profile").click();
  await expect(
    page.getByRole("heading", { name: "Restored console", exact: true }),
  ).toBeVisible();
  await topic(page, "dark");
  await select(page, "Preview context").selectOption("sample");
  await expect(currentSample(page)).toHaveCSS("color-scheme", "dark");
  await topic(page, "component:Slider");
  await expect(
    page.getByText("Slim track, hollow thumb", { exact: true }),
  ).toBeVisible();
  const restored = await downloadPackage(page);
  expect(restored.style).toMatchObject({
    dark: true,
    variants: { "component:Slider": "slim-slider" },
  });
  expect(restored.components.Slider).toMatchObject({
    variant: "slim-slider",
    profileProps: { thumbAlignment: "center" },
  });
});

test("workspace tabs move keyboard focus and motion choices affect the preview", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/#profiles");
  await startProfile(page, "Quiet workspace", "app", "Fresh start");
  await button(page, "Create profile").click();
  await expect(button(page, "New profile")).toBeFocused();
  const refine = tab(page, "Refine");
  const history = tab(page, "History");
  await refine.focus();
  await refine.press("ArrowRight");
  await expect(history).toBeFocused();
  await expect(history).toHaveAttribute("aria-selected", "true");
  await expect(refine).toHaveAttribute("aria-selected", "false");
  await expect(page.getByRole("tabpanel", { name: "History" })).toBeVisible();
  await history.press("Home");
  await expect(refine).toBeFocused();
  await expect(refine).toHaveAttribute("aria-selected", "true");

  await topic(page, "motion");
  const details = page.locator(".pf-motion-details");
  await expect(details).toHaveCount(2);
  await expect(details.nth(0)).toHaveCSS("transition-duration", "0.18s, 0.18s");
  await expect(details.nth(1)).toHaveCSS("transition-duration", "0s");
  const play = button(page, "Play motion sample");
  await play.press("Enter");
  await expect(button(page, "Hide motion sample")).toBeFocused();
  await expect(button(page, "Hide motion sample")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(
    page.getByText("On track · 3 tasks remaining", { exact: true }),
  ).toHaveCount(2);
  await expect(details.nth(0)).toHaveCSS("opacity", "1");
  await expect(details.nth(1)).toHaveCSS("opacity", "1");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(details.nth(0)).toHaveCSS("transition-duration", "0s");

  await button(page, "Hide motion sample").press("2");
  await expect(
    page.getByRole("heading", { name: "Round complete" }),
  ).toBeVisible();
  await button(page, "Start another round").click();
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect(details.nth(0)).toHaveCSS("transition-duration", "0s");
  await expect(details.nth(1)).toHaveCSS("transition-duration", "0.18s, 0.18s");
});

test("Profiles navigation, creation and history fit a phone", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await button(page, "Profiles").click();
  await expect(page).toHaveURL(/#profiles$/);
  await createApp(page, "Pocket plan");
  await tab(page, "Permissions").click();
  await expect(
    page.getByRole("tabpanel", { name: "Permissions" }),
  ).toBeVisible();
  await tab(page, "History").click();
  await expect(page.getByRole("tabpanel", { name: "History" })).toBeVisible();
  await tab(page, "Refine").click();
  await expect(select(page, "Test mode")).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(390);
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Pocket plan", exact: true }),
  ).toBeVisible();
});
