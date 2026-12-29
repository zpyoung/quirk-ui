import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { catalogVersion, tests, v1Tests, v1TopicOrder } from "../catalog";
import {
  currentTrial,
  migrateSession,
  migrateVotes,
  results,
  start,
  undo,
  type Session,
  type VoteV2,
} from "../trials";
import { pairedPropsFor, tokenNames, tokens, type Style } from "../styles";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const saved = JSON.parse(
  readFileSync(join(root, "quirk-style-test.json"), "utf8"),
) as Session;
const expectedSaved = JSON.parse(
  readFileSync(join(root, "quirk-style.json"), "utf8"),
) as Style & { tokens: ReturnType<typeof tokens> };

let checks = 0;
function eq(actual: unknown, expected: unknown, message?: string) {
  assert.deepEqual(actual, expected, message);
  checks++;
}
function ok(value: unknown, message?: string) {
  assert.ok(value, message);
  checks++;
}

// --- Replay of the saved v1 session: 115 votes across 41 topics ---
eq(saved.votes.length, 115, "saved v1 vote count");
eq(new Set(saved.votes.map((v) => v.topic)).size, 41, "saved v1 topics");
eq(tests.length, 41, "catalog topics");
eq(v1Tests.length, 41, "v1 snapshot topics");
eq(
  v1TopicOrder,
  tests.map((t) => t.topic),
  "original ordering preserved",
);
for (const t of tests) {
  eq(t.id, t.topic, "stable topic id");
  ok(["token", "layout", "control"].includes(t.kind), "topic kind classified");
}
eq(tests.find((t) => t.topic === "accent")?.kind, "token");
eq(tests.find((t) => t.topic === "labelPosition")?.kind, "control");
eq(tests.find((t) => t.topic === "buttonStyle")?.kind, "control");

const migrated = migrateSession(saved);
eq(migrated.version, 2);
eq(migrated.catalogVersion, catalogVersion);
eq(migrated.votes.length, 115, "migration preserves every vote");
const migratedVotes = migrated.votes as VoteV2[];
for (const vote of migratedVotes) {
  eq(vote.version, 2);
  eq(vote.topicId, vote.topic, "stable topic id stored");
  eq(vote.catalogVersion, catalogVersion, "catalog version stored");
  if (vote.pick !== "pass") {
    ok(vote.optionId, "non-pass vote carries an option id");
    const test = tests.find((t) => t.topic === vote.topic)!;
    if (typeof test.options === "number")
      ok(/^\d+px$/.test(vote.optionId!), "numeric option id is a pixel value");
    else
      ok(
        test.options.some((o) => o.id === vote.optionId),
        "option id exists in catalog: " + vote.topic + "/" + vote.optionId,
      );
  } else {
    eq(vote.optionId, null, "pass votes carry no option id");
  }
}

const replayed = results(migrated);
eq(replayed.style, results(saved).style, "v1 and v2 replay agree");
const { tokens: expectedTokens, ...expectedStyle } = expectedSaved;
eq(replayed.style, expectedStyle, "replayed profile matches saved profile");
eq(
  tokens(replayed.style),
  expectedTokens,
  "replayed tokens match saved tokens",
);
eq(
  [...replayed.tracks.values()].filter((t) => !t.pair).length,
  41,
  "all 41 topics complete",
);
eq(replayed.tracks.get("radius")?.best?.patch.radius, expectedStyle.radius);
const toneVotes = migratedVotes.filter((v) => v.topic === "tone");
eq(
  toneVotes.at(-1)?.optionId,
  String(replayed.style.tone),
  "final tone vote names the winning option by id",
);

// --- Resume: JSON round-trip and re-migration are idempotent ---
const resumed = migrateSession(JSON.parse(JSON.stringify(migrated)));
eq(resumed.votes, migrated.votes, "resume keeps v2 votes byte-for-byte");
eq(results(resumed).style, replayed.style, "resume replays identically");
eq(migrateVotes(migratedVotes), migratedVotes, "migration is idempotent");

// --- Undo ---
const undone = undo(migrated);
eq(undone.votes.length, 114, "undo drops the last vote");
eq(
  undone.active,
  migratedVotes.at(-1)!.topic,
  "undo returns to the last topic",
);
eq(undone.review, false);
eq(
  results(undone).style,
  results(migrateSession({ ...saved, votes: saved.votes.slice(0, -1) })).style,
  "undo matches replaying the truncated v1 session",
);
eq(
  undo(start(saved.base)).votes.length,
  0,
  "undo on an empty session is a no-op",
);

// --- No-preference (pass) is deterministic ---
const passSession = migrateSession({
  base: saved.base,
  active: "accent",
  review: false,
  votes: [{ topic: "accent", pick: "pass", retest: false }],
});
eq((passSession.votes as VoteV2[])[0].optionId, null);
ok(
  results(passSession).tracks.get("accent")?.best === undefined,
  "pass leaves the topic undecided",
);
eq(
  results(passSession).style.accent,
  saved.base.accent,
  "pass keeps base accent",
);

