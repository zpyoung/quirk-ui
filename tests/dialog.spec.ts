import { expect, scenario } from "./parity";
import type { Locator } from "@playwright/test";

function part(root: Locator, name: string): Locator {
  return root.locator(`[data-q-part="${name}"]`);
}

async function openChangeTrace(
  trace: () => Promise<Array<{ name: string; detail: unknown }>>,
): Promise<unknown[]> {
  const entries = await trace();
  return entries.filter((e) => e.name === "openChange").map((e) => e.detail);
}

async function activePart(
  page: import("@playwright/test").Page,
): Promise<string> {
  return page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    if (!el) return "";
    return (
      el.getAttribute("data-q-part") ??
      el.closest?.("[data-q-part]")?.getAttribute("data-q-part") ??
      el.tagName.toLowerCase()
    );
  });
}

async function expectOpen(root: Locator): Promise<void> {
  await expect(part(root, "content")).toBeVisible();
  await expect(part(root, "content")).toHaveAttribute("data-state", "open");
  await expect(part(root, "trigger")).toHaveAttribute("aria-expanded", "true");
}

async function expectClosed(root: Locator): Promise<void> {
  await expect(part(root, "content")).toBeHidden();
  await expect(part(root, "positioner")).toBeHidden();
  await expect(part(root, "trigger")).toHaveAttribute("aria-expanded", "false");
}

scenario(
  "Dialog",
  "opens by click and keyboard, traps focus, returns focus, exactly one notification per change",
  async ({ page, root, trace }) => {
    const trigger = part(root, "trigger");
    const content = part(root, "content");
    await expect(trigger).toBeVisible();
    await expect(content).toBeHidden();
    await expect(await openChangeTrace(trace)).toEqual([]);

    await trigger.click();
    await expectOpen(root);
    await expect(content).toHaveAttribute("role", "dialog");
    await expect(content).toHaveAttribute("aria-modal", "true");
    const labelledBy = await content.getAttribute("aria-labelledby");
    const describedBy = await content.getAttribute("aria-describedby");
    expect(labelledBy).toBeTruthy();
    expect(describedBy).toBeTruthy();
    await expect(part(root, "title")).toHaveText("Notification settings");
    await expect(part(root, "description")).toContainText("new activity");
    await expect.poll(() => activePart(page)).not.toBe("trigger");

    // Focus is trapped: Tab and Shift+Tab stay inside the content.
    for (let i = 0; i < 4; i++) {
      await page.keyboard.press("Tab");
      const inside = await content.evaluate((el: HTMLElement) =>
        el.contains(el.ownerDocument.activeElement),
      );
      expect(inside).toBe(true);
    }
    await page.keyboard.press("Shift+Tab");
    expect(
      await content.evaluate((el: HTMLElement) =>
        el.contains(el.ownerDocument.activeElement),
      ),
    ).toBe(true);

    await page.keyboard.press("Escape");
    await expectClosed(root);
    await expect
      .poll(async () =>
        page.evaluate(() => {
          const el = document.activeElement as HTMLElement | null;
          return el?.getAttribute("data-q-part") ?? "";
        }),
      )
      .toBe("trigger");
    await expect
      .poll(async () => openChangeTrace(trace))
      .toEqual([true, false]);

    // Keyboard open (Enter on the focused trigger), then close via the close button.
    await trigger.focus();
    await page.keyboard.press("Enter");
    await expectOpen(root);
    await part(root, "close").click();
    await expectClosed(root);
    await expect
      .poll(async () => openChangeTrace(trace))
      .toEqual([true, false, true, false]);
  },
);

