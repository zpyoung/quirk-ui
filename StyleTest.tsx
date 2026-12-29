import { useEffect, useRef, useState, type CSSProperties } from "react";
import {
  ArrowRight,
  Check,
  ChevronDown,
  Circle,
  ChartNoAxesCombined,
  Download,
  Eye,
  EyeOff,
  Inbox as InboxIcon,
  Layers,
  MousePointerClick,
  Palette,
  RotateCcw,
  Route,
  ScanEye,
  SlidersHorizontal,
  Type,
} from "lucide-react";
import {
  currentTrial,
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
  labelPositionFor,
  tokens,
  type Style,
} from "./styles";
import Specimen from "./Specimen";
import Flowchart from "./Flowchart";
import { groups, samples, type Topic, type Sample } from "./catalog";
import { ControlSample } from "./Components";
import Inbox from "./Inbox";
import Insights from "./Insights";
import "./test.css";

const groupIcons: Record<string, typeof Type> = {
  "Look and feel": Palette,
  Typography: Type,
  Surfaces: Layers,
  Buttons: MousePointerClick,
  Controls: SlidersHorizontal,
  Inbox: InboxIcon,
  Analytics: ChartNoAxesCombined,
  Flowchart: Route,
};
const allSamples = Object.keys(samples) as Sample[];
const contexts: Sample[] = ["workspace", "inbox", "insights", "flowchart"];
export type PreviewTarget = "react" | "vanilla" | "both";
const pairedSamples: Sample[] = ["button", "fields"];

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
        onChange={(e) => onChange(e.target.value as PreviewTarget)}
      >
        <option value="react">React</option>
        <option value="vanilla">Vanilla</option>
        <option value="both">React + vanilla</option>
      </select>
    </label>
  );
}

function VanillaPreview({ style }: { style: Style }) {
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
      data-field={style.field ?? "outline"}
      data-label-position={labelPositionFor(style)}
    />
  );
}

function PairedPreview({
  style,
  target,
}: {
  style: Style;
  target: PreviewTarget;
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
        <div className="q-ui" data-preview-target="react">
          <Button variant={buttonVariantFor(style)}>Save changes</Button>
          <TextField
            label="Workspace name"
            labelPosition={labelPositionFor(style)}
            placeholder="Design team"
          />
        </div>
      )}
      {showVanilla && <VanillaPreview style={style} />}
    </div>
  );
}

function SamplePicker({
  value,
  choices,
  onChange,
}: {
  value: Sample;
  choices: Sample[];
  onChange: (s: Sample) => void;
}) {
  return (
    <label className="sample-picker">
      Preview
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as Sample)}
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
}: {
  style: Style;
  sample: Sample;
  target: PreviewTarget;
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
      return <PairedPreview style={style} target={target} />;
    case "selection":
    case "badges":
    case "alerts":
      return <ControlSample style={style} section={samples[sample]} />;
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
  return (
    <div
      className={"preview sample-view sample-" + sample}
      style={
        {
          ...tokens(style),
          colorScheme: style.dark ? "dark" : "light",
        } as CSSProperties
      }
    >
      <SampleContent style={style} sample={sample} target={target} />
    </div>
  );
}

