import { expect, test, type Locator } from "@playwright/test";
import { scenario } from "./parity";
import {
  activeIndexForKey,
  buildAreaLayout,
  buildBarLayout,
  buildPieLayout,
  chartDomain,
  metricDelta,
  niceTicks,
} from "../core/widgets/charts";

async function textOf(locator: Locator): Promise<string> {
  return ((await locator.first().textContent()) ?? "")
    .replace(/\s+/g, " ")
    .trim();
}

function plotOf(root: Locator): Locator {
  return root.locator('[data-q-part="plot"]');
}

async function valueTextOf(root: Locator): Promise<string | null> {
  return plotOf(root).getAttribute("aria-valuetext");
}

async function linePathOf(root: Locator): Promise<string | null> {
  return root.locator("path.q-area-chart__line").getAttribute("d");
}

/* ------------------------------- Metric ------------------------------ */

scenario(
  "Metric",
  "states the delta in words for pos, neg and flat, hides non-finite, keeps tiny deltas readable",
  async ({ root, update }) => {
    const delta = root.locator('[data-q-part="delta"]');
    await expect(root.locator('[data-q-part="label"]')).toHaveText(
      "Active users",
    );
    await expect(root.locator('[data-q-part="value"]')).toHaveText("12,480");
    await expect(delta).toHaveText(/4\.2% higher/);
    await expect(delta).toHaveAttribute("data-state", "pos");
    await update({ change: -5.6 });
    await expect(delta).toHaveText(/5\.6% lower/);
    await expect(delta).toHaveAttribute("data-state", "neg");
    await update({ change: 0 });
    await expect(delta).toHaveText(/0% unchanged/);
    await expect(delta).toHaveAttribute("data-state", "flat");
    await update({ change: -0.04 });
    await expect(delta).toHaveText(/0\.04% lower/);
    await update({ change: null });
    await expect(root.locator('[data-q-part="delta"]')).toHaveCount(0);
    await update({ change: 1.5, value: "9,001" });
    await expect(root.locator('[data-q-part="value"]')).toHaveText("9,001");
    await expect(delta).toHaveText(/1\.5% higher/);
  },
  { label: "Active users", value: "12,480", change: 4.2 },
);

/* -------------------------------- Table ------------------------------ */

scenario(
  "Table",
  "renders data-only columns and rows, em dash for missing cells, scrollable region at narrow width",
  async ({ root, page, update }) => {
    await expect(root.locator('[data-q-part="caption"]')).toHaveText(
      "Visits in June",
    );
    const heads = root.locator("thead th");
    await expect(heads).toHaveCount(2);
    await expect(heads.nth(0)).toHaveText("Date");
    await expect(heads.nth(1)).toHaveAttribute("data-numeric", "true");
    const rows = root.locator("tbody tr");
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(0).locator("td").nth(1)).toHaveText("230");
    await update({ rows: [{ date: "Jun 4", visits: 475 }, { date: "Jun 5" }] });
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(1).locator("td").nth(1)).toHaveText("—");
    await page.setViewportSize({ width: 360, height: 800 });
    const wrap = root.locator('[data-q-part="root"]');
    await wrap.focus();
    await expect(wrap).toBeFocused();
    const overflow = await wrap.evaluate(
      (el) => getComputedStyle(el).overflowX,
    );
    expect(overflow).toBe("auto");
  },
  {
    caption: "Visits in June",
    columns: [
      { key: "date", label: "Date" },
      { key: "visits", label: "Visits", numeric: true },
    ],
    rows: [
      { date: "Jun 1", visits: 230 },
      { date: "Jun 2", visits: 360 },
      { date: "Jun 3", visits: 290 },
    ],
  },
);

