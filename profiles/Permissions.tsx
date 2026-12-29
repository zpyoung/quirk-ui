import { useId, useState } from "react";
import { activeProfile, locksFor, setLocks } from "./model";
import { requiredLocks } from "./policy";
import { questions } from "./rounds";
import type { Field, ProfileProps } from "./types";
import "./create.css";

const groups = [
  {
    name: "Navigation and layout",
    hint: "Where navigation sits and how screens are arranged.",
    fields: [
      "navigation",
      "navActive",
      "layout",
      "inboxLayout",
      "metricLayout",
      "tableStyle",
    ],
  },
  {
    name: "Density and reading",
    hint: "Spacing and the size of body text.",
    fields: ["density", "bodySize", "leading"],
  },
  {
    name: "Light and dark",
    hint: "Whether users can choose light or dark mode and adjust its colors.",
    fields: [
      "dark",
      "tone",
      ...questions
        .filter(({ field }) => field.startsWith("dark:"))
        .map(({ field }) => field),
    ],
  },
  {
    name: "Motion",
    hint: "Let users choose reduced motion independently of their system setting.",
    fields: ["motion"],
  },
];

const extraFields = questions
  .map(({ field }) => field)
  .filter((field) => !groups.some((group) => group.fields.includes(field)));
const labels = new Map<Field, string>(
  questions.map(({ field, title }) => [field, title]),
);
labels.set("dark", "Light or dark mode");
labels.set("dark:canvas", "Dark canvas");
labels.set("bodySize", "Body size");
labels.set("navigation", "Navigation position");
labels.set("motion", "Motion preference");

export default function Permissions({ space, update }: ProfileProps) {
  const id = useId();
  const [error, setError] = useState("");
  const profile = activeProfile(space);
  const app = profile.kind === "app";
  const user = profile.kind === "user";
  const required = new Set(requiredLocks);
  const inherited = new Set<Field>();
  if (app) {
    for (let parentId = profile.parentId; parentId;) {
      const parent = space.profiles.find(({ id }) => id === parentId);
      if (!parent) break;
      if (parent.kind === "app")
        for (const field of parent.locks) inherited.add(field);
      parentId = parent.parentId;
    }
  }
  const locked = new Set(
    app ? [...required, ...inherited, ...profile.locks] : locksFor(space),
  );
  const permissionGroups = [
    ...groups,
    {
      name: "Other design choices",
      hint: "Permissions for the rest of this app’s design.",
      fields: extraFields,
    },
  ];

  function toggle(fields: Field[], allow: boolean) {
    const next = new Set(profile.locks);
    for (const field of fields) {
      if (required.has(field) || inherited.has(field)) continue;
      if (allow) next.delete(field);
      else next.add(field);
    }
    try {
      update(setLocks(space, [...next]));
      setError("");
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Couldn't update permissions.",
      );
    }
  }

  return (
    <section className="pf-card pf-permissions" aria-labelledby={`${id}-title`}>
      <div>
        <h2 id={`${id}-title`}>Permissions</h2>
        <p className="pf-note">
          {app
            ? "Choose what user profiles based on this app can change. These settings don't change the app's design."
            : user
              ? "Your app sets these permissions. Locked fields are inherited and can't be changed in this user profile."
              : "Personal profiles don't set permissions. Create an app profile to decide what its users can change."}
        </p>
      </div>
      {(app || user) && (
        <div className="pf-permission-groups">
          <fieldset
            className="pf-permission-group"
            aria-describedby={`${id}-required`}
          >
            <legend>Brand and control anatomy</legend>
            <p className="pf-note" id={`${id}-required`}>
              These choices stay with the app to keep its identity and controls
              consistent.
            </p>
            <ul className="pf-permission-fields">
              {requiredLocks.map((field) => (
                <li key={field}>
                  <span>{labels.get(field) ?? field}</span>
                  <span className="pf-status">Always locked</span>
                </li>
              ))}
            </ul>
          </fieldset>
          {permissionGroups.map(({ name, hint, fields }, index) => {
            const hintId = `${id}-group-${index}`;
            const visible = fields.filter((field) => !required.has(field));
            if (!visible.length) return null;
            const editable = visible.filter((field) => !inherited.has(field));
            const allowed = visible.filter(
              (field) => !locked.has(field),
            ).length;
            const allAllowed = allowed === editable.length;
            const controls = (
              <>
                {app && editable.length > 1 && (
                  <label className="pf-check pf-group-toggle">
                    <input
                      type="checkbox"
                      checked={allAllowed}
                      ref={(input) => {
                        if (input)
                          input.indeterminate = allowed > 0 && !allAllowed;
                      }}
                      onChange={(event) =>
                        toggle(editable, event.currentTarget.checked)
                      }
                    />
                    <span>Allow all editable in {name.toLowerCase()}</span>
                    <span className="pf-status">
                      {allowed} of {visible.length} allowed
                    </span>
                  </label>
                )}
                <ul className="pf-permission-fields">
                  {visible.map((field) => {
                    const label = labels.get(field) ?? field;
                    const isLocked = locked.has(field);
                    const inheritedLock = inherited.has(field);
                    return (
                      <li key={field}>
                        {app && !inheritedLock ? (
                          <label className="pf-check">
                            <input
                              type="checkbox"
                              checked={!isLocked}
                              aria-label={`Allow users to adjust ${label}`}
                              aria-describedby={hintId}
                              onChange={(event) =>
                                toggle([field], event.currentTarget.checked)
                              }
                            />
                            <span>{label}</span>
                          </label>
                        ) : (
                          <span>{label}</span>
                        )}
                        <span className="pf-status">
                          {inheritedLock
                            ? "Locked by parent app"
                            : isLocked
                              ? "Locked"
                              : "Adjustable"}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </>
            );
            return (
              <fieldset
                className="pf-permission-group"
                key={name}
                aria-describedby={hintId}
              >
                <legend>{name}</legend>
                <p className="pf-note" id={hintId}>
                  {hint}
                </p>
                {fields === extraFields ? (
                  <details className="pf-other-permissions">
                    <summary>
                      {visible.length - allowed} locked · {allowed} adjustable
                    </summary>
                    {controls}
                  </details>
                ) : (
                  controls
                )}
              </fieldset>
            );
          })}
        </div>
      )}
      {error && (
        <p className="pf-create-error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
