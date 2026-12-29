import type { Style } from "./styles";
import { normalizeComment } from "./comments";
import {
  catalogVersion,
  darkTests,
  newTests,
  pixelOptionId,
  tests,
  testsById,
  testsByTopic,
  v1Tests,
  type Option,
  type Test,
  type Topic,
} from "./catalog";

export type PickSide = 0 | 1 | "pass";
// v1 votes recorded only the side picked in each round. They are preserved
// as-is in saved JSON and migrated to v2 (stable topic/option IDs) on read.
export type VoteV1 = { topic: Topic; pick: PickSide; retest: boolean };
export type VoteV2 = {
  version: 2;
  catalogVersion: number;
  topic: Topic;
  topicId: string;
  pick: PickSide;
  optionId: string | null;
  retest: boolean;
  comment?: string;
};
export type Vote = VoteV1 | VoteV2;
export type SessionVote = Vote;
export type Session = {
  base: Style;
  active: Topic;
  votes: Vote[];
  review: boolean;
  version?: 2;
  catalogVersion?: number;
  // Frozen new-only continuation queue: study IDs captured when the user
  // chose "continue with new components only", plus the vote count at that
  // moment. Undo never crosses startVote while the scope is active.
  newOnly?: { topics: Topic[]; startVote: number; dark?: true };
};
// Kept at v1 so existing consumers resume saved sessions from the same key.
export const sessionKey = "quirk.style-test.v1";
export { catalogVersion };

export function start(base: Style): Session {
  return {
    version: 2,
    catalogVersion,
    base,
    active: "style",
    votes: [],
    review: false,
  };
}

type Choice = { optionId: string | null; pick: PickSide };

// Replaying choices keeps undo and resume exact, even across topic switches and retests.
function evaluate(test: Test, choices: Choice[]) {
  const { topic, options: variants } = test;
  const pixel = (n: number): Option => ({
    id: pixelOptionId(n),
    label: n + "px",
    patch: { [topic]: n },
  });
  let low = 0;
  let high = typeof variants === "number" ? variants : 0;
  let best: Option | undefined;
  for (let i = 0; ; i++) {
    const state = { ...test, best, round: i + 1 };
    let pair: Option[];
    if (typeof variants === "number") {
      // Bisect the possible ideal radius. Always test adjacent values before settling.
      if (low === high) return { ...state, pair: null };
      const inset = Math.floor((high - low) / 4);
      pair = [pixel(low + inset), pixel(high - inset)];
    } else {
      if (i + 1 === variants.length) return { ...state, pair: null };
      pair = [best ?? variants[0], variants[i + 1]];
    }
    // Move the incumbent between sides so repeatedly clicking one side isn't a default vote.
    if (i % 2) pair.reverse();
    const choice = choices[i];
    if (choice === undefined) return { ...state, pair };
    if (choice.pick === "pass" || choice.optionId === null)
      return { ...state, pair: null };
    const side = pair.findIndex((option) => option.id === choice.optionId);
    // An option ID that is no longer in this round (removed/unknown) is a
    // deterministic no-preference, never a fallback to the recorded side.
    if (side < 0) return { ...state, pair: null };
    best = pair[side];
    if (typeof variants === "number") {
      const mid = (low + high) / 2;
      if (side === i % 2) high = Math.floor(mid);
      else low = Math.ceil(mid);
    }
  }
}

const v1ByTopic = new Map(v1Tests.map((t) => [t.topic, t]));

// catalog.ts owns the full catalog. Only the study topics in newTests
// belong to the new-only continuation queue; legacy topics never enter it.
const newTopics: Topic[] = newTests.map((t) => t.topic);
const newTopicSet = new Set(newTopics);
const darkTopics = darkTests.map(({ topic }) => topic);
function canonicalTopic(vote: VoteV2): Topic {
  return testsById.get(vote.topicId)?.topic ?? vote.topic;
}
// Migrate v1 positional votes using the frozen v1 ordering: replay each
// topic's rounds exactly as v1 did. Already-v2 votes are normalized and
// preserved. Unknown topics
// keep their vote (optionId null); unknown options replay as no-preference.
export function migrateVotes(votes: readonly Vote[] = []): VoteV2[] {
  const legacyChoices = new Map<Topic, Choice[]>();
  const out: VoteV2[] = [];
  for (const vote of votes) {
    if ("version" in vote && vote.version === 2) {
      const topicId = vote.topicId ?? vote.topic;
      const normalized: VoteV2 = {
        version: 2,
        catalogVersion: vote.catalogVersion ?? catalogVersion,
        topic: canonicalTopic({ ...vote, topicId }),
        topicId,
        pick: vote.pick,
        optionId: vote.optionId ?? null,
        retest: !!vote.retest,
      };
      const comment = normalizeComment(vote.comment);
      if (comment !== undefined) normalized.comment = comment;
      let topicChoices = legacyChoices.get(normalized.topic);
      if (normalized.retest || !topicChoices) {
        topicChoices = [];
        legacyChoices.set(normalized.topic, topicChoices);
      }
      topicChoices.push({
        optionId: normalized.optionId,
        pick: normalized.pick,
      });
      out.push(normalized);
      continue;
    }
    const prior: Choice[] = vote.retest
      ? []
      : (legacyChoices.get(vote.topic) ?? []);
    let optionId = null;
    const test = v1ByTopic.get(vote.topic);
    if (test && vote.pick !== "pass") {
      const state = evaluate(test, prior);
      optionId = state.pair?.[vote.pick]?.id ?? null;
    }
    legacyChoices.set(vote.topic, [...prior, { optionId, pick: vote.pick }]);
    out.push({
      version: 2,
      catalogVersion,
      topic: vote.topic,
      topicId: vote.topic,
      pick: vote.pick,
      optionId,
      retest: !!vote.retest,
    });
  }
  return out;
}

