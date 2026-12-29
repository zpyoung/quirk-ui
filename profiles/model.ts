import { isDarkTopic, isStudyId, tests } from "../catalog";
import { normalizeComment } from "../comments";
import { presets, type Style } from "../styles";
import {
  accepts,
  defaultLocks,
  flatten,
  isField,
  requiredLocks,
  safeStyle,
} from "./policy";
import type {
  Choices,
  Field,
  Kind,
  NewProfile,
  Profile,
  Revision,
  Screen,
  Snapshot,
  Space,
  Value,
} from "./types";

const titles = new Map<Field, string>(
  tests.map(({ topic, title }) => [topic, title]),
);
titles.delete("style");
titles.set("motion", "Motion");

export function nextId(): string {
  return globalThis.crypto.randomUUID();
}

function profileFor(space: Space, id: string): Profile {
  const profile = space.profiles.find((entry) => entry.id === id);
  if (!profile) throw new Error("Design profile not found.");
  return profile;
}

function canInherit(kind: Kind, parent: Kind | undefined): boolean {
  switch (kind) {
    case "personal":
      return parent === undefined || parent === "personal";
    case "app":
      return parent === undefined || parent === "personal" || parent === "app";
    case "user":
      return parent === "app" || parent === "user";
  }
}

function lineage(space: Space, id: string): Profile[] {
  const path = [profileFor(space, id)];
  const seen = new Set([id]);
  let child = path[0];
  while (child.parentId !== null) {
    if (seen.has(child.parentId))
      throw new Error("Design profile inheritance contains a cycle.");
    const parent = profileFor(space, child.parentId);
    if (!canInherit(child.kind, parent.kind))
      throw new Error("Invalid design profile parent.");
    path.push(parent);
    seen.add(parent.id);
    child = parent;
  }
  if (!canInherit(child.kind, undefined))
    throw new Error("A user profile must inherit from an app.");
  return path;
}

export function initialSpace(personal: Style): Space {
  const changes = validChanges(flatten(personal));
  return {
    version: 1,
    activeId: "personal",
    profiles: [
      {
        id: "personal",
        name: "My design",
        kind: "personal",
        parentId: null,
        changes,
        answered: Object.keys(changes),
        locks: [],
        history: [],
        screens: [],
      },
    ],
  };
}

export function activeProfile(space: Space): Profile {
  return profileFor(space, space.activeId);
}

function userLocks(path: readonly Profile[], start: number): Set<Field> {
  const locks = new Set<Field>(requiredLocks);
  for (let i = start; i < path.length; i++) {
    if (path[i].kind === "app")
      for (const field of path[i].locks) locks.add(field);
  }
  return locks;
}

export function locksFor(space: Space, id = space.activeId): Field[] {
  const path = lineage(space, id);
  return path[0].kind === "user" ? [...userLocks(path, 1)] : [];
}

function resolve(path: readonly Profile[], start: number): Style {
  const style: Style = { ...presets[0] };
  if (style.variants) style.variants = { ...style.variants };
  const imposed = new Set<Field>(requiredLocks);
  for (let i = path.length - 1; i >= start; i--) {
    const profile = path[i];
    for (const [field, value] of Object.entries(profile.changes)) {
      if (
        (profile.kind === "user" && imposed.has(field)) ||
        !accepts(field, value)
      )
        continue;
      if (isStudyId(field) || isDarkTopic(field)) {
        if (typeof value === "string") (style.variants ??= {})[field] = value;
      } else {
        Reflect.set(style, field, value);
      }
    }
    if (profile.kind === "app")
      for (const field of profile.locks) imposed.add(field);
  }
  if (path[start]) style.name = path[start].name;
  return safeStyle(style);
}

export function resolveStyle(space: Space, id = space.activeId): Style {
  return resolve(lineage(space, id), 0);
}

export function inheritedStyle(space: Space, id = space.activeId): Style {
  return resolve(lineage(space, id), 1);
}

export function screensFor(space: Space, id = space.activeId): Screen[] {
  return (
    lineage(space, id).find((profile) => profile.screens.length > 0)?.screens ??
    []
  );
}

function validChanges(
  changes: Choices,
  inherited?: Choices,
  locked?: ReadonlySet<Field>,
): Choices {
  const result: Choices = {};
  for (const [field, value] of Object.entries(changes)) {
    if (!accepts(field, value) || locked?.has(field)) continue;
    if (value !== inherited?.[field]) result[field] = value;
  }
  return result;
}

function appLocks(locks: readonly Field[]): Field[] {
  return [...new Set([...requiredLocks, ...locks.filter(isField)])];
}

