import { pageByName } from "../compositions/catalog";
import { registry } from "../core";
import { studies, studyById, studyId, type StudyId } from "../lab/studies";
import {
  inMode,
  pairedPropsFor,
  profileContrast,
  tokens,
  type Style,
} from "../styles";
import { activeProfile, locksFor, resolveStyle, screensFor } from "./model";
import { accepts, flatten, isField, requiredLocks, safeStyle } from "./policy";
import { cleanScreen } from "./screens";
import type {
  Bundle,
  Choices,
  Field,
  NewProfile,
  Screen,
  Space,
} from "./types";

// The flat list is portable as an imported app's lock list. Keep the two
// sources separate too: an app may set rules that don't apply to itself.
type PortableBundle = Bundle & {
  constraints: { effectiveLocks: Field[]; childLocks: Field[] };
};

type TokenSet = Bundle["tokens"]["light"];

function themeTokens(style: Style, dark: boolean): TokenSet {
  const result: TokenSet = {};
  for (const [key, value] of Object.entries(tokens(inMode(style, dark)))) {
    if (value !== undefined) result[key] = value;
  }
  result["--motion"] = style.motion ?? "system";
  return result;
}

function cssFor(theme: Bundle["tokens"], reduce: boolean): string {
  function declaration(
    selector: string,
    values: TokenSet,
    scheme: string,
  ): string {
    const vars = Object.entries(values).map(
      ([key, value]) => `  ${key}: ${value};`,
    );
    return [selector + " {", `  color-scheme: ${scheme};`, ...vars, "}"].join(
      "\n",
    );
  }
  const reduced = [
    ":where(.q-ui, .q-ui *), :where(.q-ui, .q-ui *)::before, :where(.q-ui, .q-ui *)::after {",
    "  animation: none !important;",
    "  transition: none !important;",
    "  scroll-behavior: auto !important;",
    "}",
  ].join("\n");
  const light = { ...theme.light };
  for (const key of Object.keys(theme.dark)) {
    if (
      !Object.hasOwn(light, key) &&
      !["--danger", "--positive", "--warning", "--on-tone"].includes(key)
    ) {
      light[key] = "initial";
    }
  }
  return [
    declaration(
      ':root, .q-ui:not(:where(.q-ui .q-ui)), [data-theme="light"], .q-ui[data-theme="light"]',
      light,
      "light",
    ),
    declaration(
      '[data-theme="dark"], .q-ui[data-theme="dark"]:not(.q-overlay-host), :root[data-theme="dark"] .q-ui:not(:where(.q-ui .q-ui, [data-theme]))',
      theme.dark,
      "dark",
    ),
    reduce
      ? reduced
      : `@media (prefers-reduced-motion: reduce) {\n${reduced}\n}`,
    "",
  ].join("\n\n");
}

function componentOpinions(
  style: Style,
  choices: Choices,
): Bundle["components"] {
  const paired = pairedPropsFor(style);
  return Object.fromEntries(
    registry.map((spec) => {
      const id: StudyId = `component:${spec.name}`;
      const options = studyById.get(id)?.options;
      const preference = style.variants?.[id];
      const selected =
        options?.find((option) => option.id === preference) ?? options?.[0];
      const profileProps =
        spec.name === "Button"
          ? paired.button
          : spec.name === "TextField"
            ? { labelPosition: paired.textField.labelPosition }
            : undefined;
      return [
        spec.name,
        {
          defaults: spec.defaults,
          profileProps: { ...profileProps, ...selected?.props },
          ...(selected ? { variant: selected.id, variants: options } : {}),
          preferences: Object.fromEntries(
            spec.preferences.flatMap((field) =>
              Object.hasOwn(choices, field) ? [[field, choices[field]]] : [],
            ),
          ),
          tokens: spec.tokens,
          accessibility: spec.accessibility,
          states: spec.states,
          events: spec.events,
        },
      ];
    }),
  );
}

function compositionOpinions(style: Style): Bundle["compositions"] {
  return Object.fromEntries(
    studies.flatMap((study) => {
      const id = studyId(study);
      if (!id.startsWith("composition:")) return [];
      const index = Math.max(
        0,
        study.options.findIndex((option) => option.id === style.variants?.[id]),
      );
      const page = pageByName.get(study.name);
      return [
        [
          study.name,
          {
            title: study.title,
            layout: study.options[index].id,
            options: study.options,
            parts: study.parts?.map(({ slot, component, props }) => ({
              slot,
              component,
              props,
            })),
            ...(page && {
              summary: page.summary,
              note: page.layoutNotes[index],
              rules: page.rules,
            }),
          },
        ],
      ];
    }),
  );
}

