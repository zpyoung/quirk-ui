import type { Style } from "./styles";
import { tests, type Option, type Test, type Topic } from "./catalog";
export type PickSide = 0 | 1 | "pass";
type Vote = { topic: Topic; pick: PickSide; retest: boolean };
export type Session = {
  base: Style;
  active: Topic;
  votes: Vote[];
  review: boolean;
};
export const sessionKey = "quirk.style-test.v1";
export function start(base: Style): Session {
  return { base, active: "style", votes: [], review: false };
}

// Replaying choices keeps undo and resume exact, even across topic switches and retests.
function evaluate(test: Test, choices: PickSide[]) {
  const { topic, options: variants } = test;
  const pixel = (n: number): Option => ({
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
    const pick = choices[i];
    if (pick === undefined) return { ...state, pair };
    if (pick === "pass") return { ...state, pair: null };
    best = pair[pick];
    if (typeof variants === "number") {
      const mid = (low + high) / 2;
      if (pick === i % 2) high = Math.floor(mid);
      else low = Math.ceil(mid);
    }
  }
}

export function results({ base, votes }: Session) {
  const choices = new Map<Topic, PickSide[]>();
  for (const { topic, pick, retest } of votes) {
    if (retest || !choices.has(topic)) choices.set(topic, []);
    choices.get(topic)!.push(pick);
  }
  const tracks = new Map(
    tests.map((test) => [
      test.topic,
      evaluate(test, choices.get(test.topic) ?? []),
    ]),
  );
  // A whole-style choice sets the foundation; explicit decisions always override it.
  const style = { ...(tracks.get("style")?.best?.preset ?? base) };
  for (const { best } of tracks.values()) {
    if (best && !best.preset) Object.assign(style, best.patch);
  }
  return { tracks, style };
}

export function currentTrial(session: Session) {
  const { tracks, style } = results(session);
  const current = tracks.get(session.active)!;
  const retest = !current.pair;
  const trial = retest ? evaluate(current, []) : current;
  function vote(pick: PickSide): Session {
    const votes = [...session.votes, { topic: trial.topic, pick, retest }];
    const updated = results({ ...session, votes }).tracks;
    const index = tests.findIndex((t) => t.topic === trial.topic);
    const next =
      tests.slice(index).find((t) => updated.get(t.topic)!.pair) ??
      tests.find((t) => updated.get(t.topic)!.pair);
    return {
      ...session,
      votes,
      active: next?.topic ?? trial.topic,
      review: !next,
    };
  }
  return { tracks, style, trial, retest, vote };
}

export function undo(session: Session): Session {
  const last = session.votes.at(-1);
  if (!last) return session;
  return {
    ...session,
    votes: session.votes.slice(0, -1),
    active: last.topic,
    review: false,
  };
}
