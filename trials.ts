import type { Style } from "./styles";
import {
  catalogVersion,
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

function canonicalTopic(vote: VoteV2): Topic {
  return (testsById.get(vote.topicId)?.topic ?? vote.topic) as Topic;
}

// Migrate v1 positional votes using the frozen v1 ordering: replay each
// topic's rounds exactly as v1 did and record the option picked in each
// round. Already-v2 votes are normalized and preserved. Unknown topics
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
  return {
    version: 2,
    catalogVersion,
    base: s.base,
    active: s.active,
    votes: migrateVotes(s.votes ?? []),
    review: !!s.review,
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
  // A whole-style choice sets the foundation; explicit decisions always override it.
  const style = { ...(tracks.get("style")?.best?.preset ?? session.base) };
  for (const { best } of tracks.values()) {
    if (best && !best.preset) Object.assign(style, best.patch);
  }
  return { tracks, style };
}

export function currentTrial(session: Session) {
  const { tracks, style } = results(session);
  const votes = migrateVotes(session.votes ?? []);
  const current =
    tracks.get(session.active) ??
    tests.map((t) => tracks.get(t.topic)!).find((t) => t.pair) ??
    tracks.get("style")!;
  const retest = !current.pair;
  const trial = retest ? evaluate(current, []) : current;
  function vote(pick: PickSide): Session {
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
    const nextVotes = [...votes, nextVote];
    const updated = results({ ...session, votes: nextVotes }).tracks;
    const index = tests.findIndex((t) => t.topic === trial.topic);
    const next =
      tests.slice(index).find((t) => updated.get(t.topic)!.pair) ??
      tests.find((t) => updated.get(t.topic)!.pair);
    return {
      ...session,
      version: 2,
      catalogVersion,
      votes: nextVotes,
      active: next?.topic ?? trial.topic,
      review: !next,
    };
  }
  return { tracks, style, trial, retest, vote };
}

export function undo(session: Session): Session {
  const votes = migrateVotes(session.votes ?? []);
  const last = votes.at(-1);
  if (!last)
    return {
      ...session,
      version: 2,
      catalogVersion,
      votes,
      review: !!session.review,
    };
  return {
    ...session,
    version: 2,
    catalogVersion,
    votes: votes.slice(0, -1),
    active: last.topic,
    review: false,
  };
}
