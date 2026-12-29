import { tests, type Topic } from "../catalog";
import { presets, profileContrast, type Style } from "../styles";
import type { Choices, Field, Value } from "./types";

type Domain = (value: unknown) => value is Value;
type StyleKey = Exclude<
  keyof Style,
  "name" | "variants" | typeof profileContrast
>;
type VariantKey = keyof NonNullable<Style["variants"]>;

const isAccent = (value: unknown): value is string =>
  typeof value === "string" && /^#[\da-f]{6}$/i.test(value);
const inRange =
  (min: number, max: number): Domain =>
  (value): value is number =>
    typeof value === "number" && value >= min && value <= max;

// These tokens interpolate between catalog stops. Index-backed tokens (tone,
// depth, density) must instead be an exact choice: fractions index no palette.
const continuous: Partial<Record<Topic, true>> = {
  bodySize: true,
  leading: true,
  tracking: true,
  buttonSize: true,
  iconWeight: true,
};
const bounds = new Map<string, readonly [number, number]>();
const fields = new Map<Field, Domain>([
  [
    "motion",
    (value): value is NonNullable<Style["motion"]> =>
      value === "system" || value === "reduced",
  ],
]);

for (const { topic, options } of tests) {
  if (topic === "style") continue;
  if (topic === "accent") {
    fields.set(topic, isAccent);
  } else if (typeof options === "number") {
    bounds.set(topic, [0, options]);
    fields.set(topic, inRange(0, options));
  } else {
    const values = new Set(
      options.map(({ patch }) =>
        topic.includes(":")
          ? patch.variants?.[topic as VariantKey]
          : patch[topic as StyleKey],
      ),
    );
    if (continuous[topic]) {
      const stops = [...values].filter(
        (value): value is number => typeof value === "number",
      );
      const range = [Math.min(...stops), Math.max(...stops)] as const;
      bounds.set(topic, range);
      fields.set(topic, inRange(...range));
    } else {
      fields.set(
        topic,
        (value): value is Value =>
          (typeof value === "string" ||
            typeof value === "number" ||
            typeof value === "boolean") &&
          values.has(value),
      );
    }
  }
}

export function isField(field: unknown): field is Field {
  return typeof field === "string" && fields.has(field);
}

export function accepts(field: Field, value: unknown): value is Value {
  return fields.get(field)?.(value) ?? false;
}

// Keep the app's identity and the anatomy of its core controls fixed.
// Owners can unlock navigation and layout treatments independently.
export const requiredLocks: Field[] = [
  "accent",
  "dark:accent",
  "font",
  "buttonStyle",
  "buttonIcon",
  "field",
  "labelPosition",
  "switchShape",
  "tabs",
  "component:Field",
  "component:Checkbox",
  "component:RadioGroup",
  "component:Select",
  "component:Combobox",
  "component:Tabs",
];
export const defaultLocks: Field[] = [
  ...requiredLocks,
  "tone",
  "navigation",
  "navActive",
  "component:Navbar",
  "badge",
  "alert",
  "inboxLayout",
];

export function flatten(style: Style): Choices {
  const choices: Choices = {};
  for (const [field, value] of Object.entries(style)) {
    if (!field.includes(":") && accepts(field, value)) choices[field] = value;
  }
  for (const [field, value] of Object.entries(style.variants ?? {})) {
    if (field.includes(":") && accepts(field, value)) choices[field] = value;
  }
  return choices;
}

export function safeStyle(style: Style): Style {
  // Clamp only a supplied dimension; absence means inherit. Leave the saved
  // personal choices untouched, and apply contrast at token resolution so the
  // same stored brand works on both light and dark surfaces.
  const safe: Style = {
    ...presets[0],
    name: style.name,
    [profileContrast]: true,
  };
  for (const [field, raw] of Object.entries(style)) {
    if (field.includes(":")) continue;
    const range = bounds.get(field);
    const value =
      range && typeof raw === "number" && Number.isFinite(raw)
        ? Math.min(range[1], Math.max(range[0], raw))
        : raw;
    if (accepts(field, value)) {
      Object.assign(safe, {
        [field]:
          field === "accent" && isAccent(value) ? value.toLowerCase() : value,
      });
    }
  }
  const variants: NonNullable<Style["variants"]> = {};
  for (const [field, value] of Object.entries(style.variants ?? {})) {
    if (
      field.includes(":") &&
      typeof value === "string" &&
      accepts(field, value)
    ) {
      variants[field as VariantKey] = value;
    }
  }
  if (Object.keys(variants).length) safe.variants = variants;
  return safe;
}
