import { expect, test, type Locator } from "@playwright/test";
import { scenario } from "./parity";
import {
  buildScatterLayout,
  nearestScatterIndex,
  scatterIndexForKey,
  scatterPointText,
  scatterTableRows,
  type ScatterPoint,
} from "../core/widgets/scatter";

function plotOf(root: Locator): Locator {
  return root.locator('[data-q-part="plot"]');
}

async function valueTextOf(root: Locator): Promise<string | null> {
  return plotOf(root).getAttribute("aria-valuetext");
}

function markerOf(root: Locator, id: string): Locator {
  return root.locator(
    '[data-q-part="svg"] [data-q-part="marker"][data-point-id="' + id + '"]',
  );
}

function rowOf(root: Locator, id: string): Locator {
  return root.locator(
    '[data-q-part="table"] tbody tr[data-point-id="' + id + '"]',
  );
}

const studyData = [
  { id: "hal", x: 1, y: 49, group: "Morning", label: "Hal" },
  { id: "ana", x: 2, y: 62, group: "Morning", label: "Ana" },
  { id: "dee", x: 3, y: 58, group: "Evening", label: "Dee" },
  { id: "ben", x: 4, y: 71, group: "Morning", label: "Ben" },
  { id: "eli", x: 5, y: 77, group: "Evening", label: "Eli" },
  { id: "fay", x: 5, y: 77, group: "Evening", label: "Fay" },
  { id: "cy", x: 6, y: 84, group: "Morning", label: "Cy" },
  { id: "gus", x: 8, y: 91, group: "Evening", label: "Gus" },
];

/* ------------------------- Keyboard inspection ----------------------- */

scenario(
  "ScatterChart",
  "keyboard visits every finite point in data order including coincident points, with matching tooltip, table and events",
  async ({ root, page, trace }) => {
    expect(await valueTextOf(root)).toBe("Gus (Evening): Hours 8, Score 91");
    await expect(root.locator('[data-q-part="marker"]')).toHaveCount(8);
    await expect(markerOf(root, "ana")).toHaveAttribute("data-shape", "circle");
    await expect(markerOf(root, "dee")).toHaveAttribute("data-shape", "square");
    const legend = root.locator('[data-q-part="legend"] li');
    await expect(legend).toHaveCount(2);
    await expect(legend.nth(0)).toContainText("Morning");
    await expect(legend.nth(1)).toContainText("Evening");

    // Eli/Fay are Evening (square) markers, so compare bounding-box
    // centres rather than circle-only cx/cy attributes.
    const eliBox = await markerOf(root, "eli").boundingBox();
    const fayBox = await markerOf(root, "fay").boundingBox();
    if (!eliBox || !fayBox) throw new Error("marker has no bounding box");
    expect(
      eliBox.x + eliBox.width / 2 === fayBox.x + fayBox.width / 2 &&
        eliBox.y + eliBox.height / 2 === fayBox.y + fayBox.height / 2,
    ).toBe(false);

    const fayRow = rowOf(root, "fay");
    await expect(fayRow.locator("th")).toHaveText("Fay");
    await expect(fayRow.locator("td").nth(0)).toHaveText("Evening");
    await expect(fayRow.locator("td").nth(1)).toHaveText("5");
    await expect(fayRow.locator("td").nth(2)).toHaveText("77");

    await plotOf(root).focus();
    await page.keyboard.press("Home");
    expect(await valueTextOf(root)).toBe("Hal (Morning): Hours 1, Score 49");
    const tip = root.locator('[data-q-part="tooltip"]');
    await expect(tip).toBeVisible();
    await expect(tip).toContainText("Hours 1, Score 49");
    await expect(tip).toContainText("Hal (Morning)");

    const steps: [string, string][] = [
      ["ArrowRight", "Ana (Morning): Hours 2, Score 62"],
      ["ArrowRight", "Dee (Evening): Hours 3, Score 58"],
      ["ArrowRight", "Ben (Morning): Hours 4, Score 71"],
      ["ArrowRight", "Eli (Evening): Hours 5, Score 77"],
      ["ArrowRight", "Fay (Evening): Hours 5, Score 77"],
      ["ArrowRight", "Cy (Morning): Hours 6, Score 84"],
      ["ArrowLeft", "Fay (Evening): Hours 5, Score 77"],
      ["End", "Gus (Evening): Hours 8, Score 91"],
      ["PageDown", "Cy (Morning): Hours 6, Score 84"],
    ];
    for (const [key, expected] of steps) {
      await page.keyboard.press(key);
      expect(await valueTextOf(root)).toBe(expected);
    }
    await expect(tip).toContainText("Cy");

    const ids: string[] = [];
    for (const entry of await trace()) {
      const detail = entry.detail as { id?: string } | null;
      if (detail && typeof detail.id === "string") ids.push(detail.id);
    }
    expect(ids).toEqual([
      "hal",
      "ana",
      "dee",
      "ben",
      "eli",
      "fay",
      "cy",
      "fay",
      "gus",
      "cy",
    ]);
  },
  {
    label: "Study hours and score",
    xLabel: "Hours",
    yLabel: "Score",
    data: studyData,
  },
);