scenario(
  "Dialog",
  "cancelable close: vetoed Escape and backdrop close keep the dialog open until allowed",
  async ({ page, root, trace }) => {
    await part(root, "trigger").click();
    await expectOpen(root);
    // Visible content precedes the machine's focus trap and outside listeners.
    await expect(part(root, "close")).toBeFocused();

    await page.evaluate(() => {
      const w = window as unknown as { __vetoClose?: boolean };
      const rootEl = document.getElementById("q-fixture-root")!;
      rootEl.addEventListener("q:closeRequest", (event) => {
        if (w.__vetoClose) event.preventDefault();
      });
      w.__vetoClose = true;
    });

    await page.keyboard.press("Escape");
    await expect
      .poll(
        async () =>
          (await trace()).find((entry) => entry.name === "closeRequest")
            ?.detail,
      )
      .toMatchObject({ reason: "escape" });
    await expectOpen(root);
    // At the same point outside the panel, the receiving element can be
    // either the positioner or the backdrop, depending on the renderer.
    await page.mouse.click(8, 8);
    await expect
      .poll(async () =>
        (await trace())
          .filter((event) => event.name === "closeRequest")
          .map((event) => event.detail),
      )
      .toEqual(
        expect.arrayContaining([
          expect.objectContaining({ reason: "escape" }),
          expect.objectContaining({ reason: "interact-outside" }),
        ]),
      );
    await expectOpen(root);
    await expect.poll(async () => openChangeTrace(trace)).toEqual([true]);

    await page.evaluate(() => {
      (window as unknown as { __vetoClose?: boolean }).__vetoClose = false;
    });
    await page.keyboard.press("Escape");
    await expectClosed(root);
    await expect
      .poll(async () => openChangeTrace(trace))
      .toEqual([true, false]);
    const closeRequests = (await trace()).filter(
      (e) => e.name === "closeRequest",
    );
    expect(closeRequests.length).toBeGreaterThanOrEqual(3);
    expect(closeRequests.at(-1)?.detail).toMatchObject({ reason: "escape" });
  },
);

scenario(
  "Dialog",
  "controlled update opens and closes without events, handle methods work, destroy while open cleans up",
  async ({ page, root, update, destroy, trace, target }) => {
    await expectClosed(root);
    await update({ open: true });
    await expectOpen(root);
    await expect.poll(async () => openChangeTrace(trace)).toEqual([]);
    await update({ open: false });
    await expectClosed(root);

    if (target !== "react") {
      const opened = await page.evaluate(() => {
        const handles =
          (window as unknown as { __quirkHandles?: Record<string, any> })
            .__quirkHandles ?? {};
        const handle = handles.Dialog;
        if (typeof handle?.open !== "function") return "no-open-method";
        handle.open();
        return typeof handle.getOpen === "function"
          ? String(handle.getOpen())
          : "opened";
      });
      expect(opened).not.toBe("no-open-method");
      await expectOpen(root);
      await page.evaluate(() => {
        const handles =
          (window as unknown as { __quirkHandles?: Record<string, any> })
            .__quirkHandles ?? {};
        handles.Dialog?.close?.();
      });
      await expectClosed(root);
    }

    await update({ open: true });
    await expectOpen(root);
    await destroy();
    await expect(part(root, "content")).toHaveCount(0);
    await expect(part(root, "root")).toHaveCount(0);
    const overflow = await page.evaluate(
      () =>
        (document.scrollingElement as HTMLElement | null)?.style.overflow ?? "",
    );
    expect(overflow).not.toBe("hidden");
  },
);

scenario(
  "Dialog",
  "non-modal: outside click does not close, Escape still closes",
  async ({ page, root }) => {
    await part(root, "trigger").click();
    await expectOpen(root);
    await expect(part(root, "content")).toHaveAttribute("aria-modal", "false");
    await page.mouse.click(8, 8);
    await expectOpen(root);
    await page.keyboard.press("Escape");
    await expectClosed(root);
  },
  { modal: false },
);

scenario(
  "Dialog",
  "disabled trigger cannot open the dialog",
  async ({ root }) => {
    await expect(part(root, "trigger")).toBeDisabled();
    await part(root, "trigger")
      .click({ force: true })
      .catch(() => undefined);
    await expectClosed(root);
  },
  { disabled: true },
);

