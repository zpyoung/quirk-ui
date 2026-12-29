import { expect, test, type Locator } from "@playwright/test";
import { scenario } from "./parity";
import {
  formatBarShare,
  nextBarIndex,
  normalizeBars,
} from "../core/widgets/bars";

async function texts(locator: Locator): Promise<string[]> {
  const all = await locator.allTextContents();
  return all.map((value) => value.replace(/\s+/g, " ").trim());
}

function rowsOf(root: Locator): Locator {
  return root.locator('[data-q-part="row"]');
}

function segmentsOf(root: Locator): Locator {
  return root.locator('[data-q-part="segment"]');
}

const traffic = [
  { key: "direct", label: "Direct", value: 640 },
  { key: "organic", label: "Organic search", value: 1240 },
  { key: "referral", label: "Referral", value: 380 },
  { key: "social", label: "Social", value: 210 },
];

/* ------------------------------- BarList ------------------------------ */

scenario(
  "BarList",
  "ranks by descending value by default, shares and widths from raw values, text fallback matches accessible names, sort can follow input or ascending",
  async ({ root, update }) => {
    await expect(root.locator('[data-q-part="root"]')).toHaveAttribute(
      "data-state",
      "ready",
    );
    await expect(root.locator('[data-q-part="title"]')).toHaveText(
      "Traffic sources",
    );
    await expect(texts(root.locator('[data-q-part="label"]'))).resolves.toEqual(
      ["Organic search", "Direct", "Referral", "Social"],
    );
    await expect(texts(root.locator('[data-q-part="rank"]'))).resolves.toEqual([
      "1",
      "2",
      "3",
      "4",
    ]);
    await expect(texts(root.locator('[data-q-part="value"]'))).resolves.toEqual(
      ["1,240 visits", "640 visits", "380 visits", "210 visits"],
    );
    await expect(texts(root.locator('[data-q-part="share"]'))).resolves.toEqual(
      ["50.2%", "25.9%", "15.4%", "8.5%"],
    );
    const first = rowsOf(root).first();
    await expect(first).toHaveAttribute(
      "aria-label",
      "1 Organic search, 1,240 visits, 50.2% of total, rank 1",
    );
    expect(
      ((await first.textContent()) ?? "").replace(/\s+/g, " ").trim(),
    ).toBe("1 Organic search 1,240 visits 50.2%");
    await expect(first).toHaveAttribute("data-key", "organic");
    await expect(first.locator('[data-q-part="fill"]')).toHaveAttribute(
      "style",
      /width: 100%/,
    );
    await expect(
      rowsOf(root).nth(1).locator('[data-q-part="fill"]'),
    ).toHaveAttribute("style", /width: 51\.6129%/);
    await expect(
      rowsOf(root).nth(1).locator('[data-q-part="value"]'),
    ).toHaveAttribute("data-value", "640");
    await update({ sort: "input" });
    await expect(texts(root.locator('[data-q-part="label"]'))).resolves.toEqual(
      ["Direct", "Organic search", "Referral", "Social"],
    );
    await update({ sort: "ascending" });
    await expect(texts(root.locator('[data-q-part="label"]'))).resolves.toEqual(
      ["Social", "Referral", "Direct", "Organic search"],
    );
  },
  { label: "Traffic sources", unit: "visits", data: traffic },
);

scenario(
  "BarList",
  "equal values keep input order and share a rank, zero is valid, negative and missing values are unavailable and sort last",
  async ({ root, update }) => {
    await expect(texts(root.locator('[data-q-part="label"]'))).resolves.toEqual(
      ["Beta", "Alpha", "Zero", "Negative", "Missing"],
    );
    await expect(texts(root.locator('[data-q-part="rank"]'))).resolves.toEqual([
      "1",
      "1",
      "3",
      "—",
      "—",
    ]);
    await expect(texts(root.locator('[data-q-part="share"]'))).resolves.toEqual(
      ["50%", "50%", "0%", "—", "—"],
    );
    await expect(texts(root.locator('[data-q-part="value"]'))).resolves.toEqual(
      ["100 visits", "100 visits", "0 visits", "—", "—"],
    );
    const negative = rowsOf(root).nth(3);
    await expect(negative).toHaveAttribute("data-state", "invalid");
    await expect(negative).toHaveAttribute(
      "aria-label",
      "Negative, unavailable",
    );
    await expect(negative.locator('[data-q-part="fill"]')).toHaveAttribute(
      "style",
      /width: 0%/,
    );
    await update({ data: [{ key: "z", label: "Zero only", value: 0 }] });
    await expect(root.locator('[data-q-part="root"]')).toHaveAttribute(
      "data-state",
      "zero",
    );
    await expect(texts(root.locator('[data-q-part="share"]'))).resolves.toEqual(
      ["0%"],
    );
  },
  {
    label: "Ties",
    unit: "visits",
    data: [
      { key: "beta", label: "Beta", value: 100 },
      { key: "alpha", label: "Alpha", value: 100 },
      { key: "zero", label: "Zero", value: 0 },
      { key: "neg", label: "Negative", value: -5 },
      { key: "missing", label: "Missing", value: null },
    ],
  },
);

