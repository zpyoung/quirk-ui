import { expect, test, type Locator } from "@playwright/test";
import {
  applyTreeChildren,
  flattenTreeNodes,
  normalizeTreeNodes,
  treeAncestorIds,
  treeCollection,
  treeNodeIds,
  treeNodesFromCollection,
} from "../core/widgets/tree";
import type { TreeViewNodeInput } from "../core/widgets/tree";
import { scenario } from "./parity";

function row(root: Locator, part: string, value: string): Locator {
  return root.locator(`[data-q-part="${part}"][data-value="${value}"]`);
}

async function selectedValues(root: Locator) {
  return root
    .locator('[aria-selected="true"]')
    .evaluateAll((els) => els.map((el) => el.getAttribute("data-value")));
}

test.describe("TreeView core normalization", () => {
  test("defaults labels to ids and deep-copies the collection", () => {
    const input: TreeViewNodeInput[] = [
      {
        id: "a",
        children: [{ id: "a1", label: "Alpha one", disabled: true }],
      },
      { id: "b", label: "Beta", lazy: true },
    ];
    const normalized = normalizeTreeNodes(input);
    expect(normalized[0]?.label).toBe("a");
    expect(normalized[0]?.children?.[0]?.disabled).toBe(true);
    expect(normalized[1]?.lazy).toBe(true);
    (input[0]!.children as TreeViewNodeInput[]).push({ id: "a2" });
    expect(normalized[0]?.children).toHaveLength(1);
  });

  test("rejects duplicate ids anywhere in the tree", () => {
    expect(() =>
      normalizeTreeNodes([
        { id: "a", children: [{ id: "b" }] },
        { id: "c", children: [{ id: "b" }] },
      ]),
    ).toThrow(/duplicate node id "b"/);
    expect(() => normalizeTreeNodes([{ id: "a" }, { id: "a" }])).toThrow(
      /duplicate node id "a"/,
    );
  });

  test("rejects empty ids", () => {
    expect(() => normalizeTreeNodes([{ id: " " }])).toThrow(/non-empty/);
    expect(() => normalizeTreeNodes([{ label: "No id" }])).toThrow(/non-empty/);
  });

  test("flattens deep branches with depth and paths", () => {
    const nodes = normalizeTreeNodes([
      {
        id: "a",
        children: [{ id: "a1", children: [{ id: "a1x" }] }, { id: "a2" }],
      },
    ]);
    const flat = flattenTreeNodes(nodes);
    expect(flat.map((e) => e.node.id)).toEqual(["a", "a1", "a1x", "a2"]);
    expect(flat[2]?.depth).toBe(3);
    expect(flat[2]?.indexPath).toEqual([0, 0, 0]);
    expect(flat[2]?.valuePath).toEqual(["a", "a1", "a1x"]);
    expect(treeNodeIds(nodes)).toEqual(["a", "a1", "a1x", "a2"]);
    expect(treeAncestorIds(nodes, "a1x")).toEqual(["a", "a1"]);
  });

  test("applies loaded children to lazy branches only and revalidates", () => {
    const nodes = normalizeTreeNodes([
      { id: "a", lazy: true },
      { id: "b", children: [{ id: "b1" }] },
    ]);
    const applied = applyTreeChildren(nodes, {
      a: [{ id: "a1" }],
      b: [{ id: "bx" }],
    });
    expect(applied[0]?.children?.map((n) => n.id)).toEqual(["a1"]);
    expect(applied[0]?.lazy).toBeUndefined();
    // Consumer-supplied children win over loaded ones.
    expect(applied[1]?.children?.map((n) => n.id)).toEqual(["b1"]);
    expect(() => applyTreeChildren(nodes, { a: [{ id: "b1" }] })).toThrow(
      /duplicate node id "b1"/,
    );
  });

  test("builds a Zag collection with a branch sentinel for lazy nodes", () => {
    const collection = treeCollection([
      { id: "a", label: "Alpha", lazy: true },
      { id: "b", label: "Beta" },
    ]);
    const nodes = treeNodesFromCollection(collection);
    expect(nodes.map((n) => n.id)).toEqual(["a", "b"]);
    expect(nodes[0]?.lazy).toBe(true);
    expect(nodes[0]?.childrenCount).toBe(1);
    expect(nodes[1]?.childrenCount).toBeUndefined();
  });
});

