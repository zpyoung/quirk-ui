import { expect, test, type Locator } from "@playwright/test";
import {
  createWorkflowMarkerId,
  layoutWorkflow,
  workflowEdgePath,
  type WorkflowStep,
} from "../core/widgets/workflow";
import { scenario } from "./parity";

/* Pure core: validation, geometry and routing (shared by every target). */

function step(
  id: string,
  kind: WorkflowStep["kind"],
  next?: string[],
  label?: string,
): WorkflowStep {
  return { id, label: label ?? id, kind, next };
}

const diamond: WorkflowStep[] = [
  step("start", "start", ["review"], "Start checkout"),
  step("review", "action", ["pay", "save"], "Review order"),
  step("pay", "decision", ["done"], "Payment approved?"),
  step("save", "action", ["done"], "Save for later"),
  step("done", "end", undefined, "Order complete"),
];

test.describe("Workflow core layout", () => {
  test("empty graph lays out to 0x0 with no edges", () => {
    expect(layoutWorkflow([])).toEqual({
      placed: [],
      edges: [],
      width: 0,
      height: 0,
      columns: 0,
      rows: 0,
    });
  });

  test("split and join: rows, centred columns and resolved targets", () => {
    const layout = layoutWorkflow(diamond);
    expect(layout.columns).toBe(2);
    expect(layout.rows).toBe(4);
    expect(layout.width).toBe(364);
    expect(layout.height).toBe(424);
    expect(layout.placed.map((n) => n.step.id)).toEqual([
      "start",
      "review",
      "pay",
      "save",
      "done",
    ]);
    const byId = new Map(layout.placed.map((n) => [n.step.id, n]));
    expect(byId.get("start")).toMatchObject({ row: 0, x: 96, y: 0 });
    expect(byId.get("review")).toMatchObject({ row: 1, x: 96, y: 120 });
    expect(byId.get("pay")).toMatchObject({ row: 2, x: 0, y: 240 });
    expect(byId.get("save")).toMatchObject({ row: 2, x: 192, y: 240 });
    expect(byId.get("done")).toMatchObject({ row: 3, x: 96, y: 360 });
    expect(byId.get("start")?.targets.map((t) => t.step.id)).toEqual([
      "review",
    ]);
    expect(byId.get("review")?.targets.map((t) => t.step.id)).toEqual([
      "pay",
      "save",
    ]);
    expect(
      layout.edges.map((e) => `${e.from.step.id}->${e.to.step.id}`),
    ).toEqual([
      "start->review",
      "review->pay",
      "review->save",
      "pay->done",
      "save->done",
    ]);
    // Straight vertical edge in the same column.
    expect(layout.edges[0]?.path).toBe("M182 64 V120");
  });

  test("long edge skipping a row routes through the right gutter", () => {
    const layout = layoutWorkflow([
      step("a", "start", ["b", "c"]),
      step("b", "action", ["c"]),
      step("c", "end"),
    ]);
    expect(layout.width).toBe(172);
    expect(layout.edges.map((e) => e.path)).toEqual([
      "M86 64 V120",
      "M86 64 V92 H182 V212 H86 V240",
      "M86 184 V240",
    ]);
    expect(
      workflowEdgePath({ x: 0, y: 0, row: 0 }, { x: 0, y: 240, row: 2 }, 172),
    ).toBe("M86 64 V92 H182 V212 H86 V240");
    expect(
      workflowEdgePath({ x: 0, y: 0, row: 0 }, { x: 192, y: 120, row: 1 }, 364),
    ).toBe("M86 64 V92 H278 V120");
  });

  test("isolated steps share a single row in declaration order", () => {
    const layout = layoutWorkflow([
      step("one", "start"),
      step("two", "action"),
      step("three", "end"),
    ]);
    expect(layout.columns).toBe(3);
    expect(layout.rows).toBe(1);
    expect(layout.width).toBe(556);
    expect(layout.height).toBe(64);
    expect(layout.edges).toEqual([]);
    expect(layout.placed.map((n) => [n.x, n.y])).toEqual([
      [0, 0],
      [192, 0],
      [384, 0],
    ]);
  });

  test("duplicate next entries produce a single edge", () => {
    const layout = layoutWorkflow([
      step("a", "start", ["b", "b"]),
      step("b", "end"),
    ]);
    expect(layout.edges).toHaveLength(1);
  });

  test("layout is deterministic and does not mutate its input", () => {
    const input = diamond.map((s) => ({
      ...s,
      next: s.next ? [...s.next] : undefined,
    }));
    const snapshot = JSON.stringify(input);
    const first = layoutWorkflow(input);
    const second = layoutWorkflow(input);
    expect(JSON.stringify(input)).toBe(snapshot);
    expect(JSON.stringify(second)).toBe(JSON.stringify(first));
  });

  test("rejects empty and whitespace ids", () => {
    expect(() => layoutWorkflow([step("", "start")])).toThrow(
      "Workflow: every step needs a non-empty id.",
    );
    expect(() => layoutWorkflow([step("  ", "start")])).toThrow(
      "Workflow: every step needs a non-empty id.",
    );
  });

  test("rejects duplicate ids", () => {
    expect(() =>
      layoutWorkflow([step("a", "start"), step("a", "end")]),
    ).toThrow('Workflow: duplicate step id "a".');
  });

  test("rejects unknown transition targets", () => {
    expect(() => layoutWorkflow([step("a", "start", ["missing"])])).toThrow(
      'Workflow: step "a" references unknown step "missing".',
    );
  });

  test("rejects cycles and self-loops", () => {
    expect(() =>
      layoutWorkflow([step("a", "start", ["b"]), step("b", "end", ["a"])]),
    ).toThrow("Workflow: cycle detected. Steps must form an acyclic graph.");
    expect(() => layoutWorkflow([step("a", "start", ["a"])])).toThrow(
      "Workflow: cycle detected. Steps must form an acyclic graph.",
    );
  });

  test("rejects unknown kinds, non-array next and non-array steps", () => {
    const badKind = {
      id: "a",
      label: "A",
      kind: "mystery",
    } as unknown as WorkflowStep;
    expect(() => layoutWorkflow([badKind])).toThrow(
      'Workflow: step "a" has unknown kind "mystery".',
    );
    const badNext = {
      id: "a",
      label: "A",
      kind: "start",
      next: "b",
    } as unknown as WorkflowStep;
    expect(() => layoutWorkflow([badNext])).toThrow(
      'Workflow: step "a" next must be an array of step ids.',
    );
    expect(() => layoutWorkflow(null as unknown as WorkflowStep[])).toThrow(
      "Workflow: steps must be an array.",
    );
  });

  test("marker ids are sanitised and instance specific", () => {
    expect(createWorkflowMarkerId(":r0:")).toBe("q-workflow-arrow-r0");
    expect(createWorkflowMarkerId("")).toBe("q-workflow-arrow-workflow");
    expect(createWorkflowMarkerId("alpha")).not.toBe(
      createWorkflowMarkerId("beta"),
    );
  });
});

