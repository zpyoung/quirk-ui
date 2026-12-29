import { expect, scenario } from "./parity";

scenario(
  "Popover",
  "opens with labelled dialog content, dismisses on Escape/outside click, restores focus and keeps the field value",
  async ({ root, page, events, trace }) => {
    const trigger = root.locator('[data-q-part="trigger"]').first();
    const content = root.locator('[data-q-part="content"]').first();
    const title = root.locator('[data-q-part="title"]').first();
    const field = root.locator('[data-q-part="field"]').first();

    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    await expect(content).toBeHidden();

    await trigger.click();
    await expect(content).toBeVisible();
    await expect(content).toHaveAttribute("role", "dialog");
    await expect(title).toHaveText("Share link");
    await expect(trigger).toHaveAttribute("aria-expanded", "true");
    const labelledBy = await content.getAttribute("aria-labelledby");
    const titleId = await title.getAttribute("id");
    expect(labelledBy).toBeTruthy();
    expect(labelledBy).toBe(titleId);
    const describedBy = await content.getAttribute("aria-describedby");
    expect(describedBy).toBeTruthy();
    await expect
      .poll(async () =>
        (await trace()).some(
          (entry) => entry.name === "openChange" && entry.detail === true,
        ),
      )
      .toBe(true);

    await page.keyboard.press("Escape");
    await expect(content).toBeHidden();
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    await expect(trigger).toBeFocused();
    await expect
      .poll(
        async () =>
          (await events()).filter((detail) => detail === false).length,
      )
      .toBeGreaterThan(0);

    await trigger.click();
    await expect(content).toBeVisible();
    await field.fill("Renamed brief");
    await page.mouse.click(6, 6);
    await expect(content).toBeHidden();

    await trigger.click();
    await expect(content).toBeVisible();
    await expect(field).toHaveValue("Renamed brief");
    await page.keyboard.press("Escape");
    await expect(content).toBeHidden();
  },
);

scenario(
  "Popover",
  "flips placement at the viewport edge instead of overflowing",
  async ({ root, page }) => {
    const trigger = root.locator('[data-q-part="trigger"]').first();
    const content = root.locator('[data-q-part="content"]').first();
    await trigger.evaluate((el) => {
      const node = el as HTMLElement;
      node.style.position = "fixed";
      node.style.right = "4px";
      node.style.bottom = "4px";
      node.style.zIndex = "5";
    });
    await page.setViewportSize({ width: 420, height: 340 });
    await trigger.click();
    await expect(content).toBeVisible();
    await expect(content).toHaveAttribute("data-placement", /^top/);
    const box = await content.boundingBox();
    expect(box).toBeTruthy();
    if (box) {
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(420);
      expect(box.y + box.height).toBeLessThanOrEqual(340);
    }
    await page.keyboard.press("Escape");
    await expect(content).toBeHidden();
  },
);

scenario(
  "Popover",
  "follows its anchor when the page scrolls while open",
  async ({ root, page }) => {
    const trigger = root.locator('[data-q-part="trigger"]').first();
    const content = root.locator('[data-q-part="content"]').first();
    await root.evaluate((el) => {
      const spacer = el.ownerDocument.createElement("div");
      spacer.style.height = "1400px";
      el.appendChild(spacer);
    });
    await trigger.click();
    // The popper starts offscreen until its first placement pass.
    await expect(content).toBeInViewport();
    const beforeTrigger = await trigger.boundingBox();
    const beforeContent = await content.boundingBox();
    expect(beforeTrigger).toBeTruthy();
    expect(beforeContent).toBeTruthy();
    if (!beforeTrigger || !beforeContent) return;
    const gapBefore =
      beforeContent.y - (beforeTrigger.y + beforeTrigger.height);

    await page.evaluate(() => window.scrollTo(0, 600));
    await expect(content).toBeVisible();
    await expect
      .poll(async () => {
        const moved = await trigger.boundingBox();
        return moved ? Math.round(moved.y) : -1;
      })
      .not.toBe(Math.round(beforeTrigger.y));
    // The trigger scrolls synchronously; the portal follows on a layout pass.
    await expect
      .poll(async () => {
        const afterTrigger = await trigger.boundingBox();
        const afterContent = await content.boundingBox();
        if (!afterTrigger || !afterContent) return Infinity;
        const gapAfter =
          afterContent.y - (afterTrigger.y + afterTrigger.height);
        return Math.abs(gapAfter - gapBefore);
      })
      .toBeLessThanOrEqual(4);
    await page.keyboard.press("Escape");
    await expect(content).toBeHidden();
  },
);

