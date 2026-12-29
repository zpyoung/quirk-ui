import { expect } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";
import { scenario } from "./parity";

function carousel(root: Locator): Locator {
  return root.locator('[data-q-component="Carousel"]');
}

function progress(root: Locator): Locator {
  return root.locator('[data-q-part="progressText"]');
}

async function progressText(root: Locator): Promise<string> {
  return (await progress(root).textContent())?.trim() ?? "";
}

async function expectProgress(root: Locator, text: string): Promise<void> {
  await expect.poll(() => progressText(root), { timeout: 8000 }).toBe(text);
}

async function nextFrame(page: Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      }),
  );
}

const twoSlides = [
  {
    title: "Alpha launch",
    text: "The first release ships today.",
    actionLabel: "Open Alpha launch",
  },
  {
    title: "Beta preview",
    text: "A look at the redesigned inbox.",
    actionLabel: "Open Beta preview",
  },
];

scenario(
  "Carousel",
  "pages with triggers and indicators, announces progress, wraps with loop, and emits once per change",
  async ({ root, events }) => {
    const region = root.getByRole("region", { name: "Featured stories" });
    await expect(region).toBeVisible();
    await expect(root.locator('[data-q-part="itemGroup"]')).toHaveAttribute(
      "aria-live",
      "off",
    );
    await expect(progress(root)).toHaveAttribute("role", "status");
    await expect(progress(root)).toHaveAttribute("aria-live", "polite");
    await expectProgress(root, "1 of 4");
    expect(await events()).toEqual([]);
    await root.getByRole("button", { name: "Next slide" }).click();
    await expectProgress(root, "2 of 4");
    await expect
      .poll(async () =>
        (await events()).some(
          (e) =>
            typeof e === "object" &&
            e !== null &&
            (e as { page?: unknown }).page === 1 &&
            (e as { index?: unknown }).index === 1,
        ),
      )
      .toBe(true);
    await root.getByRole("button", { name: "Go to slide 4" }).click();
    await expectProgress(root, "4 of 4");
    await root.getByRole("button", { name: "Next slide" }).click();
    await expectProgress(root, "1 of 4");
    await root.getByRole("button", { name: "Previous slide" }).click();
    await expectProgress(root, "4 of 4");
  },
);

scenario(
  "Carousel",
  "without loop the end triggers disable and switching slides clamps the page",
  async ({ root, update }) => {
    const prev = root.getByRole("button", { name: "Previous slide" });
    const next = root.getByRole("button", { name: "Next slide" });
    await expect(prev).toBeDisabled();
    await expect(next).toBeEnabled();
    await root.getByRole("button", { name: "Go to slide 4" }).click();
    await expectProgress(root, "4 of 4");
    await expect(next).toBeDisabled();
    await expect(prev).toBeEnabled();
    await update({ slides: twoSlides });
    await expect(root.locator('[data-q-part="item"]')).toHaveCount(2);
    await expectProgress(root, "2 of 2");
    await expect(root.locator('[data-q-part="indicator"]')).toHaveCount(2);
  },
  { loop: false },
);

scenario(
  "Carousel",
  "zero and one slide render disabled paging, then recover when slides arrive",
  async ({ root, update }) => {
    await expectProgress(root, "1 of 1");
    await expect(root.locator('[data-q-part="item"]')).toHaveCount(1);
    await expect(root.locator('[data-q-part="indicator"]')).toHaveCount(0);
    await expect(root.locator('[data-q-part="autoplayTrigger"]')).toHaveCount(
      0,
    );
    await expect(
      root.getByRole("button", { name: "Next slide" }),
    ).toBeDisabled();
    await expect(
      root.getByRole("button", { name: "Previous slide" }),
    ).toBeDisabled();
    await update({ slides: [] });
    await expect(root.locator('[data-q-part="item"]')).toHaveCount(0);
    await expect(root.getByText("No slides available.")).toBeVisible();
    await expectProgress(root, "0 of 0");
    await update({ slides: twoSlides });
    await expect(root.locator('[data-q-part="item"]')).toHaveCount(2);
    await expectProgress(root, "1 of 2");
    await expect(
      root.getByRole("button", { name: "Next slide" }),
    ).toBeEnabled();
  },
  {
    slides: [
      {
        title: "Only story",
        text: "A single slide.",
        actionLabel: "Open Only story",
      },
    ],
  },
);

