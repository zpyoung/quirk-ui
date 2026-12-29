import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { isDarkTopic, samples, type Sample } from "../catalog";
import ChoiceComment from "../ChoiceComment";
import { pages } from "../compositions/catalog";
import { SampleView } from "../StyleTest";
import { inMode, tokens, type Style } from "../styles";
import {
  activeProfile,
  answer,
  applyChoice,
  locksFor,
  resolveStyle,
  screensFor,
} from "./model";
import {
  alternatives,
  incumbentValue,
  queueFor,
  questions,
  withChoice,
} from "./rounds";
import { supportsScreen } from "./screens";
import ScreenView from "./ScreenView";
import type {
  Field,
  Mode,
  Profile,
  ProfileProps,
  Question,
  Screen,
  Space,
} from "./types";
import "./refine.css";

const modes: { value: Mode; label: string; empty: string }[] = [
  {
    value: "all",
    label: "All topics",
    empty: "There are no editable topics in this profile.",
  },
  {
    value: "explore",
    label: "Explore alternatives",
    empty:
      "There are no previously reviewed topics with alternatives to explore.",
  },
  {
    value: "unanswered",
    label: "Unanswered topics",
    empty: "You've reviewed every editable topic.",
  },
  {
    value: "differences",
    label: "Differences from parent",
    empty: "There are no editable differences from the starting style.",
  },
  {
    value: "specific",
    label: "Specific topic",
    empty: "Select a topic to compare.",
  },
  {
    value: "light",
    label: "Light theme",
    empty: "There are no editable light-theme topics.",
  },
  {
    value: "dark",
    label: "Dark theme",
    empty: "There are no editable dark-theme topics.",
  },
];

const compositionFields: readonly Field[] = [
  "dark",
  "tone",
  "accent",
  "font",
  "headingCase",
  "tracking",
  "bodySize",
  "leading",
  "density",
  "divider",
  "depth",
  "radius",
  "buttonRadius",
  "buttonSize",
  "buttonStyle",
  "dark:canvas",
  "dark:surface",
  "dark:ink",
  "dark:muted",
  "dark:accent",
  "dark:border",
];
const compositionSamples = pages.map(
  (page): Sample => `composition:${page.name}`,
);

function compositionsFor(question: Question) {
  return compositionFields.includes(question.field)
    ? compositionSamples.filter((sample) => sample !== question.sample)
    : [];
}

type Round = {
  id: number;
  mode: Mode;
  target?: Field;
  queue: Question[];
  done: Field[];
  field?: Field;
};

function startRound(
  space: ProfileProps["space"],
  mode: Mode,
  target?: Field,
  id = 0,
): Round {
  const specific =
    mode === "specific" && target && !locksFor(space).includes(target)
      ? questions.find(({ field }) => field === target)
      : undefined;
  const queue = specific ? [specific] : queueFor(space, mode, target);
  return {
    id,
    mode,
    target: mode === "specific" ? target : undefined,
    queue,
    done: [],
    field:
      queue.find(({ field }) => field === target)?.field ?? queue[0]?.field,
  };
}

function fieldsForScreen(
  space: Space,
  profile: Profile,
  screen: Screen,
  field: Field,
): readonly Field[] {
  const fields = new Set<Field>([field]);
  let layer: Profile | undefined = profile;
  while (layer) {
    for (const answered of layer.answered) fields.add(answered);
    if (layer.screens.includes(screen)) break;
    const parentId: string | null = layer.parentId;
    layer =
      parentId === null
        ? undefined
        : space.profiles.find(({ id }) => id === parentId);
  }
  return [...fields];
}

function MotionPreview({ style, open }: { style: Style; open: boolean }) {
  const reduced = style.motion === "reduced";
  return (
    <div
      className="pf-motion-preview"
      data-reduced={reduced}
      style={tokens(style) as CSSProperties}
    >
      <strong>Project details</strong>
      <div className="pf-motion-details" data-open={open} aria-hidden={!open}>
        <div>
          <span>On track · 3 tasks remaining</span>
        </div>
      </div>
    </div>
  );
}

export default function Refine(props: ProfileProps) {
  // Profile changes must never carry an old round's pending selection into a new profile.
  return <Refinement key={props.space.activeId} {...props} />;
}

