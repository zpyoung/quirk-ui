import { expect, type Locator } from "@playwright/test";
import { scenario } from "./parity";

interface TraceEvent {
  name?: string;
  detail?: unknown;
}

async function eventsNamed(
  trace: () => Promise<unknown[]>,
  name: string,
): Promise<TraceEvent[]> {
  const list = (await trace()) as TraceEvent[];
  return list.filter((e) => e && e.name === name);
}

scenario(
  "Accordion",
  "click expands one item, wires aria-controls to the visible region and emits valueChange once",
  async ({ root, trace }) => {
    const triggers = root.locator('[data-q-part="trigger"]');
    await expect(triggers).toHaveCount(2);
    await expect(triggers.nth(0)).toHaveAttribute("aria-expanded", "true");
    await expect(triggers.nth(1)).toHaveAttribute("aria-expanded", "false");
    const controls = await triggers.nth(1).getAttribute("aria-controls");
    expect(controls).toBeTruthy();
    const region = root.locator(`[id="${controls}"]`);
    await expect(region).toBeHidden();
    await triggers.nth(1).click();
    await expect(triggers.nth(1)).toHaveAttribute("aria-expanded", "true");
    await expect(triggers.nth(0)).toHaveAttribute("aria-expanded", "false");
    await expect(region).toBeVisible();
    const triggerId = await triggers.nth(1).getAttribute("id");
    expect(triggerId).toBeTruthy();
    await expect(region).toHaveAttribute("aria-labelledby", triggerId ?? "");
    const changes = await eventsNamed(trace, "valueChange");
    expect(changes).toHaveLength(1);
    expect(changes[0].detail).toEqual(["returns"]);
  },
);

scenario(
  "Accordion",
  "arrow, Home and End navigation skips disabled items; Space and Enter toggle; nested controls do not toggle",
  async ({ root, page, trace }) => {
    const triggers = root.locator('[data-q-part="trigger"]');
    await expect(triggers).toHaveCount(3);
    await expect(triggers.nth(1)).toBeDisabled();
    await triggers.nth(0).focus();
    await page.keyboard.press("ArrowDown");
    await expect(triggers.nth(2)).toBeFocused();
    await page.keyboard.press("Home");
    await expect(triggers.nth(0)).toBeFocused();
    await page.keyboard.press("End");
    await expect(triggers.nth(2)).toBeFocused();
    await page.keyboard.press("ArrowUp");
    await expect(triggers.nth(0)).toBeFocused();
    await page.keyboard.press("Space");
    await expect(triggers.nth(0)).toHaveAttribute("aria-expanded", "true");
    await triggers.nth(2).focus();
    await page.keyboard.press("Enter");
    await expect(triggers.nth(2)).toHaveAttribute("aria-expanded", "true");
    await expect(triggers.nth(0)).toHaveAttribute("aria-expanded", "false");
    const before = (await eventsNamed(trace, "valueChange")).length;
    await triggers.nth(1).evaluate((el) => {
      (el as HTMLButtonElement).click();
    });
    await expect(triggers.nth(1)).toHaveAttribute("aria-expanded", "false");
    expect((await eventsNamed(trace, "valueChange")).length).toBe(before);
    await root
      .locator('[data-q-part="content"]')
      .nth(2)
      .evaluate((el) => {
        const b = el.ownerDocument.createElement("button");
        b.type = "button";
        b.textContent = "Nested action";
        el.appendChild(b);
      });
    await root.getByRole("button", { name: "Nested action" }).click();
    await expect(triggers.nth(2)).toHaveAttribute("aria-expanded", "true");
    expect((await eventsNamed(trace, "valueChange")).length).toBe(before);
  },
  {
    items: [
      { value: "shipping", title: "Shipping", content: "Ship fast." },
      {
        value: "billing",
        title: "Billing",
        content: "Billed monthly.",
        disabled: true,
      },
      { value: "returns", title: "Returns", content: "30 days." },
    ],
    defaultValue: [],
  },
);

scenario(
  "Accordion",
  "multiple mode keeps several items open, and non-collapsible single mode keeps the last item open silently",
  async ({ root, trace }) => {
    const triggers = root.locator('[data-q-part="trigger"]');
    await triggers.nth(1).click();
    await expect(triggers.nth(0)).toHaveAttribute("aria-expanded", "true");
    await expect(triggers.nth(1)).toHaveAttribute("aria-expanded", "true");
    await triggers.nth(0).click();
    await expect(triggers.nth(0)).toHaveAttribute("aria-expanded", "false");
    await expect(triggers.nth(1)).toHaveAttribute("aria-expanded", "true");
    expect(
      (await eventsNamed(trace, "valueChange")).map((e) => e.detail),
    ).toEqual([["shipping", "returns"], ["returns"]]);
  },
  { multiple: true },
);