scenario(
  "TreeView",
  "moves focus through deep branches with arrows, Home, End and typeahead without moving selection",
  async ({ root, page, trace, destroy }) => {
    const control = (id: string) => row(root, "branchControl", id);
    const branch = (id: string) => row(root, "branch", id);
    const item = (id: string) => row(root, "item", id);
    await expect(item("q1")).toHaveAttribute("aria-selected", "true");
    await expect(item("q1")).toHaveAttribute("aria-level", "3");
    await expect(control("documents")).toHaveAttribute("tabindex", "0");
    await expect(branch("reports")).toHaveAttribute("aria-expanded", "true");
    await control("documents").focus();
    await expect(control("documents")).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(control("reports")).toBeFocused();
    // Focus moved; the selected node is unchanged.
    await expect(item("q1")).toHaveAttribute("aria-selected", "true");
    await expect(branch("reports")).toHaveAttribute("aria-selected", "false");
    await page.keyboard.press("ArrowRight");
    await expect(item("q1")).toBeFocused();
    await page.keyboard.press("ArrowLeft");
    await expect(control("reports")).toBeFocused();
    await page.keyboard.press("End");
    await expect(item("readme")).toBeFocused();
    await page.keyboard.press("Home");
    await expect(control("documents")).toBeFocused();
    await page.keyboard.press("p");
    await expect(control("photos")).toBeFocused();
    expect((await trace()).map((event) => event.name)).toContain("focusChange");
    await destroy();
    await expect(root.locator('[data-q-component="TreeView"]')).toHaveCount(0);
  },
);

scenario(
  "TreeView",
  "collapses around the focused node, skips disabled nodes and refuses disabled selection",
  async ({ root, page, trace, update }) => {
    const control = (id: string) => row(root, "branchControl", id);
    const branch = (id: string) => row(root, "branch", id);
    const item = (id: string) => row(root, "item", id);
    await expect(item("archive")).toHaveAttribute("aria-disabled", "true");
    // ArrowDown from Quarter one skips the disabled Archive sibling.
    await item("q1").focus();
    await expect(item("q1")).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(item("budget")).toBeFocused();
    // Collapse Reports around a focused descendant: focus lands on Reports.
    await item("q1").focus();
    await page.keyboard.press("ArrowUp");
    await expect(control("reports")).toBeFocused();
    await item("q1").focus();
    await expect(item("q1")).toBeFocused();
    await row(root, "branchTrigger", "reports").click();
    await expect(branch("reports")).toHaveAttribute("aria-expanded", "false");
    await expect(item("q1")).toBeHidden();
    await expect(control("reports")).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(item("budget")).toBeFocused();
    // Re-expand and confirm the disabled Archive cannot be selected.
    // A normal Playwright click times out on aria-disabled elements
    // (actionability treats them as not enabled), so attempt selection
    // without normal-click blocking: a real keyboard Enter/Space after
    // programmatic focus, plus a forced click. Both must be refused.
    await row(root, "branchTrigger", "reports").click();
    await expect(item("archive")).toBeVisible();
    await expect(item("archive")).toHaveAttribute("aria-disabled", "true");
    await item("archive").evaluate((el: HTMLElement) => el.focus());
    await expect(item("archive")).toBeFocused();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Space");
    await expect(item("archive")).toHaveAttribute("aria-selected", "false");
    await expect(item("q1")).toHaveAttribute("aria-selected", "true");
    await item("archive").click({ force: true });
    await expect(item("archive")).toHaveAttribute("aria-selected", "false");
    await expect(item("q1")).toHaveAttribute("aria-selected", "true");
    expect(await item("archive").getAttribute("data-selected")).toBeNull();
    // No selectionChange ever reported the disabled node.
    for (const entry of await trace()) {
      if (entry.name !== "selectionChange") continue;
      const detail = entry.detail;
      const values =
        detail !== null &&
        typeof detail === "object" &&
        "selectedValue" in detail &&
        Array.isArray(detail.selectedValue)
          ? detail.selectedValue
          : [];
      expect(values).not.toContain("archive");
    }
    // Programmatic/controlled updates cannot select or focus it either.
    await update({ selectedValue: ["archive"], focusedValue: "archive" });
    await expect(item("archive")).toHaveAttribute("aria-selected", "false");
    expect(await item("archive").getAttribute("data-selected")).toBeNull();
    await update({ selectedValue: ["q1"], focusedValue: "q1" });
    await expect(item("q1")).toHaveAttribute("aria-selected", "true");
  },
);

