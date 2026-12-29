import { expect } from "@playwright/test";
import type { Locator } from "@playwright/test";
import { scenario } from "./parity";

async function thumb(root: Locator, index: number) {
  return root.locator('[data-q-part="thumb"]').nth(index);
}

async function thumbValue(root: Locator, index: number) {
  const raw = await thumb(root, index).then((locator) =>
    locator.getAttribute("aria-valuenow"),
  );
  return raw == null ? Number.NaN : Number(raw);
}

async function addForm(root: Locator) {
  await root.evaluate(function (el) {
    if (!el.ownerDocument.getElementById("slider-form")) {
      const form = el.ownerDocument.createElement("form");
      form.id = "slider-form";
      el.appendChild(form);
    }
  });
}

async function formEntries(root: Locator) {
  return root.evaluate(function () {
    const form = document.getElementById(
      "slider-form",
    ) as HTMLFormElement | null;
    if (!form) return [];
    return Array.from(new FormData(form).entries()).map(function (entry) {
      return [entry[0], String(entry[1])];
    });
  });
}

async function resetForm(root: Locator) {
  await root.evaluate(function () {
    const form = document.getElementById(
      "slider-form",
    ) as HTMLFormElement | null;
    if (form) form.reset();
  });
}

scenario(
  "Slider",
  "steps with the keyboard, clamps at both bounds and commits valueChangeEnd",
  async ({ root, trace }) => {
    const sliderThumb = await thumb(root, 0);
    await expect(sliderThumb).toHaveAccessibleName("Corner radius");
    await expect(sliderThumb).toHaveAttribute("aria-valuetext", "12px");
    await expect(root.locator('[data-q-part="valueText"]')).toHaveText("12px");

    await sliderThumb.focus();
    await root.page().keyboard.press("ArrowRight");
    await expect(sliderThumb).toHaveAttribute("aria-valuenow", "13");
    await expect(root.locator('[data-q-part="valueText"]')).toHaveText("13px");

    await root.page().keyboard.press("End");
    await expect(sliderThumb).toHaveAttribute("aria-valuenow", "24");
    const atMax = await trace();
    await root.page().keyboard.press("ArrowRight");
    await expect(sliderThumb).toHaveAttribute("aria-valuenow", "24");
    expect((await trace()).length).toBe(atMax.length);

    await root.page().keyboard.press("Home");
    await expect(sliderThumb).toHaveAttribute("aria-valuenow", "0");

    const entries = await trace();
    const changes = entries.filter((entry) => entry.name === "valueChange");
    const commits = entries.filter((entry) => entry.name === "valueChangeEnd");
    expect(changes.map((entry) => entry.detail)).toEqual([13, 24, 0]);
    expect(commits.map((entry) => entry.detail)).toEqual([13, 24, 0]);
  },
);

scenario(
  "Slider",
  "drags with the pointer emitting valueChange during the drag and one valueChangeEnd on release",
  async ({ page, root, trace }) => {
    const sliderThumb = await thumb(root, 0);
    const box = await sliderThumb.boundingBox();
    expect(box).toBeTruthy();
    if (!box) return;
    const startX = box.x + box.width / 2;
    const startY = box.y + box.height / 2;

    await page.mouse.move(startX, startY);
    await page.mouse.down();
    await page.mouse.move(startX + 60, startY, { steps: 6 });

    await expect(root.locator('[data-q-component="Slider"]')).toHaveAttribute(
      "data-state",
      "dragging",
    );
    const duringDrag = await trace();
    expect(
      duringDrag.filter((entry) => entry.name === "valueChangeEnd"),
    ).toEqual([]);
    const midValue = await thumbValue(root, 0);
    expect(midValue).toBeGreaterThan(12);
    expect(midValue).toBeLessThanOrEqual(24);

    await page.mouse.up();
    await expect
      .poll(async () => {
        const entries = await trace();
        return entries.filter((entry) => entry.name === "valueChangeEnd")
          .length;
      })
      .toBe(1);

    const entries = await trace();
    const changes = entries.filter((entry) => entry.name === "valueChange");
    const commits = entries.filter((entry) => entry.name === "valueChangeEnd");
    const finalValue = await thumbValue(root, 0);
    expect(changes.length).toBeGreaterThanOrEqual(1);
    expect(commits.map((entry) => entry.detail)).toEqual([finalValue]);
    expect(changes[changes.length - 1]?.detail).toBe(finalValue);
    await expect(root.locator('[data-q-part="valueText"]')).toHaveText(
      `${finalValue}px`,
    );
  },
);