scenario(
  "Accordion",
  "collapsible=false in single mode refuses to close the open item and emits nothing",
  async ({ root, trace }) => {
    const triggers = root.locator('[data-q-part="trigger"]');
    await expect(triggers.nth(0)).toHaveAttribute("aria-expanded", "true");
    await triggers.nth(0).click();
    await expect(triggers.nth(0)).toHaveAttribute("aria-expanded", "true");
    expect(await eventsNamed(trace, "valueChange")).toEqual([]);
  },
  { collapsible: false },
);

scenario(
  "Accordion",
  "controlled updates and dynamic item removal/reorder stay silent and keep references valid",
  async ({ root, update, trace }) => {
    const triggers = root.locator('[data-q-part="trigger"]');
    await update({ value: ["returns"] });
    await expect(triggers.nth(1)).toHaveAttribute("aria-expanded", "true");
    await expect(triggers.nth(0)).toHaveAttribute("aria-expanded", "false");
    expect(await eventsNamed(trace, "valueChange")).toEqual([]);
    await update({
      items: [
        { value: "returns", title: "Returns", content: "30 days." },
        { value: "warranty", title: "Warranty", content: "2 years." },
      ],
    });
    await expect(triggers).toHaveCount(2);
    await expect(triggers.nth(0)).toHaveText(/Returns/);
    await expect(triggers.nth(1)).toHaveText(/Warranty/);
    await update({
      items: [{ value: "warranty", title: "Warranty", content: "2 years." }],
    });
    await expect(triggers).toHaveCount(1);
    const controls = await triggers.nth(0).getAttribute("aria-controls");
    expect(controls).toBeTruthy();
    await expect(root.locator(`[id="${controls}"]`)).toBeHidden();
    await update({
      items: [
        { value: "warranty", title: "Warranty", content: "2 years." },
        { value: "shipping", title: "Shipping", content: "Ship fast." },
      ],
    });
    await expect(triggers.nth(1)).toHaveText(/Shipping/);
    expect(await eventsNamed(trace, "valueChange")).toEqual([]);
  },
);

scenario(
  "Accordion",
  "lazy items mount on first expansion and retain content afterwards; eager items are retained hidden",
  async ({ root, trace }) => {
    const triggers = root.locator('[data-q-part="trigger"]');
    const contents = root.locator('[data-q-part="content"]');
    await expect(contents.nth(0)).toHaveText("");
    await expect(contents.nth(1)).toHaveText("Beta body");
    await triggers.nth(0).click();
    await expect(contents.nth(0)).toBeVisible();
    await expect(contents.nth(0)).toHaveText("Alpha body");
    await triggers.nth(0).click();
    await expect(contents.nth(0)).toBeHidden();
    await expect(contents.nth(0)).toHaveText("Alpha body");
    expect(
      (await eventsNamed(trace, "valueChange")).map((e) => e.detail),
    ).toEqual([["alpha"], []]);
  },
  {
    items: [
      { value: "alpha", title: "Alpha", content: "Alpha body", lazy: true },
      { value: "beta", title: "Beta", content: "Beta body" },
    ],
    defaultValue: [],
  },
);

scenario(
  "Accordion",
  "reduced motion removes indicator and panel transitions, and destroy unmounts everything",
  async ({ root, page, destroy }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    const triggers = root.locator('[data-q-part="trigger"]');
    await triggers.nth(1).click();
    await expect(triggers.nth(1)).toHaveAttribute("aria-expanded", "true");
    const styles = await root.evaluate((el) => {
      const svg = el.querySelector('[data-q-part="indicator"] svg');
      const content = el.querySelector('[data-q-part="content"]:not([hidden])');
      return {
        transition: svg ? getComputedStyle(svg).transitionDuration : "",
        animation: content ? getComputedStyle(content).animationName : "",
      };
    });
    expect(styles.transition).toBe("0s");
    expect(styles.animation).toBe("none");
    await destroy();
    await expect(root.locator('[data-q-part="trigger"]')).toHaveCount(0);
    await expect(root.locator('[data-q-part="content"]')).toHaveCount(0);
  },
);