function Refinement({ space, update, dark }: ProfileProps) {
  const profile = activeProfile(space);
  const commentRef = useRef<HTMLTextAreaElement>(null);
  const [round, setRound] = useState(() => startRound(space, "all"));
  const [optionIndex, setOptionIndex] = useState(0);
  const [context, setContext] = useState("auto");
  const [previewDark, setPreviewDark] = useState<boolean>();
  const [motionOpen, setMotionOpen] = useState(false);
  const [motionReplay, setMotionReplay] = useState(0);
  const locks = new Set(locksFor(space));
  const style = useMemo(() => resolveStyle(space), [space]);
  const question = round.queue.find(({ field }) => field === round.field);
  const selectedTopic = question?.field ?? round.target;
  const locked = selectedTopic !== undefined && locks.has(selectedTopic);
  const options = question && !locked ? alternatives(question, style) : [];
  const index = options.length ? optionIndex % options.length : 0;
  const alternative = options[index];
  const candidate =
    question && alternative
      ? withChoice(style, question.field, alternative.value)
      : undefined;
  const isMotion = question?.field === "motion";
  const isAppearance = question?.field === "dark";
  const darkOnly = question ? isDarkTopic(question.field) : false;
  const lightPalette =
    question && ["tone", "accent", "depth"].includes(question.field);
  const screens = screensFor(space);
  // screensFor returns the screens from a single owner in the lineage.
  const firstScreen = screens[0];
  const screenFields = useMemo(
    () =>
      question && firstScreen
        ? fieldsForScreen(space, profile, firstScreen, question.field)
        : undefined,
    [space, profile, firstScreen, question],
  );
  const screenThemeControlled = screenFields?.includes("dark");
  const darkScreen = screenThemeControlled && (previewDark ?? style.dark);
  const maskedAccent =
    question?.field === "accent" &&
    darkScreen &&
    !!style.variants?.["dark:accent"];
  const screenOptions = useMemo(
    () =>
      screens.map((screen, i) => ({
        screen,
        id: `screen:${i}`,
        compatible:
          !!question && !maskedAccent && supportsScreen(screen, question.field),
      })),
    [screens, question, maskedAccent],
  );
  const automatic =
    screenOptions.find(({ compatible }) => compatible) ??
    screenOptions.find(({ screen }) => !screen.html && screen.image) ??
    screenOptions[0];
  const compositionNames = question ? compositionsFor(question) : [];
  const composition = compositionNames.find((sample) => sample === context);
  const explicitScreen = screenOptions.find(({ id }) => id === context);
  const previewContext =
    composition || explicitScreen || context === "sample" ? context : "auto";
  const selectedScreen = previewContext === "auto" ? automatic : explicitScreen;
  const comparisonScreen = selectedScreen?.compatible
    ? selectedScreen.screen
    : undefined;
  const sampleMotion = isMotion && !comparisonScreen;
  const showTheme =
    !isAppearance && (!comparisonScreen || screenThemeControlled);
  const defaultDark =
    round.mode === "dark" ||
    (round.mode !== "light" && (screenThemeControlled ? style.dark : dark));
  const useDark =
    darkOnly ||
    (!!comparisonScreen && question?.field === "accent" && darkScreen) ||
    (!lightPalette && (previewDark ?? defaultDark));
  const baseView = isAppearance ? style : inMode(style, useDark);
  const alternativeView =
    candidate && (isAppearance ? candidate : inMode(candidate, useDark));
  const overrode = question && Object.hasOwn(profile.changes, question.field);
  const completed = round.queue.length > 0 && !question;
  const currentValue = question && incumbentValue(question, style);
  const currentLabel =
    question?.options.find(({ value }) => value === currentValue)?.label ??
    String(currentValue ?? "Default");

  function resetPreview() {
    setOptionIndex(0);
    setMotionOpen(false);
  }

  function begin(mode: Mode, target?: Field) {
    const next = startRound(space, mode, target, round.id + 1);
    setRound(next);
    setPreviewDark(undefined);
    if (next.field !== question?.field) {
      setContext("auto");
      resetPreview();
    }
  }

  function jump(field: Field) {
    if (
      round.mode !== "specific" &&
      round.queue.some((item) => item.field === field) &&
      !round.done.includes(field)
    ) {
      setRound({ ...round, field });
      resetPreview();
      return;
    }
    begin("specific", field);
  }

  function decide(pick: "keep" | "use" | "skip") {
    if (!question || locked || (pick === "use" && !alternative)) return;
    const comment = pick === "skip" ? undefined : commentRef.current?.value;
    const topic = question.title;
    if (pick === "keep")
      update(
        answer(
          space,
          question.field,
          comment ? { topic, choice: currentLabel, comment } : undefined,
        ),
      );
    if (pick === "use" && alternative)
      update(
        applyChoice(
          space,
          question.field,
          alternative.value,
          comment ? { topic, choice: alternative.label, comment } : undefined,
        ),
      );
    const done = [...round.done, question.field];
    const current = round.queue.indexOf(question);
    const next = [
      ...round.queue.slice(current + 1),
      ...round.queue.slice(0, current),
    ].find(({ field }) => !done.includes(field));
    setRound({ ...round, done, field: next?.field });
    resetPreview();
  }

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (
        event.defaultPrevented ||
        event.repeat ||
        event.isComposing ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        event.shiftKey
      )
        return;
      const target = event.target;
      if (
        target instanceof Element &&
        target.closest(
          "input, textarea, select, [role='textbox'], [role='combobox'], [role='spinbutton'], [role='slider'], [role='dialog']",
        )
      )
        return;
      if (target instanceof HTMLElement && target.isContentEditable) return;
      if (!question || locked) return;
      if (event.key === "1") decide("keep");
      else if (event.key === "2" && alternative) decide("use");
      else if (event.key === "=") decide("skip");
      else return;
      event.preventDefault();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  function renderPreview(side: Style, title: string) {
    if (!question) return null;
    return (
      <>
        {comparisonScreen ? (
          <ScreenView
            key={isMotion ? motionReplay : undefined}
            screen={comparisonScreen}
            style={side}
            fields={screenFields}
            title={title}
          />
        ) : (
          <>
            <SampleView
              sample={composition ?? question.sample}
              style={side}
              target="react"
            />
            {sampleMotion && <MotionPreview style={side} open={motionOpen} />}
          </>
        )}
      </>
    );
  }

  return (
    <section className="pf-refine" aria-label="Refine profile">
      <div className="pf-refine-controls">
        <label className="pf-field">
          Test mode
          <select
            value={round.mode}
            onChange={(event) =>
              begin(
                event.target.value as Mode,
                selectedTopic ?? questions[0]?.field,
              )
            }
          >
            {modes.map(({ value, label }) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="pf-field">
          Topic
          <select
            value={selectedTopic ?? ""}
            onChange={(event) => jump(event.target.value)}
          >
            <option value="" disabled>
              Choose a topic
            </option>
            {questions.map(({ field, title }) => (
              <option key={field} value={field}>
                {title}
                {locks.has(field) ? " (locked)" : ""}
              </option>
            ))}
          </select>
        </label>
        {question && !locked && (
          <>
            <label className="pf-field">
              Preview context
              <select
                value={previewContext}
                onChange={(event) => setContext(event.target.value)}
              >
                <option value="auto">
                  {automatic
                    ? `Auto: ${automatic.screen.name}${automatic.compatible ? "" : " (reference)"}`
                    : "Auto: topic sample"}
                </option>
                <option value="sample">
                  Topic sample: {samples[question.sample]}
                </option>
                {screenOptions.map(({ screen, id, compatible }) => (
                  <option key={id} value={id}>
                    {screen.name}
                    {compatible ? "" : " (reference)"}
                  </option>
                ))}
                {compositionNames.map((sample) => (
                  <option key={sample} value={sample}>
                    {samples[sample]}
                  </option>
                ))}
              </select>
            </label>
            {showTheme && (
              <label className="pf-field">
                Preview theme
                <select
                  value={useDark ? "dark" : "light"}
                  disabled={darkOnly || lightPalette}
                  onChange={(event) =>
                    setPreviewDark(event.target.value === "dark")
                  }
                >
                  <option value="light">Light</option>
                  <option value="dark">Dark</option>
                </select>
              </label>
            )}
          </>
        )}
      </div>

      {!!round.queue.length && (
        <div className="pf-refine-progress">
          <progress
            aria-label="Round progress"
            value={round.done.length}
            max={round.queue.length}
          />
          <span aria-live="polite">
            {round.done.length} of {round.queue.length} topics visited
          </span>
        </div>
      )}

      {locked ? (
        <div className="pf-card pf-refine-status" role="status">
          <h3>
            {questions.find(({ field }) => field === selectedTopic)?.title} is
            locked
          </h3>
          <p className="pf-note">
            This profile inherits this choice from its parent. Pick an editable
            topic to continue.
          </p>
        </div>
      ) : !question ? (
        <div className="pf-card pf-refine-status" role="status">
          <h3>{completed ? "Round complete" : "No topics in this round"}</h3>
          <p className="pf-note">
            {completed
              ? "Your choices are saved to this profile. Skipped topics are left unchanged."
              : modes.find(({ value }) => value === round.mode)?.empty}
          </p>
          {completed && (
            <button
              type="button"
              className="pf-btn"
              onClick={() => begin(round.mode, round.target)}
            >
              Start another round
            </button>
          )}
        </div>
      ) : (
        <>
          <div
            className="pf-refine-heading"
            aria-live="polite"
            aria-atomic="true"
          >
            <p className="pf-note">{question.title}</p>
            <h3>{question.question}</h3>
          </div>
          {isMotion && (
            <div className="pf-row pf-refine-tools">
              <button
                type="button"
                className="pf-btn"
                aria-pressed={sampleMotion ? motionOpen : undefined}
                onClick={() => {
                  if (sampleMotion) setMotionOpen(!motionOpen);
                  else setMotionReplay((replay) => replay + 1);
                }}
              >
                {sampleMotion && motionOpen
                  ? "Hide motion sample"
                  : "Play motion sample"}
              </button>
              <span className="pf-note">
                Both previews honor your device's reduced-motion setting.
              </span>
            </div>
          )}
          <ChoiceComment
            key={JSON.stringify([
              round.id,
              question.field,
              currentValue,
              profile.changes[question.field],
              alternative?.value,
            ])}
            inputRef={commentRef}
          />
          <div className="pf-refine-pair">
            <div className="pf-card pf-refine-side">
              <div className="pf-refine-label">
                <strong>Current winner</strong>
                <span>{currentLabel}</span>
              </div>
              {renderPreview(baseView, "Current winner")}
              <button
                type="button"
                className="pf-btn pf-refine-pick"
                aria-keyshortcuts="1"
                onClick={() => decide("keep")}
              >
                Keep current <kbd aria-hidden="true">1</kbd>
              </button>
            </div>
            <div className="pf-card pf-refine-side">
              <div className="pf-refine-label">
                <strong>
                  Alternative
                  {options.length > 1
                    ? ` ${index + 1} of ${options.length}`
                    : ""}
                </strong>
                <span>{alternative?.label}</span>
              </div>
              {alternativeView ? (
                renderPreview(alternativeView, "Alternative")
              ) : (
                <p className="pf-note pf-refine-empty">
                  There are no other choices available for this topic.
                </p>
              )}
              <button
                type="button"
                className="pf-btn pf-primary pf-refine-pick"
                disabled={!alternative}
                aria-keyshortcuts="2"
                onClick={() => decide("use")}
              >
                Use alternative <kbd aria-hidden="true">2</kbd>
              </button>
            </div>
          </div>
          <div className="pf-row pf-refine-tools">
            <button
              type="button"
              className="pf-btn"
              disabled={options.length < 2}
              onClick={() => {
                setOptionIndex((index + options.length - 1) % options.length);
                setMotionOpen(false);
              }}
            >
              Previous alternative
            </button>
            <button
              type="button"
              className="pf-btn"
              disabled={options.length < 2}
              onClick={() => {
                setOptionIndex((index + 1) % options.length);
                setMotionOpen(false);
              }}
            >
              Next alternative
            </button>
            <button
              type="button"
              className="pf-btn"
              aria-keyshortcuts="="
              onClick={() => decide("skip")}
            >
              Skip <kbd aria-hidden="true">=</kbd>
            </button>
            <button
              type="button"
              className="pf-btn"
              disabled={!overrode}
              onClick={() => {
                update(applyChoice(space, question.field, undefined));
                resetPreview();
              }}
            >
              Reset to parent
            </button>
          </div>
          {selectedScreen && !selectedScreen.compatible && (
            <div className="pf-card pf-refine-reference">
              <h4>App reference: {selectedScreen.screen.name}</h4>
              <p className="pf-note">
                Compare the options above. This reference stays unchanged.
              </p>
              <ScreenView
                screen={selectedScreen.screen}
                style={baseView}
                title="App reference"
              />
            </div>
          )}
        </>
      )}
    </section>
  );
}
