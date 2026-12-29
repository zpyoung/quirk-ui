import { useRef, useState } from "react";
import { isDarkTopic, samples, type Sample } from "../catalog";
import { ChoiceComments } from "../ChoiceComment";
import { inMode, type Style } from "../styles";
import { SampleView } from "../StyleTest";
import {
  acceptSuggestion,
  promote,
  revisionStyle,
  rollback,
  suggestions,
} from "./history";
import { activeProfile, inheritedStyle, locksFor, resolveStyle } from "./model";
import { flatten } from "./policy";
import { questions } from "./rounds";
import type {
  Choices,
  Field,
  ProfileProps,
  Revision,
  Space,
  Value,
} from "./types";
import "./history.css";

const topics = new Map(questions.map((question) => [question.field, question]));

function fieldName(field: Field) {
  if (field === "dark") return "Color mode";
  const title = topics.get(field)?.title ?? field;
  return isDarkTopic(field) ? `Dark mode: ${title}` : title;
}

function valueName(field: Field, value: Value | undefined) {
  if (value === undefined) return "Default";
  if (field === "dark") return value ? "Dark" : "Light";
  return (
    topics.get(field)?.options.find((option) => option.value === value)
      ?.label ?? String(value)
  );
}

function changedFields(before: Choices, after: Choices) {
  return [...new Set([...Object.keys(before), ...Object.keys(after)])].filter(
    (field) => before[field] !== after[field],
  );
}

function previewMode(style: Style, field: Field | undefined, dark: boolean) {
  if (field === "dark") return style;
  if (field && isDarkTopic(field)) return inMode(style, true);
  return inMode(
    style,
    field === "tone" || field === "accent" || field === "depth" ? false : dark,
  );
}

export default function Evolution(props: ProfileProps) {
  return <ProfileHistory key={props.space.activeId} {...props} />;
}

