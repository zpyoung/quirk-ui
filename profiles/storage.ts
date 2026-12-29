import { normalizeComment } from "../comments";
import type { Style } from "../styles";
import { fromBundle } from "./bundle";
import { createProfile, initialSpace } from "./model";
import { accepts, isField } from "./policy";
import { cleanScreen } from "./screens";
import type {
  Field,
  Profile,
  Revision,
  Screen,
  Snapshot,
  Space,
} from "./types";

const storageKey = "quirk.profiles.v1";
const repoId = ".quirk/profile.json";
const repoPath = "../.quirk/profile.json";
const repoFiles: Record<string, string> = import.meta.env
  ? import.meta.glob<string>("../.quirk/profile.json", {
      eager: true,
      import: "default",
      query: "?raw",
    })
  : {};

function invalid(detail: string): never {
  throw new Error(detail);
}

function record(value: unknown, detail: string): Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value))
    invalid(detail);
  return value as Record<string, unknown>;
}

function text(value: unknown, detail: string): string {
  if (typeof value !== "string" || !value.trim()) invalid(detail);
  return value;
}

function list(value: unknown, detail: string): unknown[] {
  if (!Array.isArray(value)) invalid(detail);
  return value;
}

function fields(value: unknown, detail: string): Field[] {
  const items = list(value, detail);
  if (!items.every(isField) || new Set(items).size !== items.length)
    invalid(detail);
  return items;
}

function snapshot(input: Record<string, unknown>): Snapshot {
  const changes: Snapshot["changes"] = {};
  for (const [field, value] of Object.entries(
    record(input.changes, "Invalid profile choices."),
  )) {
    if (!isField(field) || !accepts(field, value))
      invalid("Invalid profile choice.");
    changes[field] = value;
  }
  return {
    changes,
    answered: fields(input.answered, "Invalid reviewed topics."),
    locks: fields(input.locks, "Invalid profile locks."),
  };
}

function revision(value: unknown): Revision {
  const input = record(value, "Invalid profile history entry.");
  const { at } = input;
  if (
    typeof at !== "number" ||
    !Number.isFinite(at) ||
    at < 0 ||
    at > 8.64e15
  ) {
    invalid("Invalid profile history date.");
  }
  const entry: Revision = {
    ...snapshot(input),
    at,
    label: text(input.label, "Missing profile history label."),
  };
  if (input.decision !== undefined) {
    const detail = "Invalid profile choice comment.";
    const { topic, choice, comment } = record(input.decision, detail);
    const normalized = normalizeComment(text(comment, detail));
    if (normalized) {
      entry.decision = {
        topic: text(topic, detail),
        choice: text(choice, detail),
        comment: normalized,
      };
    }
  }
  return entry;
}

function screen(value: unknown): Screen {
  const input = record(value, "Invalid profile screen.");
  const { width, height } = input;
  if (
    typeof width !== "number" ||
    !Number.isFinite(width) ||
    width <= 0 ||
    typeof height !== "number" ||
    !Number.isFinite(height) ||
    height <= 0
  ) {
    invalid("Invalid profile screen dimensions.");
  }
  const source: Screen = {
    name: text(input.name, "Missing profile screen name."),
    width,
    height,
  };
  for (const field of ["html", "css", "image"] as const) {
    const content = input[field];
    if (content !== undefined) {
      if (typeof content !== "string")
        invalid("Invalid profile screen content.");
      source[field] = content;
    }
  }
  return cleanScreen(source);
}

function profile(value: unknown): Profile {
  const input = record(value, "Invalid profile record.");
  const { kind } = input;
  if (kind !== "personal" && kind !== "app" && kind !== "user")
    invalid("Invalid profile type.");
  const state = snapshot(input);
  const history = list(input.history, "Invalid profile history.").map(revision);
  if (
    kind !== "app" &&
    (state.locks.length || history.some((entry) => entry.locks.length))
  ) {
    invalid("Only app profiles can set locks.");
  }
  const name = text(input.name, "Missing profile name.").trim();
  if (name.length > 80) invalid("Profile name is longer than 80 characters.");
  return {
    ...state,
    id: text(input.id, "Missing profile ID."),
    name,
    kind,
    parentId:
      input.parentId === null
        ? null
        : text(input.parentId, "Invalid parent profile ID."),
    history,
    screens: list(input.screens, "Invalid profile screens.").map(screen),
  };
}

