import { expect, test } from "@playwright/test";
import { scenario } from "./parity";
import {
  buildRadarLayout,
  normalizeRadarValue,
  radarAxisRange,
} from "../core/widgets/radar";

const AXES5 = [
  { key: "speed", label: "Speed", unit: "km/h", min: 0, max: 120 },
  { key: "strength", label: "Strength", unit: "kg", min: 0, max: 100 },
  { key: "accuracy", label: "Accuracy", unit: "%", min: 0, max: 100 },
  { key: "endurance", label: "Endurance", unit: "min", min: 0, max: 60 },
  { key: "teamwork", label: "Teamwork", unit: "/5", min: 1, max: 5 },
];

const SERIES2 = [
  {
    key: "current",
    label: "Current",
    values: {
      speed: 84,
      strength: 62,
      accuracy: 71,
      endurance: 38,
      teamwork: 4,
    },
  },
  {
    key: "target",
    label: "Target",
    values: {
      speed: 102,
      strength: 78,
      accuracy: 88,
      endurance: 51,
      teamwork: 5,
    },
  },
];

scenario(
  "RadarChart",
  "renders scaled polygons, rings, unit axis labels, legend and the original-values table; legend toggles by click and keyboard",
  async ({ root, events }) => {
    const comp = root.locator('[data-q-part="root"]');
    await expect(comp).toHaveAttribute("data-state", "ready");
    await expect(root.locator('[data-q-part="ring"]')).toHaveCount(4);
    await expect(root.locator('[data-q-part="axis"]')).toHaveCount(5);
    await expect(root.locator('[data-q-part="series"]')).toHaveCount(2);
    await expect(root.locator('[data-q-part="dot"]')).toHaveCount(10);
    const axisLabels = root.locator('[data-q-part="axis-label"]');
    await expect(axisLabels.nth(0)).toHaveText("Speed (km/h)");
    await expect(axisLabels.nth(3)).toHaveText("Endurance (min)");
    await expect(root.locator('[data-q-part="plot"]')).toHaveAttribute(
      "aria-label",
      "Capability radar",
    );

    const targetButton = root.getByRole("button", { name: "Target" });
    await expect(targetButton).toHaveAttribute("aria-pressed", "true");
    await expect(targetButton).toHaveAttribute("data-state", "visible");
    const currentButton = root.getByRole("button", { name: "Current" });
    await expect(currentButton).toHaveAttribute("aria-pressed", "true");

    // Original (unnormalized) values in the fallback table.
    const table = root.locator('[data-q-part="table"]');
    await expect(root.locator('[data-q-part="caption"]')).toHaveText(
      "Capability radar data",
    );
    await expect(table.locator("thead th")).toHaveCount(6);
    await expect(table.locator("thead th").nth(1)).toHaveText("Speed (km/h)");
    const rows = table.locator("tbody tr");
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(0).locator("th")).toHaveText("Current");
    await expect(rows.nth(0).locator('td[data-axis-key="speed"]')).toHaveText(
      "84",
    );
    await expect(
      rows.nth(1).locator('td[data-axis-key="teamwork"]'),
    ).toHaveText("5");

    // Click hides the Target polygon and reports the visible keys.
    await targetButton.click();
    await expect(root.locator('[data-q-part="series"]')).toHaveCount(1);
    await expect(
      root.locator('[data-q-part="series"]').first(),
    ).toHaveAttribute("data-series-key", "current");
    await expect(targetButton).toHaveAttribute("aria-pressed", "false");
    await expect(targetButton).toHaveAttribute("data-state", "hidden");
    await expect(rows.nth(1)).toHaveAttribute("data-state", "hidden");
    expect(await events()).toContainEqual(["current"]);

    // Keyboard Space on the focused toggle brings it back.
    await targetButton.focus();
    await expect(targetButton).toBeFocused();
    await root.page().keyboard.press("Space");
    await expect(root.locator('[data-q-part="series"]')).toHaveCount(2);
    await expect(targetButton).toHaveAttribute("aria-pressed", "true");
    expect(await events()).toContainEqual(["current", "target"]);
  },
  { label: "Capability radar", axes: AXES5, series: SERIES2 },
);