scenario(
  "TreeView",
  "selects a single node by click and keyboard separately from focus, and reports the selection",
  async ({ root, page, events, trace }) => {
    const control = (id: string) => row(root, "branchControl", id);
    const branch = (id: string) => row(root, "branch", id);
    const item = (id: string) => row(root, "item", id);
    await item("budget").click();
    await expect(item("budget")).toHaveAttribute("aria-selected", "true");
    await expect(item("q1")).toHaveAttribute("aria-selected", "false");
    expect(await selectedValues(root)).toEqual(["budget"]);
    expect((await trace()).map((event) => event.name)).toContain(
      "selectionChange",
    );
    expect(JSON.stringify(await events())).toContain("budget");
    // ArrowDown moves focus to Photos but keeps Budget selected.
    await item("budget").focus();
    await page.keyboard.press("ArrowDown");
    await expect(control("photos")).toBeFocused();
    await expect(item("budget")).toHaveAttribute("aria-selected", "true");
    // Enter on the Photos branch selects it and expands it.
    await page.keyboard.press("Enter");
    await expect(branch("photos")).toHaveAttribute("aria-selected", "true");
    await expect(branch("photos")).toHaveAttribute("aria-expanded", "true");
    await expect(item("launch")).toBeVisible();
    expect(await selectedValues(root)).toEqual(["photos"]);
  },
);

scenario(
  "TreeView",
  "supports multiple selection with modifier clicks and shift-arrow extension",
  async ({ root, page }) => {
    const item = (id: string) => row(root, "item", id);
    await expect(root.locator('[data-q-part="tree"]')).toHaveAttribute(
      "aria-multiselectable",
      "true",
    );
    await item("readme").click();
    expect(await selectedValues(root)).toEqual(["readme"]);
    await row(root, "branchControl", "photos").click({
      modifiers: ["ControlOrMeta"],
    });
    expect(new Set(await selectedValues(root))).toEqual(
      new Set(["readme", "photos"]),
    );
    // A plain click replaces the selection; shift-click extends a range.
    await item("q1").click();
    expect(await selectedValues(root)).toEqual(["q1"]);
    await item("budget").click({ modifiers: ["Shift"] });
    expect(new Set(await selectedValues(root))).toEqual(
      new Set(["q1", "budget"]),
    );
    // Shift+ArrowDown extends selection to the next visible node.
    await item("budget").focus();
    await page.keyboard.press("Shift+ArrowDown");
    expect(await selectedValues(root)).toContain("photos");
  },
  {
    selectionMode: "multiple",
    defaultSelectedValue: [],
    defaultExpandedValue: ["documents", "reports"],
  },
);

scenario(
  "TreeView",
  "selects a branch without expanding it when expandOnClick is off",
  async ({ root }) => {
    await row(root, "branchControl", "photos").click();
    await expect(row(root, "branch", "photos")).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(row(root, "branch", "photos")).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    await expect(row(root, "item", "launch")).toBeHidden();
  },
  { expandOnClick: false },
);