export function makeBundle(space: Space): PortableBundle {
  const profile = activeProfile(space);
  const style = safeStyle(resolveStyle(space));
  const choices = flatten(style);
  const effectiveLocks = locksFor(space);
  const childLockSet = new Set<Field>();
  if (profile.kind === "app") {
    for (const field of requiredLocks) childLockSet.add(field);
    for (let ancestor: typeof profile | undefined = profile; ancestor;) {
      if (ancestor.kind === "app") {
        for (const field of ancestor.locks) childLockSet.add(field);
      }
      const parentId: string | null = ancestor.parentId;
      ancestor =
        parentId === null
          ? undefined
          : space.profiles.find(({ id }) => id === parentId);
    }
  }
  const childLocks = [...childLockSet];
  const theme = {
    light: themeTokens(style, false),
    dark: themeTokens(style, true),
  };
  const { [profileContrast]: _contrast, ...portableStyle } = style;
  return {
    format: "quirk-design/1",
    name: profile.name,
    kind: profile.kind,
    style: portableStyle,
    overrides: profile.changes,
    locks: [...new Set([...effectiveLocks, ...childLocks])],
    constraints: { effectiveLocks, childLocks },
    screens: screensFor(space),
    tokens: theme,
    css: cssFor(theme, style.motion === "reduced"),
    components: componentOpinions(style, choices),
    compositions: compositionOpinions(style),
    interactions: [
      "Keep the widgets’ native keyboard behavior, focus indicators and accessible names. Use their own state and event APIs.",
      "Keep form labels visible and associate validation feedback with its input. A pending action should not submit twice.",
      "Return focus to the opener after dismissing a dialog. Keep selection, errors and status distinguishable without relying on color alone.",
      style.motion === "reduced"
        ? "Keep motion off, including JavaScript-driven autoplay and smooth scrolling."
        : "Honor prefers-reduced-motion, including for JavaScript-driven autoplay and smooth scrolling.",
    ],
    instructions: [
      "Use the resolved style in this package. Overrides show what this profile set locally; they are not a complete theme.",
      "Load the exported CSS after the Quirk UI stylesheet. Set data-theme to light or dark on the document root or the QuirkProvider root. Read colors from the tokens, not the screenshots.",
      "Start with each widget’s defaults, then use its profileProps for the chosen look. Follow the selected layout and rules for the relevant composition. Screens are visual references, not executable app code.",
      "Do not change effectiveLocks when adapting this profile. Keep childLocks fixed when building user themes for this app.",
    ].join("\n\n"),
  };
}

function invalid(part: string): never {
  throw new Error(`Invalid design package: ${part}.`);
}

function record(value: unknown, part: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null) invalid(part);
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) invalid(part);
  const own: Record<string, unknown> = Object.create(null);
  for (const key of Reflect.ownKeys(value)) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (
      typeof key !== "string" ||
      key === "__proto__" ||
      key === "constructor" ||
      key === "prototype" ||
      !descriptor?.enumerable ||
      !Object.hasOwn(descriptor, "value")
    )
      invalid(part);
    own[key] = descriptor.value;
  }
  return own;
}

function array(value: unknown, part: string): unknown[] {
  if (
    !Array.isArray(value) ||
    Object.getPrototypeOf(value) !== Array.prototype ||
    Reflect.ownKeys(value).length !== value.length + 1
  )
    invalid(part);
  for (let i = 0; i < value.length; i++) {
    const descriptor = Object.getOwnPropertyDescriptor(value, i);
    if (!descriptor?.enumerable || !Object.hasOwn(descriptor, "value"))
      invalid(part);
  }
  return value;
}

function lockList(value: unknown): Field[] {
  return array(value, "locks").map((key) => {
    if (!isField(key)) invalid("locks");
    return key;
  });
}

function validateChoices(value: unknown): void {
  for (const [field, choice] of Object.entries(record(value, "overrides"))) {
    if (!accepts(field, choice)) invalid(`override ${field}`);
  }
}