scenario(
  "Collapsible",
  "click toggles aria-expanded, panel visibility and root state, emitting openChange once per transition",
  async ({ root, trace }) => {
    const trigger = root.locator('[data-q-part="trigger"]');
    const panelRoot = root.locator('[data-q-part="root"]');
    const controls = await trigger.getAttribute("aria-controls");
    expect(controls).toBeTruthy();
    const region = root.locator(`[id="${controls}"]`);
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    await expect(panelRoot).toHaveAttribute("data-state", "closed");
    await expect(region).toBeHidden();
    await trigger.click();
    await expect(trigger).toHaveAttribute("aria-expanded", "true");
    await expect(panelRoot).toHaveAttribute("data-state", "open");
    await expect(region).toBeVisible();
    const triggerId = await trigger.getAttribute("id");
    expect(triggerId).toBeTruthy();
    await expect(region).toHaveAttribute("aria-labelledby", triggerId ?? "");
    await trigger.click();
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    await expect(region).toBeHidden();
    const changes = await eventsNamed(trace, "openChange");
    expect(changes.map((e) => e.detail)).toEqual([true, false]);
  },
);

scenario(
  "Collapsible",
  "Enter and Space toggle through native button activation",
  async ({ root, page }) => {
    const trigger = root.locator('[data-q-part="trigger"]');
    await trigger.focus();
    await page.keyboard.press("Enter");
    await expect(trigger).toHaveAttribute("aria-expanded", "true");
    await page.keyboard.press("Space");
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
  },
);

scenario(
  "Collapsible",
  "lazy content mounts on first open, is retained across rapid reversals, and emits exactly one event per transition",
  async ({ root, trace }) => {
    const trigger = root.locator('[data-q-part="trigger"]');
    const region = root.locator('[data-q-part="content"]');
    await expect(region).toHaveText("");
    for (let i = 0; i < 4; i += 1) {
      await trigger.click();
    }
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    await expect(region).toBeHidden();
    await expect(region).toContainText("two business days");
    await trigger.click();
    await expect(region).toBeVisible();
    await expect(region).toContainText("two business days");
    const changes = await eventsNamed(trace, "openChange");
    expect(changes.map((e) => e.detail)).toEqual([
      true,
      false,
      true,
      false,
      true,
    ]);
  },
  { lazy: true },
);

scenario(
  "Collapsible",
  "closing while focus is inside the panel returns focus to the trigger",
  async ({ root, update }) => {
    const trigger = root.locator('[data-q-part="trigger"]');
    const region = root.locator('[data-q-part="content"]');
    await expect(region).toBeVisible();
    await region.evaluate((el) => {
      const b = el.ownerDocument.createElement("button");
      b.type = "button";
      b.id = "inside-action";
      b.textContent = "Inside action";
      el.appendChild(b);
    });
    await root.locator("#inside-action").focus();
    await expect(root.locator("#inside-action")).toBeFocused();
    await update({ open: false });
    await expect(region).toBeHidden();
    await expect(trigger).toBeFocused();
  },
  { defaultOpen: true },
);

scenario(
  "Collapsible",
  "controlled open updates are silent, controlled clicks emit once per attempted transition, and state follows the prop",
  async ({ root, update, trace }) => {
    const trigger = root.locator('[data-q-part="trigger"]');
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    await update({ open: true });
    await expect(trigger).toHaveAttribute("aria-expanded", "true");
    expect(await eventsNamed(trace, "openChange")).toEqual([]);
    await update({ open: false });
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(await eventsNamed(trace, "openChange")).toEqual([]);
    await trigger.click();
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    await trigger.click();
    expect(
      (await eventsNamed(trace, "openChange")).map((e) => e.detail),
    ).toEqual([true]);
    await update({ open: true });
    await trigger.click();
    await expect(trigger).toHaveAttribute("aria-expanded", "true");
    expect(
      (await eventsNamed(trace, "openChange")).map((e) => e.detail),
    ).toEqual([true, false]);
  },
  { open: false },
);

scenario(
  "Collapsible",
  "disabled trigger blocks toggling silently, reduced motion disables transitions, and destroy cleans up",
  async ({ root, page, trace, destroy }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    const trigger = root.locator('[data-q-part="trigger"]');
    await expect(trigger).toBeDisabled();
    await trigger.evaluate((el) => {
      (el as HTMLButtonElement).click();
    });
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(await eventsNamed(trace, "openChange")).toEqual([]);
    await assertReducedIndicatorMotion(root);
    await destroy();
    await expect(root.locator('[data-q-part="trigger"]')).toHaveCount(0);
    await expect(root.locator('[data-q-part="content"]')).toHaveCount(0);
  },
  { disabled: true },
);

async function assertReducedIndicatorMotion(root: Locator) {
  const styles = await root.evaluate((el) => {
    const svg = el.querySelector('[data-q-part="indicator"] svg');
    return svg ? getComputedStyle(svg).transitionDuration : "";
  });
  expect(styles).toBe("0s");
}
