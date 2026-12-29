import { expect, test, type Locator } from "@playwright/test";
import { scenario } from "./parity";
import {
  buildRadialLayout,
  formatRadialShare,
  normalizeRadialData,
  radialArcPath,
  radialIndexForKey,
  resolveRadialSelection,
  validateRadialData,
} from "../core/widgets/radial";

function plotOf(root: Locator): Locator {
  return root.locator('[data-q-part="plot"]');
}

function detailOf(root: Locator): Locator {
  return root.locator('[data-q-part="detail"]');
}

function legendItemOf(root: Locator, key: string): Locator {
  return root.locator('[data-q-part="legend-item"][data-key="' + key + '"]');
}

async function valueTextOf(root: Locator): Promise<string | null> {
  return plotOf(root).getAttribute("aria-valuetext");
}

async function slicePathOf(root: Locator, key: string): Promise<string | null> {
  return root
    .locator('[data-q-part="slice"][data-key="' + key + '"]')
    .getAttribute("d");
}

const fruit = [
  { key: "apple", label: "Apples", value: 40 },
  { key: "banana", label: "Bananas", value: 25 },
  { key: "cherry", label: "Cherries", value: 15 },
  { key: "date", label: "Dates", value: 20 },
];

/* ------------------------------ PieChart ----------------------------- */