scenario(
  "BarList",
  "rounded share labels never hide raw values and long names ellipsize without overflowing the row",
  async ({ root }) => {
    const share = root.locator('[data-q-part="share"]').first();
    await expect(share).toHaveText("61.7%");
    await expect(share).toHaveAttribute("data-share", /0\.6172835/);
    const value = root.locator('[data-q-part="value"]').first();
    await expect(value).toHaveText("1,234.57 visits");
    await expect(value).toHaveAttribute("data-value", "1234.567");
    const labelText = await root
      .locator('[data-q-part="label"]')
      .nth(1)
      .textContent();
    expect(labelText).toContain(
      "A very long traffic source name that keeps going and going",
    );
    const boxes = await root.evaluate((wrap) => {
      const comp = wrap.querySelector('[data-q-part="root"]');
      const row = wrap.querySelectorAll('[data-q-part="row"]')[1];
      if (!comp || !row) return null;
      const c = comp.getBoundingClientRect();
      const r = row.getBoundingClientRect();
      return {
        inside:
          r.left >= c.left - 1 && r.right >= c.left && c.right - r.right >= -1,
      };
    });
    expect(boxes && boxes.inside).toBe(true);
    const rowBox = await rowsOf(root).nth(1).boundingBox();
    const rootBox = await root.locator('[data-q-part="root"]').boundingBox();
    expect(
      rowBox &&
        rootBox &&
        rowBox.x >= rootBox.x - 1 &&
        rowBox.x + rowBox.width >= rootBox.x &&
        rootBox.x + rootBox.width - (rowBox.x + rowBox.width) >= -1,
    ).toBe(true);
  },
  {
    label: "Raw values",
    unit: "visits",
    data: [
      { key: "organic", label: "Organic search", value: 1234.567 },
      {
        key: "long",
        label:
          "A very long traffic source name that keeps going and going and going",
        value: 765.433,
      },
    ],
  },
);

scenario(
  "BarList",
  "keyboard arrows, Home and End move focus and emit activeChange, and a partial update keeps the active row focused",
  async ({ root, page, update, events }) => {
    const rows = rowsOf(root);
    await rows.first().focus();
    await expect(rows.first()).toBeFocused();
    await expect(root.locator('[data-q-part="root"]')).toHaveAttribute(
      "data-active-key",
      "organic",
    );
    await page.keyboard.press("ArrowDown");
    await expect(rows.nth(1)).toBeFocused();
    await expect(root.locator('[data-q-part="root"]')).toHaveAttribute(
      "data-active-key",
      "direct",
    );
    await page.keyboard.press("End");
    await expect(rows.last()).toBeFocused();
    await page.keyboard.press("Home");
    await expect(rows.first()).toBeFocused();
    const seen = await events();
    const keys = seen
      .map((entry) =>
        entry && typeof entry === "object" && "key" in entry
          ? String(entry.key)
          : "",
      )
      .filter(Boolean);
    expect(keys).toContain("direct");
    expect(keys).toContain("social");
    await rows.nth(1).focus();
    await update({
      data: [
        { key: "direct", label: "Direct", value: 5000 },
        { key: "organic", label: "Organic search", value: 1240 },
      ],
    });
    await expect(rows.first()).toHaveAttribute("data-key", "direct");
    await expect(rows.first()).toBeFocused();
    await expect(root.locator('[data-q-part="root"]')).toHaveAttribute(
      "data-active-key",
      "direct",
    );
    await update({
      data: [{ key: "organic", label: "Organic search", value: 10 }],
    });
    await expect(root.locator('[data-q-part="root"]')).not.toHaveAttribute(
      "data-active-key",
      "direct",
    );
  },
  { label: "Traffic sources", unit: "visits", data: traffic },
);

