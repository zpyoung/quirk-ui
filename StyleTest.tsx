import { useEffect, useRef, useState, type CSSProperties } from "react";
import {
  ArrowRight,
  Bell,
  Blocks,
  Calendar,
  ChartNoAxesCombined,
  Check,
  ChevronDown,
  Circle,
  Component,
  Download,
  Eye,
  EyeOff,
  Inbox as InboxIcon,
  Keyboard,
  Layers,
  LayoutGrid,
  Moon,
  MousePointerClick,
  Palette,
  RotateCcw,
  Route,
  ScanEye,
  Search,
  SlidersHorizontal,
  Sparkles,
  Type,
  X,
} from "lucide-react";
import {
  allTopics,
  canUndo,
  continueDark,
  continueNew,
  currentTrial,
  mergeStyle,
  start,
  undo,
  type Session,
  type PickSide,
} from "./trials";
import { Button, TextField } from "@zpyoung/quirk-ui";
import { Progress } from "./ui";
import { createButton, createTextField } from "@zpyoung/quirk-vanilla";
import {
  buttonVariantFor,
  inMode,
  labelPositionFor,
  tokens,
  type Style,
} from "./styles";
import Specimen from "./Specimen";
import Flowchart from "./Flowchart";
import ChoiceComment, { ChoiceComments } from "./ChoiceComment";
import {
  groups,
  isDarkTopic,
  samples,
  testsById,
  type LegacySample,
  type Sample,
  type Topic,
} from "./catalog";
import { ControlSample } from "./Components";
import Inbox from "./Inbox";
import Insights from "./Insights";
import StudyPreview from "./lab/StudyPreview";
import { isStudyId } from "./lab/studies";
import { pageByName } from "./compositions/catalog";
import "./test.css";

const groupIcons = {
  "Look and feel": Palette,
  Typography: Type,
  Surfaces: Layers,
  Buttons: MousePointerClick,
  Controls: SlidersHorizontal,
  Inbox: InboxIcon,
  Analytics: ChartNoAxesCombined,
  Flowchart: Route,
  Layout: LayoutGrid,
  Charts: ChartNoAxesCombined,
  Compositions: Blocks,
  Components: Component,
  Feedback: Bell,
  Forms: Keyboard,
  Inputs: Keyboard,
  Pickers: Calendar,
  Navigation: Route,
  Layers: Layers,
  Overlays: Layers,
  Panels: Component,
  Actions: MousePointerClick,
  "Dark mode": Moon,
};
const fallbackGroupIcon = Sparkles;
const sampleChoices = Object.keys(samples) as Sample[];
const contexts: LegacySample[] = [
  "workspace",
  "inbox",
  "insights",
  "flowchart",
];
export type PreviewTarget = "react" | "vanilla" | "both";

// Full-page compositions are a single React app, not a React/vanilla
// pair, so they have no preview target to choose. Legacy samples and
// smaller composition studies keep the target selector.
function isFullPageSample(sample: string): boolean {
  return pageByName.has(sample.replace(/^(component|composition):/, ""));
}

function TargetSelector({
  value,
  onChange,
}: {
  value: PreviewTarget;
  onChange: (t: PreviewTarget) => void;
}) {
  return (
    <label className="sample-picker">
      Preview target
      <select
        aria-label="Preview target"
        value={value}
        onChange={(e) => {
          onChange(e.target.value as PreviewTarget);
          e.currentTarget.blur();
        }}
      >
        <option value="react">React</option>
        <option value="vanilla">Vanilla</option>
        <option value="both">React + vanilla</option>
      </select>
    </label>
  );
}

function VanillaPreview({
  style,
  themeTokens,
}: {
  style: Style;
  themeTokens?: CSSProperties;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<ReturnType<typeof createButton> | null>(null);
  const fieldRef = useRef<ReturnType<typeof createTextField> | null>(null);
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const button = createButton({
      children: "Save changes",
      variant: buttonVariantFor(style),
    });
    const field = createTextField({
      label: "Workspace name",
      labelPosition: labelPositionFor(style),
      placeholder: "Design team",
    });
    host.append(button.element, field.element);
    buttonRef.current = button;
    fieldRef.current = field;
    return () => {
      button.destroy();
      field.destroy();
      buttonRef.current = null;
      fieldRef.current = null;
    };
  }, []);
  useEffect(() => {
    buttonRef.current?.update({ variant: buttonVariantFor(style) });
    fieldRef.current?.update({ labelPosition: labelPositionFor(style) });
  }, [style]);
  return (
    <div
      ref={hostRef}
      className="q-ui paired-vanilla"
      data-preview-target="vanilla"
      data-theme={style.dark ? "dark" : "light"}
      style={themeTokens}
      data-field={style.field ?? "outline"}
      data-label-position={labelPositionFor(style)}
    />
  );
}

