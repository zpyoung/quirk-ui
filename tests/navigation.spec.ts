import { expect, test } from "@playwright/test";
import {
  breadcrumbTrail,
  formatTimelineTimestamp,
  normalizeTimelineItems,
  paginationRange,
  resolvePagination,
} from "../core/widgets/navigation";
import { scenario } from "./parity";

test.describe("navigation core", () => {
  test("pagination range covers zero, one and many pages with ellipses", () => {
    expect(paginationRange({ totalPages: 0 })).toEqual([]);
    expect(paginationRange({ totalPages: 1, page: 1 })).toEqual([1]);
    expect(
      paginationRange({
        totalPages: 10,
        page: 5,
        siblingCount: 1,
        boundaryCount: 1,
      }),
    ).toEqual([1, "ellipsis", 4, 5, 6, "ellipsis", 10]);
    expect(
      paginationRange({
        totalPages: 10,
        page: 1,
        siblingCount: 1,
        boundaryCount: 1,
      }),
    ).toEqual([1, 2, "ellipsis", 10]);
    expect(
      resolvePagination({ page: 99, totalItems: 25, pageSize: 10 }).page,
    ).toBe(3);
    expect(resolvePagination({ totalItems: 0, pageSize: 10 }).totalPages).toBe(
      0,
    );
    expect(resolvePagination({ totalItems: 95, pageSize: 50 }).totalPages).toBe(
      2,
    );
  });

  test("breadcrumb collapse preserves first and current crumbs", () => {
    const trail = breadcrumbTrail(
      [
        { id: "a", label: "A", href: "#a" },
        { id: "b", label: "B", href: "#b" },
        { id: "c", label: "C", href: "#c" },
        { id: "d", label: "D", href: "#d", current: true },
        { id: "e", label: "E", href: "#e" },
      ],
      { maxItems: 4 },
    );
    const labels = trail.map((segment) =>
      segment.kind === "item"
        ? segment.item.label
        : `hidden:${segment.hidden.map((entry) => entry.label).join(",")}`,
    );
    expect(labels).toContain("A");
    expect(labels).toContain("D");
    expect(labels.some((label) => label.startsWith("hidden:"))).toBe(true);
  });

  test("timeline keeps explicit order, formats time and reverses on request", () => {
    const items = normalizeTimelineItems([
      { id: "late", heading: "Late", timestamp: "2026-12-28T11:00:00.000Z" },
      { id: "early", heading: "Early", timestamp: "2026-12-28T09:00:00.000Z" },
    ]);
    expect(items.map((item) => item.id)).toEqual(["late", "early"]);
    expect(
      normalizeTimelineItems(
        [{ id: "x", heading: "X", timestamp: "2026-12-28T09:00:00.000Z" }],
        { formatTime: () => "nine" },
      )[0]?.timeLabel,
    ).toBe("nine");
    expect(formatTimelineTimestamp("not-a-date")).toBe("not-a-date");
    expect(
      normalizeTimelineItems(
        [
          { id: "a", heading: "A" },
          { id: "b", heading: "B" },
        ],
        { reverse: true },
      ).map((item) => item.id),
    ).toEqual(["b", "a"]);
  });
});

function eventsNamed(
  entries: { name: string; detail: unknown }[],
  name: string,
) {
  return entries.filter((entry) => entry.name === name);
}
scenario(
  "Breadcrumb",
  "collapses a long trail keeping first and current, with one aria-current and quiet separators",
  async ({ root, page, trace }) => {
    const nav = root.locator('nav[data-q-part="nav"]');
    await expect(nav).toHaveAttribute("aria-label", "Breadcrumb");
    await expect(root.locator('[aria-current="page"]')).toHaveCount(1);
    await expect(root.locator('[aria-current="page"]')).toHaveText(
      "Running shoes",
    );
    await expect(root.getByRole("link", { name: "Home" })).toBeVisible();
    await expect(root.getByRole("link", { name: "Catalog" })).toHaveCount(0);
    await expect(root.getByRole("link", { name: "Clothing" })).toHaveCount(0);
    await expect(root.getByRole("link", { name: "Shoes" })).toBeVisible();
    const separators = root.locator(
      '[data-q-part="separator"][aria-hidden="true"]',
    );
    await expect(separators).toHaveCount(3);
    const hiddenText = await root
      .locator('[data-q-part="ellipsis"]')
      .evaluate((el) => el.textContent ?? "");
    expect(hiddenText).toContain("Catalog");
    expect(hiddenText).toContain("Clothing");
    const home = root.getByRole("link", { name: "Home" });
    await home.focus();
    await expect(home).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(root.getByRole("link", { name: "Shoes" })).toBeFocused();
    const before = (await trace()).length;
    await root.getByRole("link", { name: "Shoes" }).click();
    expect(page.url()).toContain("#shoes");
    expect((await trace()).length).toBeGreaterThan(before);
  },
);

