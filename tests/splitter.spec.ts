import { expect } from "@playwright/test";
import type { Locator } from "@playwright/test";
import { scenario } from "./parity";

function splitterRoot(root: Locator): Locator {
  return root.locator('[data-q-component="Splitter"]');
}

function handles(root: Locator): Locator {
  return root.locator('[data-q-part="resizeTrigger"]');
}

function panels(root: Locator): Locator {
  return root.locator('[data-q-part="panel"]');
}

async function panelWidths(root: Locator): Promise<number[]> {
  return panels(root).evaluateAll((els: HTMLElement[]) =>
    els.map((el) => Math.round(el.getBoundingClientRect().width)),
  );
}

async function panelHeights(root: Locator): Promise<number[]> {
  return panels(root).evaluateAll((els: HTMLElement[]) =>
    els.map((el) => Math.round(el.getBoundingClientRect().height)),
  );
}

async function ariaNow(root: Locator): Promise<number> {
  const value = await handles(root).first().getAttribute("aria-valuenow");
  return value === null ? Number.NaN : Number(value);
}

scenario(
  "Splitter",
  "renders labelled panes and a named separator handle with its current value",
  async ({ root }) => {
    await expect(splitterRoot(root)).toHaveAttribute("data-q-part", "root");
    await expect(panels(root)).toHaveCount(2);
    await expect(panels(root).nth(0)).toContainText("Inspector panel");
    await expect(panels(root).nth(1)).toContainText("Preview panel");
    const handle = handles(root).first();
    await expect(handle).toHaveAttribute("role", "separator");
    await expect(handle).toHaveAttribute(
      "aria-label",
      "Resize Inspector and Preview",
    );
    await expect(handle).toHaveAttribute("aria-valuemin", "15");
    await expect(handle).toHaveAttribute("aria-valuemax", "70");
    await expect(handle).toHaveAttribute("aria-valuenow", "35");
    await handle.focus();
    await expect(handle).toBeFocused();
  },
);

scenario(
  "Splitter",
  "keyboard arrows resize by the configured step and Home/End clamp to the pane limits",
  async ({ root, page, trace }) => {
    const handle = handles(root).first();
    await handle.focus();
    await page.keyboard.press("ArrowRight");
    await expect.poll(async () => ariaNow(root)).toBe(40);
    await page.keyboard.press("ArrowLeft");
    await expect.poll(async () => ariaNow(root)).toBe(35);
    await page.keyboard.press("Shift+ArrowRight");
    await expect.poll(async () => ariaNow(root)).toBe(45);
    await page.keyboard.press("Home");
    await expect.poll(async () => ariaNow(root)).toBe(0);
    await page.keyboard.press("End");
    await expect.poll(async () => ariaNow(root)).toBe(70);
    await expect
      .poll(async () =>
        (await trace()).some((entry) => entry.name === "resizeStart"),
      )
      .toBe(true);
    await expect
      .poll(async () => {
        const ends = (await trace()).filter(
          (entry) => entry.name === "resizeEnd",
        );
        const last = ends[ends.length - 1];
        return last ? JSON.stringify(last.detail) : "";
      })
      .toBe(JSON.stringify([70, 30]));
  },
);

scenario(
  "Splitter",
  "pointer drag resizes the panes and reports the final sizes on resize end",
  async ({ root, page, trace }) => {
    const before = (await panelWidths(root))[0];
    const box = await handles(root).first().boundingBox();
    expect(box).not.toBeNull();
    const cx = box!.x + box!.width / 2;
    const cy = box!.y + box!.height / 2;
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.mouse.move(cx + 90, cy, { steps: 10 });
    await expect
      .poll(async () => (await panelWidths(root))[0])
      .toBeGreaterThan(before + 40);
    await page.mouse.up();
    await expect
      .poll(async () => {
        const ends = (await trace()).filter(
          (entry) => entry.name === "resizeEnd",
        );
        const last = ends[ends.length - 1];
        if (!last || !Array.isArray(last.detail)) return false;
        const sizes = last.detail as number[];
        return sizes.length === 2 && sizes[0] > 40 && sizes[1] < 60;
      })
      .toBe(true);
  },
);

scenario(
  "Splitter",
  "touch drag resizes the panes like a pointer drag",
  async ({ root, page }) => {
    const before = (await panelWidths(root))[0];
    const box = await handles(root).first().boundingBox();
    expect(box).not.toBeNull();
    const cx = box!.x + box!.width / 2;
    const cy = box!.y + box!.height / 2;
    const session = await page.context().newCDPSession(page);
    await session.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x: cx, y: cy }],
    });
    await session.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x: cx + 70, y: cy }],
    });
    await session.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
    await expect
      .poll(async () => (await panelWidths(root))[0])
      .toBeGreaterThan(before + 30);
  },
);

scenario(
  "Splitter",
  "arrow keys are mirrored in RTL",
  async ({ root, page }) => {
    const handle = handles(root).first();
    await handle.focus();
    await page.keyboard.press("ArrowRight");
    await expect.poll(async () => ariaNow(root)).toBe(30);
    await page.keyboard.press("ArrowLeft");
    await expect.poll(async () => ariaNow(root)).toBe(35);
  },
  { dir: "rtl" },
);