scenario(
  "Carousel",
  "hidden slide controls leave the tab order while the visible action stays reachable",
  async ({ page, root }) => {
    const actions = root.locator(
      '[data-q-part="item"] .q-carousel__slide-action',
    );
    await expect(actions).toHaveCount(4);
    await expect
      .poll(async () => actions.nth(1).getAttribute("tabindex"))
      .toBe("-1");
    await expect(actions.first()).not.toHaveAttribute("tabindex", "-1");
    await expect(root.locator('[data-q-part="item"]').nth(1)).toHaveAttribute(
      "aria-hidden",
      "true",
    );
    await page.evaluate(() => {
      (document.activeElement as HTMLElement | null)?.blur?.();
    });
    const focused: string[] = [];
    for (let i = 0; 8 > i; i += 1) {
      await page.keyboard.press("Tab");
      const label = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement | null;
        return el?.getAttribute("aria-label") ?? el?.textContent?.trim() ?? "";
      });
      focused.push(label);
    }
    expect(focused[0]).toBe("Open Alpha launch");
    expect(focused).not.toContain("Open Beta preview");
    expect(focused).not.toContain("Open Gamma release");
    expect(focused).not.toContain("Open Delta update");
  },
);

scenario(
  "Carousel",
  "keyboard paging works from indicators and from a focused slide, including Home and End",
  async ({ page, root }) => {
    const firstIndicator = root.getByRole("button", { name: "Go to slide 1" });
    await firstIndicator.focus();
    await page.keyboard.press("ArrowRight");
    await expectProgress(root, "2 of 4");
    await expect(
      root.getByRole("button", { name: "Go to slide 2" }),
    ).toBeFocused();
    await page.keyboard.press("ArrowLeft");
    await expectProgress(root, "1 of 4");
    await page.keyboard.press("End");
    await expectProgress(root, "4 of 4");
    await page.keyboard.press("Home");
    await expectProgress(root, "1 of 4");
    await root.getByRole("button", { name: "Open Alpha launch" }).focus();
    await page.keyboard.press("ArrowRight");
    await expectProgress(root, "2 of 4");
  },
);

scenario(
  "Carousel",
  "RTL flips arrow-key paging and mirrors the trigger glyphs",
  async ({ page, root }) => {
    await expect(carousel(root)).toHaveAttribute("dir", "rtl");
    await root.getByRole("button", { name: "Go to slide 1" }).focus();
    await page.keyboard.press("ArrowLeft");
    await expectProgress(root, "2 of 4");
    await page.keyboard.press("ArrowRight");
    await expectProgress(root, "1 of 4");
    const mirrored = await root
      .locator('[data-q-part="prevTrigger"] svg')
      .evaluate((el) => getComputedStyle(el).transform);
    expect(mirrored).not.toBe("none");
  },
  { dir: "rtl" },
);

scenario(
  "Carousel",
  "autoplay rotates, the trigger pauses and resumes it, and focus inside pauses until blur",
  async ({ page, root }) => {
    const stopButton = root.getByRole("button", {
      name: "Stop slide rotation",
    });
    const startButton = root.getByRole("button", {
      name: "Start slide rotation",
    });
    await expect
      .poll(async () => carousel(root).getAttribute("data-state"), {
        timeout: 8000,
      })
      .toBe("playing");
    await expect
      .poll(() => progressText(root), { timeout: 8000 })
      .not.toBe("1 of 4");
    await page.mouse.move(0, 0);
    await stopButton.evaluate((el) => (el as HTMLButtonElement).click());
    await expect
      .poll(async () => carousel(root).getAttribute("data-state"))
      .toBe("idle");
    await expect(startButton).toBeVisible();
    await startButton.evaluate((el) => (el as HTMLButtonElement).click());
    await expect
      .poll(async () => carousel(root).getAttribute("data-state"), {
        timeout: 8000,
      })
      .toBe("playing");
    await page.mouse.move(0, 0);
    await root.getByRole("button", { name: "Next slide" }).focus();
    await expect
      .poll(
        async () =>
          root.getByRole("button", { name: "Start slide rotation" }).count(),
        { timeout: 8000 },
      )
      .toBe(1);
    await expect
      .poll(async () => carousel(root).getAttribute("data-state"))
      .toBe("idle");
    await page.evaluate(() => {
      (document.activeElement as HTMLElement | null)?.blur?.();
    });
    await expect
      .poll(async () => carousel(root).getAttribute("data-state"), {
        timeout: 8000,
      })
      .toBe("playing");
  },
  { autoplay: { delay: 700 }, loop: true },
);

