import assert from "node:assert/strict";
import savedSession from "../quirk-style-test.json" with { type: "json" };
import savedStyle from "../quirk-style.json" with { type: "json" };
import { inMode, presets, tokens } from "../styles";
import { migrateSession, results } from "../trials";
import { fromBundle, makeBundle } from "../profiles/bundle";
import {
  promote,
  revisionStyle,
  rollback,
  suggestions,
} from "../profiles/history";
import {
  activeProfile,
  answer,
  applyChoice,
  createProfile,
  inheritedStyle,
  initialSpace,
  locksFor,
  resolveStyle,
  screensFor,
  setLocks,
} from "../profiles/model";
import { alternatives, queueFor, withChoice } from "../profiles/rounds";
import type { Mode, Space } from "../profiles/types";

const session = migrateSession(savedSession);
const personal = results(session).style;
const baseline = initialSpace(personal);
const personalId = baseline.activeId;
const focus = (space: Space, activeId: string): Space => ({
  ...space,
  activeId,
});
const fields = (space: Space, mode: Mode, field?: string) =>
  queueFor(space, mode, field).map((question) => question.field);

assert.equal(session.votes.length, savedSession.votes.length);
assert.deepEqual({ ...personal, tokens: tokens(personal) }, savedStyle);
const { name: _personalName, variants, ...baseFields } = personal;
const savedChoices = { ...baseFields, ...variants };
for (const [field, value] of Object.entries(savedChoices)) {
  assert.equal(
    activeProfile(baseline).changes[field],
    value,
    `saved choice: ${field}`,
  );
  assert.ok(
    activeProfile(baseline).answered.includes(field),
    `saved review: ${field}`,
  );
}
assert.deepEqual(resolveStyle(baseline).variants, personal.variants);

// New descendants store only their own exceptions, including individual variant keys.
const app = createProfile(baseline, {
  kind: "app",
  name: "Project board",
  parentId: personalId,
  changes: { radius: 20, "dark:canvas": "slate" },
});
const appId = app.activeId;
const fork = createProfile(app, {
  kind: "app",
  name: "Team board",
  parentId: appId,
  changes: { bodySize: 18, "dark:surface": "raised" },
});
assert.equal(inheritedStyle(fork).radius, 20);
assert.equal(resolveStyle(fork).bodySize, 18);
assert.equal(resolveStyle(fork).variants?.["dark:canvas"], "slate");
assert.equal(resolveStyle(fork).variants?.["dark:surface"], "raised");
assert.equal(
  resolveStyle(fork).variants?.["component:Slider"],
  "chunky-slider",
);
assert.deepEqual(activeProfile(fork).changes, {
  bodySize: 18,
  "dark:surface": "raised",
});

const clearedInheritedCanvas = applyChoice(fork, "dark:canvas", undefined);
assert.deepEqual(
  resolveStyle(clearedInheritedCanvas).variants,
  resolveStyle(fork).variants,
  "resetting an inherited variant leaves both inherited and local peers intact",
);

const reviewed = answer(fork, "radius");
assert.ok(activeProfile(reviewed).answered.includes("radius"));
assert.equal(Object.hasOwn(activeProfile(reviewed).changes, "radius"), false);
const same = applyChoice(reviewed, "radius", 20);
assert.equal(Object.hasOwn(activeProfile(same).changes, "radius"), false);
const inheritedChange = focus(
  applyChoice(focus(same, appId), "radius", 24),
  fork.activeId,
);
assert.equal(resolveStyle(inheritedChange).radius, 24);
const pinned = applyChoice(same, "radius", 22);
assert.equal(activeProfile(pinned).changes.radius, 22);
const parentChanged = focus(
  applyChoice(focus(pinned, appId), "radius", 24),
  fork.activeId,
);
assert.equal(inheritedStyle(parentChanged).radius, 24);
assert.equal(resolveStyle(parentChanged).radius, 22);
const cleared = applyChoice(
  applyChoice(parentChanged, "radius", undefined),
  "dark:surface",
  undefined,
);
assert.equal(resolveStyle(cleared).radius, 24);
assert.equal(
  resolveStyle(cleared).variants?.["dark:surface"],
  personal.variants?.["dark:surface"],
);
assert.equal(resolveStyle(cleared).variants?.["dark:canvas"], "slate");
assert.equal(resolveStyle(cleared).bodySize, 18);
assert.equal(Object.hasOwn(activeProfile(cleared).changes, "radius"), false);
assert.equal(
  resolveStyle(app).radius,
  20,
  "editing a descendant workspace must not mutate an earlier one",
);
assert.deepEqual(
  activeProfile(focus(cleared, personalId)).changes,
  activeProfile(baseline).changes,
);

