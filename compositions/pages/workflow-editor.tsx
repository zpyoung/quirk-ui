import { useRef, useState } from "react";
import { Play, Plus, RotateCcw, Trash2, Undo2 } from "lucide-react";
import { WORKFLOW_KIND_LABELS } from "@zpyoung/quirk-core";
import { Alert, Badge, Button, Field, Heading } from "@zpyoung/quirk-ui";
import type { Tone } from "@zpyoung/quirk-ui";
import PipelineCanvas from "../PipelineCanvas";
import { initialSteps, loadSteps, saveSteps, type Step } from "../pipeline";
import type { PageProps } from "../catalog";
import "./workflow-editor.css";

type HistoryEntry = { steps: Step[]; selectedId: string };
type Draft = { id: string; name: string; detail: string };

const KIND_TONES: Record<Step["kind"], Tone> = {
  start: "info",
  action: "neutral",
  decision: "warning",
  end: "success",
};

function formatNames(names: readonly string[]): string {
  if (names.length === 0) return "";
  if (names.length === 1) return names[0];
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

function sameGraph(a: readonly Step[], b: readonly Step[]): boolean {
  return (
    a.length === b.length &&
    a.every((step, i) => {
      const other = b[i];
      return (
        step.id === other.id &&
        step.label === other.label &&
        step.kind === other.kind &&
        step.detail === other.detail &&
        (step.next ?? []).join(",") === (other.next ?? []).join(",")
      );
    })
  );
}

export default function WorkflowEditor({
  layout,
  preview,
  openPage,
}: PageProps) {
  const below = layout === "inspector-below";
  // Load the persisted graph once. Every update below is immutable, so the
  // previous array can be kept in history (and initialSteps in preview)
  // without copying it.
  const [steps, setSteps] = useState<Step[]>(() =>
    preview ? initialSteps : loadSteps(),
  );
  const [selectedId, setSelectedId] = useState("build");
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [notice, setNotice] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const nameRef = useRef<HTMLInputElement | null>(null);

  const selected = steps.find((step) => step.id === selectedId) ?? steps[0];
  const resolvedId = selected?.id ?? "";
  const predecessors = selected
    ? steps.filter((step) => step.next?.includes(selected.id))
    : [];
  const successors = selected
    ? (selected.next ?? [])
        .map((id) => steps.find((step) => step.id === id))
        .filter((step): step is Step => Boolean(step))
    : [];

  // A draft only applies to the step it was started on; anything else
  // renders the step's saved values, so selection/history changes need
  // no effect to resync the fields.
  const editing = draft && selected && draft.id === selected.id ? draft : null;
  const name = editing?.name ?? selected?.label ?? "";
  const detail = editing?.detail ?? selected?.detail ?? "";
  const nameError =
    editing && !name.trim() ? "Give this step a name." : undefined;
  const atExample = sameGraph(steps, initialSteps);
  const isFixedEnd = selected?.kind === "start" || selected?.kind === "end";

  function applyChange(
    nextSteps: Step[],
    nextSelectedId: string,
    message: string,
  ) {
    if (preview) return;
    setHistory((prev) => [
      ...prev.slice(-24),
      { steps, selectedId: resolvedId },
    ]);
    setSteps(nextSteps);
    setSelectedId(nextSelectedId);
    setDraft(null);
    saveSteps(nextSteps);
    setNotice(message);
  }

  // Steps with the current draft folded in, or null when the name is empty.
  // Returns the current array unchanged when the draft is a no-op.
  function withDraftApplied(): Step[] | null {
    if (!selected) return null;
    if (!editing) return steps;
    const trimmedName = name.trim();
    if (!trimmedName) return null;
    const trimmedDetail = detail.trim();
    if (trimmedName === selected.label && trimmedDetail === selected.detail) {
      return steps;
    }
    return steps.map((step) =>
      step.id === selected.id
        ? { ...step, label: trimmedName, detail: trimmedDetail }
        : step,
    );
  }

  function focusName() {
    nameRef.current?.focus();
    nameRef.current?.select();
  }

  function commitEdits(): boolean {
    if (preview || !selected) return false;
    if (!editing) return true;
    const base = withDraftApplied();
    if (!base) return false;
    if (base === steps) {
      setDraft(null);
      return true;
    }
    applyChange(base, selected.id, `Saved “${name.trim()}”.`);
    return true;
  }

  function discardDraft() {
    setDraft(null);
    setNotice("");
  }

  function selectStep(id: string) {
    if (preview || !selected || id === selected.id) return;
    if (editing) {
      const base = withDraftApplied();
      if (!base) {
        focusName();
        return;
      }
      if (base !== steps) {
        applyChange(base, id, "");
        return;
      }
    }
    setSelectedId(id);
    setNotice("");
  }

  function editName(value: string) {
    if (selected) setDraft({ id: selected.id, name: value, detail });
  }

  function editDetail(value: string) {
    if (selected) setDraft({ id: selected.id, name, detail: value });
  }

  function insertAfter() {
    if (preview || !selected || selected.kind === "end") return;
    const base = withDraftApplied();
    if (!base) {
      focusName();
      return;
    }
    const current = base.find((step) => step.id === selected.id) ?? selected;
    let counter = 1;
    while (base.some((step) => step.id === `step-${counter}`)) counter += 1;
    const newId = `step-${counter}`;
    let label = "New step";
    let suffix = 2;
    while (base.some((step) => step.label === label)) {
      label = `New step ${suffix}`;
      suffix += 1;
    }
    const endStep = base.find((step) => step.kind === "end");
    const outgoing = current.next?.length
      ? [...current.next]
      : endStep && endStep.id !== current.id
        ? [endStep.id]
        : [];
    const newStep: Step = {
      id: newId,
      label,
      kind: "action",
      detail: "Add a short note about what this step does.",
      ...(outgoing.length ? { next: outgoing } : {}),
    };
    const replaced = base.map((step) =>
      step.id === current.id ? { ...step, next: [newId] } : step,
    );
    const index = replaced.findIndex((step) => step.id === current.id);
    const nextSteps = [
      ...replaced.slice(0, index + 1),
      newStep,
      ...replaced.slice(index + 1),
    ];
    applyChange(nextSteps, newId, `${label} added after ${current.label}.`);
    requestAnimationFrame(() => focusName());
  }

  function removeSelected() {
    if (preview || !selected || isFixedEnd) return;
    const base = withDraftApplied();
    if (!base) {
      focusName();
      return;
    }
    const current = base.find((step) => step.id === selected.id) ?? selected;
    const preds = base.filter((step) => step.next?.includes(current.id));
    const endStep = base.find((step) => step.kind === "end");
    const succIds = current.next?.length
      ? [...current.next]
      : endStep && preds.length > 0
        ? [endStep.id]
        : [];
    const nextSteps = base
      .filter((step) => step.id !== current.id)
      .map((step) => {
        const targets = step.next ?? [];
        if (!targets.includes(current.id)) return step;
        const replaced = [
          ...new Set(
            targets.flatMap((target) =>
              target === current.id ? succIds : [target],
            ),
          ),
        ].filter((target) => target !== step.id && target !== current.id);
        return { ...step, next: replaced.length ? replaced : undefined };
      });
    const succNames = succIds
      .map((id) => base.find((step) => step.id === id)?.label)
      .filter((label): label is string => Boolean(label));
    const nextSelectedId =
      succIds.find((id) => nextSteps.some((step) => step.id === id)) ??
      preds[0]?.id ??
      nextSteps[0]?.id ??
      "";
    applyChange(
      nextSteps,
      nextSelectedId,
      succNames.length
        ? `${current.label} removed — reconnected to ${formatNames(succNames)}.`
        : `${current.label} removed.`,
    );
  }

  function undo() {
    if (preview) return;
    const prev = history[history.length - 1];
    if (!prev) return;
    setHistory((entries) => entries.slice(0, -1));
    setSteps(prev.steps);
    setSelectedId(prev.selectedId || prev.steps[0]?.id || "");
    setDraft(null);
    saveSteps(prev.steps);
    setNotice("Undid the last change.");
  }

  function resetToExample() {
    if (preview || atExample) return;
    applyChange(
      initialSteps,
      "build",
      "Back to the example pipeline. Undo restores your version.",
    );
  }

  function runPreview() {
    if (preview) return;
    const base = withDraftApplied();
    if (!base) {
      focusName();
      return;
    }
    if (base !== steps) applyChange(base, resolvedId, "");
    openPage?.("workflow-status");
  }

  return (
    <section
      className={`qp-editor ${below ? "qp-editor-below" : "qp-editor-right"}`}
      aria-label="Workflow editor"
    >
      <div className="qp-top qp-editor-top">
        <div className="qp-editor-heading">
          <p className="qp-eyebrow">Workflow editor</p>
          <h1>Release pipeline</h1>
          <p className="qp-editor-sub">
            {steps.length} steps · Relay release · Saved automatically
          </p>
        </div>
        <div className="qp-actions qp-editor-actions">
          <Button
            type="button"
            variant="secondary"
            icon={<Undo2 size={16} aria-hidden="true" />}
            disabled={preview || history.length === 0}
            onClick={undo}
          >
            Undo
          </Button>
          <Button
            type="button"
            variant="quiet"
            icon={<RotateCcw size={15} aria-hidden="true" />}
            title="Restore the example pipeline. Undo brings your version back."
            disabled={preview || atExample}
            onClick={resetToExample}
          >
            Reset to example
          </Button>
          <Button
            type="button"
            variant="secondary"
            icon={<Plus size={16} aria-hidden="true" />}
            disabled={preview || !selected || selected.kind === "end"}
            onClick={insertAfter}
          >
            Add step
          </Button>
          <Button
            type="button"
            variant="primary"
            icon={<Play size={16} aria-hidden="true" />}
            disabled={preview}
            onClick={runPreview}
          >
            Run preview
          </Button>
        </div>
      </div>

      {notice ? (
        <Alert tone="success" className="qp-editor-notice">
          {notice}
        </Alert>
      ) : null}

      <div className="qp-editor-body">
        <section
          className="qp-editor-stage qp-panel"
          aria-label="Workflow graph"
        >
          <div className="qp-editor-stage-head">
            <div>
              <p className="qp-eyebrow">Graph</p>
              <p className="qp-editor-stage-title">Release pipeline</p>
            </div>
            <p className="qp-editor-stage-meta">Select a step to edit it.</p>
          </div>
          <div className="qp-editor-canvas">
            <PipelineCanvas
              steps={steps}
              selected={resolvedId}
              onSelect={selectStep}
            />
          </div>
          <p className="qp-editor-stage-foot">
            Add step keeps the selected step’s outgoing connections, including
            forks.
          </p>
        </section>

        {selected ? (
          <section
            className="qp-editor-inspector qp-panel"
            aria-label="Step inspector"
          >
            <div className="qp-editor-group">
              <div className="qp-editor-group-head">
                <p className="qp-eyebrow">Step details</p>
                <Badge tone={KIND_TONES[selected.kind]}>
                  {WORKFLOW_KIND_LABELS[selected.kind]}
                </Badge>
              </div>
              <Heading level={2} className="qp-editor-step-title">
                {selected.label}
              </Heading>
              <p className="qp-editor-meta">
                Step ID {selected.id} · {predecessors.length} in ·{" "}
                {successors.length} out
              </p>
              <div className="qp-editor-fields">
                <Field
                  label="Step name"
                  required
                  disabled={preview}
                  hint="Enter saves · Esc discards"
                  error={nameError}
                >
                  {(controlProps) => (
                    <input
                      {...controlProps}
                      ref={nameRef}
                      className="q-field__control"
                      value={name}
                      disabled={preview}
                      onChange={(event) => editName(event.target.value)}
                      onFocus={(event) => event.target.select()}
                      onBlur={() => commitEdits()}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          event.preventDefault();
                          commitEdits();
                        } else if (event.key === "Escape") {
                          discardDraft();
                        }
                      }}
                    />
                  )}
                </Field>
                <Field label="Step details" disabled={preview}>
                  {(controlProps) => (
                    <textarea
                      {...controlProps}
                      className="q-field__control qp-editor-textarea"
                      rows={2}
                      value={detail}
                      disabled={preview}
                      onChange={(event) => editDetail(event.target.value)}
                      onBlur={() => commitEdits()}
                      onKeyDown={(event) => {
                        if (event.key === "Escape") discardDraft();
                      }}
                    />
                  )}
                </Field>
              </div>
            </div>

            <div className="qp-editor-group">
              <p className="qp-eyebrow">Connections</p>
              <div className="qp-editor-connections">
                <div>
                  <p className="qp-editor-connection-label">Runs after</p>
                  {predecessors.length > 0 ? (
                    <div className="qp-editor-chips">
                      {predecessors.map((step) => (
                        <Button
                          key={step.id}
                          type="button"
                          variant="quiet"
                          className="qp-editor-chip"
                          aria-label={`Select step ${step.label}`}
                          disabled={preview}
                          onClick={() => selectStep(step.id)}
                        >
                          {step.label}
                        </Button>
                      ))}
                    </div>
                  ) : (
                    <p className="qp-editor-empty">
                      Nothing runs before this step.
                    </p>
                  )}
                </div>
                <div>
                  <p className="qp-editor-connection-label">Runs next</p>
                  {successors.length > 0 ? (
                    <div className="qp-editor-chips">
                      {successors.map((step) => (
                        <Button
                          key={step.id}
                          type="button"
                          variant="quiet"
                          className="qp-editor-chip"
                          aria-label={`Select step ${step.label}`}
                          disabled={preview}
                          onClick={() => selectStep(step.id)}
                        >
                          {step.label}
                        </Button>
                      ))}
                    </div>
                  ) : (
                    <p className="qp-editor-empty">
                      {selected.kind === "end"
                        ? "This is the last step in the pipeline."
                        : "No next step is connected."}
                    </p>
                  )}
                </div>
              </div>
            </div>

            <div className="qp-editor-group">
              <p className="qp-eyebrow">Change this step</p>
              {isFixedEnd ? (
                <p className="qp-editor-action-note">
                  {selected.kind === "start"
                    ? "The start step stays put."
                    : "The end step stays put."}
                </p>
              ) : null}
              <Button
                type="button"
                variant="danger"
                icon={<Trash2 size={16} aria-hidden="true" />}
                disabled={preview || isFixedEnd}
                onClick={removeSelected}
              >
                Remove step
              </Button>
            </div>
          </section>
        ) : null}
      </div>
    </section>
  );
}
