// Registry gate: run with plain Node AFTER `pnpm build`:
//
//   pnpm build && node tests/registry.mjs
//
// Imports the compiled core entry by relative path (never a workspace
// alias), validates the generated registry, and exercises negative cases
// against validateRegistry/spec so a broken registry cannot ship silently.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";

const candidates = [
  new URL("../core/dist/index.js", import.meta.url),
  new URL("../dist/core/index.js", import.meta.url),
  new URL("../core/dist/core/index.js", import.meta.url),
  new URL("../dist/index.js", import.meta.url),
  new URL("../core/index.js", import.meta.url),
];
const entry = candidates.find((url) => existsSync(url));
if (!entry) {
  throw new Error(
    `Compiled core entry not found; run pnpm build first. Tried: ${candidates
      .map((url) => url.pathname)
      .join(", ")}`,
  );
}

const core = await import(entry.href);
const { registry, validateRegistry, spec } = core;
assert.ok(
  Array.isArray(registry),
  "compiled core must export a registry array",
);
assert.equal(
  typeof validateRegistry,
  "function",
  "compiled core must export validateRegistry",
);
assert.equal(typeof spec, "function", "compiled core must export spec");

// Positive checks on the shipped registry.
assert.ok(
  registry.length > 0,
  "registry must not be empty (build first or a widget spec is missing)",
);
validateRegistry(registry);
const names = registry.map((entry) => entry.name);
assert.equal(
  new Set(names).size,
  names.length,
  "registry names must be unique",
);
for (const component of registry) {
  assert.deepEqual(
    new Set(component.targets),
    new Set(["react", "vanilla", "html"]),
    `${component.name}: shipped specs must target react, vanilla and html`,
  );
  assert.ok(
    component.parts.includes("root"),
    `${component.name}: parts must include root`,
  );
  assert.ok(
    component.assertions.length > 0,
    `${component.name}: assertions must be active`,
  );
}

// Clone a real shipped spec so negative cases mutate valid metadata only.
const base = registry[0];
const clone = (patch = {}) => ({
  ...base,
  targets: [...base.targets],
  parts: [...base.parts],
  props: { ...base.props },
  defaults: { ...base.defaults },
  slots: [...base.slots],
  states: [...base.states],
  events: { ...base.events },
  methods: [...base.methods],
  tokens: [...base.tokens],
  preferences: [...base.preferences],
  example: { ...base.example },
  assertions: [...base.assertions],
  ...patch,
});

const cases = [
  ["duplicate names", () => [clone(), clone()], /duplicate/i],
  [
    "missing html target",
    () => [clone({ targets: ["react", "vanilla"] })],
    /targets/i,
  ],
  [
    "unknown target",
    () => [clone({ targets: [...base.targets, "vue"] })],
    /targets/i,
  ],
  [
    "duplicate target",
    () => [clone({ targets: ["react", "react", "vanilla", "html"] })],
    /targets/i,
  ],
  ["empty name", () => [clone({ name: "" })], /name/i],
  ["non-PascalCase name", () => [clone({ name: "button" })], /name/i],
  ["missing description", () => [clone({ description: "" })], /description/i],
  [
    "missing accessibility metadata",
    () => [clone({ accessibility: "" })],
    /accessibility/i,
  ],
  [
    "missing root part",
    () => [clone({ parts: base.parts.filter((part) => part !== "root") })],
    /root/i,
  ],
  ["duplicate part", () => [clone({ parts: ["root", "root"] })], /parts/i],
  ["empty prop metadata", () => [clone({ props: { label: "" } })], /props/i],
  [
    "empty event metadata",
    () => [clone({ events: { change: "" } })],
    /events/i,
  ],
  ["empty assertions", () => [clone({ assertions: [] })], /assertions/i],
  [
    "assertions missing a11y",
    () => [clone({ assertions: ["render", "visual", "cleanup"] })],
    /assertions/i,
  ],
  [
    "assertions missing visual",
    () => [clone({ assertions: ["render", "a11y", "cleanup"] })],
    /assertions/i,
  ],
  [
    "duplicate assertions",
    () => [
      clone({ assertions: ["render", "render", "a11y", "visual", "cleanup"] }),
    ],
    /assertions/i,
  ],
  [
    "non-JSON example (function)",
    () => [clone({ example: { ...base.example, onThing: () => {} } })],
    /example/i,
  ],
  [
    "non-JSON example (undefined)",
    () => [clone({ example: { ...base.example, oops: undefined } })],
    /example/i,
  ],
  ["duplicate state", () => [clone({ states: ["open", "open"] })], /states/i],
  ["empty registry", () => [], /registry/i],
];

for (const [label, makeRegistry, pattern] of cases) {
  assert.throws(
    () => validateRegistry(makeRegistry()),
    pattern,
    `expected validateRegistry to reject: ${label}`,
  );
}
assert.throws(
  () => validateRegistry(null),
  /registry/i,
  "expected rejection: non-array registry",
);

// spec() helper: defaults, completeness and eager validation.
const probeInput = {
  name: "RegistryProbe",
  description: "Registry probe component.",
  parts: ["root"],
  props: {},
  events: {},
  accessibility: "Probe accessible name source.",
  example: { label: "Probe" },
};
const probe = spec(probeInput);
assert.deepEqual(
  [...probe.targets],
  ["react", "vanilla", "html"],
  "spec() must default targets to all three modes",
);
assert.deepEqual(
  [...probe.assertions],
  ["render", "a11y", "visual", "cleanup"],
  "spec() must default to the required active assertions",
);
assert.equal(probe.form, "none");
assert.deepEqual(probe.defaults, {});
assert.deepEqual(probe.slots, []);
assert.deepEqual(probe.states, []);
assert.deepEqual(probe.methods, []);
assert.deepEqual(probe.tokens, []);
assert.deepEqual(probe.preferences, []);
validateRegistry([probe]);
assert.throws(
  () => spec({ ...probeInput, parts: [] }),
  /root/i,
  "spec() must reject missing root part",
);
assert.throws(
  () => spec({ ...probeInput, assertions: [] }),
  /assertions/i,
  "spec() must reject empty assertions",
);
assert.throws(
  () => spec({ ...probeInput, name: "registryProbe" }),
  /name/i,
  "spec() must reject non-PascalCase names",
);

console.log(
  `registry.mjs: ${registry.length} registered component(s) valid (${names.join(", ")}); ${cases.length + 4} negative cases rejected`,
);