function decodeStyle(value: unknown): Style {
  const style = record(value, "style");
  for (const key of [
    "name",
    "font",
    "accent",
    "radius",
    "density",
    "depth",
    "dark",
    "tone",
  ]) {
    if (!Object.hasOwn(style, key)) invalid(`style ${key}`);
  }
  if (typeof style.name !== "string" || !style.name.trim())
    invalid("style name");
  for (const [field, choice] of Object.entries(style)) {
    if (field === "name") continue;
    if (field === "variants") {
      for (const [id, variant] of Object.entries(
        record(choice, "style variants"),
      )) {
        if (
          (!id.startsWith("dark:") &&
            !id.startsWith("composition:") &&
            !id.startsWith("component:")) ||
          !accepts(id, variant)
        )
          invalid(`style variant ${id}`);
      }
    } else if (field.includes(":") || !accepts(field, choice))
      invalid(`style ${field}`);
  }
  return safeStyle(style as Style);
}

function decodeScreen(value: unknown): Screen {
  const screen = record(value, "screen");
  const { name, width, height, html, css, image } = screen;
  if (
    Object.keys(screen).some(
      (key) =>
        !["name", "width", "height", "html", "css", "image"].includes(key),
    ) ||
    typeof name !== "string" ||
    !name.trim() ||
    typeof width !== "number" ||
    !Number.isFinite(width) ||
    width <= 0 ||
    typeof height !== "number" ||
    !Number.isFinite(height) ||
    height <= 0 ||
    (html !== undefined && typeof html !== "string") ||
    (css !== undefined && typeof css !== "string") ||
    (image !== undefined && typeof image !== "string") ||
    (!html && !image)
  )
    invalid("screen");
  return cleanScreen({ name, width, height, html, css, image });
}

export function fromBundle(input: unknown): NewProfile {
  const pack = record(input, "expected an object");
  if (pack.format !== "quirk-design/1") invalid("unsupported format");
  const { name, kind } = pack;
  if (
    typeof name !== "string" ||
    !name.trim() ||
    name.trim().length > 80 ||
    (kind !== "personal" && kind !== "app" && kind !== "user")
  )
    invalid("profile identity");
  const style = decodeStyle(pack.style);
  validateChoices(pack.overrides);
  const locks = new Set(lockList(pack.locks));
  if (pack.constraints !== undefined) {
    const constraints = record(pack.constraints, "constraints");
    for (const key of lockList(constraints.effectiveLocks)) locks.add(key);
    for (const key of lockList(constraints.childLocks)) locks.add(key);
  }
  // Derived agent material is not imported into the workspace. Check the
  // envelope, then regenerate it on export from policy-checked choices.
  const theme = record(pack.tokens, "tokens");
  for (const mode of ["light", "dark"]) {
    for (const [key, value] of Object.entries(
      record(theme[mode], `${mode} tokens`),
    )) {
      if (
        !/^--[a-z][a-z0-9-]*$/.test(key) ||
        (typeof value !== "string" &&
          !(typeof value === "number" && Number.isFinite(value)))
      )
        invalid(`${mode} token`);
    }
  }
  for (const section of ["components", "compositions"]) {
    for (const [key, entry] of Object.entries(record(pack[section], section))) {
      record(entry, `${section} entry ${key}`);
    }
  }
  if (
    typeof pack.css !== "string" ||
    typeof pack.instructions !== "string" ||
    array(pack.interactions, "interactions").some(
      (value) => typeof value !== "string",
    )
  )
    invalid("agent material");
  return {
    name: name.trim(),
    kind: "app",
    parentId: null,
    changes: flatten(style),
    locks: [...locks],
    screens: array(pack.screens, "screens").map(decodeScreen),
  };
}

export async function downloadBundle(bundle: Bundle): Promise<void> {
  let output: Bundle & { reference?: Screen } = bundle;
  if (!bundle.screens.some((screen) => screen.image)) {
    // Capture loads the React preview and browser styles. Importing or building
    // a package in Node must not load that browser-only entry point.
    const { captureReference } = await import("./capture");
    const reference = await captureReference(safeStyle(bundle.style));
    output = bundle.screens.length
      ? // The generated sample is not an app snapshot. Keep it outside the
        // editable screen list so six HTML snapshots can all be reimported.
        { ...bundle, reference }
      : { ...bundle, screens: [reference] };
  }
  const blob = new Blob([JSON.stringify(output, null, 2) + "\n"], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "profile.json";
  try {
    document.body.append(link);
    link.click();
  } finally {
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1_000);
  }
}