/* -------------------------- Pointer inspection ----------------------- */

scenario(
  "ScatterChart",
  "pointer inspection reaches each coincident point at its fanned marker",
  async ({ root, page }) => {
    await expect(root.locator('[data-q-part="marker"]')).toHaveCount(4);
    for (const expected of [
      "Fay (Evening): Hours 5, Score 77",
      "Eli (Evening): Hours 5, Score 77",
    ]) {
      const id = expected.startsWith("Fay") ? "fay" : "eli";
      const box = await markerOf(root, id).boundingBox();
      if (!box) throw new Error("marker has no bounding box");
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await expect.poll(() => valueTextOf(root)).toBe(expected);
      await expect(root.locator('[data-q-part="tooltip"]')).toBeVisible();
    }
  },
  {
    label: "Pointer pairs",
    xLabel: "Hours",
    yLabel: "Score",
    data: [
      { id: "ana", x: 2, y: 62, group: "Morning", label: "Ana" },
      { id: "eli", x: 5, y: 77, group: "Evening", label: "Eli" },
      { id: "fay", x: 5, y: 77, group: "Evening", label: "Fay" },
      { id: "gus", x: 8, y: 91, group: "Evening", label: "Gus" },
    ],
  },
);

/* --------------------------- Missing values -------------------------- */

scenario(
  "ScatterChart",
  "non-finite coordinates are not plotted, are skipped by keyboard, and show em dashes in the table",
  async ({ root, page, trace }) => {
    await expect(root.locator('[data-q-part="marker"]')).toHaveCount(2);
    await expect(markerOf(root, "a")).toBeVisible();
    await expect(markerOf(root, "e")).toBeVisible();
    const rows = root.locator('[data-q-part="table"] tbody tr');
    await expect(rows).toHaveCount(5);
    const bx = rowOf(root, "b").locator("td");
    await expect(bx.nth(1)).toHaveText("—");
    await expect(bx.nth(2)).toHaveText("3");
    const cy = rowOf(root, "c").locator("td");
    await expect(cy.nth(1)).toHaveText("4");
    await expect(cy.nth(2)).toHaveText("—");
    const d = rowOf(root, "d").locator("td");
    await expect(d.nth(1)).toHaveText("—");
    await expect(d.nth(2)).toHaveText("—");
    await expect(rowOf(root, "b").locator("td").nth(0)).toHaveText("—");
    expect(await valueTextOf(root)).toBe("e: X 5, Y 6");

    await plotOf(root).focus();
    await page.keyboard.press("End");
    expect(await valueTextOf(root)).toBe("e: X 5, Y 6");
    await page.keyboard.press("ArrowLeft");
    expect(await valueTextOf(root)).toBe("a: X 1, Y 2");
    await page.keyboard.press("ArrowRight");
    expect(await valueTextOf(root)).toBe("e: X 5, Y 6");
    await page.keyboard.press("Home");
    expect(await valueTextOf(root)).toBe("a: X 1, Y 2");

    const ids: string[] = [];
    for (const entry of await trace()) {
      const detail = entry.detail as { id?: string } | null;
      if (detail && typeof detail.id === "string") ids.push(detail.id);
    }
    expect(ids).toEqual(["e", "a", "e", "a"]);
  },
  {
    label: "Missing pairs",
    xLabel: "X",
    yLabel: "Y",
    data: [
      { id: "a", x: 1, y: 2 },
      { id: "b", x: null, y: 3 },
      { id: "c", x: 4, y: null },
      { id: "d", x: null, y: null },
      { id: "e", x: 5, y: 6 },
    ],
  },
);

/* --------------------- Flat axes and negative ranges ------------------ */

scenario(
  "ScatterChart",
  "flat y axis expands its domain, negative x ticks render, and markers share one row",
  async ({ root, page }) => {
    const svgText = (await root.locator("svg").textContent()) ?? "";
    expect(svgText).toContain("-20");
    expect(svgText).toContain("-5");
    await expect(root.locator('[data-q-part="marker"]')).toHaveCount(3);
    const rows = new Set<string>();
    for (const id of ["n1", "n2", "n3"])
      rows.add((await markerOf(root, id).getAttribute("cy")) ?? "");
    expect(rows.size).toBe(1);
    expect(await valueTextOf(root)).toBe("n3: Temp -10, Level -5");
    await plotOf(root).focus();
    await page.keyboard.press("Home");
    expect(await valueTextOf(root)).toBe("n1: Temp -20, Level -5");
  },
  {
    label: "Cold flat readings",
    xLabel: "Temp",
    yLabel: "Level",
    data: [
      { id: "n1", x: -20, y: -5 },
      { id: "n2", x: -15, y: -5 },
      { id: "n3", x: -10, y: -5 },
    ],
  },
);