function restore(value: unknown): Space {
  const input = record(value, "Invalid workspace record.");
  if (input.version !== 1) invalid("Unsupported workspace version.");
  const profiles = list(input.profiles, "Invalid profile list.").map(profile);
  const activeId = text(input.activeId, "Missing active profile ID.");
  const byId = new Map<string, Profile>();
  const names = new Set<string>();
  for (const item of profiles) {
    const name = item.name.toLowerCase();
    if (byId.has(item.id) || names.has(name))
      invalid("Duplicate profile ID or name.");
    if (item.id === repoId && (item.kind !== "app" || item.parentId !== null)) {
      invalid("Invalid repository profile.");
    }
    byId.set(item.id, item);
    names.add(name);
  }
  const personal = byId.get("personal");
  if (personal?.kind !== "personal" || personal.parentId !== null)
    invalid("Missing personal profile.");
  if (!byId.has(activeId)) invalid("The active profile is missing.");

  for (const { kind, parentId } of profiles) {
    const parent = parentId === null ? undefined : byId.get(parentId);
    if (parentId !== null && !parent) invalid("A parent profile is missing.");
    if (
      (kind === "user" && (!parent || parent.kind === "personal")) ||
      (kind === "app" && parent?.kind === "user") ||
      (kind === "personal" && parent && parent.kind !== "personal")
    ) {
      invalid("A profile has an incompatible parent.");
    }
  }

  const complete = new Set<string>();
  for (const item of profiles) {
    if (complete.has(item.id)) continue;
    const lineage = new Set<string>();
    let current: Profile | undefined = item;
    while (current && !complete.has(current.id)) {
      if (lineage.has(current.id))
        invalid("Profile inheritance contains a cycle.");
      lineage.add(current.id);
      current =
        current.parentId === null ? undefined : byId.get(current.parentId);
    }
    for (const id of lineage) complete.add(id);
  }
  return { version: 1, activeId, profiles };
}

function discover(space: Space): Space {
  const source = repoFiles[repoPath];
  if (source === undefined || space.profiles.some(({ id }) => id === repoId))
    return space;
  try {
    const bundle = fromBundle(JSON.parse(source));
    const names = new Set(space.profiles.map(({ name }) => name.toLowerCase()));
    const baseName = bundle.name.trim();
    let name = baseName;
    for (let suffix = 1; names.has(name.toLowerCase()); suffix++) {
      const label = ` (repository${suffix === 1 ? "" : ` ${suffix}`})`;
      name = `${baseName.slice(0, 80 - label.length).trimEnd()}${label}`;
    }
    const added = createProfile(space, {
      ...bundle,
      name,
      kind: "app",
      parentId: null,
    });
    // The stable ID preserves local edits even if the file changes or the profile is renamed.
    return {
      ...added,
      activeId: space.activeId,
      profiles: added.profiles.map((item) =>
        item.id === added.activeId ? { ...item, id: repoId } : item,
      ),
    };
  } catch (error) {
    console.warn("Could not load .quirk/profile.json.", error);
    return space;
  }
}

export function loadSpace(personal: Style): Space {
  let raw: string | null | undefined;
  try {
    raw = globalThis.localStorage?.getItem(storageKey);
  } catch (cause) {
    throw new Error(
      "Could not read your saved design profiles from browser storage.",
      { cause },
    );
  }
  if (raw == null) return discover(initialSpace(personal));

  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch (cause) {
    throw new Error(
      "Your saved design profiles could not be opened. The saved data was left in place.",
      { cause },
    );
  }
  let space: Space;
  try {
    space = restore(data);
  } catch (cause) {
    const detail = cause instanceof Error ? ` ${cause.message}` : "";
    throw new Error(
      `Your saved design profiles could not be opened.${detail} The saved data was left in place.`,
      { cause },
    );
  }
  return discover(space);
}

export function saveSpace(space: Space): void {
  try {
    const storage = globalThis.localStorage;
    if (!storage) throw new Error("Browser storage is unavailable.");
    storage.setItem(storageKey, JSON.stringify(space));
  } catch (cause) {
    const message =
      cause instanceof Error && cause.name === "QuotaExceededError"
        ? "Could not save your design profile changes. Browser storage is full."
        : "Could not save your design profile changes to browser storage.";
    throw new Error(message, { cause });
  }
}
