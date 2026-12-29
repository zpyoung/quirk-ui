import { expect, test } from "@playwright/test";

// Headless Chromium normally hides the scrollbar that triggered the loop.
test.use({
  launchOptions: {
    ignoreDefaultArgs: ["--hide-scrollbars"],
    args: ["--disable-features=OverlayScrollbar"],
  },
});

test("both page previews stay fitted when a fractional height rounds down", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1071, height: 933 });
  await page.goto("/");
  await page.getByRole("button", { name: "Continue new only" }).click();
  await page
    .getByLabel("Test topic", { exact: true })
    .selectOption("composition:workflow-editor");
  const frames = page.locator(
    '.test-pair[data-topic="composition:workflow-editor"] iframe',
  );
  await expect(frames).toHaveCount(2);
  for (const frame of await frames.all()) {
    await expect(frame.contentFrame().locator("html")).toHaveAttribute(
      "data-ready",
      "true",
    );
  }

  // Cover a 782px card (521⅓px tall), a fractional width and a stacked pair.
  for (const width of [2107, 1883, 390]) {
    await page.setViewportSize({ width, height: 933 });
    const samples = await frames.evaluateAll(async (elements) => {
      const paint = () => new Promise<number>(requestAnimationFrame);
      await paint();
      await paint();
      const sizes = [];
      for (let n = 0; n < 12; n++) {
        await paint();
        sizes.push(
          elements.map((el) => {
            const frame = el as HTMLIFrameElement;
            const box = frame.getBoundingClientRect();
            const canvas = frame
              .contentDocument!.querySelector(".qp-page")!
              .getBoundingClientRect();
            return [
              box.width,
              box.height,
              box.top,
              canvas.width,
              canvas.height,
            ];
          }),
        );
      }
      return sizes;
    });
    for (const sample of samples) expect(sample).toEqual(samples[0]);
    for (const [w, h, , canvasWidth, canvasHeight] of samples[0]) {
      expect(Math.abs(h - (w * 2) / 3)).toBeLessThan(1);
      expect(Math.abs(w - canvasWidth)).toBeLessThanOrEqual(1);
      expect(Math.abs(h - canvasHeight)).toBeLessThanOrEqual(1);
    }
  }
});