scenario(
  "ScatterChart",
  "a single point is centered, announced, and tooltip-inspectable",
  async ({ root, page }) => {
    await expect(root.locator('[data-q-part="marker"]')).toHaveCount(1);
    expect(await valueTextOf(root)).toBe("Only: X 42, Y -7");
    await plotOf(root).focus();
    await page.keyboard.press("Home");
    const tip = root.locator('[data-q-part="tooltip"]');
    await expect(tip).toBeVisible();
    await expect(tip).toContainText("X 42, Y -7");
    await expect(tip).toContainText("Only");
    await page.keyboard.press("ArrowRight");
    expect(await valueTextOf(root)).toBe("Only: X 42, Y -7");
    const onlyRow = rowOf(root, "only").locator("td");
    await expect(onlyRow.nth(0)).toHaveText("—");
    await expect(onlyRow.nth(1)).toHaveText("42");
    await expect(onlyRow.nth(2)).toHaveText("-7");
  },
  {
    label: "Single point",
    xLabel: "X",
    yLabel: "Y",
    data: [{ id: "only", x: 42, y: -7, label: "Only" }],
  },
);

/* ---------------------- Outliers and repeated resizes ----------------- */

scenario(
  "ScatterChart",
  "outliers stretch both independent domains and repeated resizes keep every point inspectable",
  async ({ root, page }) => {
    const num = async (id: string, attr: string) =>
      Number.parseFloat((await markerOf(root, id).getAttribute(attr)) ?? "0");
    const peakCx = await num("peak", "cx");
    const peakCy = await num("peak", "cy");
    const midCx = await num("mid", "cx");
    const midCy = await num("mid", "cy");
    const troughCx = await num("trough", "cx");
    const troughCy = await num("trough", "cy");
    expect(peakCx).toBeGreaterThan(midCx);
    expect(peakCy).toBeLessThan(midCy);
    expect(troughCx).toBeLessThan(midCx);
    expect(troughCy).toBeGreaterThan(midCy);
    await expect(root.locator('[data-q-part="marker"]')).toHaveCount(5);

    const svgWidth = async () =>
      Number.parseInt(
        (await root.locator('[data-q-part="svg"]').getAttribute("width")) ??
          "0",
        10,
      );
    const wide = await svgWidth();
    expect(wide).toBeGreaterThan(400);
    await page.setViewportSize({ width: 400, height: 800 });
    await expect.poll(svgWidth).toBeLessThan(wide);
    const narrow = await svgWidth();
    await page.setViewportSize({ width: 900, height: 800 });
    await expect.poll(svgWidth).toBeGreaterThan(narrow);
    await page.setViewportSize({ width: 360, height: 800 });
    await expect.poll(svgWidth).toBeLessThan(narrow);
    await expect(root.locator('[data-q-part="marker"]')).toHaveCount(5);
    expect(await valueTextOf(root)).toBe("Peak: X 100, Y 100");
    await plotOf(root).focus();
    await page.keyboard.press("Home");
    expect(await valueTextOf(root)).toBe("Trough: X -50, Y -40");
  },
  {
    label: "Outliers",
    xLabel: "X",
    yLabel: "Y",
    data: [
      { id: "trough", x: -50, y: -40, label: "Trough" },
      { id: "low", x: 1, y: 2, label: "Low" },
      { id: "mid", x: 2, y: 3, label: "Mid" },
      { id: "high", x: 3, y: 4, label: "High" },
      { id: "peak", x: 100, y: 100, label: "Peak" },
    ],
  },
);

/* ---------------------- Axis labels, legend and recovery -------------- */

scenario(
  "ScatterChart",
  "updating axis labels and removing groups drops the legend and renames axes and table heads",
  async ({ root, update }) => {
    await expect(root.locator('[data-q-part="legend"]')).toBeVisible();
    await update({
      xLabel: "Weeks",
      yLabel: "Points",
      data: [
        { id: "w1", x: 1, y: 10 },
        { id: "w2", x: 2, y: 20 },
      ],
    });
    await expect(root.locator('[data-q-part="legend"]')).toHaveCount(0);
    expect(await valueTextOf(root)).toBe("w2: Weeks 2, Points 20");
    const heads = root.locator('[data-q-part="table"] thead th');
    await expect(heads.nth(2)).toHaveText("Weeks");
    await expect(heads.nth(3)).toHaveText("Points");
    const svgText = (await root.locator("svg").textContent()) ?? "";
    expect(svgText).toContain("Weeks");
    expect(svgText).toContain("Points");
  },
  {
    label: "Study hours and score",
    xLabel: "Hours",
    yLabel: "Score",
    data: studyData,
  },
);