scenario(
  "Splitter",
  "container resize preserves pane proportions and the current value",
  async ({ root }) => {
    const before = await panelWidths(root);
    await splitterRoot(root).evaluate((el: HTMLElement) => {
      el.style.width = "560px";
    });
    await expect
      .poll(async () => (await panelWidths(root))[0])
      .toBeLessThan(before[0]);
    await expect
      .poll(async () => {
        const widths = await panelWidths(root);
        const total = widths[0] + widths[1];
        return total > 0 ? widths[0] / total : 0;
      })
      .toBeGreaterThan(0.32);
    await expect
      .poll(async () => {
        const widths = await panelWidths(root);
        const total = widths[0] + widths[1];
        return total > 0 ? widths[0] / total : 0;
      })
      .toBeLessThan(0.38);
    expect(await ariaNow(root)).toBe(35);
    const shrunk = (await panelWidths(root))[0];
    await splitterRoot(root).evaluate((el: HTMLElement) => {
      el.style.width = "920px";
    });
    await expect
      .poll(async () => (await panelWidths(root))[0])
      .toBeGreaterThan(shrunk + 80);
  },
);

scenario(
  "Splitter",
  "restores invalid saved sizes by clamping to the pane constraints",
  async ({ root }) => {
    await expect.poll(async () => ariaNow(root)).toBe(70);
    await expect
      .poll(async () => {
        const widths = await panelWidths(root);
        const total = widths[0] + widths[1];
        return total > 0 ? widths[0] / total : 0;
      })
      .toBeGreaterThan(0.67);
    await expect
      .poll(async () => {
        const widths = await panelWidths(root);
        const total = widths[0] + widths[1];
        return total > 0 ? widths[0] / total : 0;
      })
      .toBeLessThan(0.73);
  },
  { defaultSize: [180, -40] },
);

scenario(
  "Splitter",
  "falls back to an equal split when saved sizes are empty, and clamps to minSize",
  async ({ root }) => {
    await expect.poll(async () => ariaNow(root)).toBe(50);
  },
  { defaultSize: [] },
);

scenario(
  "Splitter",
  "clamps a saved size below minSize up to the minimum",
  async ({ root }) => {
    await expect.poll(async () => ariaNow(root)).toBe(15);
  },
  { defaultSize: [5, 95] },
);

scenario(
  "Splitter",
  "Enter collapses and expands a collapsible pane while focus stays on the handle",
  async ({ root, page, trace }) => {
    const handle = handles(root).first();
    await handle.focus();
    await expect(handle).toBeFocused();
    await page.keyboard.press("Enter");
    await expect
      .poll(async () => (await panelWidths(root))[0])
      .toBeLessThan(60);
    await expect
      .poll(async () => {
        const entry = (await trace()).find((item) => item.name === "collapse");
        return entry ? JSON.stringify(entry.detail) : "";
      })
      .toBe(JSON.stringify({ panelId: "inspector", size: 0 }));
    await expect(handle).toBeFocused();
    await page.keyboard.press("Enter");
    await expect
      .poll(async () => (await panelWidths(root))[0])
      .toBeGreaterThan(200);
    await expect
      .poll(async () =>
        (await trace()).some((entry) => entry.name === "expand"),
      )
      .toBe(true);
    await expect(handle).toBeFocused();
  },
);

scenario(
  "Splitter",
  "controlled sizes only move when the host applies them, and external updates stay silent",
  async ({ root, page, trace, update }) => {
    const handle = handles(root).first();
    await handle.focus();
    await page.keyboard.press("ArrowRight");
    await expect
      .poll(async () =>
        (await trace()).some(
          (entry) =>
            entry.name === "resize" &&
            JSON.stringify(entry.detail) === JSON.stringify([40, 60]),
        ),
      )
      .toBe(true);
    expect(await ariaNow(root)).toBe(35);
    await update({ size: [40, 60] });
    await expect.poll(async () => ariaNow(root)).toBe(40);
  },
  { size: [35, 65] },
);

scenario(
  "Splitter",
  "disabled handles leave the tab order and ignore keyboard input",
  async ({ root, page, update }) => {
    const handle = handles(root).first();
    await update({ disabled: true });
    await expect
      .poll(async () => handle.getAttribute("data-disabled"))
      .not.toBeNull();
    await expect
      .poll(async () => handle.evaluate((el: HTMLElement) => el.tabIndex))
      .toBe(-1);
    await handle.evaluate((el: HTMLElement) => el.focus());
    await page.keyboard.press("ArrowRight");
    expect(await ariaNow(root)).toBe(35);
  },
);

scenario(
  "Splitter",
  "vertical orientation moves panes with up/down arrows",
  async ({ root, page }) => {
    const handle = handles(root).first();
    await expect(handle).toHaveAttribute("aria-orientation", "horizontal");
    await expect
      .poll(async () => (await panelHeights(root))[0])
      .toBeGreaterThan(80);
    await expect
      .poll(async () => (await panelHeights(root))[0])
      .toBeLessThan(140);
    await handle.focus();
    await page.keyboard.press("ArrowDown");
    await expect.poll(async () => ariaNow(root)).toBe(40);
    await page.keyboard.press("ArrowUp");
    await expect.poll(async () => ariaNow(root)).toBe(35);
  },
  { orientation: "vertical", style: { height: "320px" } },
);

scenario(
  "Splitter",
  "destroying during a drag removes the widget and stops resize tracking",
  async ({ root, page, trace, destroy }) => {
    const before = (await panelWidths(root))[0];
    const box = await handles(root).first().boundingBox();
    expect(box).not.toBeNull();
    const cx = box!.x + box!.width / 2;
    const cy = box!.y + box!.height / 2;
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.mouse.move(cx + 60, cy, { steps: 8 });
    await expect
      .poll(async () => (await panelWidths(root))[0])
      .toBeGreaterThan(before + 20);
    await destroy();
    await expect(splitterRoot(root)).toHaveCount(0);
    await expect(handles(root)).toHaveCount(0);
    const eventCount = (await trace()).length;
    await page.mouse.move(cx + 180, cy, { steps: 5 });
    await page.mouse.up();
    await page.mouse.move(cx, cy);
    expect((await trace()).length).toBe(eventCount);
  },
);