scenario(
  "Breadcrumb",
  "handles one item, deep paths, long labels and a current change",
  async ({ root, update }) => {
    await expect(root.locator('[data-q-part="item"]')).toHaveCount(4);
    await update({
      items: [
        { id: "only", label: "Only crumb", href: "#only", current: true },
      ],
    });
    await expect(root.locator('[aria-current="page"]')).toHaveText(
      "Only crumb",
    );
    await expect(root.getByRole("link")).toHaveCount(0);
    await root.evaluate((el) => {
      el.style.width = "220px";
    });
    await update({
      items: [
        {
          id: "root",
          label: "A very long section name that keeps going",
          href: "#root",
        },
        {
          id: "mid",
          label: "Middle section with another long label",
          href: "#mid",
        },
        { id: "leaf", label: "Leaf page", href: "#leaf" },
      ],
      maxItems: 0,
      currentId: "mid",
    });
    await expect(root.locator('[aria-current="page"]')).toHaveText(
      "Middle section with another long label",
    );
    await expect(root.getByRole("link", { name: /Leaf page/ })).toBeVisible();
    await expect(root.locator(".q-breadcrumb")).toBeVisible();
    await root.evaluate((el) => {
      el.setAttribute("dir", "rtl");
    });
    await expect(root.locator('[aria-current="page"]')).toBeVisible();
  },
);
scenario(
  "Pagination",
  "renders the middle window with ellipses, announced current page and native hrefs",
  async ({ root, page, trace, update }) => {
    const nav = root.locator('nav[data-q-part="nav"]');
    await expect(nav).toHaveAttribute("aria-label", "Pagination");
    await expect(root.locator('[data-q-part="summary"]')).toHaveText(
      "Page 5 of 10",
    );
    const pageTexts = await root
      .locator('[data-q-part="page"]')
      .allTextContents();
    expect(pageTexts.map((text) => text.trim())).toEqual([
      "1",
      "4",
      "5",
      "6",
      "10",
    ]);
    await expect(root.locator('[data-q-part="ellipsis"]')).toHaveCount(2);
    const current = root.locator('[aria-current="page"]');
    await expect(current).toHaveAttribute("aria-label", "Page 5, current page");
    await expect(
      root.getByRole("link", { name: "Go to previous page" }),
    ).toHaveAttribute("href", "#page-4");
    await expect(
      root.getByRole("link", { name: "Go to next page" }),
    ).toHaveAttribute("href", "#page-6");
    await update({ page: 10 });
    await expect(root.locator('[data-q-part="summary"]')).toHaveText(
      "Page 10 of 10",
    );
    const next = root.locator('[data-q-part="next"]').first();
    await expect(next).toHaveAttribute("aria-disabled", "true");
    await expect(next).toHaveText("Next");
    expect(eventsNamed(await trace(), "pageChange")).toHaveLength(0);
    await root.getByRole("link", { name: "Go to previous page" }).focus();
    await page.keyboard.press("Enter");
    const changes = eventsNamed(await trace(), "pageChange");
    expect(changes).toHaveLength(1);
    expect(changes[0]?.detail).toMatchObject({
      page: 9,
      pageSize: 10,
      totalPages: 10,
    });
    await update({ page: 99 });
    await expect(root.locator('[data-q-part="summary"]')).toHaveText(
      "Page 10 of 10",
    );
    expect(eventsNamed(await trace(), "pageChange")).toHaveLength(1);
  },
);