/* Browser parity: one shared scenario per edge group, all targets. */

async function markerOf(root: Locator): Promise<string> {
  return root.evaluate((el) => {
    const marker = el.querySelector("marker");
    return marker ? marker.id : "";
  });
}

scenario(
  "Workflow",
  "split and join renders ordered steps, transitions and markers",
  async ({ root, events }) => {
    const figure = root.locator('[data-q-component="Workflow"]');
    await expect(figure).toHaveAttribute("data-state", "ready");
    await expect(figure).toHaveAttribute("aria-label", "Checkout flow");
    await expect(root.locator('[data-q-part="label"]')).toHaveText(
      "Checkout flow",
    );

    const cards = root.locator('[data-q-part="card"]');
    await expect(cards).toHaveCount(5);
    expect(await cards.allTextContents()).toEqual([
      "StartStart checkout",
      "ActionReview order",
      "DecisionPayment approved?",
      "ActionSave for later",
      "EndOrder complete",
    ]);
    const positions = await cards.evaluateAll((nodes) =>
      nodes.map((n) => (n as HTMLElement).getAttribute("style") ?? ""),
    );
    expect(positions[0]).toContain("left: 96px");
    expect(positions[2]).toContain("left: 0px");
    expect(positions[2]).toContain("top: 240px");
    expect(positions[3]).toContain("left: 192px");
    expect(positions[4]).toContain("top: 360px");
    await expect(cards.first().locator(".q-workflow__port")).toHaveCount(4);
    await expect(root.locator(".lucide-play")).toHaveCount(1);
    await expect(root.locator(".lucide-box")).toHaveCount(2);
    await expect(root.locator(".lucide-git-fork")).toHaveCount(1);
    await expect(root.locator(".lucide-flag")).toHaveCount(1);

    const markerId = await markerOf(root);
    expect(markerId).toMatch(/^q-workflow-arrow-/);
    const edgeRefs = await root.evaluate((el) =>
      Array.from(el.querySelectorAll(".q-workflow__edges > path")).map(
        (p) => p.getAttribute("marker-end") ?? "",
      ),
    );
    expect(edgeRefs).toHaveLength(5);
    for (const ref of edgeRefs) expect(ref).toBe(`url(#${markerId})`);
    const stageStyle = await root
      .locator('[data-q-part="stage"]')
      .getAttribute("style");
    expect(stageStyle).toContain("width: 364px");
    expect(stageStyle).toContain("height: 424px");

    const description = root.locator('[data-q-part="description"]');
    await expect(description).toContainText("5 steps, 5 transitions.");
    expect(await description.locator("ol li").allTextContents()).toEqual([
      "Start checkout (Start)",
      "Review order (Action)",
      "Payment approved? (Decision)",
      "Save for later (Action)",
      "Order complete (End)",
    ]);
    expect(await description.locator("ul li").allTextContents()).toEqual([
      "Start checkout leads to Review order.",
      "Review order leads to Payment approved?.",
      "Review order leads to Save for later.",
      "Payment approved? leads to Order complete.",
      "Save for later leads to Order complete.",
    ]);
    expect(await events()).toEqual([]);
  },
);