const fresh = createProfile(cleared, {
  kind: "app",
  name: "Blank canvas",
  parentId: null,
});
assert.equal(resolveStyle(fresh).accent, presets[0].accent);
assert.equal(resolveStyle(fresh).density, presets[0].density);
assert.equal(resolveStyle(fresh).variants?.["component:Slider"], undefined);
assert.deepEqual(activeProfile(fresh).answered, []);
assert.deepEqual(activeProfile(fresh).changes, {});

// App policy constrains user descendants, not an app editing its own design.
const lockedApp = setLocks(app, ["radius"]);
assert.ok(activeProfile(lockedApp).locks.includes("radius"));
assert.ok(!locksFor(lockedApp).includes("radius"));
assert.equal(resolveStyle(applyChoice(lockedApp, "radius", 24)).radius, 24);
const appWithNewRadius = createProfile(lockedApp, {
  kind: "app",
  name: "Redesigned board",
  parentId: appId,
  changes: { radius: 24 },
});
assert.equal(resolveStyle(appWithNewRadius).radius, 24);
const user = createProfile(lockedApp, {
  kind: "user",
  name: "Accessible board",
  parentId: appId,
});
assert.ok(
  locksFor(user).includes("accent"),
  "brand remains locked even when omitted from optional locks",
);
assert.ok(
  locksFor(user).includes("buttonStyle"),
  "control anatomy cannot be unlocked",
);
assert.ok(locksFor(user).includes("radius"));
const attempted = applyChoice(
  applyChoice(user, "accent", "#ee5511"),
  "radius",
  2,
);
assert.equal(resolveStyle(attempted).accent, resolveStyle(lockedApp).accent);
assert.equal(resolveStyle(attempted).radius, 20);
assert.equal(Object.hasOwn(activeProfile(attempted).changes, "accent"), false);
assert.equal(Object.hasOwn(activeProfile(attempted).changes, "radius"), false);
const accessible = applyChoice(
  applyChoice(applyChoice(attempted, "motion", "reduced"), "bodySize", 18),
  "buttonSize",
  44,
);
assert.equal(resolveStyle(accessible).motion, "reduced");
assert.equal(tokens(resolveStyle(accessible))["--body-size"], "18px");
assert.equal(tokens(resolveStyle(accessible))["--button-height"], "44px");
const userFork = createProfile(accessible, {
  kind: "user",
  name: "Accessible mobile board",
  parentId: accessible.activeId,
  changes: { accent: "#ee5511", radius: 2 },
});
assert.ok(locksFor(userFork).includes("radius"));
assert.ok(!fields(userFork, "all").includes("radius"));
assert.deepEqual(fields(userFork, "specific", "accent"), []);
assert.equal(resolveStyle(userFork).accent, resolveStyle(lockedApp).accent);
assert.equal(resolveStyle(userFork).radius, 20);
assert.equal(resolveStyle(userFork).motion, "reduced");
assert.equal(resolveStyle(userFork).bodySize, 18);

// A lock suspends an existing choice even when an older revision specifies another.
const withRadiusLock = (space: Space, enabled: boolean) =>
  focus(
    setLocks(focus(space, appId), enabled ? ["radius"] : []),
    user.activeId,
  );
const olderUserRadius = applyChoice(withRadiusLock(user, false), "radius", 24);
const currentUserRadius = applyChoice(olderUserRadius, "radius", 22);
const olderUserRevision = activeProfile(currentUserRadius).history.length - 1;
const suspended = withRadiusLock(currentUserRadius, true);
assert.equal(resolveStyle(suspended).radius, 20);
const editedWhileLocked = applyChoice(
  applyChoice(suspended, "radius", undefined),
  "bodySize",
  18,
);
assert.deepEqual(activeProfile(editedWhileLocked).changes, {
  radius: 22,
  bodySize: 18,
});
const rolledBackWhileLocked = rollback(editedWhileLocked, olderUserRevision);
assert.deepEqual(activeProfile(rolledBackWhileLocked).changes, { radius: 22 });
assert.equal(
  resolveStyle(withRadiusLock(rolledBackWhileLocked, false)).radius,
  22,
);

