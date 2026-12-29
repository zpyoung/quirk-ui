import { expect, type Locator } from "@playwright/test";
import { scenario } from "./parity";
function part(root: Locator, name: string) {
  return root.locator(`[data-q-component="${name}"]`).first();
}
async function styles(loc: Locator, props: string[]) {
  return loc.evaluate((el, keys) => {
    const cs = getComputedStyle(el);
    const out: { [key: string]: string } = {};
    for (const key of keys) out[key] = cs.getPropertyValue(key);
    return out;
  }, props);
}
async function wordRect(loc: Locator, word: string) {
  return loc.evaluate((el, target) => {
    const walker = el.ownerDocument.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let node = walker.nextNode();
    while (node !== null) {
      const text = node.textContent ?? "";
      const idx = text.indexOf(target);
      if (idx !== -1) {
        const range = el.ownerDocument.createRange();
        range.setStart(node, idx);
        range.setEnd(node, idx + target.length);
        const rect = range.getBoundingClientRect();
        const box = el.getBoundingClientRect();
        return {
          x: rect.x - box.x,
          y: rect.y - box.y,
          width: rect.width,
          height: rect.height,
        };
      }
      node = walker.nextNode();
    }
    return null;
  }, word);
}
scenario(
  "Box",
  "renders div section and article, applies tokens and clears stale styles on update",
  async ({ root, update }) => {
    const box = part(root, "Box");
    await expect(box).toBeVisible();
    expect(await box.evaluate((el) => el.tagName)).toBe("DIV");
    await expect(box).toHaveAttribute("id", "layout-box-sample");
    await expect(box).toHaveAttribute("aria-label", "Sample box");
    let cs = await styles(box, [
      "padding-top",
      "background-color",
      "border-top-width",
      "border-top-style",
      "box-shadow",
      "border-top-left-radius",
    ]);
    expect(cs["padding-top"]).toBe("14px");
    expect(cs["border-top-width"]).not.toBe("0px");
    expect(cs["box-shadow"]).toBe("none");
    expect(cs["border-top-left-radius"]).toBe("12px");
    await root.evaluate((el) => {
      el.style.setProperty("--gap", "24px");
    });
    await expect
      .poll(async () => (await styles(box, ["padding-top"]))["padding-top"])
      .toBe("24px");
    await root.evaluate((el) => {
      el.style.removeProperty("--gap");
    });
    await update({
      padding: "none",
      background: "transparent",
      border: false,
      radius: "none",
      as: "section",
    });
    expect(await box.evaluate((el) => el.tagName)).toBe("SECTION");
    cs = await styles(box, [
      "padding-top",
      "background-color",
      "border-top-width",
      "border-top-style",
      "border-top-left-radius",
    ]);
    expect(cs["padding-top"]).toBe("0px");
    expect(cs["background-color"]).toBe("rgba(0, 0, 0, 0)");
    expect(cs["border-top-width"]).toBe("0px");
    expect(cs["border-top-style"]).toBe("none");
    expect(cs["border-top-left-radius"]).toBe("0px");
    await update({
      as: "article",
      children: "Updated box content",
      padding: "xs",
    });
    expect(await box.evaluate((el) => el.tagName)).toBe("ARTICLE");
    await expect(box.getByText("Updated box content")).toBeVisible();
    cs = await styles(box, ["padding-top"]);
    expect(cs["padding-top"]).not.toBe("0px");
    await expect(box).toHaveAttribute("id", "layout-box-sample");
  },
  {
    children: "Box content",
    padding: "md",
    background: "surface",
    border: true,
    radius: "md",
    id: "layout-box-sample",
    "aria-label": "Sample box",
  },
);