scenario(
  "RadarChart",
  "three axes, many axes, repeated labels, missing values and derived ranges stay readable",
  async ({ root, update }) => {
    // Three axes, one missing dimension, repeated labels, no explicit
    // range on the third axis.
    await update({
      axes: [
        { key: "a", label: "Score", unit: "pts", min: 0, max: 10 },
        { key: "b", label: "Score", unit: "%", min: 0, max: 100 },
        { key: "c", label: "Score", unit: "s" },
      ],
      series: [
        { key: "one", label: "One", values: { a: 5, b: 80 } },
        { key: "two", label: "Two", values: { a: 10, b: 20, c: 30 } },
      ],
    });
    await expect(root.locator('[data-q-part="axis-label"]')).toHaveCount(3);
    await expect(root.locator('[data-q-part="axis-label"]').nth(0)).toHaveText(
      "Score (pts)",
    );
    await expect(root.locator('[data-q-part="axis-label"]').nth(1)).toHaveText(
      "Score (%)",
    );
    await expect(root.locator('[data-q-part="axis-label"]').nth(2)).toHaveText(
      "Score (s)",
    );
    // Missing value: no dot for that cell, dash in the table, polygon
    // for the series still drawn through its finite points.
    await expect(root.locator('[data-q-part="dot"]')).toHaveCount(5);
    await expect(
      root.locator('[data-q-part="dot"][data-series-key="one"]'),
    ).toHaveCount(2);
    const rows = root.locator('[data-q-part="table"] tbody tr');
    await expect(rows.nth(0).locator('td[data-axis-key="a"]')).toHaveText("5");
    await expect(rows.nth(0).locator('td[data-axis-key="c"]')).toHaveText("—");
    await expect(rows.nth(1).locator('td[data-axis-key="c"]')).toHaveText("30");
    await expect(root.locator('[data-q-part="series"]')).toHaveCount(2);

    // Many axes, each with its own scale.
    const manyAxes = Array.from({ length: 8 }, (_, i) => ({
      key: "k" + i,
      label: "Axis " + i,
      unit: "u" + i,
      min: 0,
      max: (i + 1) * 10,
    }));
    const manyValues: { [key: string]: number } = {};
    manyAxes.forEach((axis, i) => {
      manyValues[axis.key] = (i + 1) * 5;
    });
    await update({
      axes: manyAxes,
      series: [{ key: "many", label: "Many", values: manyValues }],
    });
    await expect(root.locator('[data-q-part="axis-label"]')).toHaveCount(8);
    await expect(root.locator('[data-q-part="axis"]')).toHaveCount(8);
    await expect(root.locator('[data-q-part="dot"]')).toHaveCount(8);
    await expect(root.locator('[data-q-part="ring"]')).toHaveCount(4);
    await expect(
      root
        .locator('[data-q-part="table"] tbody tr')
        .nth(0)
        .locator("td")
        .last(),
    ).toHaveText("40");
  },
  { label: "Capability radar", axes: AXES5, series: SERIES2 },
);

scenario(
  "RadarChart",
  "zero-width and inverted axis ranges still render finite geometry with original table values",
  async ({ root, update }) => {
    await update({
      axes: [
        { key: "flat", label: "Flat", unit: "n", min: 50, max: 50 },
        { key: "inv", label: "Inverted", unit: "n", min: 100, max: 0 },
        { key: "plain", label: "Plain", unit: "n", min: 0, max: 10 },
      ],
      series: [
        { key: "s1", label: "Only", values: { flat: 50, inv: 25, plain: 5 } },
      ],
    });
    await expect(root.locator('[data-q-part="root"]')).toHaveAttribute(
      "data-state",
      "ready",
    );
    await expect(root.locator('[data-q-part="series"]')).toHaveCount(1);
    await expect(root.locator('[data-q-part="dot"]')).toHaveCount(3);
    const pathData = await root
      .locator('[data-q-part="series"]')
      .getAttribute("d");
    expect(pathData).toBeTruthy();
    expect(pathData).not.toMatch(/NaN|Infinity/);
    const row = root.locator('[data-q-part="table"] tbody tr');
    await expect(row.locator('td[data-axis-key="flat"]')).toHaveText("50");
    await expect(row.locator('td[data-axis-key="inv"]')).toHaveText("25");
    // Out-of-range originals clamp in the polygon but stay in the table.
    await update({
      series: [
        { key: "s1", label: "Only", values: { flat: 999, inv: -5, plain: 5 } },
      ],
    });
    await expect(row.locator('td[data-axis-key="flat"]')).toHaveText("999");
    const clamped = await root
      .locator('[data-q-part="series"]')
      .getAttribute("d");
    expect(clamped).not.toMatch(/NaN|Infinity/);
  },
  { label: "Capability radar", axes: AXES5, series: SERIES2 },
);

