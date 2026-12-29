/**
 * Shared component contract for every Quirk UI widget.
 *
 * A ComponentSpec is the single machine-checked record of a component's
 * public surface: parts, props, defaults, slots, states, events, methods,
 * accessible-name source, form behavior, tokens and preferences. Renderer
 * packages (React, vanilla, HTML) and the test fixtures are generated from,
 * or checked against, these records. The records themselves live next to
 * each widget in `core/widgets/<slug>.ts` as `<slug>Specs` and are collected
 * into `registry` by the build generator; they are never duplicated here.
 */

export type Target = "react" | "vanilla" | "html";

export interface ComponentSpec {
  /** PascalCase public name; also the `data-q-component` value. */
  name: string;
  description: string;
  /** Consumption modes the component ships. Shipped specs list all three. */
  targets: readonly Target[];
  /** Part names rendered as `data-q-part`; always includes `"root"`. */
  parts: readonly string[];
  /** Public prop/option names mapped to a short type/description string. */
  props: Record<string, string>;
  /** Default values for props (JSON-safe where the prop is). */
  defaults: Record<string, unknown>;
  /** Named slots a consumer may fill. */
  slots: readonly string[];
  /** State names exposed through `data-state` and ARIA attributes. */
  states: readonly string[];
  /** Event/callback names mapped to a payload description. `{}` when static. */
  events: Record<string, string>;
  /** Imperative method names (vanilla handle methods / React ref API). */
  methods: readonly string[];
  /** Where the accessible name comes from (prop, content, aria-label, ...). */
  accessibility: string;
  /** Form participation: `"none"`, `"native"` or a short description. */
  form: string;
  /** CSS custom-property tokens the component's styles consume. */
  tokens: readonly string[];
  /** Saved style-preference keys that affect this component. */
  preferences: readonly string[];
  /** JSON-safe example props shared verbatim across all three targets. */
  example: Record<string, unknown>;
  /**
   * Active fixture assertions for this component. Every shipped spec must
   * declare `render`, `a11y`, `visual` and `cleanup` (the generic fixture
   * suite) and may add further assertions such as `keyboard`.
   */
  assertions: readonly string[];
}

/** Input accepted by {@link spec}; `targets` is always all three modes. */
export interface SpecInput {
  name: string;
  description: string;
  parts: readonly string[];
  props: Record<string, string>;
  events: Record<string, string>;
  accessibility: string;
  example: Record<string, unknown>;
  defaults?: Record<string, unknown>;
  slots?: readonly string[];
  states?: readonly string[];
  methods?: readonly string[];
  form?: string;
  tokens?: readonly string[];
  preferences?: readonly string[];
  assertions?: readonly string[];
}

export const TARGETS: readonly Target[] = ["react", "vanilla", "html"];

/** Assertions every shipped spec must declare as active. */
export const REQUIRED_ASSERTIONS: readonly string[] = [
  "render",
  "a11y",
  "visual",
  "cleanup",
];

/** Default assertion set applied by {@link spec} when none is given. */
export const DEFAULT_ASSERTIONS: readonly string[] = [...REQUIRED_ASSERTIONS];

const NAME_PATTERN = /^[A-Z][A-Za-z0-9]*$/;
const ASSERTION_PATTERN = /^[a-z][a-z0-9-]*$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "";
}

function isJsonSafe(value: unknown, stack: Set<object>): boolean {
  if (
    value === null ||
    typeof value === "string" ||
    typeof value === "boolean"
  ) {
    return true;
  }
  if (typeof value === "number") return Number.isFinite(value);
  if (typeof value !== "object") return false;
  if (stack.has(value)) return false;
  if (Array.isArray(value)) {
    stack.add(value);
    const ok = value.every((item) => isJsonSafe(item, stack));
    stack.delete(value);
    return ok;
  }
  const prototype: unknown = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) return false;
  stack.add(value);
  const ok = Object.values(value).every((item) => isJsonSafe(item, stack));
  stack.delete(value);
  return ok;
}

type Fail = (message: string) => void;

function checkStringList(fail: Fail, label: string, value: unknown): void {
  if (!Array.isArray(value)) {
    fail(`${label} must be an array of strings`);
    return;
  }
  if (!value.every(isNonEmptyString)) {
    fail(`${label} must contain only non-empty strings`);
  }
  if (new Set(value).size !== value.length) {
    fail(`${label} must not contain duplicate entries`);
  }
}

function checkDescriptions(fail: Fail, label: string, value: unknown): void {
  if (!isRecord(value)) {
    fail(`${label} must be an object mapping names to descriptions`);
    return;
  }
  for (const [key, description] of Object.entries(value)) {
    if (!isNonEmptyString(key) || key.trim() !== key) {
      fail(`${label} keys must be non-empty strings without surrounding space`);
    }
    if (!isNonEmptyString(description)) {
      fail(`${label}.${key || "?"} must have a non-empty description string`);
    }
  }
}