scenario(
  "Box",
  "default box adds no shadow or spacing and stays focusable with native tabIndex",
  async ({ root, update }) => {
    const box = part(root, "Box");
    await expect(box.getByText("Plain box")).toBeVisible();
    const cs = await styles(box, [
      "padding-top",
      "padding-left",
      "margin-top",
      "box-shadow",
      "background-color",
    ]);
    expect(cs["padding-top"]).toBe("0px");
    expect(cs["padding-left"]).toBe("0px");
    expect(cs["margin-top"]).toBe("0px");
    expect(cs["box-shadow"]).toBe("none");
    expect(cs["background-color"]).toBe("rgba(0, 0, 0, 0)");
    await update({ tabIndex: 0, title: "Plain box title" });
    await expect(box).toHaveAttribute("tabindex", "0");
    await expect(box).toHaveAttribute("title", "Plain box title");
    await box.focus();
    await expect
      .poll(async () =>
        box.evaluate((el) => el.ownerDocument.activeElement === el),
      )
      .toBe(true);
  },
  {
    children: "Plain box",
    padding: "none",
    background: "transparent",
    border: false,
    radius: "none",
  },
);
scenario(
  "Flex",
  "applies direction wrap and token gap, responds at breakpoints and clears stale responsive values",
  async ({ root, page, update }) => {
    const flex = part(root, "Flex");
    await expect(flex.getByText("Alpha")).toBeVisible();
    let cs = await styles(flex, [
      "display",
      "flex-direction",
      "flex-wrap",
      "row-gap",
      "align-items",
    ]);
    expect(cs["display"]).toBe("flex");
    expect(cs["flex-direction"]).toBe("column");
    expect(cs["flex-wrap"]).toBe("wrap");
    expect(cs["row-gap"]).toBe("21px");
    expect(cs["align-items"]).toBe("center");
    const wideHeight = await flex.evaluate(
      (el) => el.getBoundingClientRect().height,
    );
    await root.evaluate((el) => {
      el.style.width = "240px";
    });
    await expect
      .poll(async () =>
        flex.evaluate((el) => el.getBoundingClientRect().height),
      )
      .toBeGreaterThan(wideHeight);
    const overflow = await flex.evaluate(
      (el) => el.scrollWidth - el.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);
    await update({ direction: "row", gap: "none" });
    cs = await styles(flex, ["flex-direction", "row-gap"]);
    expect(cs["flex-direction"]).toBe("row");
    expect(cs["row-gap"]).toBe("0px");
    await page.setViewportSize({ width: 900, height: 800 });
    await update({
      direction: { base: "column", md: "row" },
      gap: { base: "none", md: "lg" },
    });
    await expect
      .poll(
        async () => (await styles(flex, ["flex-direction"]))["flex-direction"],
      )
      .toBe("row");
    await expect
      .poll(async () => (await styles(flex, ["row-gap"]))["row-gap"])
      .toBe("21px");
    await page.setViewportSize({ width: 400, height: 800 });
    await expect
      .poll(
        async () => (await styles(flex, ["flex-direction"]))["flex-direction"],
      )
      .toBe("column");
    await expect
      .poll(async () => (await styles(flex, ["row-gap"]))["row-gap"])
      .toBe("0px");
    await update({ direction: "row", gap: "sm" });
    await expect
      .poll(
        async () => (await styles(flex, ["flex-direction"]))["flex-direction"],
      )
      .toBe("row");
    await expect
      .poll(async () => (await styles(flex, ["row-gap"]))["row-gap"])
      .toBe("7px");
  },
  {
    children: "Alpha Beta Gamma Delta Epsilon",
    direction: "column",
    wrap: "wrap",
    align: "center",
    gap: "lg",
  },
);

