import { expect, test, type Locator } from "@playwright/test";
import { scenario } from "./parity";
import { activeIndexForKey } from "../core/widgets/charts";
import {
  buildSeriesLineLayout,
  buildSparklineLayout,
  normalizeSeriesDataset,
  seriesInspectableValues,
  sparklineSummaryText,
} from "../core/widgets/series";

const traffic = [
  { label: "Jun 1", value: 230 },
  { label: "Jun 2", value: 360 },
  { label: "Jun 3", value: 290 },
  { label: "Jun 4", value: 475 },
  { label: "Jun 5", value: 415 },
  { label: "Jun 6", value: 590 },
  { label: "Jun 7", value: 540 },
  { label: "Jun 8", value: 640 },
];

function plotOf(root: Locator): Locator {
  return root.locator('[data-q-part="plot"]');
}

async function valueTextOf(root: Locator): Promise<string | null> {
  return plotOf(root).getAttribute("aria-valuetext");
}

async function svgWidthOf(root: Locator): Promise<number> {
  return Number.parseInt(
    (await root.locator('[data-q-part="svg"]').getAttribute("width")) ?? "0",
    10,
  );
}

/* ------------------------------- LineChart ------------------------------ */

scenario(
  "LineChart",
  "keyboard and pointer inspection move across the same traffic series as AreaChart, with activeChange events",
  async ({ root, page, update, trace }) => {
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
    await expect
      .poll(async () => {
        const entries = await trace();
        return entries.some(
          (e) =>
            e.name === "activeChange" &&
            (e.detail as { index?: number } | null)?.index === 19,
        );
      })
      .toBe(true);
    await page.keyboard.press("ArrowLeft");
    expect(await valueTextOf(root)).toBe("D19: 190");
    await page.keyboard.press("Home");
    expect(await valueTextOf(root)).toBe("D1: 10");
    const tip = root.locator('[data-q-part="tooltip"]');
    await expect(tip).toContainText("10");
    await expect(tip).toContainText("D1");

    const box = await plotOf(root).boundingBox();
    if (!box) throw new Error("plot has no bounding box");
    await page.mouse.move(box.x + box.width * 0.92, box.y + box.height / 2);
    await expect.poll(() => valueTextOf(root)).toMatch(/D(19|20):/);

    const wide = await svgWidthOf(root);
    await page.setViewportSize({ width: 360, height: 800 });
    await expect.poll(() => svgWidthOf(root)).toBeLessThan(wide);
  },
  { label: "Daily traffic in June", data: traffic },
);

scenario(
  "LineChart",
  "stepped drawing, gaps split the line, negatives cross the zero baseline, keyboard skips gaps",
  async ({ root, page }) => {
    const path = await root
      .locator("path.q-series__line")
      .first()
      .getAttribute("d");
    if (!path) throw new Error("line path is missing");
    expect(path).toContain("H");
    expect(path).toContain("V");
    expect((path.match(/M/g) ?? []).length).toBe(3);
    await expect(root.locator(".q-series__baseline")).toHaveCount(1);
    expect(await root.locator("svg").textContent()).toContain("-10");
    const table = root.locator('[data-q-part="table"]');
    await expect(table.locator("tbody tr")).toHaveCount(7);
    await expect(table.locator("tbody tr").nth(2).locator("td")).toHaveText(
      "—",
    );
    await expect(table.locator("tbody tr").nth(6).locator("td")).toHaveText(
      "-5",
    );
    await plotOf(root).click();
    await page.keyboard.press("End");
    expect(await valueTextOf(root)).toBe("G: -5");
    await page.keyboard.press("ArrowLeft");
    expect(await valueTextOf(root)).toBe("E: 40");
    await page.keyboard.press("ArrowLeft");
    expect(await valueTextOf(root)).toBe("D: 30");
    await page.keyboard.press("ArrowLeft");
    expect(await valueTextOf(root)).toBe("B: 20");
    await page.keyboard.press("ArrowLeft");
    expect(await valueTextOf(root)).toBe("A: 10");
  },
  {
    label: "Mixed signs",
    stepped: true,
    data: [
      { label: "A", value: 10 },
      { label: "B", value: 20 },
      { label: "C", value: null },
      { label: "D", value: 30 },
      { label: "E", value: 40 },
      { label: "F", value: null },
      { label: "G", value: -5 },
    ],
  },
);

