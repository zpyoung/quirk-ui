import { isDarkTopic, tests, type Test } from "../catalog";
import { darkStudies } from "../dark";
import { presets, tokens, type Style } from "../styles";
import { activeProfile, inheritedStyle, locksFor, resolveStyle } from "./model";
import { accepts, safeStyle } from "./policy";
import type { Field, Mode, Question, Space, Value } from "./types";

const darkByField = new Map<Field, (typeof darkStudies)[number]>(
  darkStudies.map((study) => [study.topic, study]),
);

type StyleKey = Exclude<keyof Style, "name" | "variants">;
type VariantKey = keyof NonNullable<Style["variants"]>;

function valueAt(style: Partial<Style>, field: Field) {
  return field.includes(":")
    ? style.variants?.[field as VariantKey]
    : style[field as StyleKey];
}

function optionsFor({ options, topic }: Test): Question["options"] {
  if (typeof options === "number") {
    return Array.from({ length: options + 1 }, (_, value) => ({
      value,
      label: `${value}px`,
    }));
  }
  return options.flatMap(({ patch, label }) => {
    const value = valueAt(patch, topic);
    return value === undefined ? [] : [{ value, label }];
  });
}

export const questions: Question[] = [
  ...tests
    .filter(({ topic }) => topic !== "style")
    .map((test) => ({
      field: test.topic,
      title: test.title,
      question: test.question,
      sample: test.sample,
      options: optionsFor(test),
    })),
  {
    field: "motion",
    title: "Motion",
    question: "Should transitions follow your device setting or stay reduced?",
    sample: "component:Accordion",
    options: [
      { value: "system", label: "Device setting" },
      { value: "reduced", label: "Always reduce motion" },
    ],
  },
];

// Most controls and studies render the first catalog look when unset. These
// defaults differ from the first option or are calculated by the renderer.
const optionalDefaults: Partial<Record<StyleKey, Value>> = {
  bodySize: 16,
  buttonSize: 44,
  iconWeight: 1.8,
  leading: 1.6,
  tracking: -0.035,
};

function renderedValue(question: Question, style: Style): Value | undefined {
  const { field } = question;
  const dark = darkByField.get(field);
  if (dark) {
    // Some palette roles start from a theme token instead of a catalog option.
    return tokens(style.dark ? style : { ...style, dark: true })[dark.token];
  }
  const value = valueAt(style, field);
  if (accepts(field, value)) return value;
  if (field === "buttonRadius") return style.radius * 0.72;
  return (
    optionalDefaults[field as StyleKey] ??
    valueAt(presets[0], field) ??
    question.options[0]?.value
  );
}

export function incumbentValue(
  question: Question,
  style: Style,
): Value | undefined {
  const rendered = renderedValue(question, style);
  const dark = darkByField.get(question.field);
  return (
    dark?.options.find(([, , token]) => token === rendered)?.[0] ?? rendered
  );
}

export function withChoice(style: Style, field: Field, value: Value): Style {
  if (!accepts(field, value)) return style;
  return safeStyle(
    field.includes(":")
      ? { ...style, variants: { ...style.variants, [field]: value } }
      : { ...style, [field]: value },
  );
}

function changesPreview(
  question: Question,
  style: Style,
  incumbent: Value | undefined,
  value: Value,
) {
  const { field } = question;
  if (valueAt(style, field) === value || !accepts(field, value)) return false;
  const proposed = withChoice(style, field, value);
  // Do not label a preview with the requested value if safety policy replaced it.
  return (
    valueAt(proposed, field) === value &&
    renderedValue(question, proposed) !== incumbent
  );
}

export function alternatives(
  question: Question,
  style: Style,
): Question["options"] {
  const current = safeStyle(style);
  const incumbent = renderedValue(question, current);
  return question.options.filter(({ value }) =>
    changesPreview(question, current, incumbent, value),
  );
}

export function queueFor(space: Space, mode: Mode, field?: Field): Question[] {
  const profile = activeProfile(space);
  const style = resolveStyle(space);
  const locked = new Set(locksFor(space));
  const reviewed = new Set(profile.answered);
  const parent = mode === "differences" ? inheritedStyle(space) : undefined;
  const known = new Set<Field>();
  if (mode === "explore") {
    for (let layer: typeof profile | undefined = profile; layer;) {
      for (const id of layer.answered) known.add(id);
      for (const id of Object.keys(layer.changes)) known.add(id);
      const parentId: string | null = layer.parentId;
      layer =
        parentId === null
          ? undefined
          : space.profiles.find(({ id }) => id === parentId);
    }
  }

  return questions.filter((question) => {
    const id = question.field;
    if (locked.has(id)) return false;
    if (mode === "specific" && field !== id) return false;
    if (mode === "light" && isDarkTopic(id)) return false;
    if (mode === "dark" && !isDarkTopic(id)) return false;
    if (
      mode === "unanswered" &&
      (reviewed.has(id) || Object.hasOwn(profile.changes, id))
    )
      return false;
    if (mode === "explore" && !known.has(id)) return false;
    if (parent && !Object.hasOwn(profile.changes, id)) return false;
    const incumbent = renderedValue(question, style);
    if (parent && renderedValue(question, parent) === incumbent) return false;
    return question.options.some(({ value }) =>
      changesPreview(question, style, incumbent, value),
    );
  });
}
