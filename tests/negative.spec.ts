import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { mount, type Target } from "./parity";
import {
  assertFocusParity,
  assertSemanticParity,
  assertStyleParity,
  assertVisualParity,
  axeViolations,
  captureScreenshot,
  compareScreenshots,
  destroyAndAssertCleanup,
  focusSnapshot,
  focusableLocator,
  prepare,
  semanticSnapshot,
  styleSnapshot,
  type Mounted,
} from "./matrix";

// Negative controls for the parity matrix. Each test first proves the
// unmutated react/vanilla pair passes, then applies one deliberate mutation
// on an isolated page and proves the corresponding comparator fails.
// Mutations never touch a shared page or the shipped components.

interface ButtonPass {
  semantic: Awaited<ReturnType<typeof semanticSnapshot>>;
  styles: Awaited<ReturnType<typeof styleSnapshot>>;
  focus: Awaited<ReturnType<typeof focusSnapshot>>;
  screenshot: Buffer;
  violations: Awaited<ReturnType<typeof axeViolations>>;
}

async function buttonPass(
  page: Page,
  target: Target,
  options: Record<string, unknown>,
  mutate?: (mounted: Mounted) => Promise<void>,
): Promise<ButtonPass> {
  await prepare(page, { width: 900, height: 600 });
  const mounted = await mount(page, target, "Button", options);
  try {
    if (mutate) await mutate(mounted);
    return {
      semantic: await semanticSnapshot(mounted.root),
      styles: await styleSnapshot(mounted.root),
      focus: await focusSnapshot(page, mounted.root),
      screenshot: await captureScreenshot(page, mounted.root),
      violations: await axeViolations(page, mounted.root),
    };
  } finally {
    await destroyAndAssertCleanup(
      mounted,
      `Button (${target}) negative control`,
    );
  }
}

async function cleanPair(
  page: Page,
): Promise<{ react: ButtonPass; vanilla: ButtonPass }> {
  const react = await buttonPass(page, "react", { children: "Save changes" });
  const vanilla = await buttonPass(page, "vanilla", {
    children: "Save changes",
  });
  // Positive control: identical unmutated mounts must pass every comparator,
  // otherwise the negative assertions below would be vacuous.
  expect(() =>
    assertSemanticParity(
      react.semantic,
      vanilla.semantic,
      "Button react vs vanilla (control)",
    ),
  ).not.toThrow();
  expect(() =>
    assertStyleParity(
      react.styles,
      vanilla.styles,
      "Button react vs vanilla (control)",
    ),
  ).not.toThrow();
  expect(() =>
    assertFocusParity(
      react.focus,
      vanilla.focus,
      "Button react vs vanilla (control)",
    ),
  ).not.toThrow();
  expect(
    compareScreenshots(vanilla.screenshot, react.screenshot).mismatches,
  ).toBeLessThanOrEqual(
    compareScreenshots(vanilla.screenshot, react.screenshot).allowed,
  );
  return { react, vanilla };
}

test("deliberate accessible-name mismatch fails semantic parity (negative)", async ({
  page,
}) => {
  const { react } = await cleanPair(page);
  const renamed = await buttonPass(page, "vanilla", {
    children: "Discard everything",
  });
  const baselineNames = react.semantic.map((e) => e.name);
  const mutatedNames = renamed.semantic.map((e) => e.name);
  expect(
    mutatedNames,
    "renamed control must expose a different accessible name",
  ).not.toEqual(baselineNames);
  expect(mutatedNames.join(" ")).toContain("Discard everything");
  expect(() =>
    assertSemanticParity(
      react.semantic,
      renamed.semantic,
      "Button react vs vanilla renamed",
    ),
  ).toThrowError(/semantic mismatch/);
});

test("deliberate focus-order mismatch fails focus parity (negative)", async ({
  page,
}) => {
  const { react } = await cleanPair(page);
  const mutated = await buttonPass(
    page,
    "vanilla",
    { children: "Save changes" },
    async (mounted) => {
      const first = focusableLocator(mounted.root).first();
      expect(
        await first.count(),
        "Button must render a focusable control",
      ).toBeGreaterThan(0);
      await first.evaluate((el: HTMLElement) => {
        el.tabIndex = -1;
      });
    },
  );
  expect(
    mutated.focus.order,
    "tabIndex=-1 must remove the control from tab order",
  ).not.toEqual(react.focus.order);
  expect(() =>
    assertFocusParity(
      react.focus,
      mutated.focus,
      "Button react vs vanilla focus-mutated",
    ),
  ).toThrowError(/focus mismatch/);
});

test("deliberate CSS mismatch fails style and screenshot parity (negative)", async ({
  page,
}, testInfo) => {
  const { react } = await cleanPair(page);
  const mutated = await buttonPass(
    page,
    "vanilla",
    { children: "Save changes" },
    async (mounted) => {
      await mounted.root.evaluate((rootEl: HTMLElement) => {
        rootEl.querySelectorAll("[data-q-component],button").forEach((node) => {
          const el = node as HTMLElement;
          el.style.setProperty(
            "background-color",
            "rgb(255, 0, 255)",
            "important",
          );
          el.style.setProperty("color", "rgb(255, 255, 255)", "important");
          el.style.setProperty("border-color", "rgb(255, 0, 255)", "important");
        });
      });
    },
  );
  expect(() =>
    assertStyleParity(
      react.styles,
      mutated.styles,
      "Button react vs vanilla style-mutated",
    ),
  ).toThrowError(/computed style mismatch/);
  const diff = compareScreenshots(mutated.screenshot, react.screenshot);
  expect(
    diff.mismatches,
    "magenta restyle must change many pixels",
  ).toBeGreaterThan(diff.allowed);
  await expect(
    assertVisualParity(
      mutated.screenshot,
      react.screenshot,
      "Button style-mutated",
      testInfo,
    ),
  ).rejects.toThrowError(/screenshot pixel mismatch/);
});

test("deliberate state mismatch (disabled) fails semantic parity (negative)", async ({
  page,
}) => {
  const { react } = await cleanPair(page);
  const disabled = await buttonPass(page, "vanilla", {
    children: "Save changes",
    disabled: true,
  });
  expect(
    disabled.semantic.some((e) => e.disabled),
    "disabled control must be exposed as disabled",
  ).toBe(true);
  expect(
    react.semantic.some((e) => e.disabled),
    "enabled baseline must not be disabled",
  ).toBe(false);
  expect(() =>
    assertSemanticParity(
      react.semantic,
      disabled.semantic,
      "Button react enabled vs vanilla disabled",
    ),
  ).toThrowError(/semantic mismatch/);
});

test("deliberate axe violation is reported by the real axe scan (negative)", async ({
  page,
}) => {
  const { react } = await cleanPair(page);
  const broken = await buttonPass(
    page,
    "vanilla",
    { children: "Save changes" },
    async (mounted) => {
      await mounted.root.evaluate((rootEl: HTMLElement) => {
        const host = rootEl.querySelector("[data-q-component]") ?? rootEl;
        const img = host.ownerDocument.createElement("img");
        img.setAttribute("src", "data:,");
        host.appendChild(img);
      });
    },
  );
  expect(broken.violations.map((v) => v.id)).toContain("image-alt");
  expect(react.violations.map((v) => v.id)).not.toContain("image-alt");
});