scenario(
  "TreeView",
  "loads children for a lazy branch through the loadChildren callback",
  async ({ root, page }) => {
    await page.evaluate(() => {
      const fixtureWindow = window as unknown as {
        __quirkHandles?: {
          TreeView?: { update(patch: Record<string, unknown>): void };
        };
      };
      const handle = fixtureWindow.__quirkHandles?.TreeView;
      handle?.update({
        loadChildren: async (node: { id: string }) =>
          node.id === "remote"
            ? [
                {
                  id: "remote-a",
                  label: "Remote A",
                  children: [{ id: "remote-a1", label: "Remote A1" }],
                },
              ]
            : [],
      });
    });
    await expect(row(root, "branch", "remote")).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    await row(root, "branchTrigger", "remote").click();
    await expect(row(root, "branchControl", "remote-a")).toBeVisible();
    await expect(row(root, "branch", "remote")).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    await row(root, "branchControl", "remote-a").click();
    await expect(row(root, "item", "remote-a1")).toBeVisible();
    await expect(row(root, "item", "remote-a1")).toHaveAttribute(
      "aria-level",
      "3",
    );
  },
  {
    nodes: [
      { id: "remote", label: "Remote", lazy: true },
      { id: "local", label: "Local" },
    ],
    defaultExpandedValue: [],
    defaultSelectedValue: [],
  },
);

scenario(
  "TreeView",
  "reflects sibling reorder, deletion and externally loaded children on update",
  async ({ root, page, update }) => {
    await expect(row(root, "item", "a1")).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await update({
      nodes: [
        { id: "c", label: "Gamma" },
        {
          id: "b",
          label: "Beta",
          children: [{ id: "b1", label: "Beta one" }],
        },
        {
          id: "a",
          label: "Alpha",
          children: [{ id: "a2", label: "Alpha two" }],
        },
      ],
    });
    const order = await root
      .locator('[data-q-part="tree"]')
      .evaluate((el) =>
        Array.from(el.children).map((child) =>
          child.getAttribute("data-value"),
        ),
      );
    expect(order).toEqual(["c", "b", "a"]);
    await expect(row(root, "item", "a1")).toHaveCount(0);
    expect(await selectedValues(root)).toEqual([]);
    // Alpha stayed expanded with its surviving child visible.
    await expect(row(root, "item", "a2")).toBeVisible();
    // Beta's externally supplied children load on expansion.
    await row(root, "branchTrigger", "b").click();
    await expect(row(root, "item", "b1")).toBeVisible();
    // Keyboard navigation still lands on the last visible node.
    await row(root, "branchControl", "a").focus();
    await page.keyboard.press("End");
    await expect(row(root, "item", "a2")).toBeFocused();
  },
  {
    nodes: [
      {
        id: "a",
        label: "Alpha",
        children: [
          { id: "a1", label: "Alpha one" },
          { id: "a2", label: "Alpha two" },
        ],
      },
      { id: "b", label: "Beta", lazy: true },
      { id: "c", label: "Gamma" },
    ],
    defaultExpandedValue: ["a"],
    defaultSelectedValue: ["a1"],
  },
);

scenario(
  "TreeView",
  "applies controlled selection, expansion and focus on external update without emitting events",
  async ({ root, events, update }) => {
    const before = (await events()).length;
    await update({
      selectedValue: ["budget"],
      expandedValue: ["photos"],
      focusedValue: "launch",
    });
    await expect(row(root, "item", "budget")).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(row(root, "branch", "photos")).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    await expect(row(root, "item", "launch")).toBeVisible();
    await expect(row(root, "item", "launch")).toHaveAttribute("tabindex", "0");
    await expect(row(root, "item", "q1")).toBeHidden();
    expect((await events()).length).toBe(before);
  },
);

// End of TreeView scenarios.