scenario(
  "Flex",
  "honours logical justification in RTL and contains long unbroken content without overflow",
  async ({ root, page, update }) => {
    const flex = part(root, "Flex");
    await root.evaluate((el) => {
      el.style.width = "320px";
    });
    await expect(flex.getByText("Alpha")).toBeVisible();
    const ltr = await wordRect(flex, "Alpha");
    const ltrWidth = await flex.evaluate((el) => el.clientWidth);
    expect(ltr).not.toBeNull();
    expect(ltr?.x ?? 0).toBeGreaterThan(ltrWidth - 120);
    await page.evaluate(() => {
      document.documentElement.setAttribute("dir", "rtl");
    });
    await expect
      .poll(async () => {
        const rect = await wordRect(flex, "Alpha");
        return rect === null ? -1 : rect.x;
      })
      .toBeLessThanOrEqual(2);
    await update({
      children: "Supercalifragilisticexpialidociouslongunbrokenword",
      justify: "flex-start",
    });
    await expect(flex.getByText("Supercalifragilistic")).toBeVisible();
    const overflow = await flex.evaluate(
      (el) => el.scrollWidth - el.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);
    const word = await wordRect(flex, "Supercalifragilistic");
    const width = await flex.evaluate((el) => el.clientWidth);
    expect(word).not.toBeNull();
    expect(word?.width ?? 9999).toBeLessThanOrEqual(width + 1);
  },
  {
    children: "Alpha",
    direction: "row",
    wrap: "wrap",
    justify: "flex-end",
    align: "center",
    gap: "none",
  },
);
scenario(
  "Grid",
  "uses responsive columns, explicit tracks precedence, child spans and clears stale modes",
  async ({ root, page, update }) => {
    const grid = part(root, "Grid");
    await expect(grid.getByText("One")).toBeVisible();
    await makeItemChildren(grid, [
      "One",
      "Two",
      "Three",
      "Four",
      "Five",
      "Six",
    ]);
    await page.setViewportSize({ width: 900, height: 800 });
    await expect
      .poll(async () => {
        const one = await wordRect(grid, "One");
        const three = await wordRect(grid, "Three");
        const four = await wordRect(grid, "Four");
        return one === null || three === null || four === null
          ? -1
          : Math.abs(one.y - three.y) + Math.abs(four.y - one.y);
      })
      .toBeGreaterThan(10);
    const oneWide = await wordRect(grid, "One");
    const threeWide = await wordRect(grid, "Three");
    const fourWide = await wordRect(grid, "Four");
    expect(oneWide).not.toBeNull();
    expect(threeWide).not.toBeNull();
    expect(fourWide).not.toBeNull();
    expect(
      Math.abs((oneWide?.y ?? 0) - (threeWide?.y ?? 0)),
    ).toBeLessThanOrEqual(2);
    expect(fourWide?.y ?? 0).toBeGreaterThan((oneWide?.y ?? 0) + 5);
    expect(threeWide?.x ?? 0).toBeGreaterThan((oneWide?.x ?? 0) + 40);
    await page.setViewportSize({ width: 400, height: 800 });
    await expect
      .poll(async () => {
        const one = await wordRect(grid, "One");
        const two = await wordRect(grid, "Two");
        return one === null || two === null ? -1 : two.y - one.y;
      })
      .toBeGreaterThan(5);
    await page.setViewportSize({ width: 900, height: 800 });
    await update({ tracks: "1fr 2fr" });
    await expect(grid).toHaveAttribute("data-q-grid-mode", "tracks");
    await expect
      .poll(
        async () =>
          (await styles(grid, ["grid-template-columns"]))[
            "grid-template-columns"
          ],
      )
      .toContain(" ");
    await update({ tracks: "", span: 2 });
    await expect(grid).toHaveAttribute("data-q-grid-mode", "columns");
    await expect
      .poll(async () => (await styles(grid, ["grid-column"]))["grid-column"])
      .toContain("span 2");
    await grid.evaluate((el) => {
      const doc = el.ownerDocument;
      const wide = doc.createElement("span");
      wide.setAttribute("data-q-span", "full");
      wide.textContent = "Widechild";
      el.appendChild(wide);
    });
    await expect
      .poll(async () => {
        const wide = await grid
          .locator('[data-q-span="full"]')
          .first()
          .evaluate((el) => el.getBoundingClientRect().width);
        const total = await grid.evaluate((el) => el.clientWidth);
        return total - wide;
      })
      .toBeLessThanOrEqual(2);
    const overflow = await grid.evaluate(
      (el) => el.scrollWidth - el.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);
  },
  {
    children: "One Two Three Four Five Six",
    columns: { base: 1, md: 3 },
    gap: "md",
  },
);

