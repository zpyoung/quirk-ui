import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  catalogVersion,
  darkTests,
  newTests,
  tests,
  v1Tests,
  v1TopicOrder,
  type Option,
} from "../catalog";
import { registry } from "../core/index";
import { studies, studyId, type StudyId } from "../lab/studies";
import {
  allTopics,
  backToTest,
  canUndo,
  continueDark,
  continueNew,
  currentTrial,
  mergeStyle,
  migrateSession,
  migrateVotes,
  remainingNew,
  results,
  start,
  undo,
  type Session,
  type VoteV2,
} from "../trials";
import { pairedPropsFor, tokenNames, tokens, type Style } from "../styles";
import { darkStudies } from "../dark";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const fixtures = join(root, "tests", "fixtures");
const saved = JSON.parse(
  readFileSync(join(fixtures, "quirk-style-test-v1.json"), "utf8"),
) as Session;
const expectedSaved = JSON.parse(
  readFileSync(join(fixtures, "quirk-style-v1.json"), "utf8"),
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

// The current profile must include every saved choice, not just the v1 tokens.
const current = migrateSession(
  JSON.parse(readFileSync(join(root, "quirk-style-test.json"), "utf8")),
);
const { style: currentStyle } = results(current);
eq(
  { ...currentStyle, tokens: tokens(currentStyle) },
  JSON.parse(readFileSync(join(root, "quirk-style.json"), "utf8")),
  "saved session replays to the exported profile, including study variants",
);
const savedDark = JSON.parse(
  readFileSync(join(root, "dark-theme.json"), "utf8"),
);
for (const { topic, token, options } of darkStudies) {
  const pick = currentStyle.variants?.[topic];
  if (pick) {
    eq(
      savedDark[token],
      options.find(([id]) => id === pick)?.[2],
      `dark palette matches ${topic}`,
    );
  }
}

// --- Replay of the saved v1 session: 115 votes across 41 topics ---
eq(saved.votes.length, 115, "saved v1 vote count");
eq(new Set(saved.votes.map((v) => v.topic)).size, 41, "saved v1 topics");
eq(v1Tests.length, 41, "v1 snapshot topics");
eq(
  v1TopicOrder,
  tests.slice(0, v1Tests.length).map((t) => t.topic),
  "legacy topics stay first in the catalog",
);
eq(
  v1TopicOrder,
  v1Tests.map((t) => t.topic),
  "original ordering preserved",
);
ok(tests.length >= v1Tests.length, "catalog extends the legacy topics");
for (const t of v1Tests) {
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
  v1TopicOrder.filter((topic) => !replayed.tracks.get(topic)?.pair).length,
  41,
  "all 41 legacy topics complete",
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
ok(
  migratedVotes.every((vote) => !("comment" in vote)),
  "old votes do not gain a comment field",
);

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
ok(
  v1TopicOrder.every((t) => results(unknownTopic).tracks.has(t)),
  "legacy tracks are always exposed",
);
eq(
  results(unknownTopic).tracks.size,
  tests.length,
  "unknown topic vote is ignored; all tracks exposed",
);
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
eq(first.vote(0, " \n ").votes, afterFirst.votes, "blank comments are omitted");
const afterPass = currentTrial(start(saved.base)).vote(
  "pass",
  "  Both work. \n",
);
const commentedPass = afterPass.votes[0] as VoteV2;
eq(commentedPass.optionId, null);
eq(commentedPass.comment, "Both work.", "pass records a trimmed comment");
eq(
  migrateSession(JSON.parse(JSON.stringify(afterPass))).votes,
  afterPass.votes,
  "commented pass survives reload",
);
eq(
  migrateSession({ ...afterPass, votes: [{ ...commentedPass, comment: 42 }] })
    .votes,
  currentTrial(start(saved.base)).vote("pass").votes,
  "migration drops malformed comments without changing the vote",
);
eq(
  results(afterPass).tracks.get("style")?.pair,
  null,
  "live pass completes the topic as no-preference",
);
ok(
  currentTrial(saved).trial.topic === "edgeStyle",
  "saved session resumes on its topic",
);

// --- Lab studies: registry coverage (56 components, 8+ compositions) ---
const registryNames = new Set(registry.map((r) => r.name));
const componentStudies = studies.filter((s) =>
  studyId(s).startsWith("component:"),
);
const compositionStudies = studies.filter((s) =>
  studyId(s).startsWith("composition:"),
);
eq(componentStudies.length, 56, "all 56 new registry components studied");
ok(compositionStudies.length >= 8, "at least 8 compositions studied");
eq(
  new Set(studies.map((s) => studyId(s))).size,
  studies.length,
  "study ids are unique",
);
for (const s of componentStudies) {
  ok(registryNames.has(s.name), "component study is in registry: " + s.name);
  eq(s.options.length, 2, "component study offers a pair: " + s.name);
  ok(
    s.options[0].id !== s.options[1].id &&
      s.options[0].label !== s.options[1].label,
    "component pair is distinct: " + s.name,
  );
}
for (const s of compositionStudies) {
  ok(
    s.parts !== undefined && s.parts.length > 0,
    "composition has parts: " + s.name,
  );
  for (const part of s.parts ?? []) {
    ok(
      registryNames.has(part.component),
      "composition part is in registry: " + s.name + "/" + part.component,
    );
  }
  ok(
    s.options[0].id !== s.options[1].id &&
      s.options[0].label !== s.options[1].label,
    "composition pair is distinct: " + s.name,
  );
}
for (const s of studies) {
  ok(
    replayed.tracks.has(studyId(s)),
    "track always exposed for study: " + studyId(s),
  );
}
// --- New-only continuation: frozen queue over the saved session ---
const remainingBefore = remainingNew(migrated);
eq(
  remainingBefore.length,
  newTests.length,
  "saved session still has every new study to do",
);
eq(
  new Set(remainingBefore),
  new Set(newTests.map((t) => t.topic)),
  "remaining new topics are exactly the study ids",
);
ok(
  remainingBefore.every((t) => !v1TopicOrder.includes(t)),
  "legacy topics never enter the new queue",
);
eq(
  remainingNew(start(saved.base)).length,
  newTests.length,
  "fresh session: unfinished legacy topics are ignored by remainingNew",
);
const scoped = continueNew(migrated);
eq(scoped.newOnly?.topics, remainingBefore, "continuation freezes the queue");
eq(scoped.newOnly?.startVote, 115, "continuation records the vote boundary");
eq(scoped.active, remainingBefore[0], "continuation starts at first new topic");
eq(scoped.review, false);
eq(scoped.votes, migrated.votes, "continuation keeps previous picks intact");
eq(
  results(scoped).style,
  replayed.style,
  "legacy decisions intact on entering new-only scope",
);
eq(
  results(scoped).tracks.size,
  tests.length,
  "all tracks exposed inside new-only scope",
);
eq(currentTrial(scoped).trial.topic, scoped.active);
const firstId = remainingBefore[0];
const firstStudyId = firstId as StudyId;
const afterFirstNew = currentTrial(scoped).vote(0, "Easier to scan.");
eq(afterFirstNew.votes.length, 116);
eq((afterFirstNew.votes.at(-1) as VoteV2).topicId, firstId);
eq(afterFirstNew.active, remainingBefore[1], "advances inside frozen queue");
eq(afterFirstNew.review, false);
const pickedId = (afterFirstNew.votes.at(-1) as VoteV2).optionId;
ok(pickedId, "new vote records the picked look id");
const firstTrack = results(afterFirstNew).tracks.get(firstId);
ok(firstTrack && !firstTrack.pair, "voted new topic completes in one round");
eq(firstTrack?.best?.id, pickedId);
eq(
  results(afterFirstNew).style.variants?.[firstStudyId],
  pickedId,
  "variant pick lands in style.variants by study id",
);
const afterFirstStyle = results(afterFirstNew).style;
eq(
  { ...afterFirstStyle, variants: undefined },
  { ...replayed.style, variants: undefined },
  "legacy style untouched by a new vote",
);
eq(
  remainingNew(afterFirstNew).includes(firstId),
  false,
  "completed new topic leaves the queue remainder",
);
eq(remainingNew(afterFirstNew).length, remainingBefore.length - 1);
// --- Skips, jumps and completion inside the frozen queue ---
const skippedId = remainingBefore[2];
const lastId = remainingBefore[remainingBefore.length - 1];
const afterSkippedPass = currentTrial({ ...scoped, active: skippedId }).vote(
  "pass",
);
eq(
  afterSkippedPass.active,
  remainingBefore[3],
  "pass advances forward in queue",
);
ok(
  !results(afterSkippedPass).tracks.get(skippedId)?.pair &&
    !results(afterSkippedPass).tracks.get(skippedId)?.best,
  "pass completes a new topic as no-preference",
);
ok(
  remainingNew(afterSkippedPass).includes(firstId),
  "skipped earlier topics stay unfinished",
);
const afterLast = currentTrial({ ...afterSkippedPass, active: lastId }).vote(1);
eq(
  afterLast.review,
  false,
  "finishing last in new-only wraps to earlier unfinished scoped topics",
);
eq(
  afterLast.active,
  remainingBefore[0],
  "wrapped to the earliest unfinished topic in the frozen queue",
);
ok(
  !v1TopicOrder.includes(afterLast.active),
  "new-only wrap never lands on a legacy topic",
);
eq(afterLast.newOnly, scoped.newOnly, "queue preserved through jumps");
const unscopedWrapped = currentTrial({
  base: saved.base,
  active: tests.at(-1)!.topic,
  review: false,
  votes: [] as Session["votes"],
}).vote(0);
eq(
  unscopedWrapped.active,
  "style",
  "unscoped vote on the last topic wraps to the first unfinished topic",
);
eq(unscopedWrapped.review, false);
// --- Undo boundary, retest and pass inside the scope ---
ok(canUndo(afterFirstNew), "undo available after a scope vote");
ok(canUndo(migrated), "undo available in normal scope");
eq(canUndo(start(saved.base)), false, "nothing to undo on a fresh session");
const undoneNew = undo(afterFirstNew);
eq(undoneNew.votes.length, 115);
eq(undoneNew.active, firstId, "undo returns to the scope topic");
eq(undoneNew.newOnly, afterFirstNew.newOnly, "undo keeps the frozen queue");
eq(canUndo(undoneNew), false, "undo stops at the continuation boundary");
const atBoundary = undo(undoneNew);
eq(atBoundary.votes, undoneNew.votes, "boundary undo does not eat legacy vote");
eq(results(atBoundary).style, replayed.style);
const lifted = allTopics(undoneNew);
eq(lifted.newOnly, undefined, "allTopics clears the scope");
eq(lifted.active, undoneNew.active, "allTopics keeps the active topic");
eq(lifted.votes, undoneNew.votes, "allTopics keeps every vote");
ok(canUndo(lifted), "normal scope lifts the undo boundary");
eq(undo(lifted).votes.length, 114, "lifted boundary can undo legacy votes");
const backAtFirst = { ...afterFirstNew, active: firstId };
eq(currentTrial(backAtFirst).retest, true, "jumping back retests the topic");
const retested = currentTrial(backAtFirst).vote(1, "Better spacing.");
eq(
  retested.votes.slice(-2).map((entry) => (entry as VoteV2).comment),
  ["Easier to scan.", "Better spacing."],
  "retest keeps a separate comment for each vote",
);
eq(
  undo(retested).votes,
  afterFirstNew.votes,
  "undo removes only the retest comment",
);
eq(
  (retested.votes.at(-1) as VoteV2).retest,
  true,
  "scope retest vote is flagged",
);
const otherId = results(retested).tracks.get(firstId)?.best?.id;
ok(otherId && otherId !== pickedId, "retest can change the pick");
eq(results(retested).style.variants?.[firstStudyId], otherId);
eq(
  results(undo(retested)).tracks.get(firstId)?.best?.id,
  pickedId,
  "undoing a scope retest restores the first pick",
);
const retestPassed = currentTrial(backAtFirst).vote("pass");
ok(
  !results(retestPassed).tracks.get(firstId)?.best,
  "retest pass clears the earlier variant decision",
);
eq(results(retestPassed).style.variants?.[firstStudyId], undefined);
// --- Second continuation resumes, never replays ---
const resumedScope = continueNew(afterFirstNew);
eq(resumedScope.newOnly, afterFirstNew.newOnly, "queue not refrozen");
eq(resumedScope.votes, afterFirstNew.votes);
eq(resumedScope.active, afterFirstNew.active, "resumes in place");
eq(continueNew(scoped).newOnly, scoped.newOnly);
eq(continueNew(scoped).active, scoped.active);
// --- Back to test and full scope ---
const back = backToTest({ ...afterFirstNew, review: true });
eq(back.review, false, "backToTest leaves review");
eq(back.newOnly, afterFirstNew.newOnly, "backToTest keeps the scope");
eq(back.votes, afterFirstNew.votes);
eq(back.active, afterFirstNew.active);
const backFromCompleted = backToTest({
  ...afterFirstNew,
  active: firstId,
  review: true,
});
eq(
  backFromCompleted.active,
  remainingBefore[1],
  "backToTest resumes the first unfinished scoped topic instead of retesting the completed active topic",
);
eq(backFromCompleted.review, false);
eq(backFromCompleted.newOnly, afterFirstNew.newOnly);
const allScoped = allTopics(afterFirstNew);
eq(allScoped.newOnly, undefined);
eq(results(allScoped).style, results(afterFirstNew).style);
eq(
  results(allScoped).tracks.size,
  results(afterFirstNew).tracks.size,
  "merged results available in both scopes",
);
// --- JSON reload mid-scope ---
const reloadedScoped = migrateSession(
  JSON.parse(JSON.stringify(afterFirstNew)),
);
eq(reloadedScoped.votes, afterFirstNew.votes, "reload keeps scope votes");
eq(reloadedScoped.newOnly, afterFirstNew.newOnly, "reload keeps the queue");
eq(reloadedScoped.active, afterFirstNew.active);
eq(results(reloadedScoped).style, results(afterFirstNew).style);
eq(remainingNew(reloadedScoped), remainingNew(afterFirstNew));
eq(
  migrateSession(JSON.parse(JSON.stringify(reloadedScoped))).newOnly,
  reloadedScoped.newOnly,
  "queue survives reload idempotently",
);
// --- Unknown and added ids survive migration ---
const withFuture = migrateSession({
  ...scoped,
  newOnly: {
    topics: [...scoped.newOnly!.topics, "component:FutureComponent"],
    startVote: 115,
  },
});
eq(
  withFuture.newOnly?.topics.at(-1),
  "component:FutureComponent",
  "unknown frozen id survives reload",
);
eq(
  remainingNew(withFuture).includes("component:FutureComponent"),
  false,
  "unknown frozen id is skipped while unknown",
);
eq(
  continueNew(withFuture).newOnly?.topics.at(-1),
  "component:FutureComponent",
  "resuming a queue keeps unknown ids frozen",
);
eq(
  remainingNew(withFuture),
  remainingBefore,
  "unknown frozen id does not show in remaining",
);
eq(
  currentTrial(
    migrateSession({ ...withFuture, active: "component:FutureComponent" }),
  ).trial.topic,
  firstId,
  "unknown frozen id never becomes the shown trial",
);
const futureVote: VoteV2 = {
  version: 2,
  catalogVersion,
  topic: "component:FutureComponent",
  topicId: "component:FutureComponent",
  pick: 0,
  optionId: "whatever",
  retest: false,
};
const withFutureVote = migrateSession({
  ...migrated,
  votes: [...migrated.votes, futureVote],
});
eq(withFutureVote.votes.length, 116, "unknown-topic vote preserved");
eq(
  results(withFutureVote).style,
  replayed.style,
  "unknown topic never overrides the style",
);
const badOption: VoteV2 = {
  ...futureVote,
  topic: firstId,
  topicId: firstId,
  optionId: "does-not-exist",
};
const badOptionSession = { ...scoped, votes: [...scoped.votes, badOption] };
ok(
  !results(badOptionSession).tracks.get(firstId)?.pair &&
    !results(badOptionSession).tracks.get(firstId)?.best,
  "unknown option on a new topic is a no-preference",
);
// --- Completed queue: continuing again does not restart ---
const completedVotes: VoteV2[] = [
  ...(migrated.votes as VoteV2[]),
  ...remainingBefore.map((id): VoteV2 => ({
    version: 2,
    catalogVersion,
    topic: id,
    topicId: id,
    pick: "pass",
    optionId: null,
    retest: false,
  })),
];
const completed = migrateSession({
  base: saved.base,
  active: lastId,
  review: true,
  votes: completedVotes,
  newOnly: { topics: remainingBefore, startVote: 115 },
});
eq(remainingNew(completed), [], "finished queue has nothing remaining");
const completedResults = results(completed);
ok(
  remainingBefore.every((id) => !completedResults.tracks.get(id)?.pair),
  "every new topic complete in a finished queue",
);
const completedContinued = continueNew(completed);
eq(
  completedContinued.newOnly,
  completed.newOnly,
  "continuing a finished queue keeps it frozen",
);
eq(completedContinued.review, true);
// --- Back to test when caught up, empty scope, and gained studies ---
const caughtUpBack = backToTest(completed);
eq(
  caughtUpBack.review,
  true,
  "backToTest stays in review when the scoped queue is caught up",
);
eq(caughtUpBack.active, completed.active);
const night = continueDark(completed);
eq(night.active, darkTests[0].topic);
eq(canUndo(night), false, "undo never reaches the previous round");
const firstNight = currentTrial(night).vote(1, "Clearer at night.");
const restoredNight = migrateSession(JSON.parse(JSON.stringify(firstNight)));
eq(currentTrial(restoredNight).trial.topic, darkTests[1].topic);
eq(
  (restoredNight.votes.at(-1) as VoteV2).comment,
  "Clearer at night.",
  "dark votes keep comments after reloading",
);
eq(results(undo(restoredNight)).style, completedResults.style);
eq(
  tokens(results(firstNight).style),
  tokens(completedResults.style),
  "dark votes leave the light palette alone",
);
eq(
  remainingNew(firstNight),
  [],
  "dark scope never repopulates component studies",
);
let finishedNight = firstNight;
for (const _ of darkTests.slice(1))
  finishedNight = currentTrial(finishedNight).vote(0);
eq(finishedNight.review, true);
eq(continueDark(finishedNight).review, true);
const allDoneUnscoped = allTopics(finishedNight);
const allDoneBack = backToTest(allDoneUnscoped);
eq(
  allDoneBack.review,
  true,
  "backToTest stays in review when every topic is done",
);
eq(allDoneBack.active, allDoneUnscoped.active);
const emptyScope = continueNew({
  base: saved.base,
  active: lastId,
  review: false,
  votes: completedVotes,
});
eq(emptyScope.newOnly, { topics: [], startVote: completedVotes.length });
eq(emptyScope.review, true, "empty new-only scope is review only");
eq(remainingNew(emptyScope), []);
eq(
  backToTest(emptyScope).review,
  true,
  "empty scope has no unfinished topic to resume",
);
ok(
  !v1TopicOrder.includes(currentTrial(emptyScope).trial.topic),
  "empty scope never falls back to a legacy trial",
);
const gainedFrozen = remainingBefore.slice(0, -1);
const gainedSession = migrateSession({
  base: saved.base,
  active: gainedFrozen[gainedFrozen.length - 1],
  review: true,
  votes: [
    ...(migrated.votes as VoteV2[]),
    ...gainedFrozen.map((id): VoteV2 => ({
      version: 2,
      catalogVersion,
      topic: id,
      topicId: id,
      pick: "pass",
      optionId: null,
      retest: false,
    })),
  ],
  newOnly: { topics: gainedFrozen, startVote: 115 },
});
eq(
  remainingNew(gainedSession),
  [lastId],
  "later publication is discoverable after the frozen queue completes",
);
const gainedContinued = continueNew(gainedSession);
eq(
  gainedContinued.review,
  false,
  "a gained study reopens continuation after a completed queue",
);
eq(gainedContinued.active, lastId, "continuation starts at the gained study");
eq(
  gainedContinued.newOnly,
  { topics: [lastId], startVote: gainedSession.votes.length },
  "completed queue with a gained study starts a fresh boundary with only unfinished topics",
);
eq(
  gainedContinued.votes,
  gainedSession.votes,
  "continuation preserves every prior vote",
);
eq(gainedContinued.votes.length, gainedSession.votes.length);
eq(remainingNew(gainedContinued), [lastId]);
eq(
  canUndo(gainedContinued),
  false,
  "fresh boundary protects prior votes from undo",
);
const gainedBoundaryUndo = undo(gainedContinued);
eq(
  gainedBoundaryUndo.votes,
  gainedSession.votes,
  "undo at the fresh boundary does not eat prior votes",
);
eq(results(gainedBoundaryUndo).style, results(gainedSession).style);
const gainedVoted = currentTrial(gainedContinued).vote(0);
eq(gainedVoted.votes.length, gainedSession.votes.length + 1);
eq(gainedVoted.review, true, "voting the only gained study catches up again");
eq(remainingNew(gainedVoted), []);
const gainedUndoneVote = undo(gainedVoted);
eq(
  gainedUndoneVote.votes,
  gainedSession.votes,
  "undoing the gained vote returns to the preserved prior votes",
);
eq(gainedUndoneVote.active, lastId);
eq(canUndo(gainedUndoneVote), false);
eq(results(gainedUndoneVote).style, replayed.style);
const gainedBack = backToTest(gainedSession);
eq(
  gainedBack.review,
  false,
  "backToTest enters the newly available study instead of staying in review",
);
eq(gainedBack.active, lastId);
eq(gainedBack.newOnly, {
  topics: [lastId],
  startVote: gainedSession.votes.length,
});
eq(gainedBack.votes, gainedSession.votes);
eq(remainingNew(gainedBack), [lastId]);
eq(currentTrial(gainedBack).trial.topic, lastId);
// --- Partially completed queue with a later publication ---
const partialGainedSession = migrateSession({
  base: saved.base,
  active: lastId,
  review: true,
  votes: [
    ...migrated.votes,
    {
      version: 2,
      catalogVersion,
      topic: firstId,
      topicId: firstId,
      pick: "pass",
      optionId: null,
      retest: false,
    },
  ],
  newOnly: { topics: gainedFrozen, startVote: 115 },
});
const partialRemaining = [...gainedFrozen.slice(1), lastId];
eq(
  remainingNew(partialGainedSession),
  partialRemaining,
  "partial queue remainder appends the later publication after the frozen remainder",
);
const partialGainedContinued = continueNew(partialGainedSession);
eq(
  partialGainedContinued.newOnly,
  { topics: remainingBefore, startVote: 115 },
  "partial continuation preserves the queue and boundary and appends the gained study",
);
eq(
  partialGainedContinued.active,
  lastId,
  "re-entering preserves an unfinished gained active choice",
);
eq(partialGainedContinued.votes, partialGainedSession.votes);
eq(partialGainedContinued.review, false);
eq(remainingNew(partialGainedContinued), partialRemaining);
const partialBack = backToTest({
  ...partialGainedSession,
  active: remainingBefore[2],
});
eq(
  partialBack.newOnly,
  { topics: remainingBefore, startVote: 115 },
  "backToTest preserves the partial queue and appends the gained study",
);
eq(
  partialBack.active,
  remainingBefore[2],
  "backToTest preserves an unfinished active choice",
);
eq(partialBack.review, false);
const partialBoundaryUndo = undo(partialGainedContinued);
eq(
  partialBoundaryUndo.votes.length,
  115,
  "partial boundary still protects legacy votes after appending",
);
eq(canUndo(partialBoundaryUndo), false);
// --- Completed queue with two gained studies keeps an unfinished active ---
const gainedTwoFrozen = remainingBefore.slice(0, -2);
const gainedTwoSession = migrateSession({
  base: saved.base,
  active: lastId,
  review: true,
  votes: [
    ...migrated.votes,
    ...gainedTwoFrozen.map((id) => ({
      version: 2,
      catalogVersion,
      topic: id,
      topicId: id,
      pick: "pass",
      optionId: null,
      retest: false,
    })),
  ],
  newOnly: { topics: gainedTwoFrozen, startVote: 115 },
});
const gainedTwoRemaining = remainingBefore.slice(-2);
eq(remainingNew(gainedTwoSession), gainedTwoRemaining);
const gainedTwoContinued = continueNew(gainedTwoSession);
eq(gainedTwoContinued.newOnly, {
  topics: gainedTwoRemaining,
  startVote: gainedTwoSession.votes.length,
});
eq(
  gainedTwoContinued.active,
  lastId,
  "fresh continuation preserves an unfinished gained active choice",
);
const gainedTwoBack = backToTest(gainedTwoSession);
eq(
  gainedTwoBack.review,
  false,
  "backToTest enters gained studies when the frozen queue is complete",
);
eq(gainedTwoBack.active, lastId);
eq(gainedTwoBack.newOnly, gainedTwoContinued.newOnly);
eq(gainedTwoBack.votes, gainedTwoSession.votes);
// --- mergeStyle: variants merge by key, everything else intact ---
const variantBase: Style = {
  ...replayed.style,
  variants: { [firstStudyId]: "old", "component:Kept": "keep" },
};
const variantCandidate: Option = {
  id: "cand",
  label: "Candidate",
  patch: {
    variants: { [firstStudyId]: "new", "component:Tabs": "pill" },
  },
};
const mergedCandidate = mergeStyle(variantBase, variantCandidate);
eq(mergedCandidate.variants, {
  [firstStudyId]: "new",
  "component:Kept": "keep",
  "component:Tabs": "pill",
});
eq(
  variantBase.variants?.[firstStudyId],
  "old",
  "mergeStyle does not mutate its base",
);
eq(mergedCandidate.accent, replayed.style.accent);
eq(mergedCandidate.font, replayed.style.font);
const tokenMerged = mergeStyle(variantBase, {
  id: "tok",
  label: "Token",
  patch: { accent: "#123456" },
});
eq(tokenMerged.accent, "#123456");
eq(tokenMerged.variants?.[firstStudyId], "old", "token patch keeps variants");
eq(tokenMerged.variants?.["component:Kept"], "keep");
const styleTest = tests.find((t) => t.topic === "style");
const presetOptions = styleTest?.options as Option[];
const presetOption = presetOptions.find((o) => o.preset);
ok(presetOption?.preset, "style topic carries preset options");
const presetMerged = mergeStyle(variantBase, presetOption!);
eq(presetMerged.font, presetOption!.preset!.font);
eq(
  presetMerged.variants?.["component:Kept"],
  "keep",
  "preset candidate does not wipe variant decisions",
);
eq(
  "variants" in
    mergeStyle(saved.base, {
      id: "plain",
      label: "Plain",
      patch: { accent: "#123456" },
    }),
  false,
  "no variants key appears when no variant was picked",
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
  `migration.ts: ${checks} checks passed (${saved.votes.length} legacy votes, ${current.votes.length} current votes replayed)`,
);