scenario(
  "Popover",
  "nested popover opens inside the content without dismissing the parent or losing the field value",
  async ({ root, page }) => {
    const outerContent = root.locator('[data-q-part="content"]').first();
    const outerTrigger = root.locator('[data-q-part="trigger"]').first();
    const nestedTrigger = root.locator('[data-q-part="trigger"]').nth(1);
    const nestedText = root.getByText("Nested popover content.");
    const field = root.locator('[data-q-part="field"]').first();

    await outerTrigger.click();
    await expect(outerContent).toBeVisible();
    await field.fill("Keep this name");

    await nestedTrigger.click();
    await expect(nestedText).toBeVisible();
    await expect(outerContent).toBeVisible();
    await expect(field).toHaveValue("Keep this name");

    // Interacting inside the nested layer must not dismiss the parent.
    await nestedText.click();
    await expect(outerContent).toBeVisible();
    await expect(nestedText).toBeVisible();
    await expect(field).toHaveValue("Keep this name");

    // Escape closes only the nested layer first.
    await page.keyboard.press("Escape");
    await expect(nestedText).toBeHidden();
    await expect(outerContent).toBeVisible();
    await expect(field).toHaveValue("Keep this name");

    await page.keyboard.press("Escape");
    await expect(outerContent).toBeHidden();
  },
);

scenario(
  "Popover",
  "controlled open, disabled trigger and placement/offset updates behave without spurious events",
  async ({ root, update, events }) => {
    const trigger = root.locator('[data-q-part="trigger"]').first();
    const content = root.locator('[data-q-part="content"]').first();

    await expect(content).toBeVisible();
    await trigger.click();
    await expect.poll(async () => (await events()).includes(false)).toBe(true);
    // Controlled: the fixture has not fed the new prop back, so it stays open.
    await expect(content).toBeVisible();

    const countAfterClick = (await events()).length;
    await update({ open: false });
    await expect(content).toBeHidden();
    expect((await events()).length).toBe(countAfterClick);

    await update({ disabled: true });
    await expect(trigger).toBeDisabled();
    await trigger.evaluate((el) => (el as HTMLButtonElement).click());
    await expect(content).toBeHidden();
    expect((await events()).length).toBe(countAfterClick);

    await update({ disabled: false, placement: "right", offset: 16 });
    await trigger.click();
    await expect.poll(async () => (await events()).includes(true)).toBe(true);
    // Controlled: the fixture has not fed the new prop back, so it stays hidden.
    await expect(content).toBeHidden();
    await update({ open: true });
    await expect(content).toBeVisible();
    await expect(content).toHaveAttribute("data-placement", /^right/);
    const triggerBox = await trigger.boundingBox();
    const contentBox = await content.boundingBox();
    expect(triggerBox).toBeTruthy();
    expect(contentBox).toBeTruthy();
    if (triggerBox && contentBox) {
      const gap = contentBox.x - (triggerBox.x + triggerBox.width);
      expect(gap).toBeGreaterThanOrEqual(12);
      expect(gap).toBeLessThanOrEqual(22);
    }
  },
  { open: true },
);

scenario(
  "Popover",
  "initialFocus content focuses the content and the close button dismisses back to the trigger; the field submits through FormData",
  async ({ root }) => {
    const trigger = root.locator('[data-q-part="trigger"]').first();
    const content = root.locator('[data-q-part="content"]').first();
    const close = root.locator('[data-q-part="closeTrigger"]').first();
    const field = root.locator('[data-q-part="field"]').first();

    await trigger.click();
    await expect(content).toBeVisible();
    await expect(content).toBeFocused();

    await field.fill("Form value");
    const submitted = await field.evaluate((el) => {
      const input = el as HTMLInputElement;
      const form = input.ownerDocument.createElement("form");
      input.parentNode?.insertBefore(form, input);
      form.appendChild(input);
      return new FormData(form).get("link-name");
    });
    expect(submitted).toBe("Form value");

    await close.click();
    await expect(content).toBeHidden();
    await expect(trigger).toBeFocused();
  },
  { initialFocus: "content" },
);

