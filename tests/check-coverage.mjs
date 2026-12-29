#!/usr/bin/env node
// Coverage gate: every shipped registry entry must have (a) a fixture for
// each declared target, (b) a named vanilla factory, (c) every declared
// assertion bound to an implementation, and (d) dedicated behavior coverage
// in tests/ for entries with events, methods, or non-generic assertions.
// The registry and the react/vanilla surfaces are inspected from the BUILT
// packages (@zpyoung/quirk-core registry, @zpyoung/quirk-ui exports,
// @zpyoung/quirk-vanilla factories/exports) — widget spec source is never
// parsed, so computed/indirect specs are seen exactly as shipped.
// The generic render/a11y/visual/cleanup assertions are bound by the matrix
// (tests/matrix.ts + tests/matrix.spec.ts) for every registry example.
// Run after generation/build: pnpm build && node tests/check-coverage.mjs
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const failures = [];
const fail = (msg) => failures.push(msg);

const ALL_TARGETS = ["react", "vanilla", "html"];
const GENERIC_DEFAULT = ["render", "a11y", "visual", "cleanup"];
// Assertions bound generically by tests/matrix.ts beyond the required four.
// Keep in sync with SUPPORTED_ASSERTIONS in tests/matrix.ts.
const MATRIX_EXTRA = [
  "semantic",
  "focus",
  "keyboard",
  "viewport",
  "rtl",
  "reduced-motion",
  "motion",
];
// Dedicated-test markers for assertions the matrix does not bind generically.
const ASSERTION_MARKERS = {
  pointer: /\bclick\b|pointer/i,
  mouse: /\bclick\b|mouse/i,
  // Touch must be exercised through a real touch dispatch API, not
  // merely mentioned (e.g. CDP Input.dispatchTouchEvent / TouchEvent).
  touch:
    /touchscreen|dispatchTouchEvent|TouchEvent|touchstart|touchmove|touchend/i,
  form: /FormData|\bform\b/i,
  reset: /\breset\b/i,
  submit: /\bsubmit\b/i,
  drag: /\bdrag\b/i,
  scroll: /\bscroll/i,
  resize: /\bresize\b|setViewportSize/i,
  async: /\basync\b|await/i,
  error: /\berror\b/i,
  disabled: /\bdisabled\b/i,
  open: /\bopen\b/i,
  close: /\bclose\b/i,
  value: /\bvalue\b/i,
  focus: /\bfocus\b/i,
  keyboard: /keyboard|\bTab\b|\bSpace\b|Enter/i,
};
const BEHAVIOR_MARKER =
  /scenario\s*\(|mount\s*\(|mountFixture\s*\(|getBy[A-Z]|keyboard|\.click\s*\(|\.press\s*\(|\.update\s*\(|\bfill\s*\(|selectOption\s*\(/;

async function loadBuilt(label, relPath, bare) {
  const abs = join(root, relPath);
  try {
    if (existsSync(abs)) return await import(pathToFileURL(abs).href);
    return await import(bare);
  } catch (e) {
    fail(
      label +
        " could not be loaded from " +
        relPath +
        " (run pnpm build first): " +
        (e?.message ?? e),
    );
    return null;
  }
}

function readIf(path) {
  return existsSync(path) ? readFileSync(path, "utf8") : null;
}

const isComponent = (v) =>
  typeof v === "function" ||
  (v !== null && typeof v === "object" && "$$typeof" in v);

// --- harness self-checks (a vacuous runner must fail here) ---
const testsDir = join(root, "tests");
const matrixText = [
  readIf(join(testsDir, "matrix.ts")),
  readIf(join(testsDir, "matrix.spec.ts")),
]
  .filter(Boolean)
  .join("\n");
if (!matrixText) {
  fail(
    "tests/matrix.ts + tests/matrix.spec.ts are missing (generic parity matrix)",
  );
} else {
  if (!/registry/.test(matrixText))
    fail("tests/matrix.spec.ts does not iterate the built registry");
  if (!/AxeBuilder|axe/.test(matrixText))
    fail("tests/matrix.ts does not run axe accessibility scans");
  if (!/pixelmatch/.test(matrixText))
    fail("tests/matrix.ts does not use pixelmatch visual comparison");
  if (!/destroy/.test(matrixText))
    fail("tests/matrix.ts does not assert cleanup on destroy()");
  if (!/requiredPartsFor/.test(matrixText))
    fail(
      "tests/matrix.ts does not bind the generic render assertion (requiredPartsFor)",
    );
  // Every matrix-extra assertion must be implemented in the matrix, not
  // merely named in SUPPORTED_ASSERTIONS.
  const MATRIX_IMPL_MARKERS = {
    semantic: /semanticSnapshot/,
    focus: /focusSnapshot/,
    keyboard: /keyboard\.press/,
    viewport: /setViewportSize/,
    rtl: /rtl:\s*true|setAttribute\("dir",\s*"rtl"\)/,
    "reduced-motion": /reducedMotion/,
    motion: /q-parity-motion-off|reducedMotion/,
  };
  for (const [name, marker] of Object.entries(MATRIX_IMPL_MARKERS)) {
    if (!marker.test(matrixText))
      fail(
        'tests/matrix.ts does not implement the "' +
          name +
          '" assertion it claims in SUPPORTED_ASSERTIONS',
      );
  }
  // True initial emissions must be captured before the focus probe:
  // Tab-probing Tabs/TreeView emits real value/focus changes that are
  // probe effects, not initial-render events.
  const initialEventsIndex = matrixText.indexOf("initialEvents");
  const focusProbeIndex = matrixText.indexOf(
    "focusSnapshot(page, mounted.root)",
  );
  if (
    initialEventsIndex === -1 ||
    focusProbeIndex === -1 ||
    initialEventsIndex > focusProbeIndex
  ) {
    fail(
      "tests/matrix.ts must capture true initial events before probing focus (focusSnapshot); focus-probe emissions are not initial-render events",
    );
  }
  // The generic matrix must run every target: no skipped tests/targets.
  if (
    /(?:^|\n)\s*(?:test|it|describe)(?:\.\w+)*\.skip\s*\(/.test(matrixText) ||
    /\b(?:xtest|xit)\s*\(/.test(matrixText)
  ) {
    fail(
      "tests/matrix.spec.ts must not skip any test or target (every spec runs react, vanilla, and html)",
    );
  }
  // No literal-target source heuristic here: tests/matrix.ts imports
  // allTargets from tests/parity.ts (TARGETS = allTargets) rather than
  // repeating "react"/"vanilla"/"html" literals. Target coverage is
  // asserted at runtime below against the built registry (every entry's
  // targets must equal ALL_TARGETS) and at runtime in
  // tests/matrix.spec.ts (spec.targets sorted equals TARGETS sorted).
}
const parityText = readIf(join(testsDir, "parity.ts"));
if (!parityText) {
  fail(
    "tests/parity.ts is missing (fixture mount runner for react/vanilla/html)",
  );
} else {
  if (
    !/export\s+(async\s+)?function\s+(mount|scenario)\b|export\s+const\s+(mount|scenario)\b/.test(
      parityText,
    )
  ) {
    fail("tests/parity.ts does not export a mount/scenario fixture runner");
  }
  for (const t of ALL_TARGETS) {
    if (
      !parityText.includes("'" + t + "'") &&
      !parityText.includes('"' + t + '"')
    ) {
      fail('tests/parity.ts has no "' + t + '" mount target');
    }
  }
}
const negativeText = readIf(join(testsDir, "negative.spec.ts")) ?? "";
if (!negativeText) {
  fail("tests/negative.spec.ts is missing (deliberate-mismatch controls)");
} else {
  for (const needle of [
    "assertSemanticParity",
    "assertFocusParity",
    "assertStyleParity",
    "assertVisualParity",
  ]) {
    if (!negativeText.includes(needle))
      fail("tests/negative.spec.ts does not exercise " + needle);
  }
  if (!/deliberate|intentional|mutat/i.test(negativeText)) {
    fail(
      "tests/negative.spec.ts must deliberately mutate a control to prove comparators fail",
    );
  }
}

// Dedicated behavior tests: tests/*.spec.ts other than the generic matrix
// and the negative controls. A file "covers" a component when it mentions
// the component name (identifier or quoted fixture name).
const specFiles = existsSync(testsDir)
  ? readdirSync(testsDir)
      .filter((f) => f.endsWith(".spec.ts"))
      .sort()
  : [];
const dedicated = specFiles
  .filter((f) => f !== "matrix.spec.ts" && f !== "negative.spec.ts")
  .map((f) => ({ file: f, text: readFileSync(join(testsDir, f), "utf8") }));

function dedicatedFor(entry) {
  const nameRe = new RegExp("\\b" + entry.name + "\\b");
  return dedicated.filter(({ text }) => nameRe.test(text));
}

function assertionBound(entry, assertion, generic) {
  if (generic.includes(assertion)) return true; // bound by the generic matrix
  if (MATRIX_EXTRA.includes(assertion)) {
    // Bound by the matrix only when the matrix actually implements it.
    const quoted = ["'" + assertion + "'", '"' + assertion + '"'].some((q) =>
      matrixText.includes(q),
    );
    if (quoted) return true;
    fail(
      entry.name +
        ': assertion "' +
        assertion +
        '" is not implemented in tests/matrix.ts; extend the matrix or add a dedicated fixture',
    );
    return false;
  }
  const marker =
    ASSERTION_MARKERS[assertion] ??
    new RegExp(assertion.replace(/[-_]/g, "[-_ ]"), "i");
  const ok = dedicatedFor(entry).some(({ text }) => marker.test(text));
  if (!ok) {
    fail(
      entry.name +
        ': assertion "' +
        assertion +
        '" has no dedicated test coverage in tests/*.spec.ts (mention ' +
        entry.name +
        ' and exercise "' +
        assertion +
        '")',
    );
  }
  return ok;
}

// --- built-package inspection ---
const [core, ui, vanilla] = await Promise.all([
  loadBuilt("@zpyoung/quirk-core", "core/dist/index.js", "@zpyoung/quirk-core"),
  loadBuilt("@zpyoung/quirk-ui", "ui/dist/index.js", "@zpyoung/quirk-ui"),
  loadBuilt(
    "@zpyoung/quirk-vanilla",
    "vanilla/dist/index.js",
    "@zpyoung/quirk-vanilla",
  ),
]);

const registry = core?.registry;
if (!core) {
  // loadBuilt already reported the failure.
} else if (!Array.isArray(registry) || registry.length === 0) {
  fail(
    "built @zpyoung/quirk-core exports no registry entries (generation may be incomplete)",
  );
} else if (typeof core.validateRegistry !== "function") {
  fail("built @zpyoung/quirk-core does not export validateRegistry(registry)");
} else {
  try {
    core.validateRegistry(registry);
  } catch (e) {
    fail("built registry is invalid: " + (e?.message ?? e));
  }
}

// Runtime registry-targets assertion: the union of targets declared by
// the built registry entries must cover every shipped target. (Per-entry
// exactness — each entry declares exactly ALL_TARGETS — is checked in
// the shipped-entry loop below.)
if (Array.isArray(registry)) {
  const runtimeTargets = new Set(
    registry.flatMap((entry) =>
      Array.isArray(entry?.targets) ? entry.targets : [],
    ),
  );
  for (const t of ALL_TARGETS) {
    if (!runtimeTargets.has(t)) {
      fail('built registry declares no entry for target "' + t + '"');
    }
  }
}

if (vanilla && typeof vanilla.init !== "function") {
  fail(
    "built @zpyoung/quirk-vanilla does not export init() (html declarative target has no fixture)",
  );
}

const generic = [
  ...new Set([
    ...(Array.isArray(core?.REQUIRED_ASSERTIONS)
      ? core.REQUIRED_ASSERTIONS
      : GENERIC_DEFAULT),
    ...GENERIC_DEFAULT,
  ]),
];
const factories = vanilla?.factories ?? {};

let shipped = 0;
for (const entry of Array.isArray(registry) ? registry : []) {
  shipped++;
  const label =
    typeof entry?.name === "string" && entry.name ? entry.name : "unnamed";
  if (!entry || typeof entry.name !== "string") {
    fail(
      "registry entry without a string name: " +
        JSON.stringify(entry)?.slice(0, 120),
    );
    continue;
  }
  const targets = Array.isArray(entry.targets) ? entry.targets : [];
  for (const t of ALL_TARGETS) {
    if (!targets.includes(t))
      fail(label + ': built spec does not declare target "' + t + '"');
  }
  for (const t of targets) {
    if (!ALL_TARGETS.includes(t))
      fail(label + ': built spec declares unknown target "' + t + '"');
  }

  // Target fixtures from built exports: react component, vanilla factory,
  // html via the same factory through declarative init + parity mount.
  const reactExport = ui?.[entry.name];
  if (targets.includes("react") && !isComponent(reactExport)) {
    fail(
      label +
        ': no react component export "' +
        entry.name +
        '" in built @zpyoung/quirk-ui',
    );
  }
  const factory = factories[entry.name] ?? vanilla?.["create" + entry.name];
  if (targets.includes("vanilla") && typeof factory !== "function") {
    fail(
      label +
        ": no named vanilla factory (factories." +
        entry.name +
        " / create" +
        entry.name +
        ") in built @zpyoung/quirk-vanilla",
    );
  }
  if (targets.includes("html") && typeof factory !== "function") {
    fail(
      label +
        ": html target has no factory for declarative init in built @zpyoung/quirk-vanilla",
    );
  }

  // Bound assertions: generic four via the matrix for every example, other
  // assertions via the matrix extras or a dedicated behavior fixture.
  const assertions = Array.isArray(entry.assertions) ? entry.assertions : [];
  for (const required of generic) {
    if (!assertions.includes(required)) {
      fail(
        label +
          ': built spec is missing required generic assertion "' +
          required +
          '"',
      );
    }
  }
  for (const assertion of assertions) assertionBound(entry, assertion, generic);

  // Behavior coverage: interactive entries need a dedicated fixture that
  // mentions the component and exercises it, beyond the generic matrix.
  const extra = assertions.filter((a) => !generic.includes(a));
  const interactive =
    (entry.events && Object.keys(entry.events).length > 0) ||
    (Array.isArray(entry.methods) && entry.methods.length > 0) ||
    extra.some((a) => !MATRIX_EXTRA.includes(a));
  if (interactive) {
    const covering = dedicatedFor(entry).filter(({ text }) =>
      BEHAVIOR_MARKER.test(text),
    );
    if (covering.length === 0) {
      fail(
        label +
          ": no dedicated behavior fixture in tests/*.spec.ts (mention " +
          label +
          " via scenario()/mount()/getByRole and interact with it)",
      );
    }
  }
}

if (failures.length > 0) {
  console.error("\nparity coverage FAILED (" + failures.length + "):");
  for (const f of failures) console.error("  - " + f);
  process.exit(1);
}
console.log(
  "parity coverage OK: " +
    shipped +
    " shipped entr" +
    (shipped === 1 ? "y" : "ies") +
    " across " +
    ALL_TARGETS.join("/") +
    " targets (built registry/exports), assertions bound by generic matrix + dedicated fixtures",
);