// columns: null clears the registry example columns seed in the fixture
// merge; null is treated as absent in gridVars, leaving this scenario
// purely in auto-fit minItemWidth mode.
scenario(
  "Grid",
  "auto-fit minimum width contains an item wider than the available space at phone width",
  async ({ root, page, update }) => {
    const grid = part(root, "Grid");
    await expect(grid).toHaveAttribute("data-q-grid-mode", "min");
    await makeItemChildren(grid, [
      "Short",
      "Verylongunbrokenwordthatkeepsgoing",
    ]);
    await page.setViewportSize({ width: 320, height: 700 });
    await root.evaluate((el) => {
      el.style.width = "288px";
    });
    await expect(grid.getByText("Verylongunbroken")).toBeVisible();
    await expect
      .poll(async () => grid.evaluate((el) => el.scrollWidth - el.clientWidth))
      .toBeLessThanOrEqual(1);
    const longWord = await wordRect(grid, "Verylongunbroken");
    const width = await grid.evaluate((el) => el.clientWidth);
    expect(longWord).not.toBeNull();
    expect(longWord?.x ?? 9999).toBeLessThanOrEqual(2);
    await update({ minItemWidth: "22rem" });
    await expect(grid).toHaveAttribute("data-q-grid-mode", "min");
    await expect
      .poll(async () => grid.evaluate((el) => el.scrollWidth - el.clientWidth))
      .toBeLessThanOrEqual(1);
    await page.setViewportSize({ width: 1100, height: 800 });
    await root.evaluate((el) => {
      el.style.width = "960px";
    });
    await update({ children: "Short Items Here Now" });
    await makeItemChildren(grid, ["Short", "Items", "Here", "Now"]);
    await expect
      .poll(async () => {
        const short = await wordRect(grid, "Short");
        const items = await wordRect(grid, "Items");
        return short === null || items === null ? -1 : items.x - short.x;
      })
      .toBeGreaterThan(40);
  },
  {
    children: "Short Verylongunbrokenwordthatkeepsgoing",
    columns: null,
    minItemWidth: "10rem",
    gap: "sm",
  },
);
async function makeItemChildren(loc: Locator, words: string[]) {
  await loc.evaluate((el, items) => {
    const doc = el.ownerDocument;
    const spans = items.map((text) => {
      const span = doc.createElement("span");
      span.textContent = text;
      return span;
    });
    el.replaceChildren(...spans);
  }, words);
}
scenario(
  "Container",
  "centers constrained content, switches fluid and nested modes and clears stale gutters",
  async ({ root, page, update }) => {
    const box = part(root, "Container");
    await expect(box.getByText("Container content")).toBeVisible();
    await page.setViewportSize({ width: 1280, height: 800 });
    const parentWidth = await root.evaluate((el) => el.clientWidth);
    let rect = await box.evaluate((el) => el.getBoundingClientRect());
    expect(rect.width).toBeLessThanOrEqual(768);
    expect(rect.x).toBeGreaterThan(40);
    let cs = await styles(box, ["padding-left", "padding-right", "max-width"]);
    expect(cs["padding-left"]).toBe("7px");
    expect(cs["padding-right"]).toBe("7px");
    expect(cs["max-width"]).toBe("768px");
    expect(parentWidth).toBeGreaterThan(800);
    await update({ fluid: true });
    await expect
      .poll(async () => box.evaluate((el) => el.getBoundingClientRect().width))
      .toBeGreaterThan(900);
    cs = await styles(box, ["max-width"]);
    expect(cs["max-width"]).toBe("none");
    await update({ fluid: false, maxWidth: "sm" });
    await expect
      .poll(async () => (await styles(box, ["max-width"]))["max-width"])
      .toBe("640px");
    await update({ nested: true });
    await expect
      .poll(async () => (await styles(box, ["padding-left"]))["padding-left"])
      .toBe("0px");
    await update({ nested: false, gutter: { base: "none", md: "lg" } });
    await page.setViewportSize({ width: 900, height: 800 });
    await expect
      .poll(async () => (await styles(box, ["padding-left"]))["padding-left"])
      .toBe("21px");
    await page.setViewportSize({ width: 400, height: 800 });
    await expect
      .poll(async () => (await styles(box, ["padding-left"]))["padding-left"])
      .toBe("0px");
    await update({ gutter: "md", as: "main" });
    await expect
      .poll(async () => (await styles(box, ["padding-left"]))["padding-left"])
      .toBe("14px");
    await expect
      .poll(async () => box.evaluate((el) => el.tagName))
      .toBe("MAIN");
    await page.evaluate(() => {
      document.documentElement.setAttribute("dir", "rtl");
    });
    cs = await styles(box, ["padding-left", "padding-right"]);
    expect(cs["padding-left"]).toBe(cs["padding-right"]);
    rect = await box.evaluate((el) => el.getBoundingClientRect());
    expect(rect.width).toBeLessThanOrEqual(640);
  },
  { children: "Container content", maxWidth: "md", gutter: "sm" },
);

scenario(
  "Container",
  "fits a 320px viewport with stable logical gutters and no page overflow",
  async ({ root, page }) => {
    const box = part(root, "Container");
    await page.setViewportSize({ width: 320, height: 700 });
    await expect(box.getByText("Container content")).toBeVisible();
    await expect
      .poll(async () => root.evaluate((el) => el.scrollWidth - el.clientWidth))
      .toBeLessThanOrEqual(1);
    const cs = await styles(box, ["padding-left", "padding-right"]);
    expect(cs["padding-left"]).toBe("14px");
    expect(cs["padding-left"]).toBe(cs["padding-right"]);
    const rect = await box.evaluate((el) => el.getBoundingClientRect());
    expect(rect.width).toBeLessThanOrEqual(320);
    expect(rect.x).toBeGreaterThanOrEqual(0);
  },
  { children: "Container content", maxWidth: "lg", gutter: "md" },
);