export function createProfile(space: Space, input: NewProfile): Space {
  const name = input.name.trim();
  if (!name || name.length > 80)
    throw new Error("Enter a profile name of 1 to 80 characters.");
  const key = name.toLowerCase();
  if (space.profiles.some((profile) => profile.name.toLowerCase() === key)) {
    throw new Error("A profile with that name already exists.");
  }
  const path = input.parentId === null ? [] : lineage(space, input.parentId);
  if (!canInherit(input.kind, path[0]?.kind)) {
    throw new Error(
      input.kind === "user"
        ? "Choose an app or user profile as the starting point."
        : "Choose a compatible starting profile.",
    );
  }
  const id = nextId();
  const profile: Profile = {
    id,
    name,
    kind: input.kind,
    parentId: input.parentId,
    changes: input.changes
      ? validChanges(
          input.changes,
          flatten(resolve(path, 0)),
          input.kind === "user" ? userLocks(path, 0) : undefined,
        )
      : {},
    answered: [],
    locks: input.kind === "app" ? appLocks(input.locks ?? defaultLocks) : [],
    screens: input.screens?.slice() ?? [],
    history: [],
  };
  return { ...space, activeId: id, profiles: [...space.profiles, profile] };
}

function sameFields(left: Field[], right: Field[]): boolean {
  return (
    left === right ||
    (left.length === right.length &&
      right.every((field) => left.includes(field)))
  );
}

export function revise(
  space: Space,
  id: string,
  next: Snapshot,
  label: string,
): Space {
  const path = lineage(space, id);
  const profile = path[0];
  const locked = profile.kind === "user" ? userLocks(path, 1) : undefined;
  const changes: Choices = {};
  let inherited: Choices | undefined;
  for (const [field, value] of Object.entries(next.changes)) {
    if (locked?.has(field) || !accepts(field, value)) continue;
    if (
      profile.changes[field] === value ||
      value !== (inherited ??= flatten(resolve(path, 1)))[field]
    )
      changes[field] = value;
  }
  const answered = new Set(
    next.answered.filter((field) => isField(field) && !locked?.has(field)),
  );
  if (locked) {
    // A restriction suspends a user choice; an unrelated edit or restore cannot change it.
    for (const field of locked) {
      if (Object.hasOwn(profile.changes, field))
        changes[field] = profile.changes[field];
    }
    for (const field of profile.answered)
      if (locked.has(field)) answered.add(field);
  }
  return updateProfile(
    space,
    profile,
    {
      changes,
      answered: [...answered],
      locks: profile.kind === "app" ? appLocks(next.locks) : [],
    },
    label,
  );
}

function normalizedDecision(
  decision: Revision["decision"],
): Revision["decision"] {
  if (!decision) return undefined;
  const comment = normalizeComment(decision.comment);
  return comment ? { ...decision, comment } : undefined;
}

function updateProfile(
  space: Space,
  profile: Profile,
  next: Snapshot,
  label: string,
  decision?: Revision["decision"],
): Space {
  const { changes, answered, locks } = next;
  if (
    !decision &&
    sameFields(profile.answered, answered) &&
    sameFields(profile.locks, locks)
  ) {
    if (changes === profile.changes) return space;
    const fields = Object.keys(changes);
    if (
      fields.length === Object.keys(profile.changes).length &&
      fields.every((field) => changes[field] === profile.changes[field])
    )
      return space;
  }

  const revision: Revision = {
    changes: profile.changes,
    answered: profile.answered,
    locks: profile.locks,
    label: label.trim() || "Updated profile",
    at: Date.now(),
    ...(decision && { decision }),
  };
  const edited: Profile = {
    ...profile,
    ...next,
    history: [...profile.history, revision],
  };
  return {
    ...space,
    profiles: space.profiles.map((entry) =>
      entry === profile ? edited : entry,
    ),
  };
}

export function applyChoice(
  space: Space,
  field: Field,
  value: Value | undefined,
  decision?: Revision["decision"],
): Space {
  const title = titles.get(field);
  if (!title || (value !== undefined && !accepts(field, value))) return space;
  const path = lineage(space, space.activeId);
  const profile = path[0];
  if (profile.kind === "user" && userLocks(path, 1).has(field)) return space;
  const reset =
    value === undefined || value === flatten(resolve(path, 1))[field];
  let changes = profile.changes;
  const patch = reset ? undefined : value;
  if (patch !== changes[field]) {
    changes = { ...changes };
    if (patch === undefined) delete changes[field];
    else changes[field] = patch;
  }
  const answered = profile.answered.includes(field)
    ? profile.answered
    : [...profile.answered, field];
  return updateProfile(
    space,
    profile,
    { changes, answered, locks: profile.locks },
    reset ? `Reset ${title} to the starting point` : `Changed ${title}`,
    value === undefined ? undefined : normalizedDecision(decision),
  );
}

export function answer(
  space: Space,
  field: Field,
  decision?: Revision["decision"],
): Space {
  const title = titles.get(field);
  if (!title) return space;
  const profile = activeProfile(space);
  const normalized = normalizedDecision(decision);
  const alreadyAnswered = profile.answered.includes(field);
  if ((alreadyAnswered && !normalized) || locksFor(space).includes(field))
    return space;
  return updateProfile(
    space,
    profile,
    {
      changes: profile.changes,
      answered: alreadyAnswered
        ? profile.answered
        : [...profile.answered, field],
      locks: profile.locks,
    },
    `Kept ${title}`,
    normalized,
  );
}

export function setLocks(space: Space, locks: Field[]): Space {
  const profile = activeProfile(space);
  return profile.kind === "app"
    ? updateProfile(
        space,
        profile,
        {
          changes: profile.changes,
          answered: profile.answered,
          locks: appLocks(locks),
        },
        "Changed user permissions",
      )
    : space;
}
