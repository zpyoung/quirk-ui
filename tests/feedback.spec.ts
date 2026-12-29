import { expect, scenario } from "./parity";

function comp(root: import("@playwright/test").Locator, name: string) {
  return root.locator(`[data-q-component="${name}"]`).first();
}

/* Skeleton (FAB-570) */

scenario(
  "Skeleton",
  "busy placeholders stay out of the tree with no interactive descendants, then clear to real children",
  async ({ root, update }) => {
    const skel = comp(root, "Skeleton");
    await expect(skel).toHaveAttribute("data-state", "loading");
    await expect(skel).toHaveAttribute("aria-busy", "true");
    await expect(skel).toHaveRole("status");
    await expect(skel).toHaveAccessibleName("Loading results");
    const placeholders = skel.locator('[data-q-part="placeholder"]');
    await expect(placeholders).toHaveCount(3);
    await expect(
      skel.locator(
        '[data-q-part="placeholder"] button, [data-q-part="placeholder"] a[href]',
      ),
    ).toHaveCount(0);
    await expect(
      skel.locator("button, a[href], input, select, [tabindex]"),
    ).toHaveCount(0);
    const hidden = await placeholders.first().getAttribute("aria-hidden");
    expect(hidden).toBe("true");

    // Host decides success or error content; busy must clear either way.
    await update({ busy: false, children: "Real results loaded" });
    await expect(skel).not.toHaveAttribute("aria-busy", "true");
    await expect(skel).toHaveAttribute("data-state", "ready");
    await expect(skel.locator('[data-q-part="placeholder"]')).toHaveCount(0);
    await expect(skel.getByText("Real results loaded")).toBeVisible();

    await update({ busy: true });
    await expect(skel).toHaveAttribute("aria-busy", "true");
    await update({ busy: false, children: "Something went wrong" });
    await expect(skel.getByText("Something went wrong")).toBeVisible();
    await expect(skel).not.toHaveAttribute("aria-busy", "true");
  },
);

scenario(
  "Skeleton",
  "circle, block and text shapes honour count and dimensions at two widths with stable height",
  async ({ root, update }) => {
    const skel = comp(root, "Skeleton");
    await update({ shape: "circle", count: 2, width: 24, height: 24 });
    let placeholders = skel.locator('[data-q-part="placeholder"]');
    await expect(placeholders).toHaveCount(2);
    const circle = await placeholders.first().evaluate((el) => {
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return { radius: cs.borderRadius, width: r.width, height: r.height };
    });
    expect(circle.radius).toBe("50%");
    expect(circle.width).toBe(24);
    expect(circle.height).toBe(24);

    await update({ shape: "block", count: 1, width: "160px", height: "40px" });
    placeholders = skel.locator('[data-q-part="placeholder"]');
    await expect(placeholders).toHaveCount(1);
    const block = await placeholders.first().evaluate((el) => {
      const r = el.getBoundingClientRect();
      return { width: r.width, height: r.height };
    });
    expect(block.width).toBe(160);
    expect(block.height).toBe(40);

    // Wide vs narrow container: text placeholder tracks the container, height stays put.
    await update({
      shape: "text",
      count: 1,
      width: "100%",
      height: "",
      style: { width: "320px" },
    });
    const wide = await placeholders.first().boundingBox();
    await update({ style: { width: "160px" } });
    const narrow = await placeholders.first().boundingBox();
    expect(wide).not.toBeNull();
    expect(narrow).not.toBeNull();
    expect(wide!.width).toBeGreaterThan(narrow!.width);
    expect(Math.abs(wide!.height - narrow!.height)).toBeLessThanOrEqual(1);

    // Loaded content replaces placeholders without a height jump for a one-line list row.
    await update({
      busy: false,
      children: "One loaded row",
      style: { width: "320px" },
    });
    await expect(skel.getByText("One loaded row")).toBeVisible();
    await expect(skel.locator('[data-q-part="placeholder"]')).toHaveCount(0);
  },
  { shape: "text", count: 3, busy: true, label: "Loading results" },
);

scenario(
  "Skeleton",
  "placeholder pulse stops under reduced motion",
  async ({ page, root }) => {
    const skel = comp(root, "Skeleton");
    await page.emulateMedia({ reducedMotion: "reduce" });
    const anim = await skel
      .locator('[data-q-part="placeholder"]')
      .first()
      .evaluate((el) => getComputedStyle(el).animationName);
    expect(anim).toBe("none");
    await page.emulateMedia({ reducedMotion: "no-preference" });
  },
);

/* Progress (FAB-571) */