function PairedPreview({
  style,
  target,
  themeTokens,
}: {
  style: Style;
  target: PreviewTarget;
  themeTokens?: CSSProperties;
}) {
  const showReact = target === "react" || target === "both";
  const showVanilla = target === "vanilla" || target === "both";
  return (
    <div
      className="paired-preview"
      data-target={target}
      data-field={style.field ?? "outline"}
      data-label-position={labelPositionFor(style)}
    >
      {showReact && (
        <div
          className="q-ui"
          data-preview-target="react"
          data-theme={style.dark ? "dark" : "light"}
          style={themeTokens}
        >
          <Button variant={buttonVariantFor(style)}>Save changes</Button>
          <TextField
            label="Workspace name"
            labelPosition={labelPositionFor(style)}
            placeholder="Design team"
          />
        </div>
      )}
      {showVanilla && (
        <VanillaPreview style={style} themeTokens={themeTokens} />
      )}
    </div>
  );
}

function SamplePicker({
  value,
  choices,
  onChange,
}: {
  value: Sample;
  choices: readonly Sample[];
  onChange: (s: Sample) => void;
}) {
  return (
    <label className="sample-picker">
      Preview
      <select
        aria-label="Preview"
        value={value}
        onChange={(e) => {
          onChange(e.target.value as Sample);
          e.currentTarget.blur();
        }}
      >
        {choices.map((key) => (
          <option key={key} value={key}>
            {samples[key]}
          </option>
        ))}
      </select>
    </label>
  );
}

function SampleContent({
  style,
  sample,
  target,
  themeTokens,
}: {
  style: Style;
  sample: LegacySample;
  target: PreviewTarget;
  themeTokens?: CSSProperties;
}) {
  switch (sample) {
    case "flowchart":
      return <Flowchart {...style} />;
    case "inbox":
      return <Inbox style={style} />;
    case "insights":
      return <Insights style={style} />;
    case "button":
    case "fields":
      return (
        <PairedPreview
          style={style}
          target={target}
          themeTokens={themeTokens}
        />
      );
    case "selection":
      return <ControlSample style={style} section="Selection controls" />;
    case "badges":
      return <ControlSample style={style} section="Badges" />;
    case "alerts":
      return <ControlSample style={style} section="Alerts" />;
    default:
      return <Specimen sample={sample} />;
  }
}

export function SampleView({
  style,
  sample,
  target = "both",
}: {
  style: Style;
  sample: Sample;
  target?: PreviewTarget;
}) {
  const frameStyle = {
    ...tokens(style),
    colorScheme: style.dark ? "dark" : "light",
  } as CSSProperties;
  if (isStudyId(sample)) {
    return (
      <div
        className="preview sample-view"
        data-page-preview={isFullPageSample(sample) || undefined}
        style={frameStyle}
      >
        <div className="study-view">
          <StudyPreview sample={sample} style={style} target={target} />
        </div>
      </div>
    );
  }
  return (
    <div className={"preview sample-view sample-" + sample} style={frameStyle}>
      <SampleContent
        style={style}
        sample={sample}
        target={target}
        themeTokens={style.dark ? frameStyle : undefined}
      />
    </div>
  );
}