scenario(
  "LineChart",
  "multiple series align on a common domain with legend, dash encoding and a tabular fallback",
  async ({ root, page, update }) => {
    const legend = root.locator('[data-q-part="legend-item"]');
    await expect(legend).toHaveCount(2);
    await expect(legend.nth(0)).toContainText("Visits");
    await expect(legend.nth(1)).toContainText("Signups");
    await expect(
      legend.nth(1).locator(".q-series__legend-dash"),
    ).toHaveAttribute("data-dash", "7 4");
    expect(await valueTextOf(root)).toBe("Jun 8: Visits 640");
    const table = root.locator('[data-q-part="table"]');
    await expect(table.locator("thead th")).toHaveCount(3);
    await expect(table.locator("tbody tr")).toHaveCount(8);
    await expect(
      table.locator("tbody tr").nth(7).locator("td").nth(1),
    ).toHaveText("—");
    await plotOf(root).click();
    await page.keyboard.press("Home");
    expect(await valueTextOf(root)).toBe("Jun 1: Visits 230, Signups 40");
    await update({ series: [], data: traffic });
    await expect(root.locator('[data-q-part="empty"]')).toHaveCount(0);
    expect(await valueTextOf(root)).toBe("Jun 1: 230");
  },
  {
    label: "Traffic by channel",
    series: [
      { key: "visits", label: "Visits", points: traffic },
      {
        key: "signups",
        label: "Signups",
        points: traffic.slice(0, 6).map((p, i) => ({
          label: p.label,
          value: 40 + i * 5,
        })),
      },
    ],
  },
);

scenario(
  "LineChart",
  "empty and all-gap data show the fallback, then recover; a single point centers",
  async ({ root, update }) => {
    const empty = root.locator('[data-q-part="empty"]');
    await expect(empty).toBeVisible();
    await expect(empty).toHaveAttribute("aria-label", "Recovery: no data");
    await expect(plotOf(root)).toHaveCount(0);
    await update({
      data: [
        { label: "A", value: null },
        { label: "B", value: null },
      ],
    });
    await expect(empty).toBeVisible();
    await update({ data: [{ label: "Only", value: 42 }] });
    await expect(plotOf(root)).toBeVisible();
    expect(await valueTextOf(root)).toBe("Only: 42");
    const path = await root
      .locator("path.q-series__line")
      .first()
      .getAttribute("d");
    expect(path).toContain("M");
    expect(path).not.toContain("L");
    await update({
      data: Array.from({ length: 120 }, (_, i) => ({
        label: "P" + (i + 1),
        value: i,
      })),
    });
    await expect.poll(() => valueTextOf(root)).toBe("P120: 119");
  },
  { label: "Recovery", data: [] },
);

scenario(
  "LineChart",
  "destroy removes the chart markup",
  async ({ root, destroy }) => {
    await expect(root.locator("[data-q-component]")).toHaveCount(1);
    await destroy();
    await expect(root.locator("[data-q-component]")).toHaveCount(0);
    await expect(root.locator("svg")).toHaveCount(0);
  },
  { label: "Daily traffic in June", data: traffic },
);

/* ------------------------------- BarChart ------------------------------- */

scenario(
  "BarChart",
  "bars grow from the zero baseline, negatives hang below it, keyboard inspects categories",
  async ({ root, page, update }) => {
    await expect(root.locator("rect.q-series__bar")).toHaveCount(8);
    await expect(plotOf(root)).toHaveAttribute("aria-valuetext", "Jun 8: 640");
    await update({
      data: [
        { label: "A", value: 10 },
        { label: "B", value: -20 },
        { label: "C", value: 30 },
      ],
    });
    await expect(root.locator(".q-series__baseline")).toHaveCount(1);
    const baseY = Number(
      await root.locator(".q-series__baseline").getAttribute("y1"),
    );
    const neg = root.locator('rect[data-index="1"]');
    await expect(neg).toHaveCount(1);
    expect(Number(await neg.getAttribute("y"))).toBe(baseY);
    expect(Number(await neg.getAttribute("height"))).toBeGreaterThan(0);
    const pos = root.locator('rect[data-index="2"]');
    expect(Number(await pos.getAttribute("y"))).toBeLessThan(baseY);
    await plotOf(root).click();
    await page.keyboard.press("End");
    expect(await valueTextOf(root)).toBe("C: 30");
    await page.keyboard.press("ArrowLeft");
    expect(await valueTextOf(root)).toBe("B: -20");
    const tip = root.locator('[data-q-part="tooltip"]');
    await expect(tip).toContainText("-20");
    await page.keyboard.press("Home");
    expect(await valueTextOf(root)).toBe("A: 10");
    const table = root.locator('[data-q-part="table"]');
    await expect(table.locator("tbody tr").nth(1).locator("td")).toHaveText(
      "-20",
    );
  },
  { label: "Daily traffic in June", data: traffic },
);