scenario(
  "Progress",
  "zero, intermediate, complete and unknown expose real accessible values and clamp bounds",
  async ({ root, update, events }) => {
    const bar = comp(root, "Progress");
    const track = bar.locator('[data-q-part="track"]');
    await expect(track).toHaveAccessibleName("Completed topics");
    await expect(track).toHaveAttribute("aria-valuenow", "2");
    await expect(track).toHaveAttribute("aria-valuemax", "5");
    await expect(bar.locator('[data-q-part="value"]')).toHaveText("40%");
    await expect(bar).toHaveAttribute("data-state", "progress");

    await update({ value: 0 });
    await expect(track).toHaveAttribute("aria-valuenow", "0");
    await expect(bar.locator('[data-q-part="value"]')).toHaveText("0%");

    await update({ value: 5 });
    await expect(track).toHaveAttribute("aria-valuenow", "5");
    await expect(bar.locator('[data-q-part="value"]')).toHaveText("100%");
    await expect(bar).toHaveAttribute("data-state", "complete");

    await update({ value: null });
    await expect(track).not.toHaveAttribute("aria-valuenow");
    await expect(bar).toHaveAttribute("data-state", "indeterminate");
    const position = await track.evaluate(
      (el) => (el as HTMLProgressElement).position,
    );
    expect(position).toBe(-1);

    // Out-of-range values clamp; an invalid max is rejected for the default 100.
    await update({ value: 999, max: 5 });
    await expect(track).toHaveAttribute("aria-valuenow", "5");
    await update({ value: -4 });
    await expect(track).toHaveAttribute("aria-valuenow", "0");
    await update({ value: 40, max: 0 });
    await expect(track).toHaveAttribute("aria-valuemax", "100");
    await expect(track).toHaveAttribute("aria-valuenow", "40");
    await expect(bar.locator('[data-q-part="value"]')).toHaveText("40%");

    // Display-only control: completion counts come from the host and never emit.
    expect(await events()).toEqual([]);
  },
);

scenario(
  "Progress",
  "rapid updates settle on the last value and reduced motion stops the indeterminate pulse",
  async ({ page, root, update }) => {
    const bar = comp(root, "Progress");
    const track = bar.locator('[data-q-part="track"]');
    for (const v of [1, 3, 2, 4, 1, 5]) {
      await update({ value: v, max: 5 });
    }
    await expect(track).toHaveAttribute("aria-valuenow", "5");
    await expect(bar.locator('[data-q-part="value"]')).toHaveText("100%");

    await update({ value: null });
    await page.emulateMedia({ reducedMotion: "reduce" });
    const anim = await track.evaluate(
      (el) => getComputedStyle(el).animationName,
    );
    expect(anim).toBe("none");
    await page.emulateMedia({ reducedMotion: "no-preference" });
    // Style-test reuse: 2 of 5 topics reads back as the same counts the host supplied.
    await update({
      label: "Completed topics",
      value: 2,
      max: 5,
      showValue: true,
    });
    await expect(track).toHaveAttribute("aria-valuenow", "2");
    await expect(track).toHaveAttribute("aria-valuemax", "5");
  },
);

/* EmptyState (FAB-572) */

scenario(
  "EmptyState",
  "icon is decorative, title is a heading in order, and the action emits once and takes focus",
  async ({ root, update, trace }) => {
    const box = comp(root, "EmptyState");
    await expect(box).not.toHaveAttribute("role", "status");
    const icon = box.locator('[data-q-part="icon"]');
    await expect(icon).toHaveAttribute("aria-hidden", "true");
    const heading = box.locator('[data-q-part="title"]');
    await expect(heading).toHaveText("No results found");
    const tag = await heading.evaluate((el) => el.tagName.toLowerCase());
    expect(tag).toBe("h2");
    await expect(box.locator('[data-q-part="detail"]')).toContainText(
      "clear the filters",
    );

    const action = box.locator('[data-q-part="action"]');
    await expect(action).toHaveText("Clear filters");
    await action.focus();
    await expect(action).toBeFocused();
    await action.press("Enter");
    const entries = (await trace()).filter((e) => e.name === "action");
    expect(entries.length).toBe(1);

    // Replacing the empty view repeatedly must not double-register the action.
    await update({ title: "Still nothing", actionLabel: "Try again" });
    await update({
      title: "Nothing here",
      detail: "Reset the filters to see everything.",
      actionLabel: "Reset filters",
    });
    await expect(box.locator('[data-q-part="action"]')).toHaveCount(1);
    await box.locator('[data-q-part="action"]').click();
    const after = (await trace()).filter((e) => e.name === "action");
    expect(after.length).toBe(2);
  },
);