scenario(
  "Workflow",
  "long edge routes around intermediate cards",
  async ({ root }) => {
    const paths = await root.evaluate((el) =>
      Array.from(el.querySelectorAll(".q-workflow__edges > path")).map(
        (p) => p.getAttribute("d") ?? "",
      ),
    );
    expect(paths).toEqual([
      "M86 64 V120",
      "M86 64 V92 H182 V212 H86 V240",
      "M86 184 V240",
    ]);
    await expect(root.locator('[data-q-part="card"]')).toHaveCount(3);
  },
  {
    label: "Long edge",
    steps: [
      { id: "a", label: "Begin", kind: "start", next: ["b", "c"] },
      { id: "b", label: "Middle", kind: "action", next: ["c"] },
      { id: "c", label: "Finish", kind: "end" },
    ],
  },
);

scenario(
  "Workflow",
  "isolated steps share one row with no transitions",
  async ({ root }) => {
    await expect(root.locator('[data-q-part="card"]')).toHaveCount(3);
    await expect(root.locator(".q-workflow__edges > path")).toHaveCount(0);
    const stageStyle = await root
      .locator('[data-q-part="stage"]')
      .getAttribute("style");
    expect(stageStyle).toContain("width: 556px");
    expect(stageStyle).toContain("height: 64px");
    const description = root.locator('[data-q-part="description"]');
    await expect(description).toContainText("3 steps, 0 transitions.");
    await expect(description.locator("ul li")).toHaveCount(0);
    expect(await description.locator("ol li").allTextContents()).toEqual([
      "One (Start)",
      "Two (Action)",
      "Three (End)",
    ]);
  },
  {
    label: "Isolated",
    steps: [
      { id: "one", label: "One", kind: "start" },
      { id: "two", label: "Two", kind: "action" },
      { id: "three", label: "Three", kind: "end" },
    ],
  },
);

scenario(
  "Workflow",
  "empty graph renders the empty state, then updates in place",
  async ({ root, update }) => {
    const figure = root.locator('[data-q-component="Workflow"]');
    await expect(figure).toHaveAttribute("data-state", "empty");
    await expect(root.locator(".q-workflow__empty")).toHaveText(
      "No workflow steps yet.",
    );
    await expect(root.locator('[data-q-part="card"]')).toHaveCount(0);
    await expect(root.locator('[data-q-part="description"]')).toHaveCount(0);
    await update({
      steps: [
        { id: "begin", label: "Begin", kind: "start", next: ["finish"] },
        { id: "finish", label: "Finish", kind: "end" },
      ],
    });
    await expect(figure).toHaveAttribute("data-state", "ready");
    await expect(root.locator('[data-q-part="card"]')).toHaveCount(2);
    await expect(root.locator(".q-workflow__edges > path")).toHaveCount(1);
  },
  { label: "Empty flow", steps: [] },
);

scenario(
  "Workflow",
  "updates an existing graph in place keeping its marker",
  async ({ root, update, events }) => {
    const before = await markerOf(root);
    await update({
      label: "Linear flow",
      steps: [
        { id: "begin", label: "Begin", kind: "start", next: ["work"] },
        { id: "work", label: "Work", kind: "action", next: ["finish"] },
        { id: "finish", label: "Finish", kind: "end" },
      ],
    });
    await expect(root.locator('[data-q-part="label"]')).toHaveText(
      "Linear flow",
    );
    await expect(root.locator('[data-q-part="card"]')).toHaveCount(3);
    await expect(root.locator(".q-workflow__edges > path")).toHaveCount(2);
    expect(await markerOf(root)).toBe(before);
    const description = root.locator('[data-q-part="description"]');
    await expect(description).toContainText("3 steps, 2 transitions.");
    expect(await description.locator("ul li").allTextContents()).toEqual([
      "Begin leads to Work.",
      "Work leads to Finish.",
    ]);
    expect(await events()).toEqual([]);
  },
);