scenario(
  "Pagination",
  "uncontrolled buttons navigate once per change, keep focus, and clamp shrinking data",
  async ({ root, page, trace, update }) => {
    await update({ hrefTemplate: "" });
    const pageButton = (label: string) =>
      root.getByRole("button", { name: label });
    await pageButton("Page 6").click();
    await expect(root.locator('[data-q-part="summary"]')).toHaveText(
      "Page 6 of 10",
    );
    let changes = eventsNamed(await trace(), "pageChange");
    expect(changes).toHaveLength(1);
    expect(changes[0]?.detail).toMatchObject({
      page: 6,
      pageSize: 10,
      totalItems: 95,
    });
    await pageButton("Page 6, current page").click();
    expect(eventsNamed(await trace(), "pageChange")).toHaveLength(1);
    await pageButton("Go to next page").focus();
    await page.keyboard.press("Space");
    await expect(root.locator('[data-q-part="summary"]')).toHaveText(
      "Page 7 of 10",
    );
    expect(eventsNamed(await trace(), "pageChange")).toHaveLength(2);
    await update({ totalItems: 25 });
    await expect(root.locator('[data-q-part="summary"]')).toHaveText(
      "Page 3 of 3",
    );
    await expect(pageButton("Go to next page")).toBeDisabled();
    expect(eventsNamed(await trace(), "pageChange")).toHaveLength(2);
    await update({ totalItems: 95, pageSize: 50 });
    await expect(root.locator('[data-q-part="summary"]')).toHaveText(
      "Page 2 of 2",
    );
    await update({ totalItems: 5, pageSize: 10 });
    await expect(root.locator('[data-q-part="summary"]')).toHaveText(
      "Page 1 of 1",
    );
    await expect(root.locator('[data-q-part="page"]')).toHaveCount(1);
    await expect(pageButton("Go to previous page")).toBeDisabled();
    await update({ totalItems: 0 });
    await expect(root.locator('[data-q-part="summary"]')).toHaveText(
      "Page 1 of 0",
    );
    await expect(root.locator('[data-q-part="page"]')).toHaveCount(0);
    await expect(pageButton("Go to previous page")).toBeDisabled();
    await expect(pageButton("Go to next page")).toBeDisabled();
    expect(eventsNamed(await trace(), "pageChange")).toHaveLength(2);
    changes = eventsNamed(await trace(), "pageChange");
    expect(changes[1]?.detail).toMatchObject({ page: 7 });
  },
  { hrefTemplate: "" },
);

scenario(
  "Pagination",
  "moves focus to the current page when the activated next control disables",
  async ({ root, page, trace }) => {
    await expect(root.locator('[data-q-part="summary"]')).toHaveText(
      "Page 2 of 3",
    );
    const next = root.getByRole("button", { name: "Go to next page" });
    await expect(next).toBeEnabled();
    await next.focus();
    await expect(next).toBeFocused();
    await page.keyboard.press("Space");
    await expect(root.locator('[data-q-part="summary"]')).toHaveText(
      "Page 3 of 3",
    );
    await expect(root.locator('[aria-current="page"]')).toBeFocused();
    const changes = eventsNamed(await trace(), "pageChange");
    expect(changes).toHaveLength(1);
    expect(changes[0]?.detail).toMatchObject({ page: 3, totalPages: 3 });
  },
  { hrefTemplate: "", totalItems: 30, pageSize: 10, defaultPage: 2 },
);
scenario(
  "Pagination",
  "drives a consumer table slice from pageChange details",
  async ({ root, trace }) => {
    const rows = Array.from({ length: 25 }, (_, index) => index + 1);
    await root.evaluate((wrap: HTMLElement) => {
      const table = wrap.ownerDocument.createElement("table");
      const body = wrap.ownerDocument.createElement("tbody");
      body.setAttribute("data-slice-body", "true");
      table.appendChild(body);
      wrap.appendChild(table);
    });
    const renderSlice = async (ids: number[]) => {
      await root.evaluate((wrap: HTMLElement, values: number[]) => {
        const body = wrap.querySelector('[data-slice-body="true"]');
        if (!body) return;
        body.replaceChildren();
        for (const id of values) {
          const row = wrap.ownerDocument.createElement("tr");
          const cell = wrap.ownerDocument.createElement("td");
          cell.textContent = String(id);
          row.appendChild(cell);
          body.appendChild(row);
        }
      }, ids);
    };
    await renderSlice(rows.slice(0, 10));
    await expect(root.locator('[data-slice-body="true"] tr')).toHaveCount(10);
    const next = root.getByRole("button", { name: "Go to next page" });
    await next.click();
    await next.click();
    const changes = eventsNamed(await trace(), "pageChange");
    expect(changes).toHaveLength(2);
    const last = changes[1]?.detail as { page: number; pageSize: number };
    await renderSlice(
      rows.slice((last.page - 1) * last.pageSize, last.page * last.pageSize),
    );
    await expect(root.locator('[data-slice-body="true"] tr')).toHaveCount(5);
    await expect(root.locator('[data-slice-body="true"]')).toContainText("21");
    await expect(root.locator('[data-slice-body="true"]')).toContainText("25");
    await expect(root.locator('[data-q-part="summary"]')).toHaveText(
      "Page 3 of 3",
    );
  },
  { hrefTemplate: "", totalItems: 25, pageSize: 10, defaultPage: 1 },
);