// --- Retest resets only its own topic ---
const darkOnce: Session = {
  base: saved.base,
  active: "dark",
  review: false,
  votes: [{ topic: "dark", pick: 1, retest: false }],
};
eq(results(darkOnce).tracks.get("dark")?.best?.patch.dark, true);
const darkRetest: Session = {
  ...darkOnce,
  votes: [...darkOnce.votes, { topic: "dark", pick: 0, retest: true }],
};
eq(results(darkRetest).tracks.get("dark")?.best?.patch.dark, false);
eq(
  results(undo(darkRetest)).tracks.get("dark")?.best?.patch.dark,
  true,
  "undoing a retest restores the previous decision",
);
const darkPass: Session = {
  ...darkRetest,
  votes: [...darkOnce.votes, { topic: "dark", pick: "pass", retest: true }],
};
ok(
  results(darkPass).tracks.get("dark")?.best === undefined,
  "retest pass clears the earlier decision",
);

// --- Option ids, not sides, drive replay (incumbent swaps sides) ---
const labelV1: Session = {
  base: saved.base,
  active: "labelPosition",
  review: false,
  votes: [
    { topic: "labelPosition", pick: 0, retest: false },
    { topic: "labelPosition", pick: 0, retest: false },
  ],
};
const labelMigrated = migrateVotes(labelV1.votes);
eq(
  labelMigrated.map((v) => v.optionId),
  ["above", "inside"],
  "v1 sides migrate to the options actually picked in each round",
);
eq(
  results({ ...labelV1, votes: labelMigrated }).tracks.get("labelPosition")
    ?.best?.patch.labelPosition,
  "inside",
);
const labelById: Session = {
  ...labelV1,
  votes: labelMigrated.map((v) => ({ ...v, pick: 1 as const })),
};
eq(
  results(labelById).tracks.get("labelPosition")?.best?.patch.labelPosition,
  "inside",
  "replay follows option ids even when recorded sides are flipped",
);

// --- Unknown options and topics never crash or override ---
const unknownOption: Session = {
  ...start(saved.base),
  votes: [
    {
      version: 2,
      catalogVersion,
      topic: "accent",
      topicId: "accent",
      pick: 0,
      optionId: "does-not-exist",
      retest: false,
    },
  ],
};
ok(
  results(unknownOption).tracks.get("accent")?.best === undefined,
  "unknown option id is a no-preference",
);
eq(results(unknownOption).style.accent, saved.base.accent);
const unknownTopic = migrateSession({
  base: saved.base,
  active: "nope",
  review: false,
  votes: [{ topic: "nope", pick: 0, retest: false }],
});
eq((unknownTopic.votes as VoteV2[])[0].optionId, null);
eq(results(unknownTopic).tracks.size, 41, "unknown topic vote is ignored");
ok(currentTrial(unknownTopic).trial, "unknown active topic falls back safely");

// --- Live votes record v2 ids ---
const first = currentTrial(start(saved.base));
const afterFirst = first.vote(0);
eq((afterFirst.votes[0] as VoteV2).version, 2);
eq((afterFirst.votes[0] as VoteV2).topicId, "style");
ok(
  (afterFirst.votes[0] as VoteV2).optionId,
  "live vote records the picked option",
);
const afterPass = currentTrial(start(saved.base)).vote("pass");
eq((afterPass.votes[0] as VoteV2).optionId, null);
eq(
  results(afterPass).tracks.get("style")?.pair,
  null,
  "live pass completes the topic as no-preference",
);
ok(
  currentTrial(saved).trial.topic === "edgeStyle",
  "saved session resumes on its topic",
);

// --- Tokens vs structural/control preferences (paired preview data) ---
const style = replayed.style;
ok(tokenNames.includes("--accent"), "accent is a CSS token");
ok(
  !tokenNames.some((k) => k.includes("label")),
  "label position is not a token",
);
const beside = { ...style, labelPosition: "beside" as const };
eq(tokens(beside), tokens(style), "labelPosition changes no CSS token");
eq(
  pairedPropsFor(beside).textField.labelPosition,
  "beside",
  "both renderers receive the same structural label position",
);
eq(
  pairedPropsFor(beside).button,
  pairedPropsFor(style).button,
  "changing label position leaves button choices intact",
);
eq(
  tokens({ ...style, field: "filled" }),
  tokens(style),
  "field style is not a token",
);
const accented = { ...style, accent: "#5055ed" };
eq(
  tokens(accented)["--accent"],
  "#5055ed",
  "token change reaches both renderers",
);
ok(tokens(accented)["--bg"] !== undefined, "token map stays complete");
eq(
  pairedPropsFor(accented),
  pairedPropsFor(style),
  "changing a token leaves structural/control choices intact",
);
eq(
  pairedPropsFor({ ...style, buttonStyle: "outline" }).button.variant,
  "secondary",
);
eq(pairedPropsFor(style).textField.field, style.field ?? "outline");

console.log(
  "migration.ts: " + checks + " checks passed (115 votes, 41 topics replayed)",
);