scenario(
  "Slider",
  "jumps to a track tap and stays inside the bounds",
  async ({ root }) => {
    const control = root.locator('[data-q-part="control"]').first();
    const box = await control.boundingBox();
    expect(box).toBeTruthy();
    if (!box) return;
    await root
      .page()
      .mouse.click(box.x + box.width * 0.75, box.y + box.height / 2);
    const tapped = await thumbValue(root, 0);
    expect(tapped).toBeGreaterThan(12);
    expect(tapped).toBeLessThanOrEqual(24);
    await expect(await thumb(root, 0)).toBeFocused();
  },
);

scenario(
  "Slider",
  "mirrors arrows in RTL and steps fractionally with large steps clamped to max",
  async ({ root }) => {
    const sliderThumb = await thumb(root, 0);
    await sliderThumb.focus();

    await root.page().keyboard.press("ArrowRight");
    await expect(sliderThumb).toHaveAttribute("aria-valuenow", "0");

    await root.page().keyboard.press("ArrowLeft");
    await expect(sliderThumb).toHaveAttribute("aria-valuenow", "0.5");

    await root.page().keyboard.press("ArrowLeft");
    await expect(sliderThumb).toHaveAttribute("aria-valuenow", "1");
    await expect(root.locator('[data-q-part="valueText"]')).toHaveText("1");

    await root.page().keyboard.press("Shift+ArrowLeft");
    await expect(sliderThumb).toHaveAttribute("aria-valuenow", "2");
  },
  { min: 0, max: 2, step: 0.5, defaultValue: 0.5, valueSuffix: "", dir: "rtl" },
);

scenario(
  "Slider",
  "uses vertical arrows in vertical orientation and ignores horizontal ones",
  async ({ root }) => {
    const sliderThumb = await thumb(root, 0);
    await expect(root.locator('[data-q-component="Slider"]')).toHaveAttribute(
      "data-orientation",
      "vertical",
    );
    await sliderThumb.focus();

    await root.page().keyboard.press("ArrowUp");
    await expect(sliderThumb).toHaveAttribute("aria-valuenow", "41");

    await root.page().keyboard.press("ArrowRight");
    await expect(sliderThumb).toHaveAttribute("aria-valuenow", "41");

    await root.page().keyboard.press("ArrowDown");
    await expect(sliderThumb).toHaveAttribute("aria-valuenow", "40");
  },
  {
    orientation: "vertical",
    defaultValue: 40,
    min: 0,
    max: 100,
    valueSuffix: "",
  },
);

scenario(
  "RangeSlider",
  "never crosses thumbs, labels and submits each thumb separately and resets via the form",
  async ({ root, update }) => {
    const minThumb = await thumb(root, 0);
    const maxThumb = await thumb(root, 1);
    await expect(minThumb).toHaveAttribute("aria-label", "Minimum price");
    await expect(maxThumb).toHaveAttribute("aria-label", "Maximum price");
    await expect(minThumb).toHaveAttribute("aria-valuenow", "20");
    await expect(maxThumb).toHaveAttribute("aria-valuenow", "80");
    await expect(root.locator('[data-q-part="valueText"]')).toHaveText(
      "20 \u2013 80",
    );

    await addForm(root);
    await update({ form: "slider-form" });
    expect(await formEntries(root)).toEqual([
      ["minPrice", "20"],
      ["maxPrice", "80"],
    ]);

    await minThumb.focus();
    await root.page().keyboard.press("End");
    await expect(minThumb).toHaveAttribute("aria-valuenow", "80");
    await root.page().keyboard.press("ArrowRight");
    await expect(minThumb).toHaveAttribute("aria-valuenow", "80");
    await expect(maxThumb).toHaveAttribute("aria-valuenow", "80");

    await maxThumb.focus();
    await root.page().keyboard.press("Home");
    await expect(maxThumb).toHaveAttribute("aria-valuenow", "80");

    await resetForm(root);
    await expect(minThumb).toHaveAttribute("aria-valuenow", "20");
    await expect(maxThumb).toHaveAttribute("aria-valuenow", "80");
    await expect
      .poll(async () => formEntries(root))
      .toEqual([
        ["minPrice", "20"],
        ["maxPrice", "80"],
      ]);
  },
  { names: ["minPrice", "maxPrice"] },
);