scenario(
  "BarChart",
  "grouped series share categories, gaps have no bar, legend order matches groups",
  async ({ root, page }) => {
    await expect(root.locator('[data-q-part="legend-item"]')).toHaveCount(2);
    await expect(
      root.locator('[data-q-part="legend-item"]').nth(1),
    ).toContainText("B");
    await expect(root.locator("rect.q-series__bar")).toHaveCount(5);
    await expect(root.locator("rect.q-series__bar--active")).toHaveCount(1);
    expect(await valueTextOf(root)).toBe("Q3: A 30");
    const table = root.locator('[data-q-part="table"]');
    await expect(table.locator("thead th")).toHaveCount(3);
    await expect(
      table.locator("tbody tr").nth(2).locator("td").nth(1),
    ).toHaveText("—");
    await plotOf(root).focus();
    await page.keyboard.press("ArrowLeft");
    expect(await valueTextOf(root)).toBe("Q2: A 20, B 5");
    const box = await plotOf(root).boundingBox();
    if (!box) throw new Error("plot has no bounding box");
    await page.mouse.move(box.x + box.width * 0.15, box.y + box.height / 2);
    await expect.poll(() => valueTextOf(root)).toMatch(/Q1:/);
  },
  {
    label: "Quarterly",
    categories: ["Q1", "Q2", "Q3"],
    series: [
      {
        key: "a",
        label: "A",
        points: [
          { label: "Q1", value: 10 },
          { label: "Q2", value: 20 },
          { label: "Q3", value: 30 },
        ],
      },
      {
        key: "b",
        label: "B",
        points: [
          { label: "Q1", value: 4 },
          { label: "Q2", value: 5 },
        ],
      },
    ],
  },
);

scenario(
  "BarChart",
  "empty falls back, a zero value draws a zero-height bar, high density still inspects",
  async ({ root, page, update }) => {
    const empty = root.locator('[data-q-part="empty"]');
    await expect(empty).toBeVisible();
    await expect(plotOf(root)).toHaveCount(0);
    await update({ data: [{ label: "Zero", value: 0 }] });
    await expect(plotOf(root)).toBeVisible();
    expect(await valueTextOf(root)).toBe("Zero: 0");
    const bar = root.locator("rect.q-series__bar").first();
    await expect(bar).toHaveCount(1);
    expect(Number(await bar.getAttribute("height"))).toBe(0);
    await update({
      data: Array.from({ length: 60 }, (_, i) => ({
        label: "P" + (i + 1),
        value: (i + 1) * 2,
      })),
    });
    await expect(root.locator("rect.q-series__bar")).toHaveCount(60);
    await plotOf(root).click();
    await page.keyboard.press("End");
    expect(await valueTextOf(root)).toBe("P60: 120");
  },
  { label: "Recovery", data: [] },
);

scenario(
  "BarChart",
  "destroy removes the chart markup",
  async ({ root, destroy }) => {
    await expect(root.locator("[data-q-component]")).toHaveCount(1);
    await destroy();
    await expect(root.locator("[data-q-component]")).toHaveCount(0);
    await expect(root.locator("svg")).toHaveCount(0);
  },
  { label: "Daily traffic in June", data: traffic },
);

/* ------------------------------ Sparkline ------------------------------- */

scenario(
  "Sparkline",
  "concise summary states the latest traffic value and change, table is the fallback",
  async ({ root, page, update }) => {
    const summary = root.locator('[data-q-part="summary"]');
    await expect(summary).toBeVisible();
    await expect(summary).toContainText("Daily traffic in June");
    await expect(summary).toContainText("Jun 8: 640");
    await expect(summary).toContainText("higher");
    const path = await root
      .locator("path.q-series__sparkline-path")
      .first()
      .getAttribute("d");
    expect(path).toContain("M");
    expect(path).toContain("L");
    expect(await plotOf(root).getAttribute("tabindex")).toBeNull();
    const table = root.locator('[data-q-part="table"]');
    await expect(table.locator("tbody tr")).toHaveCount(8);
    await expect(table.locator("tbody tr").nth(7).locator("td")).toHaveText(
      "640",
    );
    await update({ data: [{ label: "Only", value: 42 }] });
    await expect(summary).toContainText("Only: 42");
    await expect(summary).not.toContainText("higher");
    await update({
      data: [
        { label: "A", value: 10 },
        { label: "B", value: null },
        { label: "C", value: -5 },
      ],
    });
    await expect(summary).toContainText("C: -5");
    await expect(summary).toContainText("lower");
    await expect(table.locator("tbody tr").nth(1).locator("td")).toHaveText(
      "—",
    );
    const wide = await svgWidthOf(root);
    await page.setViewportSize({ width: 360, height: 800 });
    await expect.poll(() => svgWidthOf(root)).toBeLessThan(wide);
  },
  { label: "Daily traffic in June", data: traffic },
);

