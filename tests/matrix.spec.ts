import { expect, test, type TestInfo } from "@playwright/test";
import { registry } from "../core/index";
import { mount } from "./parity";
import {
  TARGETS,
  SUPPORTED_ASSERTIONS,
  assertionsFor,
  assertFocusParity,
  assertSemanticParity,
  assertStyleParity,
  assertVisualParity,
  collectPass,
  requiredPartsFor,
  type SpecLike,
  type TargetPass,
} from "./matrix";

const specs = registry as unknown as readonly SpecLike[];

/** Strict per-target checks: rendered required parts, semantics, axe, no
 * initial events, non-empty screenshot. Optional parts (see matrix.ts) are
 * not required when the example does not supply them, but cross-target
 * parity below still requires them to be present in all targets or none. */
function assertPassClean(
  spec: SpecLike,
  pass: TargetPass,
  assertions: string[],
): void {
  if (assertions.includes("render")) {
    const missingParts = requiredPartsFor(spec).filter(
      (p) => !pass.partsPresent.includes(p),
    );
    expect(
      missingParts,
      `${spec.name} (${pass.target}) missing required data-q-part(s)`,
    ).toEqual([]);
    expect(
      pass.semantic.length,
      `${spec.name} (${pass.target}) rendered no semantic entries`,
    ).toBeGreaterThan(0);
  }
  if (assertions.includes("a11y") && pass.violations.length > 0) {
    const detail = pass.violations
      .map((v) => `  - [${v.impact}] ${v.id}: ${v.help}`)
      .join("\n");
    throw new Error(
      `axe violations for ${spec.name} (${pass.target}):\n${detail}`,
    );
  }
  expect(
    pass.events,
    `${spec.name} (${pass.target}) must not emit events on initial render`,
  ).toEqual([]);
  expect(
    pass.screenshot.length,
    `${spec.name} (${pass.target}) produced an empty screenshot`,
  ).toBeGreaterThan(0);
}

async function assertCrossTargetParity(
  baseline: TargetPass,
  other: TargetPass,
  assertions: string[],
  label: string,
  testInfo: Pick<TestInfo, "attach">,
): Promise<void> {
  assertSemanticParity(baseline.semantic, other.semantic, label);
  assertStyleParity(baseline.styles, other.styles, label);
  assertFocusParity(baseline.focus, other.focus, label);
  expect(
    [...other.partsPresent].sort(),
    `${label} rendered parts differ across targets (optional parts must be present in every target or none)`,
  ).toEqual([...baseline.partsPresent].sort());
  if (assertions.includes("visual")) {
    await assertVisualParity(
      other.screenshot,
      baseline.screenshot,
      label,
      testInfo,
    );
  }
  expect(other.events, `${label} initial events`).toEqual(baseline.events);
}

test("registry matrix is non-empty, unique, and fully targeted", () => {
  expect(
    specs.length,
    "registry must contain shipped entries for the parity matrix",
  ).toBeGreaterThan(0);
  const names = specs.map((s) => s.name);
  expect(
    new Set(names).size,
    `duplicate registry names: ${names.join(", ")}`,
  ).toBe(names.length);
  for (const spec of specs) {
    expect(
      [...spec.targets].sort(),
      `${spec.name} must declare exactly the react/vanilla/html targets (shipped contract)`,
    ).toEqual([...TARGETS].sort());
    expect(spec.parts, `${spec.name} parts must include root`).toContain(
      "root",
    );
    for (const assertion of assertionsFor(spec)) {
      expect(
        SUPPORTED_ASSERTIONS.has(assertion),
        `${spec.name} requires assertion "${assertion}" which the matrix does not implement; extend tests/matrix.ts`,
      ).toBe(true);
    }
    expect(
      spec.example,
      `${spec.name} must ship a JSON-safe registry example`,
    ).toBeTruthy();
  }
});

for (const spec of specs) {
  const targets = TARGETS.filter((t) => spec.targets.includes(t));
  const assertions = assertionsFor(spec);

  test(`${spec.name}: cross-target parity for ${targets.join(", ")}`, async ({
    page,
  }, testInfo) => {
    test.setTimeout(180_000);
    const passes: TargetPass[] = [];
    for (const target of targets) {
      passes.push(
        await collectPass(page, spec, target, {
          includeAxe: assertions.includes("a11y"),
        }),
      );
    }
    const [baseline, ...others] = passes;
    for (const pass of passes) assertPassClean(spec, pass, assertions);
    for (const other of others) {
      await assertCrossTargetParity(
        baseline,
        other,
        assertions,
        `${spec.name} ${baseline.target} vs ${other.target}`,
        testInfo,
      );
    }
  });

  test(`${spec.name}: narrow viewport, RTL and reduced-motion parity`, async ({
    page,
  }, testInfo) => {
    test.setTimeout(180_000);
    const passes: TargetPass[] = [];
    for (const target of targets) {
      passes.push(
        await collectPass(page, spec, target, {
          width: 360,
          height: 800,
          rtl: true,
          lang: "ar",
          reducedMotion: true,
          includeAxe: assertions.includes("a11y"),
        }),
      );
    }
    const [baseline, ...others] = passes;
    for (const pass of passes) {
      expect(
        pass.dir,
        `${spec.name} (${pass.target}) RTL pass must apply dir=rtl`,
      ).toBe("rtl");
      expect(
        pass.lang,
        `${spec.name} (${pass.target}) RTL pass must apply lang=ar`,
      ).toBe("ar");
      assertPassClean(spec, pass, assertions);
    }
    for (const other of others) {
      await assertCrossTargetParity(
        baseline,
        other,
        assertions,
        `${spec.name} narrow/RTL ${baseline.target} vs ${other.target}`,
        testInfo,
      );
    }
  });
}

/** Toggle interaction is bound by its dedicated fixtures
 * (tests/toggle.spec.ts, tests/lifecycle.spec.ts) plus the generic matrix
 * assertions above; the spec declares the supported `keyboard` assertion
 * instead of an unsupported `interaction`. Validate the true toggled
 * state via the keyboard on every target (parity is not disabled). */
test("Toggle: keyboard Space toggles to true and Enter toggles to false on every target", async ({
  page,
}) => {
  test.setTimeout(180_000);
  const toggleSpec = specs.find((s) => s.name === "Toggle");
  if (!toggleSpec) throw new Error("registry must ship a Toggle spec");
  expect(
    assertionsFor(toggleSpec),
    "Toggle must declare the supported keyboard assertion",
  ).toContain("keyboard");
  for (const target of TARGETS) {
    const mounted = await mount(page, target, "Toggle", {
      defaultPressed: false,
    });
    try {
      const button = mounted.root.locator("button").first();
      await expect(button).toHaveAttribute("aria-pressed", "false");
      const before = (await mounted.events()).length;
      await button.focus();
      await page.keyboard.press("Space");
      await expect(
        button,
        `Toggle (${target}) Space must toggle to the true pressed state`,
      ).toHaveAttribute("aria-pressed", "true");
      expect(
        (await mounted.events()).length,
        `Toggle (${target}) Space must emit a pressed-change event`,
      ).toBeGreaterThan(before);
      const afterOn = (await mounted.events()).length;
      await page.keyboard.press("Enter");
      await expect(
        button,
        `Toggle (${target}) Enter must toggle back to false`,
      ).toHaveAttribute("aria-pressed", "false");
      expect(
        (await mounted.events()).length,
        `Toggle (${target}) Enter must emit a pressed-change event`,
      ).toBeGreaterThan(afterOn);
    } finally {
      await mounted.destroy().catch(() => undefined);
    }
  }
});