export function migrateSession(input: unknown): Session {
  if (!input || typeof input !== "object")
    throw new TypeError("Invalid style test session");
  const s = input as Session;
  const votes = migrateVotes(s.votes ?? []);
  const session: Session = {
    version: 2,
    catalogVersion,
    base: s.base,
    active: s.active,
    votes,
    review: !!s.review,
  };
  const scope = s.newOnly;
  if (scope && Array.isArray(scope.topics)) {
    const topics = scope.topics.filter(
      (t): t is Topic => typeof t === "string",
    );
    const startVote =
      typeof scope.startVote === "number" && Number.isFinite(scope.startVote)
        ? Math.max(0, Math.min(votes.length, Math.floor(scope.startVote)))
        : votes.length;
    session.newOnly = scope.dark
      ? { topics: darkTopics, startVote, dark: true }
      : { topics, startVote };
  }
  return session;
}

// Style may carry per-study variant picks under `variants`, keyed by study
// ID. Merging is always by key so one pick never wipes unrelated decisions.
// A preset candidate replaces the foundation fields but never wipes variant
// decisions already recorded in the base style.
export function mergeStyle(base: Style, option: Option): Style {
  const merged = {
    ...base.variants,
    ...option.preset?.variants,
    ...option.patch.variants,
  };
  const result = { ...base, ...option.preset, ...option.patch };
  if (Object.keys(merged).length) result.variants = merged;
  else delete result.variants;
  return result;
}
function scopeTopics(session: Session): Topic[] {
  if (!session.newOnly) return tests.map((t) => t.topic);
  if (session.newOnly.dark) return darkTopics;
  const queue = session.newOnly.topics;
  if (!Array.isArray(queue)) return [];
  return [...new Set(queue)].filter((t) => newTopicSet.has(t));
}
function unfinishedNewTopics(
  session: Session,
  tracks = results(session).tracks,
): Topic[] {
  if (!session.newOnly || session.newOnly.dark)
    return newTopics.filter((t) => tracks.get(t)?.pair);
  const frozen = new Set(session.newOnly.topics ?? []);
  const remaining = scopeTopics(session).filter((t) => tracks.get(t)?.pair);
  for (const t of newTopics)
    if (!frozen.has(t) && tracks.get(t)?.pair) remaining.push(t);
  return remaining;
}
export function remainingNew(session: Session): Topic[] {
  return unfinishedNewTopics(session);
}
function resumeNewScope(migrated: Session): Session {
  const scope = migrated.newOnly!;
  const { tracks } = results(migrated);
  const remaining = unfinishedNewTopics(migrated, tracks);
  if (!remaining.length) return { ...migrated, review: true };
  const active = remaining.includes(migrated.active)
    ? migrated.active
    : remaining[0];
  const frozenRemaining = scopeTopics(migrated).filter(
    (t) => tracks.get(t)?.pair,
  );
  if (!frozenRemaining.length) {
    return {
      ...migrated,
      newOnly: { topics: remaining, startVote: migrated.votes.length },
      active,
      review: false,
    };
  }
  const frozen = new Set(scope.topics);
  const gained = remaining.filter((t) => !frozen.has(t));
  if (!gained.length) return { ...migrated, active, review: false };
  return {
    ...migrated,
    newOnly: {
      topics: [...scope.topics, ...gained],
      startVote: scope.startVote,
    },
    active,
    review: false,
  };
}
export function remainingDark(session: Session): Topic[] {
  const { tracks } = results(session);
  return darkTopics.filter((topic) => tracks.get(topic)?.pair);
}

export function continueDark(session: Session): Session {
  const migrated = migrateSession(session);
  const remaining = remainingDark(migrated);
  return {
    ...migrated,
    newOnly: {
      topics: darkTopics,
      startVote: migrated.newOnly?.dark
        ? migrated.newOnly.startVote
        : migrated.votes.length,
      dark: true,
    },
    active: remaining.includes(migrated.active)
      ? migrated.active
      : (remaining[0] ?? darkTopics[0]),
    review: !remaining.length,
  };
}