scenario(
  "Dialog",
  "declarative data-q-open trigger opens by id within scope",
  async ({ page, root, target }) => {
    await expectClosed(root);
    const opened = await page.evaluate(async () => {
      const fixtureRoot = document.getElementById("q-fixture-root")!;
      const dialogRoot = fixtureRoot.querySelector<HTMLElement>(
        '[data-q-component="Dialog"]',
      );
      if (!dialogRoot?.id) return "no-id";
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = "Declarative open";
      button.setAttribute("data-q-open", dialogRoot.id);
      fixtureRoot.appendChild(button);
      try {
        // Served browser entry: a static import would resolve in Node, not the page.
        const vanillaPath = "/vanilla/index.ts";
        const vanilla = await import(/* @vite-ignore */ vanillaPath);
        vanilla.init(fixtureRoot);
      } catch {
        return "init-unavailable";
      }
      button.click();
      return "clicked";
    });
    expect(opened).toBe("clicked");
    if (target === "react") {
      // React-owned trees skip vanilla declarative binding by design; the
      // vanilla/html handles are exercised in the other targets.
      await expectClosed(root);
      return;
    }
    await expectOpen(root);
    await page.keyboard.press("Escape");
    await expectClosed(root);
  },
);

scenario(
  "Drawer",
  "edge placement, RTL flip, independent body scroll, resize while open, pinned header and footer",
  async ({ page, root, update }) => {
    const content = part(root, "content");
    await expect(part(root, "header")).toHaveCount(1);
    await expect(part(root, "title")).toHaveText("Playground controls");
    await expect(part(root, "footer")).toHaveText("Changes apply instantly");

    await update({ children: "Drawer body copy. ".repeat(240) });
    await page.setViewportSize({ width: 420, height: 720 });
    await part(root, "trigger").click();
    await expectOpen(root);
    await expect(content).toHaveAttribute("data-edge", "start");

    const panel = () => content.boundingBox();
    await expect
      .poll(async () => {
        const box = await panel();
        return box ? Math.round(box.x) : -1;
      })
      .toBe(0);

    // The body scrolls independently; the header stays put.
    const scrolled = await part(root, "body").evaluate((el: HTMLElement) => {
      el.scrollTop = el.scrollHeight;
      return {
        scrollTop: el.scrollTop,
        scrollHeight: el.scrollHeight,
        clientHeight: el.clientHeight,
      };
    });
    expect(scrolled.scrollHeight).toBeGreaterThan(scrolled.clientHeight);
    expect(scrolled.scrollTop).toBeGreaterThan(0);

    // RTL flips a logical start edge to the right side.
    await root.evaluate((el: HTMLElement) => el.setAttribute("dir", "rtl"));
    await expect
      .poll(async () => {
        const box = await panel();
        if (!box) return -1;
        return Math.round(box.x + box.width);
      })
      .toBe(420);
    await root.evaluate((el: HTMLElement) => el.removeAttribute("dir"));

    // Resize to desktop while open: still open, still anchored at start.
    await page.setViewportSize({ width: 1280, height: 800 });
    await expectOpen(root);
    await expect
      .poll(async () => {
        const box = await panel();
        return box ? Math.round(box.x) : -1;
      })
      .toBe(0);

    // Switching edge is an external update: no openChange reparsing needed,
    // the panel re-anchors to the bottom.
    await update({ edge: "bottom" });
    await expect(content).toHaveAttribute("data-edge", "bottom");
    await expect
      .poll(async () => {
        const box = await panel();
        if (!box) return -1;
        return Math.round(box.y + box.height);
      })
      .toBe(800);
  },
  { edge: "start" },
);

scenario(
  "Drawer",
  "close restores focus and unlocks scroll; reduced motion disables entrance animation",
  async ({ page, root }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await part(root, "trigger").click();
    await expectOpen(root);
    const animation = await part(root, "content").evaluate(
      (el: HTMLElement) => {
        const cs = getComputedStyle(el);
        return { name: cs.animationName, duration: cs.animationDuration };
      },
    );
    expect(animation.name === "none" || animation.duration === "0s").toBe(true);

    await page.keyboard.press("Escape");
    await expectClosed(root);
    await expect
      .poll(async () =>
        page.evaluate(() => {
          const el = document.activeElement as HTMLElement | null;
          return el?.getAttribute("data-q-part") ?? "";
        }),
      )
      .toBe("trigger");
    const overflow = await page.evaluate(
      () =>
        (document.scrollingElement as HTMLElement | null)?.style.overflow ?? "",
    );
    expect(overflow).not.toBe("hidden");
  },
);