scenario(
  "Sparkline",
  "multiple series summarize per series and empty data falls back",
  async ({ root, update }) => {
    const summary = root.locator('[data-q-part="summary"]');
    await expect(summary).toContainText("Visits Q3: 30");
    await expect(summary).toContainText("Signups Q3: 5");
    await expect(root.locator('[data-q-part="legend-item"]')).toHaveCount(2);
    await update({ series: [], data: [] });
    const empty = root.locator('[data-q-part="empty"]');
    await expect(empty).toBeVisible();
    await expect(empty).toHaveAttribute("aria-label", "Quarterly: no data");
    await update({ data: traffic, series: [], categories: [] });
    await expect(summary).toContainText("Jun 8: 640");
  },
  {
    label: "Quarterly",
    categories: ["Q1", "Q2", "Q3"],
    series: [
      {
        key: "a",
        label: "Visits",
        points: [
          { label: "Q1", value: 10 },
          { label: "Q2", value: 20 },
          { label: "Q3", value: 30 },
        ],
      },
      {
        key: "b",
        label: "Signups",
        points: [
          { label: "Q1", value: 4 },
          { label: "Q2", value: 5 },
          { label: "Q3", value: 5 },
        ],
      },
    ],
  },
);

scenario(
  "Sparkline",
  "destroy removes the sparkline markup",
  async ({ root, destroy }) => {
    await expect(root.locator("[data-q-component]")).toHaveCount(1);
    await destroy();
    await expect(root.locator("[data-q-component]")).toHaveCount(0);
    await expect(root.locator("svg")).toHaveCount(0);
  },
  { label: "Daily traffic in June", data: traffic },
);

/* ------------------------------ Core kernel ----------------------------- */

test("series kernel: common domain alignment, stepped paths, sparkline summary", () => {
  const input = {
    categories: ["Q1", "Q2", "Q3"],
    series: [
      {
        key: "a",
        label: "A",
        points: [
          { label: "Q1", value: 10 },
          { label: "Q2", value: -20 },
        ],
      },
      {
        key: "b",
        label: "B",
        points: [
          { label: "Q1", value: 4 },
          { label: "Q2", value: 5 },
          { label: "Q3", value: 100 },
        ],
      },
    ],
  };
  const normalized = normalizeSeriesDataset(input);
  expect(normalized.categories).toEqual(["Q1", "Q2", "Q3"]);
  expect(normalized.series[0].points[2].value).toBe(Number.NaN);
  const line = buildSeriesLineLayout(input, 600, { stepped: true });
  expect(line).not.toBeNull();
  expect(line?.domain.max).toBeGreaterThanOrEqual(100);
  expect(line?.domain.min).toBeLessThanOrEqual(-20);
  expect(line?.crossesZero).toBe(true);
  expect(line?.series[1].dash).toBe("7 4");
  expect(line?.series[0].path).toContain("H");
  expect(line?.series[0].path).toContain("V");
  expect(line?.series[0].points[2].finite).toBe(false);
  expect(buildSeriesLineLayout({ data: [] }, 600)).toBeNull();
  expect(
    buildSeriesLineLayout(
      {
        data: [
          { label: "A", value: Number.NaN },
          { label: "B", value: Number.NaN },
        ],
      },
      600,
    ),
  ).toBeNull();

  const inspectable = seriesInspectableValues(normalized);
  expect(inspectable).toEqual([1, 1, 1]);
  const gapped = normalizeSeriesDataset({
    series: [
      {
        key: "a",
        label: "A",
        points: [
          { label: "A", value: 1 },
          { label: "B", value: Number.NaN },
          { label: "C", value: 3 },
        ],
      },
    ],
  });
  expect(
    activeIndexForKey(seriesInspectableValues(gapped), 0, "ArrowRight"),
  ).toBe(2);

  const spark = buildSparklineLayout({ data: traffic }, 120);
  expect(spark).not.toBeNull();
  expect(spark?.series[0].path).toContain("M");
  expect(buildSparklineLayout({ data: [] }, 120)).toBeNull();
  expect(sparklineSummaryText({ data: traffic })).toContain("Jun 8: 640");
  expect(sparklineSummaryText({ data: traffic })).toContain("higher");
  expect(sparklineSummaryText({ data: [{ label: "Only", value: 42 }] })).toBe(
    "Only: 42",
  );
  expect(sparklineSummaryText({ data: [] })).toBe("No data");
  expect(sparklineSummaryText(input)).toContain("A Q2");
});