scenario(
  "PieChart",
  "shares, keyboard, legend and slice clicks keep one keyed selection",
  async ({ root, page, events }) => {
    await expect(detailOf(root)).toHaveText("Apples: 40 (40%)");
    expect(await valueTextOf(root)).toBe("Apples: 40 (40%)");
    await expect(plotOf(root)).toHaveAttribute("aria-valuenow", "0");
    await expect(plotOf(root)).toHaveAttribute("aria-valuemax", "3");
    await expect(legendItemOf(root, "apple")).toContainText("40%");
    await expect(legendItemOf(root, "apple")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(legendItemOf(root, "banana")).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    const table = root.locator('[data-q-part="table"]');
    await expect(table.locator("tbody tr")).toHaveCount(4);
    await expect(
      table.locator("tbody tr").nth(1).locator("td").last(),
    ).toHaveText("25%");

    await plotOf(root).focus();
    await page.keyboard.press("ArrowRight");
    await expect(detailOf(root)).toHaveText("Bananas: 25 (25%)");
    expect(await valueTextOf(root)).toBe("Bananas: 25 (25%)");
    await expect(legendItemOf(root, "banana")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await page.keyboard.press("End");
    await expect(detailOf(root)).toHaveText("Dates: 20 (20%)");
    await page.keyboard.press("ArrowRight");
    await expect(detailOf(root)).toHaveText("Dates: 20 (20%)");
    await page.keyboard.press("Home");
    await expect(detailOf(root)).toHaveText("Apples: 40 (40%)");

    await legendItemOf(root, "cherry").click();
    await expect(detailOf(root)).toHaveText("Cherries: 15 (15%)");
    expect(await events()).toEqual(["banana", "date", "apple", "cherry"]);

    const svgBox = await root.locator('[data-q-part="svg"]').boundingBox();
    if (!svgBox) throw new Error("pie svg has no bounding box");
    const cx = svgBox.x + svgBox.width / 2;
    const cy = svgBox.y + svgBox.height / 2;
    const r = svgBox.width * 0.35;
    const mid = (-90 + 144 + 45) * (Math.PI / 180);
    await page.mouse.click(cx + r * Math.cos(mid), cy + r * Math.sin(mid));
    await expect(detailOf(root)).toHaveText("Bananas: 25 (25%)");
    expect((await events()).at(-1)).toBe("banana");
  },
  { label: "Fruit sales", data: fruit },
);

scenario(
  "PieChart",
  "single category is a full circle and tiny slices keep exact shares",
  async ({ root, page, update }) => {
    await expect(detailOf(root)).toHaveText("Only: 7 (100%)");
    await expect(plotOf(root)).toHaveAttribute("aria-valuemax", "0");
    const whole = await slicePathOf(root, "only");
    if (!whole) throw new Error("full-circle slice path is missing");
    expect((whole.match(/A/g) ?? []).length).toBe(2);
    await plotOf(root).focus();
    await page.keyboard.press("ArrowRight");
    await expect(detailOf(root)).toHaveText("Only: 7 (100%)");

    await update({
      data: [
        { key: "tiny", label: "Tiny", value: 1 },
        { key: "rest", label: "Rest", value: 999 },
      ],
    });
    await expect(detailOf(root)).toHaveText("Tiny: 1 (0.1%)");
    const tiny = await slicePathOf(root, "tiny");
    if (!tiny) throw new Error("tiny slice path is missing");
    expect(tiny).toContain("A100 100");
    const table = root.locator('[data-q-part="table"]');
    await expect(
      table.locator("tbody tr").nth(1).locator("td").last(),
    ).toHaveText("99.9%");
    await legendItemOf(root, "rest").click();
    await expect(detailOf(root)).toHaveText("Rest: 999 (99.9%)");
  },
  { label: "Single", data: [{ key: "only", label: "Only", value: 7 }] },
);

scenario(
  "PieChart",
  "invalid values are unavailable everywhere and zero slices stay selectable",
  async ({ root, page }) => {
    await expect(detailOf(root)).toHaveText("Alpha: 10 (25%)");
    await expect(root.locator('[data-q-part="slice"]')).toHaveCount(2);
    await expect(legendItemOf(root, "neg")).toBeDisabled();
    await expect(legendItemOf(root, "neg")).toHaveAttribute(
      "aria-label",
      "Negative: unavailable",
    );
    await expect(legendItemOf(root, "broken")).toBeDisabled();
    await expect(legendItemOf(root, "neg")).toContainText("—");
    const table = root.locator('[data-q-part="table"]');
    await expect(table.locator("tbody tr")).toHaveCount(5);
    await expect(
      table.locator("tbody tr").nth(1).locator("td").first(),
    ).toHaveText("—");
    await expect(
      table.locator("tbody tr").nth(2).locator("td").last(),
    ).toHaveText("0%");

    await plotOf(root).focus();
    await page.keyboard.press("ArrowRight");
    await expect(detailOf(root)).toHaveText("Zero: 0 (0%)");
    await page.keyboard.press("ArrowRight");
    await expect(detailOf(root)).toHaveText("Beta: 30 (75%)");
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("ArrowLeft");
    await expect(detailOf(root)).toHaveText("Alpha: 10 (25%)");
    await page.keyboard.press("End");
    await expect(detailOf(root)).toHaveText("Beta: 30 (75%)");
  },
  {
    label: "Mixed validity",
    data: [
      { key: "a", label: "Alpha", value: 10 },
      { key: "neg", label: "Negative", value: -5 },
      { key: "z", label: "Zero", value: 0 },
      { key: "b", label: "Beta", value: 30 },
      { key: "broken", label: "Broken", value: Number.NaN },
    ],
  },
);

scenario(
  "PieChart",
  "all-zero, empty and invalid-only data show the explicit empty state, then recover",
  async ({ root, update }) => {
    const empty = root.locator('[data-q-part="empty"]');
    await expect(empty).toBeVisible();
    await expect(empty).toHaveAttribute("aria-label", "Zeros: no data");
    await expect(empty).toContainText("No data available");
    await expect(plotOf(root)).toHaveCount(0);
    await expect(root.locator("[data-q-component]")).toHaveAttribute(
      "data-state",
      "empty",
    );
    await update({ data: [] });
    await expect(empty).toBeVisible();
    await update({ data: [{ key: "n", label: "Negative", value: -2 }] });
    await expect(empty).toBeVisible();
    await update({
      data: [
        { key: "a", label: "Alpha", value: 3 },
        { key: "b", label: "Beta", value: 1 },
      ],
    });
    await expect(plotOf(root)).toBeVisible();
    await expect(detailOf(root)).toHaveText("Alpha: 3 (75%)");
    await update({
      data: [
        { key: "a", label: "Alpha", value: 0 },
        { key: "b", label: "Beta", value: 0 },
      ],
    });
    await expect(empty).toBeVisible();
    await expect(plotOf(root)).toHaveCount(0);
  },
  {
    label: "Zeros",
    data: [
      { key: "a", label: "Alpha", value: 0 },
      { key: "b", label: "Beta", value: 0 },
    ],
  },
);

scenario(
  "PieChart",
  "destroy removes the chart markup",
  async ({ root, destroy }) => {
    await expect(root.locator("[data-q-component]")).toHaveCount(1);
    await destroy();
    await expect(root.locator("[data-q-component]")).toHaveCount(0);
    await expect(root.locator("svg")).toHaveCount(0);
  },
);

/* ----------------------------- DonutChart ---------------------------- */

const travel = [
  { key: "flights", label: "Flights", value: 12 },
  { key: "hotels", label: "Hotels", value: 8 },
  { key: "food", label: "Food", value: 5 },
  { key: "local", label: "Local transport", value: 3 },
];

scenario(
  "DonutChart",
  "center summary, hole geometry, reorder-stable selection and resizing",
  async ({ root, page, update }) => {
    await expect(root.locator('[data-q-part="center-value"]')).toHaveText(
      "FY26",
    );
    await expect(root.locator('[data-q-part="center-label"]')).toHaveText(
      "Flights · 42.9%",
    );
    await expect(detailOf(root)).toHaveText("Flights: 12 (42.9%)");
    const flightsPath = await slicePathOf(root, "flights");
    if (!flightsPath) throw new Error("donut slice path is missing");
    expect(flightsPath).toContain("A100 100");
    expect(flightsPath).toContain("A55 55");

    await legendItemOf(root, "hotels").click();
    await expect(detailOf(root)).toHaveText("Hotels: 8 (28.6%)");
    await expect(root.locator('[data-q-part="center-label"]')).toHaveText(
      "Hotels · 28.6%",
    );

    await update({ data: [...travel].reverse() });
    await expect(detailOf(root)).toHaveText("Hotels: 8 (28.6%)");
    expect(await valueTextOf(root)).toBe("Hotels: 8 (28.6%)");
    await expect(plotOf(root)).toHaveAttribute("aria-valuenow", "2");
    await expect(legendItemOf(root, "hotels")).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    const svgWidth = async () => {
      const box = await root.locator('[data-q-part="svg"]').boundingBox();
      return box ? box.width : 0;
    };
    const wide = await svgWidth();
    const pathBefore = await slicePathOf(root, "hotels");
    await page.setViewportSize({ width: 200, height: 800 });
    await expect.poll(svgWidth).toBeLessThan(wide);
    expect(await slicePathOf(root, "hotels")).toBe(pathBefore);
    await expect(detailOf(root)).toHaveText("Hotels: 8 (28.6%)");

    await page.setViewportSize({ width: 1200, height: 900 });
    await update({ innerRadius: 0.3 });
    const thinner = await slicePathOf(root, "hotels");
    if (!thinner) throw new Error("donut slice path is missing after update");
    expect(thinner).toContain("A30 30");
    await expect(detailOf(root)).toHaveText("Hotels: 8 (28.6%)");
  },
  { label: "Travel budget", summary: "FY26", data: travel },
);

scenario(
  "DonutChart",
  "controlled selection follows selectedKey and external updates stay silent",
  async ({ root, page, update, events }) => {
    await expect(detailOf(root)).toHaveText("Beta: 2 (40%)");
    await expect(root.locator('[data-q-part="center-value"]')).toHaveText(
      "40%",
    );
    await expect(root.locator('[data-q-part="center-label"]')).toHaveText(
      "Beta",
    );
    await plotOf(root).focus();
    await page.keyboard.press("ArrowRight");
    expect((await events()).at(-1)).toBe("c");
    await expect(detailOf(root)).toHaveText("Beta: 2 (40%)");

    const before = (await events()).length;
    await update({ selectedKey: "c" });
    await expect(detailOf(root)).toHaveText("Gamma: 3 (60%)");
    await expect(root.locator('[data-q-part="center-value"]')).toHaveText(
      "60%",
    );
    expect((await events()).length).toBe(before);

    // Null (not undefined, which the fixture sanitizer strips) resets
    // the controlled prop back to uncontrolled selection.
    await update({ selectedKey: null });
    await expect(detailOf(root)).toHaveText("Beta: 2 (40%)");
    await page.keyboard.press("ArrowRight");
    await expect(detailOf(root)).toHaveText("Gamma: 3 (60%)");
  },
  {
    label: "Controlled share",
    // Registry example supplies summary "FY26"; reset it so the center
    // shows the selected share (an empty summary is treated as absent).
    summary: "",
    selectedKey: "b",
    data: [
      { key: "a", label: "Alpha", value: 0 },
      { key: "b", label: "Beta", value: 2 },
      { key: "c", label: "Gamma", value: 3 },
    ],
  },
);

scenario(
  "PieChart",
  "disabled chart removes plot and legend from interaction",
  async ({ root, page }) => {
    await expect(plotOf(root)).toHaveAttribute("tabindex", "-1");
    await expect(plotOf(root)).toHaveAttribute("aria-disabled", "true");
    await expect(legendItemOf(root, "banana")).toBeDisabled();
    await plotOf(root).focus();
    await page.keyboard.press("ArrowRight");
    await expect(detailOf(root)).toHaveText("Apples: 40 (40%)");
  },
  { label: "Fruit sales", data: fruit, disabled: true },
);

/* --------------------------- Core kernel ----------------------------- */

test("core radial kernel: shared arcs, shares, keys and keyboard order", () => {
  const donut = buildRadialLayout(
    [
      { key: "a", label: "A", value: 1 },
      { key: "b", label: "B", value: 3 },
      { key: "bad", label: "Bad", value: -1 },
      { key: "zero", label: "Zero", value: 0 },
    ],
    { innerRadius: 0.5 },
  );
  expect(donut.state).toBe("ready");
  expect(donut.total).toBe(4);
  expect(donut.slices[0].fraction).toBeCloseTo(0.25);
  expect(donut.slices[2].valid).toBe(false);
  expect(donut.slices[2].path).toBe("");
  expect(donut.slices[3].selectIndex).toBe(2);
  expect(donut.slices[0].path).toContain("A100 100");
  expect(donut.slices[0].path).toContain("A50 50");
  const sweep = donut.slices.reduce(
    (acc, s) => acc + (s.endAngle - s.startAngle),
    0,
  );
  expect(sweep).toBeCloseTo(Math.PI * 2);

  const pie = buildRadialLayout([{ label: "All", value: 2 }]);
  expect(pie.slices[0].path).toContain("A100 100");
  expect(buildRadialLayout([{ label: "Z", value: 0 }]).state).toBe("empty");
  expect(radialArcPath(0, 0, 10, 0, 0, 0)).toBe("");

  expect(
    normalizeRadialData([
      { label: "Same", value: 1 },
      { label: "Same", value: 2 },
    ]).map((s) => s.key),
  ).toEqual(["Same", "Same#2"]);
  expect(
    validateRadialData([
      { label: "Neg", value: -1 },
      { label: "NaN", value: Number.NaN },
    ]),
  ).toHaveLength(2);

  expect(resolveRadialSelection(donut.slices, "b")).toBe(1);
  expect(resolveRadialSelection(donut.slices, "missing")).toBe(0);
  expect(radialIndexForKey(donut.slices, 0, "ArrowRight")).toBe(1);
  expect(radialIndexForKey(donut.slices, 1, "ArrowRight")).toBe(3);
  expect(radialIndexForKey(donut.slices, 3, "ArrowRight")).toBe(3);
  expect(radialIndexForKey(donut.slices, 1, "Home")).toBe(0);
  expect(radialIndexForKey(donut.slices, 1, "Tab")).toBeNull();
  expect(formatRadialShare(0.125)).toBe("12.5%");
  expect(formatRadialShare(Number.NaN)).toBe("—");
});