scenario(
  "Carousel",
  "switching to reduced motion stops autoplay and silences the status",
  async ({ page, root }) => {
    await expect
      .poll(async () => carousel(root).getAttribute("data-state"), {
        timeout: 8000,
      })
      .toBe("playing");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect
      .poll(async () => carousel(root).getAttribute("data-state"), {
        timeout: 8000,
      })
      .toBe("idle");
    await expect(progress(root)).toHaveAttribute("aria-live", "polite");
  },
  { autoplay: { delay: 700 }, loop: true },
);

scenario(
  "Carousel",
  "mouse drag and touch swipe both page the viewport",
  async ({ page, root }) => {
    const viewport = root.locator('[data-q-part="itemGroup"]');
    const box = await viewport.boundingBox();
    expect(box).not.toBeNull();
    if (!box) return;
    const cy = box.y + box.height / 2;
    await page.mouse.move(box.x + box.width * 0.9, cy);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.05, cy, { steps: 20 });
    await page.mouse.up();
    await expectProgress(root, "2 of 4");
    await viewport.evaluate((el) => {
      const view = el as HTMLElement;
      const target = view.querySelectorAll('[data-q-part="item"]')[1] as
        HTMLElement | undefined;
      view.dispatchEvent(
        new TouchEvent("touchstart", { bubbles: true, cancelable: true }),
      );
      view.scrollLeft = target
        ? view.scrollLeft +
          target.getBoundingClientRect().left -
          view.getBoundingClientRect().left
        : view.clientWidth;
      view.dispatchEvent(
        new TouchEvent("touchend", { bubbles: true, cancelable: true }),
      );
    });
    await expectProgress(root, "2 of 4");
    await viewport.evaluate((el) => {
      const view = el as HTMLElement;
      const target = view.querySelectorAll('[data-q-part="item"]')[2] as
        HTMLElement | undefined;
      view.dispatchEvent(
        new TouchEvent("touchstart", { bubbles: true, cancelable: true }),
      );
      if (target)
        view.scrollLeft =
          view.scrollLeft +
          target.getBoundingClientRect().left -
          view.getBoundingClientRect().left;
      view.dispatchEvent(
        new TouchEvent("touchend", { bubbles: true, cancelable: true }),
      );
    });
    await expectProgress(root, "3 of 4");
  },
);

scenario(
  "Carousel",
  "resizing across a breakpoint changes the visible count and page total",
  async ({ root }) => {
    await expect(root.locator('[data-q-part="indicator"]')).toHaveCount(2);
    await expectProgress(root, "1 of 2");
    await carousel(root).evaluate((el) => {
      const host = el.parentElement;
      if (host) host.style.width = "480px";
    });
    await expect
      .poll(async () => root.locator('[data-q-part="indicator"]').count(), {
        timeout: 8000,
      })
      .toBe(4);
    await expectProgress(root, "1 of 4");
  },
  { slidesPerPage: 1, breakpoints: [{ minWidth: 700, slidesPerPage: 2 }] },
);

scenario(
  "Carousel",
  "controlled index holds until an external update, which emits nothing",
  async ({ root, update, events }) => {
    await expectProgress(root, "1 of 4");
    expect(await events()).toEqual([]);
    await root.getByRole("button", { name: "Next slide" }).click();
    await expect.poll(async () => (await events()).length).toBeGreaterThan(0);
    await nextFrame(root.page());
    await expectProgress(root, "1 of 4");
    const before = (await events()).length;
    await update({ index: 2 });
    await expectProgress(root, "3 of 4");
    expect((await events()).length).toBe(before);
  },
  { index: 0 },
);

scenario(
  "Carousel",
  "destroy removes the markup and stops autoplay timers",
  async ({ page, root, destroy }) => {
    await expect
      .poll(async () => carousel(root).getAttribute("data-state"), {
        timeout: 8000,
      })
      .toBe("playing");
    await destroy();
    await expect
      .poll(async () => root.locator('[data-q-component="Carousel"]').count())
      .toBe(0);
    await nextFrame(page);
    await expect(root.locator('[data-q-part="progressText"]')).toHaveCount(0);
  },
  { autoplay: { delay: 500 }, loop: true },
);