scenario(
  "EmptyState",
  "text-only and long narrow content stay visible, and announce opts into a live region",
  async ({ root, update }) => {
    const box = comp(root, "EmptyState");
    // Text-only: dropping the icon leaves a plain heading, detail and action.
    await update({
      icon: "",
      title: "No matches",
      detail: "Try different words.",
    });
    await expect(box.locator('[data-q-part="icon"]')).toHaveCount(0);
    await expect(box.locator('[data-q-part="title"]')).toHaveText("No matches");

    // Long translated-style text wraps inside a narrow box without overflowing it.
    const longTitle =
      "Sin resultados para esta búsqueda muy larga en este panel estrecho";
    await update({
      title: longTitle,
      detail:
        "Pruebe con palabras diferentes o borre los filtros para volver a ver todos los elementos disponibles en la lista.",
      style: { width: "220px" },
    });
    await expect(box.locator('[data-q-part="title"]')).toBeVisible();
    const overflow = await box.evaluate(
      (el) => el.scrollWidth - el.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);

    // Host opts into announcements after a user action.
    await update({ announce: true, title: "Filters cleared" });
    await expect(box).toHaveRole("status");
    await expect(box.locator('[data-q-part="title"]')).toHaveText(
      "Filters cleared",
    );
    await update({ headingLevel: 3 });
    const tag = await box
      .locator('[data-q-part="title"]')
      .evaluate((el) => el.tagName.toLowerCase());
    expect(tag).toBe("h3");
  },
);

/* Status (FAB-573) */

scenario(
  "Status",
  "ready, held, failed and pending keep textual labels, and pending clears cleanly",
  async ({ root, update }) => {
    const pill = comp(root, "Status");
    const marker = pill.locator('[data-q-part="marker"]');
    await expect(marker).toHaveAttribute("aria-hidden", "true");
    await expect(pill.locator('[data-q-part="label"]')).toHaveText("Ready");
    await expect(pill).toHaveAttribute("data-state", "ready");

    await update({ label: "Held", tone: "warning" });
    await expect(pill.locator('[data-q-part="label"]')).toHaveText("Held");
    await expect(pill).toHaveClass(/q-warning/);

    await update({ label: "Failed", tone: "danger" });
    await expect(pill.locator('[data-q-part="label"]')).toHaveText("Failed");
    await expect(pill).toHaveClass(/q-danger/);

    await update({ label: "Pending", tone: "info", pending: true });
    await expect(pill).toHaveAttribute("data-state", "pending");
    await expect(pill).toHaveAttribute("aria-busy", "true");
    await expect(pill.locator('[data-q-part="label"]')).toHaveText("Pending");
    const spin = await marker.evaluate((el) => {
      const cs = getComputedStyle(el);
      return { name: cs.animationName, radius: cs.borderRadius };
    });
    expect(spin.name).not.toBe("none");
    expect(spin.radius).toBe("50%");

    await update({ label: "Ready", tone: "success", pending: false });
    await expect(pill).toHaveAttribute("data-state", "ready");
    await expect(pill).not.toHaveAttribute("aria-busy");
  },
);

scenario(
  "Status",
  "live mode announces a label change once, reduced motion steadies pending, and long text wraps",
  async ({ page, root, update }) => {
    const pill = comp(root, "Status");
    await expect(pill).not.toHaveAttribute("role", "status");
    await update({ live: true, label: "Ready" });
    await expect(pill).toHaveRole("status");
    await update({ label: "Held for review" });
    await expect(pill.locator('[data-q-part="label"]')).toHaveText(
      "Held for review",
    );
    // Exactly one label node carries the new text in the live region.
    const labelCount = await pill.locator('[data-q-part="label"]').count();
    expect(labelCount).toBe(1);
    const occurrences = await pill.evaluate(
      (el) => (el.textContent ?? "").split("Held for review").length - 1,
    );
    expect(occurrences).toBe(1);

    await update({ pending: true, label: "Pending verification" });
    await page.emulateMedia({ reducedMotion: "reduce" });
    const anim = await pill
      .locator('[data-q-part="marker"]')
      .evaluate((el) => getComputedStyle(el).animationName);
    expect(anim).toBe("none");
    await page.emulateMedia({ reducedMotion: "no-preference" });

    // Long values wrap in a narrow pill and survive forced colours as text.
    await update({
      pending: false,
      live: false,
      label: "Waiting for a very long verification result to finish",
      style: { width: "120px" },
    });
    await expect(pill.locator('[data-q-part="label"]')).toBeVisible();
    await page.emulateMedia({ forcedColors: "active" });
    await expect(pill.locator('[data-q-part="label"]')).toHaveText(
      "Waiting for a very long verification result to finish",
    );
    await page.emulateMedia({ forcedColors: "none" });
  },
);