scenario(
  "RadarChart",
  "empty states (no series, too few axes, all missing) fall back and recover; narrow layouts scroll the table",
  async ({ root, page, update }) => {
    const empty = root.locator('[data-q-part="empty"]');
    await update({ series: [] });
    await expect(empty).toBeVisible();
    await expect(empty).toHaveAttribute(
      "aria-label",
      "Capability radar: no data",
    );
    await expect(root.locator('[data-q-part="series"]')).toHaveCount(0);
    await update({ axes: AXES5.slice(0, 2), series: SERIES2 });
    await expect(empty).toBeVisible();
    await update({
      axes: AXES5,
      series: [{ key: "gap", label: "Gap", values: { speed: null } }],
    });
    await expect(empty).toBeVisible();
    await update({ axes: AXES5, series: SERIES2 });
    await expect(root.locator('[data-q-part="series"]')).toHaveCount(2);

    await page.setViewportSize({ width: 320, height: 800 });
    const wrap = root.locator('[data-q-part="table-wrap"]');
    const overflow = await wrap.evaluate(
      (el) => getComputedStyle(el).overflowX,
    );
    expect(overflow).toBe("auto");
    await wrap.focus();
    await expect(wrap).toBeFocused();
    const svgBox = await root.locator('[data-q-part="svg"]').boundingBox();
    if (!svgBox) throw new Error("svg has no bounding box");
    expect(svgBox.width).toBeLessThanOrEqual(320);
    await expect(
      root.locator('[data-q-part="axis-label"]').first(),
    ).toBeVisible();
  },
  { label: "Capability radar", axes: AXES5, series: SERIES2 },
);

scenario(
  "RadarChart",
  "controlled visibleSeries drives the polygons; toggles only emit until the owner updates",
  async ({ root, update, events }) => {
    await update({ visibleSeries: ["target"] });
    await expect(root.locator('[data-q-part="series"]')).toHaveCount(1);
    await expect(
      root.locator('[data-q-part="series"]').first(),
    ).toHaveAttribute("data-series-key", "target");
    await expect(root.getByRole("button", { name: "Current" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    await root.getByRole("button", { name: "Current" }).click();
    expect(await events()).toContainEqual(["current", "target"]);
    // Controlled: still hidden until the owner applies the change.
    await expect(root.locator('[data-q-part="series"]')).toHaveCount(1);
    await update({ visibleSeries: ["current", "target"] });
    await expect(root.locator('[data-q-part="series"]')).toHaveCount(2);
  },
  { label: "Capability radar", axes: AXES5, series: SERIES2 },
);

scenario(
  "RadarChart",
  "disabled legend toggles cannot change the visible series",
  async ({ root, update, events }) => {
    const button = root.getByRole("button", { name: "Target" });
    await expect(button).toBeDisabled();
    await expect(root.locator('[data-q-part="series"]')).toHaveCount(2);
    await update({ disabled: false });
    await expect(button).toBeEnabled();
    await button.click();
    await expect(root.locator('[data-q-part="series"]')).toHaveCount(1);
    expect(await events()).toContainEqual(["current"]);
  },
  { label: "Capability radar", axes: AXES5, series: SERIES2, disabled: true },
);

scenario(
  "RadarChart",
  "destroy removes the chart markup",
  async ({ root, destroy }) => {
    await expect(root.locator('[data-q-part="series"]')).toHaveCount(2);
    await destroy();
    await expect(root.locator('[data-q-part="root"]')).toHaveCount(0);
  },
);

test("core radar kernel: ranges, normalization and gaps", () => {
  expect(radarAxisRange({ key: "x", label: "X", min: 5, max: 5 }, [])).toEqual({
    lo: 4,
    hi: 6,
  });
  expect(
    radarAxisRange({ key: "x", label: "X", min: 100, max: 0 }, []),
  ).toEqual({ lo: 0, hi: 100 });
  expect(radarAxisRange({ key: "x", label: "X" }, [20, 80])).toEqual({
    lo: 20,
    hi: 80,
  });
  expect(radarAxisRange({ key: "x", label: "X" }, [])).toEqual({
    lo: 0,
    hi: 1,
  });
  expect(normalizeRadarValue(150, { lo: 0, hi: 100 })).toBe(1);
  expect(normalizeRadarValue(-5, { lo: 0, hi: 100 })).toBe(0);
  expect(normalizeRadarValue(null, { lo: 0, hi: 100 })).toBeNull();
  expect(normalizeRadarValue(Number.NaN, { lo: 0, hi: 100 })).toBeNull();

  const layout = buildRadarLayout({
    axes: [
      { key: "a", label: "A", unit: "u", min: 0, max: 10 },
      { key: "b", label: "B", unit: "u", min: 0, max: 100 },
      { key: "c", label: "C", unit: "u", min: 0, max: 10 },
    ],
    series: [{ key: "s", label: "S", values: { a: 10, b: 50 } }],
  });
  expect(layout).not.toBeNull();
  if (!layout) return;
  expect(layout.axes[0].text).toBe("A (u)");
  expect(layout.series[0].points[2].available).toBe(false);
  expect(layout.series[0].points[2].x).toBeNull();
  expect(layout.series[0].missingCount).toBe(1);
  expect(layout.series[0].path).not.toContain("NaN");
  expect(
    buildRadarLayout({ axes: AXES5.slice(0, 2), series: SERIES2 }),
  ).toBeNull();
  expect(buildRadarLayout({ axes: AXES5, series: [] })).toBeNull();
});