scenario(
  "Table",
  "children take precedence over generated columns and rows",
  async ({ root, update }) => {
    await expect(root.locator("thead th")).toHaveCount(2);
    await update({ children: "Custom body copy" });
    await expect(root.locator("table")).toContainText("Custom body copy");
    await expect(root.locator("thead th")).toHaveCount(0);
    await expect(root.locator('[data-q-part="caption"]')).toHaveText(
      "Visits in June",
    );
  },
  {
    caption: "Visits in June",
    columns: [
      { key: "date", label: "Date" },
      { key: "visits", label: "Visits", numeric: true },
    ],
    rows: [{ date: "Jun 1", visits: 230 }],
  },
);

/* ------------------------------ AreaChart ---------------------------- */

scenario(
  "AreaChart",
  "keyboard and pointer inspection move the active point across the fallback table data",
  async ({ root, page, update }) => {
    await expect(plotOf(root)).toHaveAttribute("aria-valuetext", "Jun 8: 640");
    const table = root.locator('[data-q-part="table"]');
    await expect(table.locator("tbody tr")).toHaveCount(8);
    await expect(table.locator("tbody tr").nth(7).locator("td")).toHaveText(
      "640",
    );

    await update({
      data: Array.from({ length: 20 }, (_, i) => ({
        label: "D" + (i + 1),
        value: (i + 1) * 10,
      })),
    });
    await plotOf(root).click();
    await page.keyboard.press("End");
    expect(await valueTextOf(root)).toBe("D20: 200");
    await page.keyboard.press("PageDown");
    expect(await valueTextOf(root)).toBe("D18: 180");
    await page.keyboard.press("ArrowLeft");
    expect(await valueTextOf(root)).toBe("D17: 170");
    const tip = root.locator('[data-q-part="tooltip"]');
    await expect(tip).toContainText("170");
    await expect(tip).toContainText("D17");
    await page.keyboard.press("Home");
    expect(await valueTextOf(root)).toBe("D1: 10");
    await page.keyboard.press("ArrowRight");
    expect(await valueTextOf(root)).toBe("D2: 20");
    await page.keyboard.press("ArrowUp");
    expect(await valueTextOf(root)).toBe("D3: 30");
    await page.keyboard.press("ArrowDown");
    expect(await valueTextOf(root)).toBe("D2: 20");

    const box = await plotOf(root).boundingBox();
    if (!box) throw new Error("plot has no bounding box");
    await page.mouse.move(box.x + box.width * 0.92, box.y + box.height / 2);
    await expect.poll(() => valueTextOf(root)).toMatch(/D(19|20):/);
    await expect(tip).toBeVisible();
  },
  {
    label: "Daily visits in June",
    data: [
      { label: "Jun 1", value: 230 },
      { label: "Jun 2", value: 360 },
      { label: "Jun 3", value: 290 },
      { label: "Jun 4", value: 475 },
      { label: "Jun 5", value: 415 },
      { label: "Jun 6", value: 590 },
      { label: "Jun 7", value: 540 },
      { label: "Jun 8", value: 640 },
    ],
  },
);

scenario(
  "AreaChart",
  "empty and all-gap data show the fallback, then recover when data arrives",
  async ({ root, update }) => {
    const empty = root.locator('[data-q-part="empty"]');
    await expect(empty).toBeVisible();
    await expect(empty).toHaveAttribute("aria-label", "Recovery: no data");
    await expect(empty).toContainText("No data available");
    await expect(plotOf(root)).toHaveCount(0);
    await update({
      data: [
        { label: "A", value: null },
        { label: "B", value: null },
      ],
    });
    await expect(empty).toBeVisible();
    await expect(plotOf(root)).toHaveCount(0);
    await update({ data: [{ label: "New", value: 5 }] });
    await expect(plotOf(root)).toBeVisible();
    expect(await valueTextOf(root)).toBe("New: 5");
    await update({ data: [] });
    await expect(empty).toBeVisible();
  },
  { label: "Recovery", data: [] },
);