scenario(
  "Timeline",
  "renders ordered events with times, statuses and a keyboard reachable action",
  async ({ root, page, trace }) => {
    const headings = await root
      .locator('[data-q-part="heading"]')
      .allTextContents();
    expect(headings.map((text) => text.trim())).toEqual([
      "Order created",
      "Address confirmed",
      "Handed to carrier",
    ]);
    for (const heading of [
      "Order created",
      "Address confirmed",
      "Handed to carrier",
    ]) {
      await expect(root.getByRole("heading", { name: heading })).toBeVisible();
    }
    const times = root.locator('[data-q-part="time"]');
    await expect(times).toHaveCount(3);
    await expect(times.first()).toHaveAttribute(
      "datetime",
      "2026-12-28T09:42:00.000Z",
    );
    await expect(root.locator('[data-q-part="status"]')).toHaveCount(3);
    await expect(
      root.locator('.q-timeline__marker[aria-hidden="true"]'),
    ).toHaveCount(3);
    await expect(root.locator('[data-q-part="body"]').first()).toContainText(
      "Maya Chen",
    );
    const action = root.getByRole("link", { name: "Track shipment" });
    await expect(action).toHaveAttribute("href", "#track-shipment");
    await action.focus();
    await expect(action).toBeFocused();
    await action.click();
    expect(page.url()).toContain("#track-shipment");
    const actions = eventsNamed(await trace(), "action");
    expect(actions).toHaveLength(1);
    expect(actions[0]?.detail).toMatchObject({
      id: "carrier",
      actionId: "track",
      label: "Track shipment",
    });
  },
);
scenario(
  "Timeline",
  "streams new events without dropping action focus and reverses on request",
  async ({ root, update }) => {
    await update({ items: [] });
    await expect(
      root.locator('.q-timeline[data-q-part="root"]'),
    ).toHaveAttribute("data-state", "empty");
    await expect(root.locator('[data-q-part="empty"]')).toHaveText(
      "No events yet.",
    );
    await expect(root.locator('[data-q-part="item"]')).toHaveCount(0);
    await update({
      items: [
        {
          id: "first",
          heading: "First event",
          body: "A multiline body that explains what happened in some detail here.",
          timestamp: "2026-12-28T09:00:00.000Z",
          timeLabel: "Just now",
          action: { id: "open", label: "Open first event" },
        },
      ],
    });
    await expect(
      root.locator('.q-timeline[data-q-part="root"]'),
    ).toHaveAttribute("data-state", "ready");
    await expect(root.locator('[data-q-part="time"]')).toHaveText("Just now");
    await expect(root.locator('[data-q-part="time"]')).toHaveAttribute(
      "datetime",
      "2026-12-28T09:00:00.000Z",
    );
    const action = root.getByRole("button", { name: "Open first event" });
    await action.focus();
    await expect(action).toBeFocused();
    await update({
      items: [
        {
          id: "newest",
          heading: "Newest event",
          timestamp: "2026-12-28T12:00:00.000Z",
        },
        {
          id: "first",
          heading: "First event",
          body: "A multiline body that explains what happened in some detail here.",
          timestamp: "2026-12-28T09:00:00.000Z",
          timeLabel: "Just now",
          action: { id: "open", label: "Open first event" },
        },
      ],
    });
    await expect(root.locator('[data-q-part="item"]')).toHaveCount(2);
    await expect(action).toBeFocused();
    const orderAfterStream = await root
      .locator('[data-q-part="heading"]')
      .allTextContents();
    expect(orderAfterStream.map((text) => text.trim())).toEqual([
      "Newest event",
      "First event",
    ]);
    await update({ reverse: true });
    const reversed = await root
      .locator('[data-q-part="heading"]')
      .allTextContents();
    expect(reversed.map((text) => text.trim())).toEqual([
      "First event",
      "Newest event",
    ]);
  },
  { items: [] },
);

scenario(
  "Timeline",
  "tears down cleanly on destroy",
  async ({ root, destroy }) => {
    await expect(root.locator('[data-q-part="item"]')).toHaveCount(3);
    await destroy();
    await expect(root.locator('[data-q-component="Timeline"]')).toHaveCount(0);
    await destroy();
  },
);

scenario(
  "Breadcrumb",
  "tears down cleanly on destroy",
  async ({ root, destroy }) => {
    await expect(root.locator('[data-q-part="item"]')).toHaveCount(4);
    await destroy();
    await expect(root.locator('[data-q-component="Breadcrumb"]')).toHaveCount(
      0,
    );
    await destroy();
  },
);
