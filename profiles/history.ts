import type { Style } from "../styles";
import { activeProfile, locksFor, resolveStyle, revise } from "./model";
import { accepts, flatten } from "./policy";
import type { Field, Profile, Revision, Space, Value } from "./types";

type Suggestion = { field: Field; value: Value; count: number };

function revisionAt(profile: Profile, index: number): Revision {
  const revision = profile.history[index];
  if (!revision) throw new Error("That version is no longer available.");
  return revision;
}

export function rollback(space: Space, index: number): Space {
  const profile = activeProfile(space);
  return revise(
    space,
    profile.id,
    revisionAt(profile, index),
    "Restored an earlier version",
  );
}

export function revisionStyle(space: Space, index: number): Style {
  const profile = activeProfile(space);
  const { changes, answered, locks } = revisionAt(profile, index);
  return resolveStyle({
    ...space,
    profiles: space.profiles.map((entry) =>
      entry.id === profile.id ? { ...entry, changes, answered, locks } : entry,
    ),
  });
}

function setSharedChoice(
  space: Space,
  profile: Profile,
  field: Field,
  value: Value,
  label: string,
): Space {
  if (!accepts(field, value))
    throw new Error("This choice is no longer supported.");
  if (locksFor(space, profile.id).includes(field)) {
    throw new Error(`This setting is locked for ${profile.name}.`);
  }
  return revise(
    space,
    profile.id,
    {
      ...profile,
      changes: { ...profile.changes, [field]: value },
      answered: profile.answered.includes(field)
        ? profile.answered
        : [...profile.answered, field],
    },
    label,
  );
}

export function promote(space: Space, field: Field): Space {
  const profile = activeProfile(space);
  const parent = space.profiles.find((entry) => entry.id === profile.parentId);
  if (!parent) throw new Error("This profile has no parent to promote to.");
  if (!Object.hasOwn(profile.changes, field))
    throw new Error("There is no local choice to promote.");
  if (locksFor(space, profile.id).includes(field)) {
    throw new Error(`This setting is locked for ${profile.name}.`);
  }
  const value = profile.changes[field];
  const label = `Promoted a choice from ${profile.name}`;
  const next = setSharedChoice(space, parent, field, value, label);
  const changes = { ...profile.changes };
  delete changes[field];
  return revise(
    next,
    profile.id,
    { ...profile, changes },
    `Promoted a choice to ${parent.name}`,
  );
}

export function suggestions(space: Space): Suggestion[] {
  const profile = activeProfile(space);
  const locked = new Set(locksFor(space, profile.id));
  const choices = flatten(resolveStyle(space));
  const repeated = new Map<Field, Map<Value, number>>();
  for (const child of space.profiles) {
    if (child.parentId !== profile.id || child.kind !== "app") continue;
    for (const [field, value] of Object.entries(child.changes)) {
      if (
        locked.has(field) ||
        choices[field] === value ||
        profile.changes[field] === value ||
        !accepts(field, value)
      )
        continue;
      let counts = repeated.get(field);
      if (!counts) repeated.set(field, (counts = new Map()));
      counts.set(value, (counts.get(value) ?? 0) + 1);
    }
  }
  return [...repeated]
    .flatMap(([field, counts]) =>
      [...counts].flatMap(([value, count]) =>
        count >= 2 ? [{ field, value, count }] : [],
      ),
    )
    .sort((a, b) => b.count - a.count || a.field.localeCompare(b.field));
}

export function acceptSuggestion(
  space: Space,
  field: Field,
  value: Value,
): Space {
  if (
    !suggestions(space).some(
      (suggestion) => suggestion.field === field && suggestion.value === value,
    )
  ) {
    throw new Error("This suggestion is no longer available.");
  }
  return setSharedChoice(
    space,
    activeProfile(space),
    field,
    value,
    "Accepted a suggestion from app profiles",
  );
}