// Each round scope is observable independently of queue order.
const scoped = answer(same, "labelPosition");
const all = fields(scoped, "all");
assert.ok(
  all.includes("radius") &&
    all.includes("dark:canvas") &&
    all.includes("motion"),
);
assert.ok(
  !all.includes("style"),
  "the legacy whole-style round cannot override a profile",
);
const explore = fields(scoped, "explore");
assert.ok(explore.includes("radius") && explore.includes("component:Slider"));
assert.ok(!explore.includes("motion"));
const unanswered = fields(scoped, "unanswered");
assert.ok(
  unanswered.includes("component:Slider"),
  "a parent's answer does not answer a child round",
);
assert.ok(!unanswered.includes("labelPosition"));
assert.ok(!unanswered.includes("radius"));
assert.ok(!unanswered.includes("bodySize"));
assert.deepEqual(fields(scoped, "differences").sort(), [
  "bodySize",
  "dark:surface",
]);
assert.deepEqual(fields(scoped, "specific", "dark:canvas"), ["dark:canvas"]);
assert.deepEqual(fields(scoped, "specific", "unknown-topic"), []);
const light = fields(scoped, "light");
const dark = fields(scoped, "dark");
assert.ok(light.includes("radius") && light.includes("component:Slider"));
assert.ok(!light.includes("dark:canvas"));
assert.ok(dark.includes("dark:canvas") && dark.includes("dark:surface"));
assert.ok(!dark.includes("radius"));
const [canvasQuestion] = queueFor(scoped, "specific", "dark:canvas");
assert.ok(canvasQuestion);
assert.deepEqual(
  alternatives(canvasQuestion, resolveStyle(scoped)).map(({ value }) => value),
  ["black"],
);
const preview = withChoice(resolveStyle(scoped), "dark:canvas", "black");
assert.equal(preview.variants?.["dark:canvas"], "black");
assert.equal(preview.variants?.["dark:surface"], "raised");
assert.equal(resolveStyle(scoped).variants?.["dark:canvas"], "slate");