scenario(
  "Slider",
  "blocks disabled and read-only interaction, excludes disabled values from FormData and restores on reset",
  async ({ root, update, trace }) => {
    const sliderThumb = await thumb(root, 0);
    await addForm(root);
    await update({ form: "slider-form" });
    expect(await formEntries(root)).toContainEqual(["radius", "12"]);

    await sliderThumb.focus();
    await root.page().keyboard.press("ArrowRight");
    await expect(sliderThumb).toHaveAttribute("aria-valuenow", "13");

    await update({ disabled: true });
    await expect(sliderThumb).not.toHaveAttribute("tabindex", "0");
    await sliderThumb.evaluate(function (el) {
      el.focus();
    });
    await root.page().keyboard.press("ArrowRight");
    await expect(sliderThumb).toHaveAttribute("aria-valuenow", "13");
    expect(await formEntries(root)).toEqual([]);
    await expect(root.locator('[data-q-component="Slider"]')).toHaveAttribute(
      "data-state",
      "disabled",
    );

    await update({ disabled: false, readOnly: true });
    await sliderThumb.focus();
    await root.page().keyboard.press("ArrowRight");
    await expect(sliderThumb).toHaveAttribute("aria-valuenow", "13");
    expect(await formEntries(root)).toContainEqual(["radius", "13"]);

    await update({ readOnly: false });
    await resetForm(root);
    await expect(sliderThumb).toHaveAttribute("aria-valuenow", "12");
    const changes = (await trace()).filter(
      (entry) => entry.name === "valueChange",
    );
    expect(changes.map((entry) => entry.detail)).toEqual([13, 12]);
  },
);

scenario(
  "Slider",
  "holds its controlled value until an external update arrives without firing change",
  async ({ root, update, trace }) => {
    const sliderThumb = await thumb(root, 0);
    await sliderThumb.focus();
    await root.page().keyboard.press("ArrowRight");

    await expect
      .poll(async () => {
        const entries = await trace();
        return entries.filter((entry) => entry.name === "valueChange").length;
      })
      .toBe(1);
    await expect(sliderThumb).toHaveAttribute("aria-valuenow", "12");

    const before = (await trace()).length;
    await update({ value: 18 });
    await expect(sliderThumb).toHaveAttribute("aria-valuenow", "18");
    expect((await trace()).length).toBe(before);
  },
  { value: 12 },
);

scenario(
  "Slider",
  "tears down cleanly when destroyed in the middle of a drag",
  async ({ page, root, destroy, trace }) => {
    const sliderThumb = await thumb(root, 0);
    const box = await sliderThumb.boundingBox();
    expect(box).toBeTruthy();
    if (!box) return;
    const startX = box.x + box.width / 2;
    const startY = box.y + box.height / 2;
    await page.mouse.move(startX, startY);
    await page.mouse.down();
    await page.mouse.move(startX + 40, startY, { steps: 4 });
    await expect(root.locator('[data-q-component="Slider"]')).toHaveAttribute(
      "data-state",
      "dragging",
    );

    await destroy();
    await expect(root.locator('[data-q-part="thumb"]')).toHaveCount(0);
    const atDestroy = (await trace()).length;
    await page.mouse.move(startX + 90, startY, { steps: 3 });
    await page.mouse.up();
    expect((await trace()).length).toBe(atDestroy);
  },
);