export function continueNew(session: Session): Session {
  const migrated = migrateSession(session);
  if (migrated.newOnly?.dark) delete migrated.newOnly;
  if (migrated.newOnly) return resumeNewScope(migrated);
  const unfinishedNew = unfinishedNewTopics(migrated);
  if (!unfinishedNew.length) {
    return {
      ...migrated,
      newOnly: { topics: [], startVote: migrated.votes.length },
      review: true,
    };
  }
  return {
    ...migrated,
    newOnly: { topics: unfinishedNew, startVote: migrated.votes.length },
    active: unfinishedNew.includes(migrated.active)
      ? migrated.active
      : unfinishedNew[0],
    review: false,
  };
}
export function allTopics(session: Session): Session {
  const migrated = migrateSession(session);
  delete migrated.newOnly;
  return migrated;
}
export function backToTest(session: Session): Session {
  if (session.newOnly?.dark) return continueDark(session);
  const migrated = migrateSession(session);
  if (migrated.newOnly) return resumeNewScope(migrated);
  const scope = scopeTopics(migrated);
  const { tracks } = results(migrated);
  const unfinished = scope.filter((t) => tracks.get(t)?.pair);
  if (!unfinished.length) return { ...migrated, review: true };
  return {
    ...migrated,
    active: unfinished.includes(migrated.active)
      ? migrated.active
      : unfinished[0],
    review: false,
  };
}

export function results(session: Session) {
  const votes = migrateVotes(session.votes ?? []);
  const choices = new Map<Topic, Choice[]>();
  for (const vote of votes) {
    const topic = canonicalTopic(vote);
    let topicChoices = choices.get(topic);
    if (vote.retest || !topicChoices) {
      topicChoices = [];
      choices.set(topic, topicChoices);
    }
    topicChoices.push({ optionId: vote.optionId, pick: vote.pick });
  }
  const tracks = new Map(
    tests.map((test) => [
      test.topic,
      evaluate(test, choices.get(test.topic) ?? []),
    ]),
  );
  // All tracks are always exposed so merged results work in any scope.
  // A whole-style choice sets the foundation; explicit decisions override
  // it. Variant picks accumulate into one map by study ID instead of
  // copying the variants object for every track.
  const style: Style = {
    ...(tracks.get("style")?.best?.preset ?? session.base),
  };
  const variants = { ...style.variants };
  for (const { best } of tracks.values()) {
    if (!best || best.preset) continue;
    Object.assign(style, best.patch);
    if (best.patch.variants) Object.assign(variants, best.patch.variants);
  }
  if (Object.keys(variants).length) style.variants = variants;
  else delete style.variants;
  return { tracks, style };
}

export function currentTrial(session: Session) {
  const { tracks, style } = results(session);
  const votes = migrateVotes(session.votes ?? []);
  const scope = scopeTopics(session);
  const activeTest = testsByTopic.get(session.active);
  const activeInScope =
    activeTest !== undefined &&
    (!session.newOnly || scope.includes(activeTest.topic));
  const scopedFallback = session.newOnly
    ? (scope[0] ?? newTopics[0])
    : undefined;
  const current =
    (activeInScope ? tracks.get(activeTest.topic) : undefined) ??
    scope.map((t) => tracks.get(t)!).find((t) => t.pair) ??
    (scopedFallback ? tracks.get(scopedFallback) : undefined) ??
    tracks.get("style")!;
  const retest = !current.pair;
  const trial = retest ? evaluate(current, []) : current;
  function vote(pick: PickSide, comment?: string): Session {
    const option = pick === "pass" ? null : trial.pair?.[pick];
    const nextVote: VoteV2 = {
      version: 2,
      catalogVersion,
      topic: trial.topic,
      topicId: trial.id,
      pick,
      optionId: option?.id ?? null,
      retest,
    };
    const normalizedComment = normalizeComment(comment);
    if (normalizedComment !== undefined) nextVote.comment = normalizedComment;
    const nextVotes = [...votes, nextVote];
    const updated = results({ ...session, votes: nextVotes }).tracks;
    const index = scope.indexOf(trial.topic);
    const start = index >= 0 ? index : 0;
    const ordered = [...scope.slice(start), ...scope.slice(0, start)];
    const next = session.review
      ? undefined
      : ordered.find((t) => updated.get(t)?.pair);
    return {
      ...session,
      version: 2,
      catalogVersion,
      votes: nextVotes,
      active: next ?? trial.topic,
      review: !next,
    };
  }
  return { tracks, style, trial, retest, vote };
}

export function canUndo(session: Session): boolean {
  const count = (session.votes ?? []).length;
  if (count === 0) return false;
  const startVote = session.newOnly?.startVote;
  return typeof startVote !== "number" || count > startVote;
}
export function undo(session: Session): Session {
  const migrated = migrateSession(session);
  const last = migrated.votes.at(-1);
  if (!last || !canUndo(migrated)) return migrated;
  return {
    ...migrated,
    votes: migrated.votes.slice(0, -1),
    active: last.topic,
    review: false,
  };
}