scenario(
  "BarList",
  "empty data shows the empty text and recovers when data arrives, destroy removes the rows",
  async ({ root, update, destroy }) => {
    await expect(root.locator('[data-q-part="empty"]')).toBeHidden();
    await update({ data: [] });
    await expect(root.locator('[data-q-part="root"]')).toHaveAttribute(
      "data-state",
      "empty",
    );
    await expect(root.locator('[data-q-part="empty"]')).toBeVisible();
    await expect(root.locator('[data-q-part="empty"]')).toHaveText("No data");
    await expect(rowsOf(root)).toHaveCount(0);
    await update({ data: traffic });
    await expect(rowsOf(root)).toHaveCount(4);
    await destroy();
    await expect(rowsOf(root)).toHaveCount(0);
  },
  { label: "Traffic sources", unit: "visits", data: traffic },
);

/* ------------------------------ BarSegment ----------------------------- */

scenario(
  "BarSegment",
  "segment widths are shares of the total, the keyed legend repeats label, raw value and share, and colour follows the datum not the sort",
  async ({ root, update }) => {
    await expect(root.locator('[data-q-part="root"]')).toHaveAttribute(
      "data-state",
      "ready",
    );
    await expect(root.locator('[data-q-part="title"]')).toHaveText(
      "Traffic sources",
    );
    await expect(texts(root.locator('[data-q-part="label"]'))).resolves.toEqual(
      ["Direct", "Organic search", "Referral", "Social"],
    );
    await expect(segmentsOf(root).first()).toHaveAttribute(
      "aria-label",
      "2 Direct, 640 visits, 25.9% of total, rank 2",
    );
    await expect(segmentsOf(root).first()).toHaveAttribute(
      "style",
      /width: 25\.9109%/,
    );
    await expect(segmentsOf(root).nth(1)).toHaveAttribute(
      "style",
      /width: 50\.2024%/,
    );
    const widths = await segmentsOf(root).evaluateAll((els) =>
      els.map((el) => parseFloat((el as HTMLElement).style.width)),
    );
    const sum = widths.reduce((acc, value) => acc + value, 0);
    expect(sum).toBeLessThanOrEqual(100.01);
    expect(sum).toBeGreaterThan(99.99);
    const legendText =
      (await root
        .locator('[data-q-part="legend-item"]')
        .first()
        .textContent()) ?? "";
    expect(legendText).toContain("Direct");
    expect(legendText).toContain("640 visits");
    expect(legendText).toContain("25.9%");
    expect(legendText.replace(/\s+/g, " ").trim()).toBe(
      "Direct 640 visits 25.9%",
    );
    await expect(root.locator('[data-q-part="swatch"]').first()).toHaveClass(
      /q-bar-segment__swatch--0/,
    );
    await update({ sort: "descending" });
    await expect(texts(root.locator('[data-q-part="label"]'))).resolves.toEqual(
      ["Organic search", "Direct", "Referral", "Social"],
    );
    await expect(root.locator('[data-q-part="swatch"]').first()).toHaveClass(
      /q-bar-segment__swatch--1/,
    );
    await expect(segmentsOf(root).first()).toHaveClass(
      /q-bar-segment__segment--1/,
    );
    await update({ showLegend: false });
    await expect(root.locator('[data-q-part="legend"]')).toHaveCount(0);
    await expect(segmentsOf(root)).toHaveCount(4);
  },
  { label: "Traffic sources", unit: "visits", data: traffic },
);

scenario(
  "BarSegment",
  "a dominant segment fills the track without carrying text, its rounded 100% label keeps the raw share, and zero or invalid entries stay in the legend",
  async ({ root, update }) => {
    const dominant = segmentsOf(root).first();
    await expect(dominant).toHaveAttribute("style", /width: 99\.96%/);
    await expect(dominant).toHaveText("");
    const firstShare = root.locator('[data-q-part="share"]').first();
    await expect(firstShare).toHaveText("100%");
    await expect(firstShare).toHaveAttribute("data-share", "0.9996");
    await expect(root.locator('[data-q-part="value"]').first()).toHaveText(
      "9,996 visits",
    );
    await expect(root.locator('[data-q-part="value"]').first()).toHaveAttribute(
      "data-value",
      "9996",
    );
    await update({
      data: [
        { key: "zero", label: "Zero", value: 0 },
        { key: "bad", label: "Unavailable", value: -2 },
      ],
    });
    await expect(root.locator('[data-q-part="root"]')).toHaveAttribute(
      "data-state",
      "zero",
    );
    await expect(texts(root.locator('[data-q-part="label"]'))).resolves.toEqual(
      ["Zero", "Unavailable"],
    );
    await expect(texts(root.locator('[data-q-part="share"]'))).resolves.toEqual(
      ["0%", "—"],
    );
    await expect(texts(root.locator('[data-q-part="value"]'))).resolves.toEqual(
      ["0 visits", "—"],
    );
    await expect(segmentsOf(root).first()).toHaveAttribute(
      "style",
      /width: 0%/,
    );
  },
  {
    label: "Dominant",
    unit: "visits",
    data: [
      { key: "dominant", label: "Dominant", value: 9996 },
      { key: "tiny", label: "Tiny", value: 4 },
    ],
  },
);