scenario(
  "AreaChart",
  "single point centers and flat series expands its domain",
  async ({ root, update }) => {
    expect(await valueTextOf(root)).toBe("Only: 42");
    const single = await linePathOf(root);
    expect(single).toContain("M");
    expect(single).not.toContain("L");
    await expect(
      root.locator("svg").getByText("Only", { exact: true }),
    ).toBeVisible();
    await update({
      data: [
        { label: "A", value: 7 },
        { label: "B", value: 7 },
        { label: "C", value: 7 },
      ],
    });
    await expect.poll(() => valueTextOf(root)).toBe("C: 7");
    const flat = await linePathOf(root);
    expect(flat).toContain("L");
    const axisText = await textOf(root.locator("svg"));
    expect(axisText).toContain("7.0");
    const table = root.locator('[data-q-part="table"]');
    await expect(table.locator("tbody tr td")).toHaveCount(3);
    await expect(table.locator("tbody tr").nth(1).locator("td")).toHaveText(
      "7",
    );
  },
  { label: "Single", data: [{ label: "Only", value: 42 }] },
);

scenario(
  "AreaChart",
  "gaps split the line, negative domain ticks render, keyboard skips gaps, table shows dashes",
  async ({ root, page }) => {
    const path = await linePathOf(root);
    if (!path) throw new Error("area chart line path is missing");
    expect(path).toContain("M");
    expect(path).not.toContain("L");
    expect((path.match(/M/g) ?? []).length).toBe(3);
    expect(await root.locator("svg").textContent()).toContain("-10");
    const table = root.locator('[data-q-part="table"]');
    await expect(table.locator("tbody tr")).toHaveCount(5);
    await expect(table.locator("tbody tr").nth(1).locator("td")).toHaveText(
      "—",
    );
    await expect(table.locator("tbody tr").nth(4).locator("td")).toHaveText(
      "-5",
    );
    await plotOf(root).click();
    await page.keyboard.press("End");
    expect(await valueTextOf(root)).toBe("E: -5");
    await page.keyboard.press("ArrowLeft");
    expect(await valueTextOf(root)).toBe("C: 30");
    await page.keyboard.press("ArrowLeft");
    expect(await valueTextOf(root)).toBe("A: 10");
    await page.keyboard.press("ArrowRight");
    expect(await valueTextOf(root)).toBe("C: 30");
    await page.keyboard.press("Home");
    expect(await valueTextOf(root)).toBe("A: 10");
  },
  {
    label: "Mixed signs",
    data: [
      { label: "A", value: 10 },
      { label: "B", value: null },
      { label: "C", value: 30 },
      { label: "D", value: null },
      { label: "E", value: -5 },
    ],
  },
);

scenario(
  "AreaChart",
  "resize and data replacement leave no stale highlight",
  async ({ root, page, update }) => {
    const svgWidth = async () =>
      Number.parseInt(
        (await root.locator('[data-q-part="svg"]').getAttribute("width")) ??
          "0",
        10,
      );
    const wide = await svgWidth();
    expect(wide).toBeGreaterThan(400);
    await plotOf(root).click();
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("ArrowLeft");
    await expect(root.locator('[data-q-part="tooltip"]')).toBeVisible();
    await update({
      data: [
        { label: "N1", value: 3 },
        { label: "N2", value: 9 },
        { label: "N3", value: 6 },
      ],
    });
    await expect.poll(() => valueTextOf(root)).toBe("N3: 6");
    await expect(root.locator('[data-q-part="tooltip"]')).toHaveCount(0);
    await page.setViewportSize({ width: 400, height: 800 });
    await expect.poll(svgWidth).toBeLessThan(wide);
    await plotOf(root).click();
    await page.keyboard.press("Home");
    expect(await valueTextOf(root)).toBe("N1: 3");
  },
  {
    label: "Resizing",
    data: Array.from({ length: 12 }, (_, i) => ({
      label: "R" + (i + 1),
      value: (i + 1) * 25,
    })),
  },
);