export default function StyleTest({
  session,
  update,
  apply,
  download,
  base,
  dark,
}: {
  session: Session;
  update: (s: Session) => void;
  apply: (s: Style) => void;
  download: (s: Style) => void;
  base: Style;
  dark?: boolean;
}) {
  const [reveal, setReveal] = useState(false);
  const [previewChoice, setPreviewChoice] = useState<Sample | null>(null);
  const [context, setContext] = useState<LegacySample>("workspace");
  const [target, setTarget] = useState<PreviewTarget>("both");
  const [studyTarget, setStudyTarget] = useState<PreviewTarget>("react");
  const [showAllResults, setShowAllResults] = useState(false);
  const [query, setQuery] = useState("");
  const navRef = useRef<HTMLElement>(null);
  const commentRef = useRef<HTMLTextAreaElement>(null);

  // trials.ts owns scope handling: currentTrial already picks the next
  // in-scope topic and vote() advances within the scope. session.newOnly
  // counts even when its queue is empty (caught up), so legacy topics
  // never leak into a new-only run.
  const { tracks, style, trial, retest, vote } = currentTrial(session);
  const darkScope = session.newOnly?.dark === true;
  const scopedTopics = session.newOnly
    ? session.newOnly.topics.filter(
        (topic, i, all) => all.indexOf(topic) === i && tracks.has(topic),
      )
    : null;
  const scopedSet = scopedTopics ? new Set<Topic>(scopedTopics) : null;
  const scopedTotal = scopedTopics?.length ?? 0;
  const scopedRemaining = scopedTopics
    ? scopedTopics.filter((topic) => tracks.get(topic)?.pair).length
    : 0;
  const scopedComplete = !!scopedTopics && scopedRemaining === 0;
  const showResults =
    session.review ||
    (scopedComplete &&
      (!scopedTopics?.length || !scopedTopics.includes(session.active)));

  const allSections = groups
    .map((group) => {
      const items = group.tests.flatMap((t) => {
        const item = tracks.get(t.topic);
        return item ? [item] : [];
      });
      return {
        name: group.name,
        items,
        done: items.filter((item) => !item.pair).length,
      };
    })
    .filter((section) => section.items.length > 0);
  const sections = scopedTopics
    ? allSections.flatMap((section) => {
        const items = section.items.filter((item) =>
          scopedSet?.has(item.topic),
        );
        return items.length
          ? [
              {
                name: section.name,
                items,
                done: items.filter((item) => !item.pair).length,
              },
            ]
          : [];
      })
    : allSections;
  const resultSections =
    scopedTopics && !showAllResults ? sections : allSections;
  const choiceComments: { topic: string; choice: string; comment: string }[] =
    [];
  if (showResults) {
    for (const entry of session.votes) {
      if (!("version" in entry) || !entry.comment) continue;
      const test = testsById.get(entry.topicId) ?? tracks.get(entry.topic);
      const topic = test?.topic ?? entry.topic;
      if (scopedSet && !showAllResults && !scopedSet.has(topic)) continue;
      const option = Array.isArray(test?.options)
        ? test.options.find(({ id }) => id === entry.optionId)
        : undefined;
      choiceComments.push({
        topic: test?.title ?? topic,
        choice:
          entry.pick === "pass"
            ? "No preference"
            : (option?.label ?? entry.optionId ?? "No preference"),
        comment: entry.comment,
      });
    }
  }
  const darkResults =
    darkScope || (!scopedTopics && isDarkTopic(session.active));

  const finishedAll = [...tracks.values()].filter((item) => !item.pair).length;
  const completeAll = finishedAll === tracks.size;
  const newRemainingCount = [...tracks.values()].filter(
    (item) => item.pair && isStudyId(item.topic),
  ).length;
  // A frozen queue can finish while the catalog has since gained new
  // topics outside it. Those still count globally, so the run is not
  // actually caught up until they are picked up.
  const hasNewOutsideScope =
    !!scopedTopics &&
    !darkScope &&
    scopedRemaining === 0 &&
    newRemainingCount > 0;
  const progressDone = scopedTopics
    ? scopedTotal - scopedRemaining
    : finishedAll;
  const progressTotal = scopedTopics ? scopedTotal : tracks.size;
  const progressMax = Math.max(progressTotal, 1);

  const activeTopic: Topic = session.review ? session.active : trial.topic;
  const trimmedQuery = query.trim().toLowerCase();
  const visibleSections = trimmedQuery
    ? sections
        .map((section) => ({
          ...section,
          items: section.items.filter(
            (item) =>
              item.title.toLowerCase().includes(trimmedQuery) ||
              section.name.toLowerCase().includes(trimmedQuery),
          ),
        }))
        .filter((section) => section.items.length > 0)
    : sections;

  const activeGroup =
    allSections.find((section) =>
      section.items.some(
        (item) => item.topic === activeTopic || item.topic === session.active,
      ),
    )?.name ??
    allSections[0]?.name ??
    "";
  const [expanded, setExpanded] = useState<string[]>(() => [activeGroup]);
  useEffect(() => {
    setExpanded((prev) =>
      prev.includes(activeGroup) ? prev : [...prev, activeGroup],
    );
  }, [activeGroup]);
  useEffect(() => {
    if (showResults) return;
    navRef.current
      ?.querySelector('[aria-current="step"]')
      ?.scrollIntoView({ block: "nearest" });
  }, [activeTopic, showResults, trimmedQuery, scopedTotal]);

  function go(topic: Topic) {
    // All results can list topics outside the frozen new-only queue.
    // Keeping newOnly would silently open a different scoped topic, so
    // leave scoped mode first. Sidebar and jump lists only offer
    // in-scope topics, so standard new-only navigation stays scoped.
    if (scopedTopics && showAllResults && !scopedSet?.has(topic)) {
      update({ ...allTopics(session), active: topic, review: false });
      return;
    }
    update({ ...session, active: topic, review: false });
  }

  function enterScope(next: Session) {
    setQuery("");
    setShowAllResults(false);
    setPreviewChoice(null);
    update(next);
  }

  function decide(pick: PickSide) {
    update(vote(pick, commentRef.current?.value));
  }

  function reset() {
    if (
      !session.votes.length ||
      window.confirm(
        "Clear your test choices and start from the current playground style?",
      )
    )
      update(start(base));
  }

  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        e.repeat ||
        e.isComposing ||
        e.keyCode === 229 ||
        e.target instanceof HTMLSelectElement ||
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        (e.target instanceof HTMLElement && e.target.isContentEditable)
      )
        return;
      if (e.key === "Backspace") {
        if (!canUndo(session)) return;
        e.preventDefault();
        update(undo(session));
        return;
      }
      if (showResults) return;
      if (e.key === "1" || e.key === "ArrowLeft") decide(0);
      else if (e.key === "2" || e.key === "ArrowRight") decide(1);
      else if (e.key === "=") decide("pass");
      else return;
      e.preventDefault();
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });

  const trialIsStudy = isStudyId(trial.sample);
  const trialIsFullPage = isFullPageSample(trial.sample);
  const chooseContext =
    !trialIsStudy &&
    (trial.topic === "style" ||
      trial.topic === "tone" ||
      trial.topic === "dark");
  const pairSample: Sample = chooseContext ? context : trial.sample;
  const isPairedLegacy = pairSample === "button" || pairSample === "fields";
  const pairTarget: PreviewTarget = trialIsFullPage
    ? "react"
    : trialIsStudy
      ? studyTarget
      : target;
  const forceDarkPair = darkScope || isDarkTopic(trial.topic);
  const preservePairMode = trial.topic === "dark" || trial.topic === "style";
  const lastVoteTopic = session.votes.at(-1)?.topic;
  const previewTopic =
    lastVoteTopic && (!darkResults || isDarkTopic(lastVoteTopic))
      ? lastVoteTopic
      : trial.topic;
  const preview: Sample =
    previewChoice ??
    (darkResults || scopedTopics
      ? (tracks.get(previewTopic)?.sample ?? trial.sample)
      : "workspace");
  const previewStyle = showResults
    ? inMode(style, darkResults || (dark ?? style.dark))
    : style;
  const previewIsStudy = isStudyId(preview);
  const previewIsFullPage = isFullPageSample(preview);
  const previewTarget: PreviewTarget = previewIsFullPage
    ? "react"
    : previewIsStudy
      ? studyTarget
      : target;
  const previewIsPaired = preview === "button" || preview === "fields";
  const rounds =
    typeof trial.options === "number" ? null : trial.options.length - 1;

  return (
    <main className="style-test" data-dark-scope={darkScope || undefined}>
      <nav className="subjects" aria-label="Test topics" ref={navRef}>
        <div className="test-progress">
          <h2>{darkScope ? "Dark mode test" : "Style test"}</h2>
          <span>
            {progressDone} / {progressTotal}
          </span>
        </div>
        <div
          className="q-ui"
          data-theme={darkScope || dark ? "dark" : undefined}
        >
          <Progress
            label={
              darkScope
                ? "Completed dark mode topics"
                : scopedTopics
                  ? "Completed new topics"
                  : "Completed topics"
            }
            value={progressDone}
            max={progressMax}
          />
        </div>
        <label className="topic-search">
          <Search />
          <input
            type="search"
            aria-label="Search topics"
            placeholder="Search topics"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {query && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => setQuery("")}
            >
              <X />
            </button>
          )}
        </label>
        <div className="topic-groups">
          {visibleSections.map(({ name, items, done }) => {
            const Icon =
              name in groupIcons
                ? groupIcons[name as keyof typeof groupIcons]
                : fallbackGroupIcon;
            const open = !!trimmedQuery || expanded.includes(name);
            return (
              <div key={name}>
                <button
                  className="topic-heading"
                  aria-expanded={open}
                  onClick={() =>
                    setExpanded((prev) =>
                      prev.includes(name)
                        ? prev.filter((entry) => entry !== name)
                        : [...prev, name],
                    )
                  }
                >
                  <Icon />
                  {name}
                  <small>
                    {done}/{items.length}
                  </small>
                  <ChevronDown />
                </button>
                {open &&
                  items.map((t) => (
                    <button
                      key={t.topic}
                      className="topic-link"
                      aria-current={
                        !showResults && activeTopic === t.topic
                          ? "step"
                          : undefined
                      }
                      onClick={() => go(t.topic)}
                    >
                      {t.title}
                      {!t.pair ? (
                        <Check className="test-status" aria-label="Completed" />
                      ) : t.best ? (
                        <Circle
                          className="test-status"
                          fill="currentColor"
                          aria-label="In progress"
                        />
                      ) : null}
                    </button>
                  ))}
              </div>
            );
          })}
          {visibleSections.length === 0 && (
            <p className="topic-empty">
              {trimmedQuery
                ? "No topics match your search."
                : darkScope
                  ? "No dark mode topics left."
                  : "No new topics left."}
            </p>
          )}
        </div>
        <button className="restart" onClick={reset}>
          <RotateCcw />
          Start over
        </button>
      </nav>

      <div className="test-scroll" key={showResults ? "results" : activeTopic}>
        <div className="test-jump">
          <label>
            <select
              aria-label="Test topic"
              value={showResults ? "results" : activeTopic}
              onChange={(e) => {
                const value = e.target.value;
                e.currentTarget.blur();
                if (value === "results") update({ ...session, review: true });
                else go(value as Topic);
              }}
            >
              {sections.map(({ name, items }) => (
                <optgroup key={name} label={name}>
                  {items.map((t) => (
                    <option key={t.topic} value={t.topic}>
                      {t.title}
                      {!t.pair ? " ✓" : ""}
                    </option>
                  ))}
                </optgroup>
              ))}
              <option value="results">Results</option>
            </select>
            <ChevronDown />
          </label>
          <span>
            {progressDone} / {progressTotal}
          </span>
          <button onClick={reset}>
            <RotateCcw />
            Start over
          </button>
        </div>
        <div className="test-scopes">
          {(scopedTopics || newRemainingCount > 0) && (
            <div className="scope-bar">
              <p role="status">
                {scopedTopics &&
                scopedRemaining === 0 &&
                !hasNewOutsideScope ? (
                  <Check />
                ) : (
                  <Sparkles />
                )}
                {darkScope
                  ? scopedRemaining === 0
                    ? "Dark mode · caught up"
                    : `Dark mode · ${scopedRemaining} left`
                  : scopedTopics && !hasNewOutsideScope
                    ? scopedRemaining === 0
                      ? "New topics · caught up"
                      : `New only · ${scopedRemaining} left`
                    : `${newRemainingCount} new topics waiting`}
              </p>
              {newRemainingCount > 0 &&
                (!scopedTopics ||
                  (darkScope && showResults) ||
                  hasNewOutsideScope) && (
                  <button
                    className="btn black"
                    onClick={() => enterScope(continueNew(session))}
                  >
                    Continue new only
                    <ArrowRight />
                  </button>
                )}
            </div>
          )}
          {!darkScope && (
            <button
              className="btn test-dark"
              aria-label="Test dark mode"
              onClick={() => enterScope(continueDark(session))}
            >
              <Moon />
              Test dark mode
            </button>
          )}
        </div>
        {showResults ? (
          <div className="test-results">
            <div className="test-heading">
              <h1>
                {darkResults
                  ? "Your dark style"
                  : completeAll || (scopedComplete && !hasNewOutsideScope)
                    ? "Your style"
                    : "Your style so far"}
              </h1>
              <p>
                {darkScope
                  ? scopedComplete
                    ? "Dark mode topics done. Pick one to test again, or export this style."
                    : "Pick a dark mode topic to keep testing. Earlier picks still count."
                  : completeAll
                    ? "Pick a topic to go again, or export this style."
                    : hasNewOutsideScope
                      ? "More new topics are waiting. Your earlier picks are included."
                      : scopedComplete
                        ? "New topics done. Your earlier picks are included."
                        : scopedTopics
                          ? "Showing new topics. Earlier picks still count."
                          : "Select any topic to keep testing."}
              </p>
            </div>
            <div className="result-actions">
              {!!scopedTopics && (
                <button
                  className="btn"
                  aria-pressed={showAllResults}
                  onClick={() => setShowAllResults((v) => !v)}
                >
                  {showAllResults
                    ? darkScope
                      ? "Dark mode only"
                      : "New topics only"
                    : "All results"}
                </button>
              )}
              <button
                className="btn black"
                onClick={() => apply(darkResults ? previewStyle : style)}
              >
                Use this style <ArrowRight />
              </button>
              <button className="btn" onClick={() => download(previewStyle)}>
                <Download />
                Export style
              </button>
            </div>
            <ChoiceComments entries={choiceComments} />
            <div className="result-grid">
              <div className="result-values">
                {resultSections.map(({ name, items, done }) => (
                  <details key={name} open={name === activeGroup}>
                    <summary>
                      {name}{" "}
                      <small>
                        {done}/{items.length}
                      </small>
                    </summary>
                    {items.map((t) => (
                      <button key={t.topic} onClick={() => go(t.topic)}>
                        <span>{t.title}</span>
                        <b>
                          {t.best?.label ??
                            (t.pair ? "Not tested" : "No preference")}
                        </b>
                        <ArrowRight />
                      </button>
                    ))}
                  </details>
                ))}
              </div>
              <div className="result-sample">
                <SamplePicker
                  value={preview}
                  choices={sampleChoices}
                  onChange={setPreviewChoice}
                />
                {((previewIsStudy && !previewIsFullPage) ||
                  previewIsPaired) && (
                  <TargetSelector
                    value={previewTarget}
                    onChange={(next) =>
                      previewIsStudy ? setStudyTarget(next) : setTarget(next)
                    }
                  />
                )}
                <SampleView
                  sample={preview}
                  style={previewStyle}
                  target={previewTarget}
                />
              </div>
            </div>
          </div>
        ) : (
          <div className="trials">
            <div className="test-heading" aria-live="polite" aria-atomic="true">
              <div className="test-round">
                <ScanEye />
                {retest ? "Retest · " : ""}
                {trial.title}
                {rounds !== 1 && ` · Round ${trial.round}`}
                {rounds !== null && rounds > 1 && ` of ${rounds}`}
              </div>
              <h1>{trial.question}</h1>
            </div>
            <ChoiceComment
              key={JSON.stringify([
                session.newOnly?.startVote,
                darkScope,
                session.votes.length,
                trial.topic,
                trial.round,
                trial.pair!.map(({ id }) => id),
              ])}
              inputRef={commentRef}
            />
            <div
              className={"test-pair pair-" + String(pairSample)}
              data-topic={trial.topic}
            >
              {trial.pair!.map((option, index) => {
                const optionStyle = mergeStyle(style, option);
                // These original palette decisions control the light theme.
                // A saved dark override must not hide the difference between sides.
                const lightPalette =
                  trial.topic === "tone" ||
                  trial.topic === "accent" ||
                  trial.topic === "depth";
                const previewDark =
                  forceDarkPair ||
                  (!lightPalette &&
                    (preservePairMode
                      ? optionStyle.dark
                      : (dark ?? optionStyle.dark)));
                return (
                  <div className="test-option" key={index}>
                    <SampleView
                      sample={pairSample}
                      target={pairTarget}
                      style={inMode(optionStyle, previewDark)}
                    />
                    <button
                      aria-label={`Choose ${index + 1}${reveal ? ": " + option.label : ""}`}
                      className="test-pick"
                      onClick={() => decide(index === 0 ? 0 : 1)}
                    >
                      <kbd>{index + 1}</kbd>
                      {reveal ? option.label : `Option ${index + 1}`}
                    </button>
                  </div>
                );
              })}
            </div>
            <div className="test-tools">
              <button
                className="reveal"
                aria-pressed={reveal}
                onClick={() => setReveal(!reveal)}
              >
                {reveal ? <EyeOff /> : <Eye />}
                {reveal ? "Hide values" : "Show values"}
              </button>
              {((trialIsStudy && !trialIsFullPage) || isPairedLegacy) && (
                <TargetSelector
                  value={pairTarget}
                  onChange={(next) =>
                    trialIsStudy ? setStudyTarget(next) : setTarget(next)
                  }
                />
              )}
              {chooseContext && (
                <SamplePicker
                  value={context}
                  choices={contexts}
                  onChange={(next) => setContext(next as LegacySample)}
                />
              )}
              <button className="btn pass" onClick={() => decide("pass")}>
                No preference <kbd>=</kbd>
              </button>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