scenario(
  "BarSegment",
  "keyboard moves across segments, hover activates, RTL reverses segment order and arrow direction, empty recovers",
  async ({ root, page, update, events }) => {
    const segs = segmentsOf(root);
    await segs.first().focus();
    await expect(root.locator('[data-q-part="root"]')).toHaveAttribute(
      "data-active-key",
      "direct",
    );
    await page.keyboard.press("ArrowRight");
    await expect(segs.nth(1)).toBeFocused();
    await page.keyboard.press("End");
    await expect(segs.last()).toBeFocused();
    await segs.nth(2).hover();
    await expect(root.locator('[data-q-part="root"]')).toHaveAttribute(
      "data-active-key",
      "referral",
    );
    const seen = await events();
    const keys = seen
      .map((entry) =>
        entry && typeof entry === "object" && "key" in entry
          ? String(entry.key)
          : "",
      )
      .filter(Boolean);
    expect(keys).toContain("referral");
    await root.evaluate((wrap) => wrap.setAttribute("dir", "rtl"));
    const boxes = await segs.evaluateAll((els) =>
      els.map((el) => (el as HTMLElement).getBoundingClientRect().x),
    );
    expect(boxes[0]).toBeGreaterThan(boxes[1]);
    await segs.nth(1).focus();
    await page.keyboard.press("ArrowRight");
    await expect(segs.first()).toBeFocused();
    await root.evaluate((wrap) => wrap.removeAttribute("dir"));
    await update({ data: [] });
    await expect(root.locator('[data-q-part="root"]')).toHaveAttribute(
      "data-state",
      "empty",
    );
    await expect(root.locator('[data-q-part="empty"]')).toHaveText("No data");
    await update({ data: traffic });
    await expect(segmentsOf(root)).toHaveCount(4);
  },
  { label: "Traffic sources", unit: "visits", data: traffic },
);

/* --------------------------- Core kernel ----------------------------- */

test("core bars kernel: shares from unrounded values, ties, invalid handling, explicit ordering", () => {
  const tied = normalizeBars(
    [
      { key: "b", label: "Beta", value: 100 },
      { key: "a", label: "Alpha", value: 100 },
      { key: "z", label: "Zero", value: 0 },
      { key: "bad", label: "Bad", value: -1 },
      { label: "Gap", value: NaN },
    ],
    { unit: "visits" },
  );
  expect(tied.state).toBe("ready");
  expect(tied.total).toBe(200);
  expect(tied.items.map((item) => item.key)).toEqual([
    "b",
    "a",
    "z",
    "bad",
    "Gap",
  ]);
  expect(tied.items.map((item) => item.rank)).toEqual([1, 1, 3, null, null]);
  expect(tied.items[3].valueText).toBe("—");
  expect(tied.items[3].accessibleText).toBe("Bad, unavailable");
  const raw = normalizeBars(
    [
      { key: "x", label: "X", value: 1234.567 },
      { key: "y", label: "Y", value: 765.433 },
    ],
    { unit: "visits" },
  );
  expect(raw.total).toBe(2000);
  expect(raw.items[0].share).toBeCloseTo(0.6172835, 7);
  expect(raw.items[0].shareText).toBe("61.7%");
  expect(raw.items[0].valueText).toBe("1,234.57 visits");
  expect(raw.items[0].rawValue).toBe(1234.567);
  const input = normalizeBars(
    [
      { label: "Low", value: 1 },
      { label: "High", value: 9 },
    ],
    { sort: "input" },
  );
  expect(input.items.map((item) => item.label)).toEqual(["Low", "High"]);
  expect(input.items.map((item) => item.colorIndex)).toEqual([0, 1]);
  expect(normalizeBars([{ label: "Zero", value: 0 }]).state).toBe("zero");
  expect(normalizeBars([]).state).toBe("empty");
  expect(formatBarShare(0.5)).toBe("50%");
  expect(nextBarIndex(0, 3, "ArrowUp")).toBe(2);
  expect(nextBarIndex(0, 3, "ArrowRight", true)).toBe(2);
  expect(nextBarIndex(1, 3, "ArrowLeft", true)).toBe(2);
  expect(nextBarIndex(1, 3, "PageDown")).toBeNull();
});