export default function StyleTest({
  session,
  update,
  apply,
  download,
  base,
}: {
  session: Session;
  update: (s: Session) => void;
  apply: (s: Style) => void;
  download: (s: Style) => void;
  base: Style;
}) {
  const [reveal, setReveal] = useState(false);
  const { tracks, style, trial, retest, vote } = currentTrial(session);
  const { active, review } = session;
  const [preview, setPreview] = useState<Sample>("workspace");
  const [context, setContext] = useState<Sample>("workspace");
  const [target, setTarget] = useState<PreviewTarget>("both");
  const chooseContext =
    active === "style" || active === "tone" || active === "dark";
  const sample = chooseContext ? context : trial.sample;
  const sections = groups.map((group) => {
    const items = group.tests.map((t) => tracks.get(t.topic)!);
    return {
      name: group.name,
      items,
      done: items.filter((item) => !item.pair).length,
    };
  });
  const finished = sections.reduce((n, s) => n + s.done, 0);
  const complete = finished === tracks.size;
  const activeGroup = sections.find((s) =>
    s.items.some((t) => t.topic === active),
  )!.name;
  const [expanded, setExpanded] = useState(activeGroup);
  useEffect(() => {
    setExpanded(activeGroup);
  }, [activeGroup]);
  function go(topic: Topic) {
    update({ ...session, active: topic, review: false });
  }
  function decide(pick: PickSide) {
    update(vote(pick));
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
        e.target instanceof HTMLSelectElement
      )
        return;
      if (e.key === "Backspace") {
        e.preventDefault();
        update(undo(session));
        return;
      }
      if (review) return;
      if (e.key === "1" || e.key === "ArrowLeft") decide(0);
      else if (e.key === "2" || e.key === "ArrowRight") decide(1);
      else if (e.key === "=") decide("pass");
      else return;
      e.preventDefault();
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  const rounds =
    typeof trial.options === "number" ? null : trial.options.length - 1;
  return (
    <main className="style-test">
      <nav className="subjects" aria-label="Test topics">
        <div className="test-progress">
          <h2>Style test</h2>
          <span>
            {finished} / {tracks.size}
          </span>
        </div>
        <div className="q-ui">
          <Progress
            label="Completed topics"
            value={finished}
            max={tracks.size}
          />
        </div>
        <div className="topic-groups">
          {sections.map(({ name, items, done }) => {
            const Icon = groupIcons[name];
            return (
              <div key={name}>
                <button
                  className="topic-heading"
                  aria-expanded={expanded === name}
                  onClick={() => setExpanded(expanded === name ? "" : name)}
                >
                  <Icon />
                  {name}
                  <small>
                    {done}/{items.length}
                  </small>
                  <ChevronDown />
                </button>
                {expanded === name &&
                  items.map((t) => (
                    <button
                      key={t.topic}
                      className="topic-link"
                      aria-current={
                        !review && active === t.topic ? "step" : undefined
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
        </div>
        <button className="restart" onClick={reset}>
          <RotateCcw />
          Start over
        </button>
      </nav>
      <div className="test-scroll" key={review ? "results" : active}>
        <div className="test-jump">
          <label>
            <select
              aria-label="Test topic"
              value={review ? "results" : active}
              onChange={(e) =>
                e.target.value === "results"
                  ? update({ ...session, review: true })
                  : go(e.target.value as Topic)
              }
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
            {finished} / {tracks.size}
          </span>
          <button onClick={reset}>
            <RotateCcw />
            Start over
          </button>
        </div>
        {review ? (
          <div className="test-results">
            <div className="test-heading">
              <h1>{complete ? "Your style" : "Your style so far"}</h1>
              <p>
                {complete
                  ? "Select a topic to test it again, or use these choices in the playground."
                  : "Your picks override the starting style. Select any topic to keep testing."}
              </p>
            </div>
            <div className="result-actions">
              <button className="btn black" onClick={() => apply(style)}>
                Use this style <ArrowRight />
              </button>
              <button className="btn" onClick={() => download(style)}>
                <Download />
                Export style
              </button>
            </div>
            <div className="result-grid">
              <div className="result-values">
                {sections.map(({ name, items, done }) => (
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
                  choices={allSamples}
                  onChange={setPreview}
                />
                {pairedSamples.includes(preview) && (
                  <TargetSelector value={target} onChange={setTarget} />
                )}
                <SampleView sample={preview} style={style} target={target} />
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
              <p>
                {rounds === null
                  ? "Each choice narrows the difference, down to a single pixel."
                  : rounds > 1
                    ? "Your pick goes up against the next option."
                    : "Pick the version you prefer. Only one setting changes."}
              </p>
            </div>
            <div
              className={"test-pair pair-" + sample}
              data-topic={trial.topic}
            >
              {trial.pair!.map((option, index) => (
                <div className="test-option" key={index}>
                  <SampleView
                    sample={sample}
                    target={target}
                    style={option.preset ?? { ...style, ...option.patch }}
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
              ))}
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
              {pairedSamples.includes(sample) && (
                <TargetSelector value={target} onChange={setTarget} />
              )}
              {chooseContext && (
                <SamplePicker
                  value={context}
                  choices={contexts}
                  onChange={setContext}
                />
              )}
              <button className="btn pass" onClick={() => decide("pass")}>
                No preference <kbd>=</kbd>
              </button>
              <span>
                {trial.best
                  ? "Keeps your last pick and moves on."
                  : "Skips this topic."}
              </span>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