scenario(
  "AreaChart",
  "destroy removes the chart markup",
  async ({ root, destroy }) => {
    await expect(root.locator("[data-q-component]")).toHaveCount(1);
    await destroy();
    await expect(root.locator("[data-q-component]")).toHaveCount(0);
    await expect(root.locator("svg")).toHaveCount(0);
  },
);

/* --------------------------- Core kernel ----------------------------- */

test("core chart kernel: domains, ticks and active-point navigation", () => {
  expect(chartDomain([Number.NaN, Number.POSITIVE_INFINITY])).toBeNull();
  expect(buildAreaLayout([], 600)).toBeNull();
  const flat = niceTicks(7, 7);
  expect(flat.lo).toBeLessThan(7);
  expect(flat.hi).toBeGreaterThan(7);
  const gapped = buildAreaLayout(
    [
      { label: "A", value: 1 },
      { label: "B", value: Number.NaN },
      { label: "C", value: 3 },
      { label: "D", value: 4 },
    ],
    600,
  );
  expect(gapped?.segments).toHaveLength(2);
  expect(gapped?.areaPaths).toHaveLength(1);
  expect(activeIndexForKey([10, Number.NaN, 30], 0, "ArrowRight")).toBe(2);
  expect(activeIndexForKey([10, Number.NaN, 30], 2, "ArrowLeft")).toBe(0);
  expect(activeIndexForKey([10, 20, 30], 0, "PageUp")).toBe(1);
  expect(activeIndexForKey([10, 20, 30], 1, "Tab")).toBeNull();
  expect(metricDelta(-0.04)).toEqual({
    amount: "0.04%",
    word: "lower",
    kind: "neg",
  });
  expect(metricDelta(Number.NaN)).toBeNull();
});

test("core chart kernel: grouped bars and pie slices share the same data model", () => {
  const bars = buildBarLayout(
    {
      categories: ["Q1", "Q2", "Q3"],
      series: [
        {
          key: "a",
          label: "A",
          points: [
            { label: "Q1", value: 10 },
            { label: "Q2", value: -5 },
            { label: "Q3", value: Number.NaN },
          ],
        },
        {
          key: "b",
          label: "B",
          points: [
            { label: "Q1", value: 4 },
            { label: "Q2", value: 8 },
          ],
        },
      ],
    },
    600,
  );
  expect(bars).not.toBeNull();
  expect(bars?.bars).toHaveLength(6);
  expect(bars?.domain.min).toBeLessThanOrEqual(0);
  const neg = bars?.bars.find((b) => b.seriesKey === "a" && b.index === 1);
  expect(neg?.finite).toBe(true);
  expect(neg?.y).toBe(bars?.baselineY);
  expect(neg?.height).toBeGreaterThan(0);
  const gap = bars?.bars.find((b) => b.seriesIndex === 0 && b.index === 2);
  expect(gap?.finite).toBe(false);
  expect(gap?.height).toBe(0);

  const pie = buildPieLayout([
    { label: "Half", value: 50 },
    { label: "Quarter", value: 25 },
    { label: "Rest", value: 25 },
    { label: "Missing", value: Number.NaN },
  ]);
  expect(pie?.slices).toHaveLength(4);
  expect(pie?.slices[0].fraction).toBeCloseTo(0.5);
  expect(pie?.slices[3].available).toBe(false);
  expect(pie?.slices[3].fraction).toBe(0);
  const totalAngle = (pie?.slices ?? []).reduce(
    (acc, s) => acc + (s.endAngle - s.startAngle),
    0,
  );
  expect(totalAngle).toBeCloseTo(Math.PI * 2);
  const whole = buildPieLayout([
    { label: "All", value: 3 },
    { label: "None", value: 0 },
  ]);
  expect(whole?.slices[0].path).toContain("A");
  expect(buildPieLayout([{ label: "X", value: 0 }])).toBeNull();
});