scenario(
  "Popover",
  "defaultOpen stays open through the real Tab order trigger -> close -> field, then Escape closes it",
  async ({ root, page, events }) => {
    const trigger = root.locator('[data-q-part="trigger"]').first();
    const content = root.locator('[data-q-part="content"]').first();
    const close = root.locator('[data-q-part="closeTrigger"]').first();
    const field = root.locator('[data-q-part="field"]').first();

    // Mounted open: no dismissal may be emitted for the initial state.
    await expect(content).toBeVisible();
    await expect(trigger).toHaveAttribute("aria-expanded", "true");
    expect(await trigger.getAttribute("id")).toBeTruthy();
    expect((await events()).includes(false)).toBe(false);

    // Real sequential focus from a blurred start (as in the matrix probe):
    // Tab lands on the trigger first. Focusing the trigger must not read
    // as an outside interaction — the popover stays open and silent.
    await page.evaluate(() =>
      (document.activeElement as HTMLElement | null)?.blur?.(),
    );
    await page.keyboard.press("Tab");
    await expect(trigger).toBeFocused();
    // Give deferred outside-focus handling a chance to wrongly dismiss.
    await page.evaluate(() => {
      return new Promise((resolve) => {
        requestAnimationFrame(() =>
          requestAnimationFrame(() => resolve(undefined)),
        );
      });
    });
    await expect(content).toBeVisible();
    expect((await events()).includes(false)).toBe(false);

    await page.keyboard.press("Tab");
    await expect(close).toBeFocused();
    await expect(content).toBeVisible();

    await page.keyboard.press("Tab");
    await expect(field).toBeFocused();
    await expect(content).toBeVisible();

    await page.keyboard.press("Escape");
    await expect(content).toBeHidden();
    await expect(trigger).toBeFocused();
    await expect
      .poll(async function () {
        return (await events()).includes(false);
      })
      .toBe(true);
  },
  { defaultOpen: true },
);

scenario(
  "Popover",
  "tears down its portal content on destroy",
  async ({ root, page, destroy }) => {
    const trigger = root.locator('[data-q-part="trigger"]').first();
    await trigger.click();
    await expect(root.locator('[data-q-part="content"]').first()).toBeVisible();
    await destroy();
    await expect(page.locator('[data-q-part="content"]')).toHaveCount(0);
    await expect(page.locator('[data-q-component="Popover"]')).toHaveCount(0);
    await destroy();
  },
);

scenario(
  "Tooltip",
  "hover and keyboard focus link a single description; Escape, blur and pointer leave dismiss without capturing focus",
  async ({ root, page }) => {
    const trigger = root.locator('[data-q-part="trigger"]').first();
    const content = root.locator('[data-q-part="content"]').first();
    await expect(content).toBeHidden();
    expect(await trigger.getAttribute("aria-describedby")).toBeNull();

    await trigger.hover();
    await expect(content).toBeVisible();
    await expect(content).toHaveText("Save this draft and continue later");
    await expect(content).toHaveAttribute("role", "tooltip");
    const contentId = await content.getAttribute("id");
    expect(contentId).toBeTruthy();
    await expect(trigger).toHaveAttribute("aria-describedby", contentId ?? "");
    const pointerEvents = await content.evaluate(
      (el) => getComputedStyle(el).pointerEvents,
    );
    expect(pointerEvents).toBe("none");
    const linkedCount = await page.evaluate(
      (id) => document.querySelectorAll(`[aria-describedby="${id}"]`).length,
      contentId,
    );
    expect(linkedCount).toBe(1);
    const activeAfterHover = await page.evaluate(
      () =>
        (document.activeElement as HTMLElement | null)?.getAttribute(
          "data-q-part",
        ) ?? null,
    );
    expect(activeAfterHover).not.toBe("content");

    await page.mouse.move(6, 6);
    await expect(content).toBeHidden();
    expect(await trigger.getAttribute("aria-describedby")).toBeNull();

    await page.mouse.click(6, 6);
    await page.keyboard.press("Tab");
    await expect(trigger).toBeFocused();
    await expect(content).toBeVisible();

    await page.keyboard.press("Escape");
    await expect(content).toBeHidden();
    await expect(trigger).toBeFocused();

    await page.keyboard.press("Tab");
    await expect(trigger).not.toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(trigger).toBeFocused();
    await expect(content).toBeVisible();
    await page.keyboard.press("Tab");
    await expect(content).toBeHidden();
  },
  {
    disabled: false,
    focusableWrapper: false,
    openDelay: 0,
    closeDelay: 0,
    placement: "top",
  },
);

