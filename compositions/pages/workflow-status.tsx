import { useEffect, useMemo, useRef, useState } from "react";
import {
  ListChecks,
  MousePointerClick,
  Pause,
  PenLine,
  Play,
  RotateCcw,
} from "lucide-react";
import { WORKFLOW_KIND_LABELS } from "@zpyoung/quirk-core";
import { Badge, Button, Heading, Progress, Status } from "@zpyoung/quirk-ui";
import type { PageProps } from "../catalog";
import {
  initialSteps,
  loadSteps,
  pipelineTitle,
  type StepState,
} from "../pipeline";
import PipelineCanvas from "../PipelineCanvas";
import {
  buildRunSchedule,
  eventsAt,
  formatRunTime,
  snapshotAt,
  type StepSnapshot,
} from "../run";
import "./workflow-status.css";

const STATE_META: {
  [state in StepState]: {
    label: string;
    tone: "success" | "info" | "warning" | "neutral";
  };
} = {
  queued: { label: "Queued", tone: "neutral" },
  running: { label: "Running", tone: "info" },
  done: { label: "Done", tone: "success" },
  paused: { label: "Paused", tone: "warning" },
};

function joinNames(names: string[]): string {
  if (names.length === 0) return "";
  if (names.length === 1) return names[0];
  if (names.length === 2) return names[0] + " and " + names[1];
  return names.slice(0, -1).join(", ") + " and " + names[names.length - 1];
}

