import { expect } from "@playwright/test";
import { scenario } from "./parity";

scenario(
  "Tour",
  "explicit start, keyboard navigation, single completion and focus restoration",
  async ({ page, root, trace }) => {
    const tour = root.locator('[data-q-part="root"]');
    const trigger = tour.locator('[data-q-part="trigger"]');
    const content = tour.locator('[data-q-part="content"]');
    const title = tour.locator('[data-q-part="title"]');
    const progress = tour.locator('[data-q-part="progress"]');

    await expect(tour).toHaveAttribute("data-state", "idle");
    await expect(content).toBeHidden();
    await expect(trigger).toHaveText("Start tour");

    await tour.locator('[data-q-tour-target="search"]').evaluate((el) => {
      const w = window as unknown as { __tourTargetClicks?: number };
      w.__tourTargetClicks = 0;
      el.addEventListener("click", () => {
        w.__tourTargetClicks = (w.__tourTargetClicks ?? 0) + 1;
      });
    });

    await trigger.click();
    await expect(content).toBeVisible();
    await expect(title).toHaveText("Search anything");
    await expect(progress).toHaveText("1 of 2");
    await expect(tour).toHaveAttribute("data-state", "started");
    await expect(tour.locator('[data-q-tour-target="search"]')).toHaveAttribute(
      "data-tour-highlighted",
      "",
    );
    await expect(tour.locator('[data-action="prev"]')).toBeDisabled();

    await page.keyboard.press("ArrowRight");
    await expect(title).toHaveText("Settings live here");
    await expect(progress).toHaveText("2 of 2");

    await page.keyboard.press("ArrowLeft");
    await expect(title).toHaveText("Search anything");

    await page.keyboard.press("ArrowRight");
    await expect(title).toHaveText("Settings live here");

    await tour.locator('[data-action="finish"]').click();
    await expect(content).toBeHidden();
    await expect(tour).toHaveAttribute("data-state", "completed");
    await expect(trigger).toBeFocused();
    await expect(
      tour.locator('[data-q-tour-target="search"]'),
    ).not.toHaveAttribute("data-tour-highlighted", "");

    const names = (await trace()).map((e) => e.name);
    expect(names.filter((n) => n === "complete")).toHaveLength(1);
    expect(names).toContain("stepChange");
    expect(names).toContain("statusChange");

    const clicks = await page.evaluate(() => {
      const w = window as unknown as { __tourTargetClicks?: number };
      return w.__tourTargetClicks ?? 0;
    });
    expect(clicks).toBe(0);
  },
);

scenario(
  "Tour",
  "skip and escape end the tour and restart works",
  async ({ page, root }) => {
    const tour = root.locator('[data-q-part="root"]');
    const trigger = tour.locator('[data-q-part="trigger"]');
    const content = tour.locator('[data-q-part="content"]');

    await trigger.click();
    await expect(content).toBeVisible();
    await tour.locator('[data-action="skip"]').click();
    await expect(content).toBeHidden();
    await expect(tour).toHaveAttribute("data-state", "skipped");
    await expect(trigger).toBeEnabled();

    await trigger.click();
    await expect(content).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(content).toBeHidden();
    await expect(tour).toHaveAttribute("data-state", "dismissed");

    await trigger.click();
    await expect(content).toBeVisible();
    await tour.locator('[data-action="next"]').click();
    await expect(tour.locator('[data-q-part="title"]')).toHaveText(
      "Settings live here",
    );
    await tour.locator('[data-action="prev"]').click();
    await expect(tour.locator('[data-q-part="title"]')).toHaveText(
      "Search anything",
    );
  },
);

scenario(
  "Tour",
  "removed target ends in not-found within the bounded wait",
  async ({ root }) => {
    const tour = root.locator('[data-q-part="root"]');
    await tour
      .locator('[data-q-tour-target="settings"]')
      .evaluate((el) => el.remove());
    await tour.locator('[data-q-part="trigger"]').click();
    await expect(tour.locator('[data-q-part="title"]')).toHaveText(
      "Search anything",
    );
    await tour.locator('[data-action="next"]').click();
    await expect(tour).toHaveAttribute("data-state", "not-found", {
      timeout: 5000,
    });
    await expect(tour.locator('[data-q-part="content"]')).toBeHidden();
  },
  { targetTimeout: 600 },
);