function collectSpecErrors(value: unknown, fallback: string): string[] {
  const errors: string[] = [];
  if (!isRecord(value)) {
    return [`${fallback}: component spec must be an object`];
  }
  const who = isNonEmptyString(value.name) ? value.name : fallback;
  const fail: Fail = (message) => errors.push(`${who}: ${message}`);

  if (typeof value.name !== "string" || !NAME_PATTERN.test(value.name)) {
    fail(
      `name must be a non-empty PascalCase string (the data-q-component value)`,
    );
  }
  for (const field of ["description", "accessibility", "form"] as const) {
    if (!isNonEmptyString(value[field])) {
      fail(`${field} must be a non-empty string`);
    }
  }

  // Target completeness: a shipped component serves all three modes.
  if (!Array.isArray(value.targets)) {
    fail(`targets must be an array containing exactly ${TARGETS.join(", ")}`);
  } else {
    if (value.targets.some((t) => !TARGETS.includes(t as Target))) {
      fail(
        `targets contains an unknown target; expected exactly ${TARGETS.join(", ")}`,
      );
    }
    if (new Set(value.targets).size !== value.targets.length) {
      fail("targets must not contain duplicate entries");
    }
    for (const target of TARGETS) {
      if (!value.targets.includes(target)) {
        fail(
          `targets is missing "${target}"; shipped components must support react, vanilla and html`,
        );
      }
    }
  }

  // Parts: always a list containing "root", never duplicated.
  checkStringList(fail, "parts", value.parts);
  if (Array.isArray(value.parts) && value.parts.length === 0) {
    fail("parts must not be empty");
  }
  if (!Array.isArray(value.parts) || !value.parts.includes("root")) {
    fail(`parts must include "root"`);
  }

  checkDescriptions(fail, "props", value.props);
  checkDescriptions(fail, "events", value.events);

  if (!isRecord(value.defaults)) {
    fail("defaults must be an object");
  }

  for (const label of [
    "slots",
    "states",
    "methods",
    "tokens",
    "preferences",
  ] as const) {
    checkStringList(fail, label, value[label]);
  }

  if (!isRecord(value.example)) {
    fail("example must be a JSON-safe props object shared across all targets");
  } else if (!isJsonSafe(value.example, new Set())) {
    fail(
      "example must be JSON-safe (plain objects, arrays, strings, finite numbers, booleans, null; no functions or undefined)",
    );
  }

  // Active assertions: the generic fixture suite must cover every component.
  if (!Array.isArray(value.assertions) || value.assertions.length === 0) {
    fail(
      `assertions must be a non-empty array of active assertions including ${REQUIRED_ASSERTIONS.join(", ")}`,
    );
  } else {
    checkStringList(fail, "assertions", value.assertions);
    if (
      value.assertions.some(
        (a) => typeof a !== "string" || !ASSERTION_PATTERN.test(a),
      )
    ) {
      fail(
        "assertions entries must be kebab-case names such as render, a11y, visual, cleanup",
      );
    }
    for (const required of REQUIRED_ASSERTIONS) {
      if (!value.assertions.includes(required)) {
        fail(`assertions is missing required active assertion "${required}"`);
      }
    }
  }

  return errors;
}

/** Validate one spec, throwing an Error listing every problem found. */
export function validateSpec(component: ComponentSpec): void {
  const errors = collectSpecErrors(component, "unnamed component");
  if (errors.length > 0) throw new Error(errors.join("\n"));
}

/**
 * Validate a whole registry: every entry must be a valid spec, names must
 * be unique, and the registry must not be empty. Throws on invalid input.
 */
export function validateRegistry(registry: readonly ComponentSpec[]): void {
  if (!Array.isArray(registry)) {
    throw new Error("registry must be an array of component specs");
  }
  if (registry.length === 0) {
    throw new Error(
      "registry must contain at least one component spec (empty registry)",
    );
  }
  const errors: string[] = [];
  const seen = new Map<string, number>();
  registry.forEach((entry, index) => {
    errors.push(...collectSpecErrors(entry, `spec at index ${index}`));
    const name =
      isRecord(entry) && typeof entry.name === "string" ? entry.name : "";
    if (name) {
      const key = name.toLowerCase();
      if (seen.has(key)) {
        errors.push(`${name}: duplicate component name in registry`);
      } else {
        seen.set(key, index);
      }
    }
  });
  if (errors.length > 0) {
    throw new Error(`Invalid component registry:\n${errors.join("\n")}`);
  }
}

/**
 * Build the shipped registry from the per-widget spec lists: strictly
 * validated as a whole (see {@link validateRegistry} — every entry valid,
 * names unique, never empty) and returned as a fresh array. The generated
 * registry call site carries a PURE annotation from the build so
 * tree-shakers can drop the whole registration — and the `spec()` calls
 * behind it — whenever a consumer does not import `registry`.
 */
export function createRegistry(
  specs: readonly ComponentSpec[],
): ComponentSpec[] {
  validateRegistry(specs);
  return [...specs];
}

/**
 * Build a validated, frozen ComponentSpec. `targets` is always all three
 * consumption modes; omitted collections default to empty, `form` to
 * `"none"` and `assertions` to the required generic fixture suite.
 */
export function spec(input: SpecInput): ComponentSpec {
  const result: ComponentSpec = {
    name: input.name,
    description: input.description,
    targets: Object.freeze([...TARGETS]),
    parts: Object.freeze([...(input.parts ?? [])]),
    props: Object.freeze({ ...(input.props ?? {}) }),
    defaults: Object.freeze({ ...(input.defaults ?? {}) }),
    slots: Object.freeze([...(input.slots ?? [])]),
    states: Object.freeze([...(input.states ?? [])]),
    events: Object.freeze({ ...(input.events ?? {}) }),
    methods: Object.freeze([...(input.methods ?? [])]),
    accessibility: input.accessibility,
    form: input.form ?? "none",
    tokens: Object.freeze([...(input.tokens ?? [])]),
    preferences: Object.freeze([...(input.preferences ?? [])]),
    example: Object.freeze({ ...(input.example ?? {}) }),
    assertions: Object.freeze([...(input.assertions ?? DEFAULT_ASSERTIONS)]),
  };
  validateSpec(result);
  return Object.freeze(result);
}