export default function WorkflowStatus({
  layout,
  preview,
  openPage,
}: PageProps) {
  const [steps] = useState(() => (preview ? initialSteps : loadSteps()));
  const schedule = useMemo(() => buildRunSchedule(steps), [steps]);
  const [elapsed, setElapsed] = useState(schedule.initialElapsed);
  const [paused, setPaused] = useState(false);
  const [selected, setSelected] = useState(schedule.initialSelectedId);
  const logRef = useRef(null as HTMLOListElement | null);

  const finished =
    schedule.scheduled.length > 0 && elapsed >= schedule.totalDuration;

  useEffect(() => {
    if (preview || paused || finished) return;
    let last = performance.now();
    const timer = setInterval(() => {
      const now = performance.now();
      const advance = (now - last) / 1000;
      last = now;
      setElapsed((value) => Math.min(schedule.totalDuration, value + advance));
    }, 200);
    return () => clearInterval(timer);
  }, [preview, paused, finished, schedule.totalDuration]);

  const snapshots = schedule.scheduled.map((item) =>
    snapshotAt(item, elapsed, paused),
  );
  const snapById: { [id: string]: StepSnapshot } = {};
  const canvasStates: { [id: string]: StepState } = {};
  let doneCount = 0;
  let runningCount = 0;
  let queuedCount = 0;
  let progressSum = 0;
  const runningLabels: string[] = [];
  for (const snap of snapshots) {
    snapById[snap.item.step.id] = snap;
    canvasStates[snap.item.step.id] = snap.canvasState;
    progressSum += snap.progress;
    if (snap.status === "done") doneCount++;
    else if (snap.status === "running") {
      runningCount++;
      runningLabels.push(snap.item.step.label);
    } else queuedCount++;
  }
  const overallPct = snapshots.length
    ? Math.round(progressSum / snapshots.length)
    : 0;
  const visibleEvents = eventsAt(schedule, elapsed);

  useEffect(() => {
    const list = logRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [visibleEvents.length]);

  const selectedSnap = snapById[selected] ?? snapshots[0];
  const selectedItem = selectedSnap?.item;
  const selectedState = selectedSnap
    ? STATE_META[selectedSnap.canvasState]
    : null;
  const runLabel = finished ? "Finished" : paused ? "Paused" : "Running";
  const runTone: "success" | "warning" | "info" = finished
    ? "success"
    : paused
      ? "warning"
      : "info";
  const runningNote = finished
    ? "Nothing running."
    : paused
      ? "Paused mid-step."
      : runningLabels.length
        ? joinNames(runningLabels) + " running."
        : "Nothing running.";

  const restart = () => {
    setElapsed(0);
    setPaused(false);
    setSelected(schedule.scheduled[0]?.step.id ?? "");
  };

  return (
    <div
      className={
        "qp-ws-root " + (layout === "log-below" ? "qp-ws-below" : "qp-ws-right")
      }
      data-layout={layout}
    >
      <div className="qp-top qp-ws-top">
        <div className="qp-ws-titleblock">
          <p className="qp-eyebrow">Relay · {pipelineTitle}</p>
          <h1>Workflow status</h1>
          <p className="qp-ws-sub">
            Simulated run at 1× speed. Nothing is deployed.
          </p>
        </div>
        <Status
          label={runLabel}
          tone={runTone}
          pending={!finished && !paused}
        />
        <div className="qp-actions qp-ws-actions">
          <Button
            variant="secondary"
            icon={paused ? <Play size={15} /> : <Pause size={15} />}
            onClick={() => setPaused((value) => !value)}
            disabled={preview || finished || !schedule.scheduled.length}
          >
            {paused ? "Resume" : "Pause"}
          </Button>
          <Button
            variant="quiet"
            icon={<RotateCcw size={15} />}
            onClick={restart}
            disabled={preview || !schedule.scheduled.length}
          >
            Restart
          </Button>
          <Button
            variant="primary"
            icon={<PenLine size={15} />}
            onClick={() => openPage?.("workflow-editor")}
            disabled={preview}
          >
            Edit workflow
          </Button>
        </div>
      </div>
      <main className="qp-ws-main">
        <section className="qp-ws-stage" aria-label="Pipeline run">
          <div className="qp-ws-stagehead">
            <div>
              <Heading level={2} className="qp-ws-stagetitle">
                {pipelineTitle}
              </Heading>
              <p className="qp-ws-stagenote">{runningNote}</p>
            </div>
            <div className="qp-ws-clock">
              <span className="qp-ws-clockvalue">{formatRunTime(elapsed)}</span>
              <span className="qp-ws-clocklabel">
                elapsed of {formatRunTime(schedule.totalDuration)}
              </span>
            </div>
          </div>
          <div className="qp-ws-progresswrap">
            <Progress
              label="Overall progress"
              value={overallPct}
              max={100}
              showValue
            />
          </div>
          <p className="qp-ws-metrics">
            {doneCount} of {snapshots.length} done · {runningCount} running ·{" "}
            {queuedCount} waiting
          </p>
          {schedule.scheduled.length ? (
            <div className="qp-ws-canvas">
              <PipelineCanvas
                steps={steps}
                selected={selectedItem?.step.id ?? ""}
                onSelect={setSelected}
                states={canvasStates}
              />
            </div>
          ) : (
            <div className="qp-ws-emptycanvas">
              No steps in this workflow yet.
            </div>
          )}
          <div className="qp-ws-hintrow">
            <span className="qp-ws-hint">
              <MousePointerClick size={14} aria-hidden="true" />
              Select a step to inspect it.
            </span>
            <span className="qp-ws-legend" aria-hidden="true">
              <span>
                <i className="qp-ws-dot is-queued" /> Queued
              </span>
              <span>
                <i className="qp-ws-dot is-running" /> Running
              </span>
              <span>
                <i className="qp-ws-dot is-done" /> Done
              </span>
              <span>
                <i className="qp-ws-dot is-paused" /> Paused
              </span>
            </span>
          </div>
        </section>
        <div className="qp-ws-inspect">
          <section className="qp-ws-card" aria-label="Selected step">
            <p className="qp-eyebrow">Selected step</p>
            {selectedItem && selectedSnap && selectedState ? (
              <>
                <Heading level={3} className="qp-ws-steptitle">
                  {selectedItem.step.label}
                </Heading>
                <div className="qp-ws-stepbadges">
                  <Badge tone={selectedState.tone}>{selectedState.label}</Badge>
                  <Badge tone="neutral">
                    {WORKFLOW_KIND_LABELS[selectedItem.step.kind]}
                  </Badge>
                </div>
                <p className="qp-ws-stepdetail">
                  {selectedItem.step.detail.trim() ||
                    "No detail written for this step."}
                </p>
                <dl className="qp-ws-facts">
                  <div>
                    <dt>Progress</dt>
                    <dd>{Math.round(selectedSnap.progress)}%</dd>
                  </div>
                  <div>
                    <dt>Time in step</dt>
                    <dd>{formatRunTime(selectedSnap.inStepElapsed)}</dd>
                  </div>
                  <div>
                    <dt>Step time</dt>
                    <dd>{formatRunTime(selectedItem.duration)}</dd>
                  </div>
                  <div>
                    <dt>Row</dt>
                    <dd>
                      {selectedItem.row + 1} of {schedule.layout.rows}
                    </dd>
                  </div>
                  <div>
                    <dt>Depends on</dt>
                    <dd>
                      {selectedItem.predecessors.length
                        ? selectedItem.predecessors
                            .map((id) => schedule.byId[id]!.step.label)
                            .join(", ")
                        : "Nothing"}
                    </dd>
                  </div>
                  <div>
                    <dt>Runs next</dt>
                    <dd>
                      {selectedItem.successors.length
                        ? selectedItem.successors
                            .map((id) => schedule.byId[id]!.step.label)
                            .join(", ")
                        : "None"}
                    </dd>
                  </div>
                </dl>
              </>
            ) : (
              <p className="qp-ws-quiet">No step selected.</p>
            )}
          </section>
          <section className="qp-ws-log" aria-label="Run activity">
            <div className="qp-ws-loghead">
              <span className="qp-ws-logtitle">
                <ListChecks size={16} aria-hidden="true" /> Run activity
              </span>
              <Badge tone="neutral">{visibleEvents.length} events</Badge>
            </div>
            <ol className="qp-ws-loglist" ref={logRef}>
              {visibleEvents.map((entry) => (
                <li key={entry.id} className={"qp-ws-logitem is-" + entry.kind}>
                  <span className="qp-ws-time">{formatRunTime(entry.t)}</span>
                  <i className="qp-ws-logdot" aria-hidden="true" />
                  <span>{entry.text}</span>
                </li>
              ))}
            </ol>
          </section>
        </div>
      </main>
    </div>
  );
}