function luminance(color: string) {
  let hex = color.toLowerCase() === "white" ? "#ffffff" : color;
  if (/^#[\da-f]{3}$/i.test(hex)) {
    hex = `#${[...hex.slice(1)].map((digit) => digit + digit).join("")}`;
  }
  assert.match(hex, /^#[\da-f]{6}$/i);
  return [0.2126, 0.7152, 0.0722].reduce((sum, weight, index) => {
    const channel = parseInt(hex.slice(1 + index * 2, 3 + index * 2), 16) / 255;
    return (
      sum +
      weight *
        (channel <= 0.04045
          ? channel / 12.92
          : ((channel + 0.055) / 1.055) ** 2.4)
    );
  }, 0);
}
function contrast(a: string, b: string) {
  const first = luminance(a);
  const second = luminance(b);
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}
const pale = applyChoice(fresh, "accent", "#fafafa");
const paleTokens = tokens(inMode(resolveStyle(pale), false));
assert.ok(
  contrast("#fafafa", paleTokens["--surface"]) < 4.5,
  "fixture needs clamping",
);
assert.ok(contrast(paleTokens["--accent"], paleTokens["--surface"]) >= 4.5);
assert.ok(contrast(paleTokens["--accent"], paleTokens["--on-accent"]) >= 4.5);
for (const darkMode of [false, true]) {
  const theme = tokens(inMode(resolveStyle(pale), darkMode));
  for (const foreground of ["--ink", "--muted"] as const) {
    for (const background of ["--bg", "--surface"] as const) {
      assert.ok(
        contrast(theme[foreground], theme[background]) >= 4.5,
        `${darkMode ? "dark" : "light"}: ${foreground} on ${background}`,
      );
    }
  }
}
assert.equal(
  activeProfile(pale).changes.accent,
  "#fafafa",
  "contrast does not rewrite the app's choice",
);

// Restoring an older local snapshot preserves its other overrides and uses the live parent.
const changed = applyChoice(fork, "radius", 22);
const originalIndex = activeProfile(changed).history.findIndex(
  (snapshot) => !Object.hasOwn(snapshot.changes, "radius"),
);
assert.ok(originalIndex >= 0);
const liveParent = focus(
  applyChoice(focus(changed, appId), "radius", 24),
  fork.activeId,
);
assert.equal(revisionStyle(liveParent, originalIndex).radius, 24);
const restored = rollback(liveParent, originalIndex);
assert.equal(resolveStyle(restored).radius, 24);
assert.equal(resolveStyle(restored).bodySize, 18);
assert.equal(resolveStyle(restored).variants?.["dark:surface"], "raised");
assert.equal(
  resolveStyle(liveParent).radius,
  22,
  "preview and restore leave earlier workspace values intact",
);

const sibling = createProfile(changed, {
  kind: "app",
  name: "Second team board",
  parentId: appId,
  changes: { radius: 22 },
});
const inheritedOnly = createProfile(sibling, {
  kind: "app",
  name: "Inherited board",
  parentId: appId,
});
const privateChoice = createProfile(inheritedOnly, {
  kind: "user",
  name: "Private board",
  parentId: appId,
  changes: { radius: 22 },
});
const parentView = focus(privateChoice, appId);
assert.deepEqual(suggestions(parentView), [
  { field: "radius", value: 22, count: 2 },
]);
const promoted = promote(focus(parentView, fork.activeId), "radius");
assert.equal(resolveStyle(promoted, appId).radius, 22);
assert.equal(resolveStyle(promoted, fork.activeId).radius, 22);
assert.equal(
  activeProfile(focus(promoted, fork.activeId)).changes.radius,
  undefined,
);
assert.equal(resolveStyle(promoted, fork.activeId).bodySize, 18);
assert.equal(resolveStyle(promoted, inheritedOnly.activeId).radius, 22);
assert.equal(resolveStyle(promoted, personalId).radius, personal.radius);
assert.deepEqual(suggestions(focus(promoted, appId)), []);

// Serialize just the portable design package, without consulting a DOM or running imported markup.
const raster =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jq8sAAAAASUVORK5CYII=";
const portable = createProfile(cleared, {
  kind: "app",
  name: "Portable board",
  parentId: fork.activeId,
  changes: { navigation: "rail", motion: "reduced" },
  screens: [
    {
      name: "Planning",
      width: 1,
      height: 1,
      image: raster,
    },
  ],
});
const exportSpace = setLocks(portable, ["radius"]);
const bundle = makeBundle(exportSpace);
const serialized = JSON.stringify(bundle);
assert.equal(
  serialized,
  JSON.stringify(makeBundle(answer(exportSpace, "bodySize"))),
);
assert.equal(bundle.format, "quirk-design/1");
assert.deepEqual(bundle.overrides, { navigation: "rail", motion: "reduced" });
assert.ok(bundle.css.includes("--accent"));
assert.equal(bundle.tokens.light["--motion"], "reduced");
assert.equal(bundle.tokens.dark["--motion"], "reduced");
assert.match(bundle.css, /animation:\s*none\s*!important/);
assert.match(bundle.css, /transition:\s*none\s*!important/);
assert.doesNotMatch(bundle.css, /@media\s*\(prefers-reduced-motion/);
assert.deepEqual(bundle.constraints.effectiveLocks, []);
assert.ok(bundle.constraints.childLocks.includes("radius"));
assert.ok(Object.keys(bundle.components).length > 0);
assert.ok(Object.keys(bundle.compositions).length > 0);
assert.ok(bundle.interactions.length > 0 && bundle.instructions.trim());
assert.notEqual(bundle.tokens.light["--bg"], bundle.tokens.dark["--bg"]);
assert.equal(bundle.screens.length, 1);
assert.equal(bundle.screens[0].image, raster);
assert.throws(
  () => fromBundle({ ...bundle, overrides: { motion: "fast" } }),
  /Invalid design package: override motion\./,
);
assert.throws(
  () => fromBundle({ ...bundle, style: { ...bundle.style, radius: "24" } }),
  /Invalid design package: style radius\./,
);
assert.throws(
  () =>
    fromBundle({
      ...bundle,
      style: { ...bundle.style, variants: { "dark:canvas": "unknown" } },
    }),
  /Invalid design package: style variant dark:canvas\./,
);
const input = JSON.parse(serialized);
input.screens[0].html = `<script>throw new Error("Imported markup was executed")</script>`;
const imported = createProfile(initialSpace(presets[0]), fromBundle(input));
assert.deepEqual(resolveStyle(imported), resolveStyle(portable));
assert.deepEqual(screensFor(imported), bundle.screens);
assert.deepEqual(makeBundle(imported).tokens, bundle.tokens);
const importedUser = createProfile(imported, {
  kind: "user",
  name: "Portable user",
  parentId: imported.activeId,
});
assert.ok(locksFor(importedUser).includes("radius"));
assert.equal(resolveStyle(importedUser).motion, "reduced");
const editedImportedUser = applyChoice(
  applyChoice(applyChoice(importedUser, "radius", 2), "accent", "#ee5511"),
  "motion",
  "system",
);
assert.equal(
  resolveStyle(editedImportedUser).radius,
  resolveStyle(imported).radius,
);
assert.equal(
  resolveStyle(editedImportedUser).accent,
  resolveStyle(imported).accent,
);
assert.deepEqual(activeProfile(editedImportedUser).changes, {
  motion: "system",
});
assert.equal(resolveStyle(editedImportedUser).motion, "system");
assert.equal(
  resolveStyle(editedImportedUser, imported.activeId).motion,
  "reduced",
);