const duplicateSteps = [
  { id: "start", label: "Start checkout", kind: "start" },
  { id: "start", label: "Duplicate", kind: "end" },
];

scenario(
  "Workflow",
  "invalid update is rejected without replacing the valid graph",
  async ({ root, update, target, page }) => {
    await expect(root.locator('[data-q-part="card"]')).toHaveCount(5);
    if (target === "react") {
      const errors: string[] = [];
      page.on("pageerror", (err) => errors.push(err.message));
      page.on("console", (msg) => {
        if (msg.type() === "error") errors.push(msg.text());
      });
      await update({ steps: duplicateSteps }).catch(() => undefined);
      await expect
        .poll(() => errors.join("\n"), { timeout: 5000 })
        .toMatch(/duplicate step id "start"/);
      return;
    }
    await expect(update({ steps: duplicateSteps })).rejects.toThrow(
      /duplicate step id "start"/,
    );
    await expect(root.locator('[data-q-part="card"]')).toHaveCount(5);
    await expect(root.locator('[data-q-part="card"]').first()).toContainText(
      "Start checkout",
    );
  },
);

scenario(
  "Workflow",
  "two diagrams mounted together keep distinct markers and tear down",
  async ({ root, page, target, destroy }) => {
    const first = await markerOf(root);
    const secondSteps = [
      { id: "begin", label: "Begin", kind: "start", next: ["finish"] },
      { id: "finish", label: "Finish", kind: "end" },
    ];
    const second = await page.evaluate(
      async (arg) => {
        const w = window as unknown as {
          __qWorkflowSecond?: {
            handle: { destroy?: () => void } | null;
            host: HTMLElement;
          };
        };
        const host = document.createElement("div");
        host.id = "q-workflow-second";
        const fixtureRoot = document.querySelector("#q-fixture-root");
        if (!fixtureRoot) throw new Error("fixture root missing");
        fixtureRoot.appendChild(host);
        let handle: { destroy?: () => void } | null = null;
        // Loaded in the page (not Node) so the second instance coexists with
        // the fixture mount; specifiers are known, the realm is not.
        if (arg.target === "react") {
          const reactMountUrl = "/tests/reactMount.tsx";
          const mod = (await import(
            /* @vite-ignore */ reactMountUrl
          )) as unknown as {
            mountReact: (
              hostEl: HTMLElement,
              name: string,
              props: { label: string; steps: unknown },
            ) => Promise<{ destroy: () => void }>;
          };
          handle = await mod.mountReact(host, "Workflow", {
            label: "Second flow",
            steps: arg.steps,
          });
        } else {
          const workflowUrl = "/vanilla/widgets/workflow.ts";
          const mod = (await import(
            /* @vite-ignore */ workflowUrl
          )) as unknown as {
            createWorkflow: (
              options: { label: string; steps: unknown },
              hostEl: HTMLElement,
            ) => { destroy: () => void };
          };
          handle = mod.createWorkflow(
            { label: "Second flow", steps: arg.steps },
            host,
          );
        }
        w.__qWorkflowSecond = { handle, host };
        const marker = host.querySelector("marker");
        const ref =
          host
            .querySelector(".q-workflow__edges > path")
            ?.getAttribute("marker-end") ?? "";
        const desc =
          host.querySelector('[data-q-part="description"]')?.textContent ?? "";
        return { markerId: marker ? marker.id : "", ref, desc };
      },
      { target, steps: secondSteps },
    );
    expect(second.markerId).toMatch(/^q-workflow-arrow-/);
    expect(second.markerId).not.toBe(first);
    expect(second.ref).toBe(`url(#${second.markerId})`);
    expect(second.desc).toContain("Begin leads to Finish.");
    await expect(root.locator("marker")).toHaveCount(2);

    await page.evaluate(() => {
      const w = window as unknown as {
        __qWorkflowSecond?: {
          handle: { destroy?: () => void } | null;
          host: HTMLElement;
        };
      };
      const mounted = w.__qWorkflowSecond;
      if (mounted) {
        try {
          mounted.handle?.destroy?.();
        } catch {
          /* second-instance teardown continues with DOM removal */
        }
        mounted.host?.remove?.();
        delete w.__qWorkflowSecond;
      }
    });
    await expect(root.locator("marker")).toHaveCount(1);

    await destroy();
    await expect(root.locator('[data-q-component="Workflow"]')).toHaveCount(0);
    await expect(root.locator("marker")).toHaveCount(0);
  },
);