function ProfileHistory({ space, update, dark }: ProfileProps) {
  const profile = activeProfile(space);
  const parent = space.profiles.find((entry) => entry.id === profile.parentId);
  const [version, setVersion] = useState<number | null>(null);
  const [message, setMessage] = useState<{ error: boolean; text: string }>();
  const versionPicker = useRef<HTMLSelectElement>(null);
  const count = profile.history.length;
  const selected = version !== null && version < count ? version : count;
  const current = selected === count;
  const currentStyle = resolveStyle(space);
  const baseStyle = inheritedStyle(space);
  const before =
    selected === 0 ? baseStyle : revisionStyle(space, selected - 1);
  const after = current ? currentStyle : revisionStyle(space, selected);
  const baseValues = flatten(baseStyle);
  const currentValues = flatten(currentStyle);
  const differences = parent ? changedFields(baseValues, currentValues) : [];
  const localFields = Object.keys(profile.changes);
  const locked = new Set(locksFor(space));
  const parentLocked = new Set(parent ? locksFor(space, parent.id) : []);
  const promotable = localFields.filter(
    (field) => !locked.has(field) && !parentLocked.has(field),
  );
  const suggested = suggestions(space);
  const snapshot = current ? undefined : profile.history[selected];
  const decision = profile.history[selected - 1]?.decision;
  const comments: NonNullable<Revision["decision"]>[] = [];
  for (const { decision } of profile.history) {
    if (decision) comments.push(decision);
  }
  const unchangedByRestore =
    snapshot &&
    [...locked].some(
      (field) =>
        snapshot.changes[field] !== profile.changes[field] ||
        snapshot.answered.includes(field) !== profile.answered.includes(field),
    );

  function commit(
    change: () => Space,
    success: string,
    afterSave?: () => void,
  ) {
    try {
      const next = change();
      if (next === space) {
        setMessage({ error: false, text: "There are no changes to restore." });
        return;
      }
      update(next);
      setVersion(null);
      setMessage({ error: false, text: success });
      afterSave?.();
    } catch (error) {
      setMessage({
        error: true,
        text:
          error instanceof Error ? error.message : "Could not save the change.",
      });
    }
  }

  return (
    <div className="pf-history">
      {message && (
        <p
          className="pf-history-message"
          role={message.error ? "alert" : "status"}
        >
          {message.text}
        </p>
      )}
      <div className="pf-card pf-history-section">
        <h3>Version history</h3>
        <div className="pf-row">
          <label className="pf-field">
            Version
            <select
              ref={versionPicker}
              value={current ? "current" : selected}
              onChange={(event) => {
                setVersion(
                  event.target.value === "current"
                    ? null
                    : Number(event.target.value),
                );
                setMessage(undefined);
              }}
            >
              <option value="current">
                Current version
                {count
                  ? `: ${profile.history[count - 1].label}`
                  : " (initial version)"}
              </option>
              {profile.history.map((_, offset) => {
                const index = count - offset - 1;
                return (
                  <option key={index} value={index}>
                    {index === 0
                      ? "Initial version"
                      : `Version ${index + 1}: ${profile.history[index - 1].label}`}
                  </option>
                );
              })}
            </select>
          </label>
          {!current && (
            <button
              type="button"
              className="pf-btn"
              onClick={() =>
                commit(
                  () => rollback(space, selected),
                  "Version restored.",
                  () => versionPicker.current?.focus(),
                )
              }
            >
              Restore version
            </button>
          )}
        </div>
        <p className="pf-note">
          Versions save local choices. Previews and restores use today’s
          inherited settings.
        </p>
        {unchangedByRestore && (
          <p className="pf-note">
            Restore won’t change choices or reviews that are now locked.
          </p>
        )}
        {decision && (
          <p
            className="pf-note"
            style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}
          >
            <strong>
              {decision.topic}: {decision.choice}
            </strong>
            <br />
            {decision.comment}
          </p>
        )}
        {comments.length > 0 && <ChoiceComments entries={comments} />}
        <VersionComparison
          key={selected}
          {...{ before, after, dark, baseValues }}
          parentName={parent?.name}
          initial={selected === 0}
        />
      </div>
      {parent && (
        <div className="pf-card pf-history-section">
          <h3>Current profile vs. {parent.name}</h3>
          {differences.length ? (
            <details className="pf-history-differences">
              <summary>
                {differences.length}{" "}
                {differences.length === 1
                  ? "setting differs"
                  : "settings differ"}{" "}
                from the parent
              </summary>
              <DifferenceList
                fields={differences}
                base={baseValues}
                current={currentValues}
                parentName={parent.name}
              />
            </details>
          ) : (
            <p className="pf-note">The current profile matches its parent.</p>
          )}
          {promotable.length ? (
            <PromoteChoice
              fields={promotable}
              choices={profile.changes}
              parentName={parent.name}
              onPromote={(field) =>
                commit(
                  () => promote(space, field),
                  `${fieldName(field)} promoted to ${parent.name}.`,
                )
              }
            />
          ) : (
            localFields.length > 0 && (
              <p className="pf-note">
                The local choices are locked and can’t be promoted.
              </p>
            )
          )}
        </div>
      )}
      {suggested.length > 0 && (
        <div className="pf-card pf-history-section">
          <h3>Suggestions from app profiles</h3>
          <p className="pf-note">
            Make a choice shared by several apps the default for this profile.
            App overrides stay in place.
          </p>
          <ul className="pf-history-suggestions">
            {suggested.map(({ field, value, count }) => (
              <li key={JSON.stringify([field, value])} className="pf-row">
                <span>
                  {fieldName(field)}: <strong>{valueName(field, value)}</strong>{" "}
                  <span className="pf-note">({count} apps)</span>
                </span>
                <button
                  type="button"
                  className="pf-btn"
                  aria-label={`Accept suggestion: ${fieldName(field)}, ${valueName(field, value)}`}
                  onClick={() =>
                    commit(
                      () => acceptSuggestion(space, field, value),
                      `${fieldName(field)} suggestion accepted.`,
                    )
                  }
                >
                  Accept suggestion
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function VersionComparison({
  before,
  after,
  dark,
  baseValues,
  parentName,
  initial,
}: {
  before: Style;
  after: Style;
  dark: boolean;
  baseValues: Choices;
  parentName?: string;
  initial: boolean;
}) {
  const [choice, setChoice] = useState<Field>();
  const beforeValues = flatten(before);
  const afterValues = flatten(after);
  const fields = changedFields(beforeValues, afterValues);
  const field = choice && fields.includes(choice) ? choice : fields[0];
  const sample: Sample = topics.get(field)?.sample ?? "workspace";
  const differsFromParent =
    field && parentName && afterValues[field] !== baseValues[field];
  return (
    <div className="pf-history-comparison">
      {fields.length > 1 && (
        <label className="pf-field">
          Compare setting
          <select
            value={field}
            onChange={(event) => setChoice(event.target.value)}
          >
            {fields.map((item) => (
              <option key={item} value={item}>
                {fieldName(item)}
              </option>
            ))}
          </select>
        </label>
      )}
      {field ? (
        <p className="pf-history-caption">
          <strong>{fieldName(field)}</strong> · {samples[sample]}
          {differsFromParent && (
            <span className="pf-history-marker">
              Parent today: {valueName(field, baseValues[field])}
            </span>
          )}
        </p>
      ) : (
        <p className="pf-note">
          {initial
            ? "This version has the same appearance as its starting point."
            : "This version didn’t change the appearance."}
        </p>
      )}
      <div className="pf-history-pair">
        {[
          {
            title: initial ? "Starting point" : "Before",
            style: before,
            values: beforeValues,
          },
          {
            title: initial ? "Initial version" : "After",
            style: after,
            values: afterValues,
          },
        ].map(({ title, style, values }) => (
          <figure key={title} className="pf-history-preview">
            <figcaption>
              <strong>{title}</strong>
              {field && <span>{valueName(field, values[field])}</span>}
            </figcaption>
            <SampleView
              sample={sample}
              target="react"
              style={previewMode(style, field, dark)}
            />
          </figure>
        ))}
      </div>
    </div>
  );
}

function DifferenceList({
  fields,
  base,
  current,
  parentName,
}: {
  fields: Field[];
  base: Choices;
  current: Choices;
  parentName: string;
}) {
  return (
    <dl className="pf-history-settings">
      {fields.map((field) => (
        <div key={field}>
          <dt>{fieldName(field)}</dt>
          <dd>
            {valueName(field, current[field])}{" "}
            <span className="pf-note">
              ({parentName}: {valueName(field, base[field])})
            </span>
          </dd>
        </div>
      ))}
    </dl>
  );
}

function PromoteChoice({
  fields,
  choices,
  parentName,
  onPromote,
}: {
  fields: Field[];
  choices: Choices;
  parentName: string;
  onPromote: (field: Field) => void;
}) {
  const [choice, setChoice] = useState<Field>();
  const field = choice && fields.includes(choice) ? choice : fields[0];
  return (
    <div className="pf-history-promote">
      <p className="pf-note">
        Move one local choice to {parentName}. This profile will inherit it, and
        other profiles that inherit this setting may change.
      </p>
      <div className="pf-row">
        <label className="pf-field">
          Choice to promote
          <select
            value={field}
            onChange={(event) => setChoice(event.target.value)}
          >
            {fields.map((item) => (
              <option key={item} value={item}>
                {fieldName(item)}: {valueName(item, choices[item])}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className="pf-btn"
          onClick={() => onPromote(field)}
        >
          Promote
        </button>
      </div>
    </div>
  );
}