scenario(
  "Tooltip",
  "open delay suppresses a rushed visit and rapid re-hover still opens",
  async ({ root, page }) => {
    const trigger = root.locator('[data-q-part="trigger"]').first();
    const content = root.locator('[data-q-part="content"]').first();
    await trigger.hover();
    await page.mouse.move(6, 6);
    const start = Date.now();
    await expect.poll(() => Date.now() - start >= 350).toBe(true);
    await expect(content).toBeHidden();

    await trigger.hover();
    await expect(content).toBeVisible();
    await page.mouse.move(6, 6);
    await expect(content).toBeHidden();
  },
  { disabled: false, focusableWrapper: false, openDelay: 150, closeDelay: 0 },
);

scenario(
  "Tooltip",
  "a delayed tooltip never appears after the trigger is destroyed",
  async ({ root, page, destroy }) => {
    const trigger = root.locator('[data-q-part="trigger"]').first();
    await trigger.hover();
    await destroy();
    const start = Date.now();
    await expect.poll(() => Date.now() - start >= 400).toBe(true);
    await expect(page.locator('[data-q-part="content"]')).toHaveCount(0);
    await expect(page.locator('[data-q-component="Tooltip"]')).toHaveCount(0);
  },
  { disabled: false, focusableWrapper: false, openDelay: 150, closeDelay: 0 },
);

scenario(
  "Tooltip",
  "focusable wrapper describes a disabled control by hover and by keyboard",
  async ({ root, page }) => {
    const wrapper = root.locator('[data-q-part="wrapper"]').first();
    const trigger = root.locator('[data-q-part="trigger"]').first();
    const content = root.locator('[data-q-part="content"]').first();
    await expect(wrapper).toHaveAttribute("tabindex", "0");
    await expect(trigger).toBeDisabled();
    await expect(content).toBeHidden();

    await wrapper.hover();
    await expect(content).toBeVisible();
    const contentId = await content.getAttribute("id");
    await expect(wrapper).toHaveAttribute("aria-describedby", contentId ?? "");
    await page.mouse.move(6, 6);
    await expect(content).toBeHidden();

    await page.mouse.click(6, 6);
    await page.keyboard.press("Tab");
    await expect(wrapper).toBeFocused();
    await expect(content).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(content).toBeHidden();
  },
);

scenario(
  "Tooltip",
  "controlled open emits requests without opening until the prop updates",
  async ({ root, update, events }) => {
    const trigger = root.locator('[data-q-part="trigger"]').first();
    const content = root.locator('[data-q-part="content"]').first();
    await expect(content).toBeHidden();
    await trigger.hover();
    await expect.poll(async () => (await events()).includes(true)).toBe(true);
    await expect(content).toBeHidden();

    const count = (await events()).length;
    await update({ open: true });
    await expect(content).toBeVisible();
    expect((await events()).length).toBe(count);
    await update({ open: false });
    await expect(content).toBeHidden();
    expect((await events()).length).toBe(count);
  },
  {
    open: false,
    disabled: false,
    focusableWrapper: false,
    openDelay: 0,
    closeDelay: 0,
  },
);

scenario(
  "Tooltip",
  "flips placement at the viewport edge instead of overflowing",
  async ({ root, page }) => {
    const trigger = root.locator('[data-q-part="trigger"]').first();
    const content = root.locator('[data-q-part="content"]').first();
    await trigger.evaluate((el) => {
      const node = el as HTMLElement;
      node.style.position = "fixed";
      node.style.right = "4px";
      node.style.bottom = "4px";
      node.style.zIndex = "5";
    });
    await page.setViewportSize({ width: 420, height: 340 });
    await trigger.hover();
    await expect(content).toBeVisible();
    await expect(content).toHaveAttribute("data-placement", /^top/);
    const box = await content.boundingBox();
    expect(box).toBeTruthy();
    if (box) {
      expect(box.x + box.width).toBeLessThanOrEqual(420);
      expect(box.y + box.height).toBeLessThanOrEqual(340);
    }
  },
  {
    disabled: false,
    focusableWrapper: false,
    openDelay: 0,
    closeDelay: 0,
    placement: "bottom",
  },
);