scenario(
  "ScatterChart",
  "empty and all-missing data show the fallback, then recover when a finite pair arrives",
  async ({ root, update }) => {
    const empty = root.locator('[data-q-part="empty"]');
    await expect(empty).toBeVisible();
    await expect(empty).toHaveAttribute("aria-label", "Recovery: no data");
    await expect(empty).toContainText("No data available");
    await expect(plotOf(root)).toHaveCount(0);
    await update({ data: [{ id: "b", x: null, y: 3 }] });
    await expect(empty).toBeVisible();
    await expect(plotOf(root)).toHaveCount(0);
    await update({
      data: [
        { id: "b", x: null, y: 3 },
        { id: "n", x: 4, y: 9 },
      ],
    });
    await expect(plotOf(root)).toBeVisible();
    expect(await valueTextOf(root)).toBe("n: X 4, Y 9");
    await expect(root.locator('[data-q-part="marker"]')).toHaveCount(1);
    await update({ data: [] });
    await expect(empty).toBeVisible();
  },
  { label: "Recovery", xLabel: "X", yLabel: "Y", data: [] },
);

scenario(
  "ScatterChart",
  "destroy removes the chart markup",
  async ({ root, destroy }) => {
    await expect(root.locator('[data-q-part="root"]')).toBeVisible();
    await destroy();
    await expect(root.locator('[data-q-part="root"]')).toHaveCount(0);
    await expect(plotOf(root)).toHaveCount(0);
  },
  {
    label: "Study hours and score",
    xLabel: "Hours",
    yLabel: "Score",
    data: studyData,
  },
);

/* ------------------------------ Core kernel --------------------------- */

test("core scatter kernel: flat domains, coincident fan, missing pairs and navigation", () => {
  const data: ScatterPoint[] = [
    { id: "a", x: 5, y: -2 },
    { id: "b", x: NaN, y: 3 },
    { id: "c", x: 5, y: -2 },
    { id: "d", x: 5, y: -2 },
  ];
  const lay = buildScatterLayout(data, 400);
  if (!lay) throw new Error("scatter layout is missing");
  expect(lay.xDomain.lo).toBeLessThan(5);
  expect(lay.xDomain.hi).toBeGreaterThan(5);
  expect(lay.yDomain.lo).toBeLessThan(-2);
  expect(lay.yDomain.hi).toBeGreaterThan(-2);
  expect(lay.points.map((p) => p.finite)).toEqual([true, false, true, true]);
  expect(lay.points[0].coincidentCount).toBe(3);
  expect(lay.points[0].centerX).toBe(lay.points[2].centerX);
  expect(lay.points[0].centerY).toBe(lay.points[2].centerY);
  const spots = new Set(
    lay.points.filter((p) => p.finite).map((p) => p.x + "," + p.y),
  );
  expect(spots.size).toBe(3);
  expect(
    nearestScatterIndex(lay.points, lay.points[3].x, lay.points[3].y),
  ).toBe(3);
  expect(
    nearestScatterIndex(lay.points, lay.points[0].x, lay.points[0].y, 0),
  ).toBe(0);

  expect(scatterIndexForKey(data, -1, "Home")).toBe(0);
  expect(scatterIndexForKey(data, 0, "ArrowRight")).toBe(2);
  expect(scatterIndexForKey(data, 2, "ArrowRight")).toBe(3);
  expect(scatterIndexForKey(data, 3, "ArrowLeft")).toBe(2);
  expect(scatterIndexForKey(data, 0, "End")).toBe(3);
  expect(scatterIndexForKey(data, 0, "Unidentified")).toBeNull();

  expect(
    scatterPointText(data[0], {
      xLabel: "H",
      yLabel: "S",
      formatValue: (v) => "[" + v + "]",
    }),
  ).toBe("a: H [5], S [-2]");
  const rows = scatterTableRows(data);
  expect(rows[1].xText).toBe("—");
  expect(rows[1].yText).toBe("3");
  expect(rows[1].finite).toBe(false);
  expect(rows[0].group).toBe("—");

  expect(buildScatterLayout([{ id: "z", x: NaN, y: 1 }], 400)).toBeNull();
  expect(buildScatterLayout([], 400)).toBeNull();
});