scenario(
  "Tour",
  "late-appearing target is picked up within the bounded wait",
  async ({ root }) => {
    const tour = root.locator('[data-q-part="root"]');
    const kept = await tour
      .locator('[data-q-tour-target="search"]')
      .evaluate((el) => {
        const text = el.textContent;
        el.remove();
        return text;
      });
    await tour.locator('[data-q-part="trigger"]').click();
    await tour.evaluate((el, text) => {
      const b = document.createElement("button");
      b.setAttribute("type", "button");
      b.setAttribute("data-q-tour-target", "search");
      b.textContent = text;
      const targets = el.querySelector('[data-q-part="targets"]');
      if (targets) targets.appendChild(b);
      else el.appendChild(b);
    }, kept);
    await expect(tour.locator('[data-q-part="content"]')).toBeVisible({
      timeout: 5000,
    });
    await expect(tour.locator('[data-q-part="title"]')).toHaveText(
      "Search anything",
    );
    await expect(tour.locator('[data-q-tour-target="search"]')).toHaveAttribute(
      "data-tour-highlighted",
      "",
    );
  },
);

scenario(
  "Tour",
  "targets resolve strictly inside the tour root",
  async ({ page, root }) => {
    const tour = root.locator('[data-q-part="root"]');
    await page.evaluate(() => {
      const outside = document.createElement("button");
      outside.setAttribute("type", "button");
      outside.setAttribute("data-q-tour-target", "search");
      outside.textContent = "Outside decoy";
      outside.id = "tour-outside-decoy";
      document.getElementById("q-fixture-root")?.appendChild(outside);
    });
    await tour.locator('[data-q-part="trigger"]').click();
    await expect(tour.locator('[data-q-part="content"]')).toBeVisible();
    const highlighted = await page.evaluate(() => {
      const el = document.querySelector("[data-tour-highlighted]");
      return el ? el.textContent : null;
    });
    expect(highlighted).toBe("Search");
    await page.evaluate(() => {
      document.getElementById("tour-outside-decoy")?.remove();
    });
  },
);

scenario(
  "Tour",
  "scrolls off-screen target into view and honors reduced motion",
  async ({ page, root }) => {
    const tour = root.locator('[data-q-part="root"]');
    await page.emulateMedia({ reducedMotion: "reduce" });
    await tour.evaluate((el) => {
      el.style.paddingTop = "1400px";
    });
    await tour.locator('[data-q-part="trigger"]').click();
    await expect(tour.locator('[data-q-part="content"]')).toBeVisible();
    const box = await tour
      .locator('[data-q-tour-target="search"]')
      .boundingBox();
    expect(box).not.toBeNull();
    const viewport = page.viewportSize();
    expect(viewport).not.toBeNull();
    if (box && viewport) {
      expect(box.y).toBeGreaterThanOrEqual(-50);
      expect(box.y).toBeLessThan(viewport.height);
    }
    const duration = await tour
      .locator('[data-q-part="spotlight"]')
      .evaluate((el) => getComputedStyle(el).transitionDuration);
    expect(["0s", "0s, 0s", ""]).toContain(duration);
  },
);

scenario(
  "Tour",
  "destroy removes spotlight, content and highlights",
  async ({ page, root, destroy }) => {
    const tour = root.locator('[data-q-part="root"]');
    await tour.locator('[data-q-part="trigger"]').click();
    await expect(tour.locator('[data-q-part="content"]')).toBeVisible();
    await destroy();
    await expect(page.locator('[data-q-part="spotlight"]')).toHaveCount(0);
    await expect(page.locator("[data-tour-highlighted]")).toHaveCount(0);
    await expect(root.locator('[data-q-component="Tour"]')).toHaveCount(0);
  },
);
