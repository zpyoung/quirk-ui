# Release rehearsal and rollback

The release is rehearsed locally from packed artifacts only. Nothing is
published to a registry: `pnpm pack:local` writes the four package archives
to `artifacts/`, and the rehearsal installs those archives into clean,
isolated consumers outside this workspace.

## Commands

| Command | What it does |
| --- | --- |
| `pnpm build` | Builds all four packages (`core`, `css`, `ui`, `vanilla`) with declarations and CSS. |
| `pnpm pack:local` | Packs `@zpyoung/quirk-core`, `@zpyoung/quirk-css`, `@zpyoung/quirk-ui`, `@zpyoung/quirk-vanilla` into `artifacts/*.tgz` via `pnpm pack`. |
| `pnpm release` | Full rehearsal: build → pack → audit → consumer install/compile → size budgets → browser verification. CI calls this on every package change. |
| `node scripts/release.mjs --skip-build` | Rehearse against existing build output (still re-packs). |
| `node scripts/release.mjs --skip-browser` | Stop after compilation, measurements and budgets. |
| `node scripts/release.mjs --offline` | Force consumer installs to `--offline` (default is `--prefer-offline` against the local pnpm store). |
| `node scripts/release.mjs --update-budgets` | Record measured baselines in `scripts/budgets.json` and reset limits to 125% of baseline. Review the diff before committing. |
| `node scripts/release.mjs --workdir=DIR` | Keep consumers and extracted archives under `DIR` for inspection (default: a fresh temp directory, deleted on success). |
| `node scripts/audit.mjs` | Audit-only pass over `artifacts/` and the source graph. |

`pnpm release` runs `tests/release.spec.ts` (Playwright, `--grep browser:`)
against the prepared consumers. Running `pnpm test tests/release.spec.ts`
directly also works: the suite packs, installs and builds the consumers
itself when `QUIRK_RELEASE_WORKDIR` is not already set by the release
script.

Each run writes `artifacts/release-report.json` with the archive list,
covered components, bundle measurements, leakage findings, warnings and
violations.

## Release order

1. Land the package changes; the registry only gains an entry once both the
   React and vanilla implementations pass their checks, so a new component
   enters the shipped catalog only after both targets pass.
2. `pnpm build` — generates barrels (`scripts/generate.mjs`), then builds
   core → css → ui/vanilla with `.d.ts` output.
3. `pnpm pack:local` — four archives in `artifacts/`.
4. `pnpm release` — audits the archives and builds three isolated consumers
   covering every registry spec, not just Button:
   - a React 19 app where every spec's react snippet is written verbatim
     under `src/examples/` (one `.tsx` file per spec, named after the
     spec), every default export is mounted by `src/main.tsx` in its own
     section, and the whole set is type-checked with one strict `tsc`
     pass and bundled with Vite;
   - a framework-free vanilla JS app where every spec's vanilla snippet
     is written verbatim under `src/examples/` (one `.js` file per spec)
     and imported by the Vite entry `src/main.js`, plus a typed check
     per spec under `src/check/` that calls the factory with options
     typed from its signature (the registry example) and destroys the
     handle; type-checked with `tsc -p tsconfig.check.json`, bundled
     with Vite, with no React, JSX runtime or `lucide-react` anywhere
     in its installed tree;
   - a static directory containing the shipped `vanilla/dist` assets
     copied recursively (`quirk.js`, `quirk.css`, `chunks/`, `fonts/`)
     beside one HTML page per spec from its html snippet (the Button
     page is also `index.html`), served by a plain static file server
     and verified in a real browser.
5. Review `artifacts/release-report.json` and, when sizes moved,
   `scripts/budgets.json`. Commit the budgets with the change.
6. Distribute the four tarballs from `artifacts/` (or publish the same
   versions through the normal channel once one exists). No registry
   publication is part of this rehearsal.

## Clean repro without registry access for `@zpyoung`

The packed `ui`/`vanilla` manifests depend on `@zpyoung/quirk-core`
(`pnpm pack` rewrites the `workspace:*` specifier to the package
version), and that package is not published — so a clean install of the
tarballs would try the registry for `@zpyoung/quirk-core` unless every
`@zpyoung/*` name is pinned locally. `scripts/release.mjs` does this in
each generated consumer: direct dependencies are `file:` tarballs, and
`pnpm.overrides` pins all four packages (core, css, ui, vanilla) to the
packed archives. A manual consumer needs the same overrides. Paths
below are relative to the consumer directory (the release script writes
absolute `file:` paths); archive names carry the version — see
`artifacts/`:

```json
{
  "scripts": {
    "typecheck": "tsc --noEmit",
    "build": "tsc --noEmit && vite build"
  },
  "dependencies": {
    "@zpyoung/quirk-core": "file:../artifacts/zpyoung-quirk-core-0.2.0.tgz",
    "@zpyoung/quirk-css": "file:../artifacts/zpyoung-quirk-css-0.2.0.tgz",
    "@zpyoung/quirk-ui": "file:../artifacts/zpyoung-quirk-ui-0.2.0.tgz",
    "react": "^19.1.1",
    "react-dom": "^19.1.1"
  },
  "devDependencies": {
    "@types/react": "^19.1.0",
    "@types/react-dom": "^19.1.0",
    "typescript": "^5.9.2",
    "vite": "^7.1.7"
  },
  "pnpm": {
    "overrides": {
      "@zpyoung/quirk-core": "file:../artifacts/zpyoung-quirk-core-0.2.0.tgz",
      "@zpyoung/quirk-css": "file:../artifacts/zpyoung-quirk-css-0.2.0.tgz",
      "@zpyoung/quirk-ui": "file:../artifacts/zpyoung-quirk-ui-0.2.0.tgz",
      "@zpyoung/quirk-vanilla": "file:../artifacts/zpyoung-quirk-vanilla-0.2.0.tgz"
    }
  }
}
```

For the vanilla consumer, swap the `quirk-ui` direct dependency for
`@zpyoung/quirk-vanilla` (same `file:` tarball), drop the React
packages, and use its scripts instead: `tsc -p tsconfig.check.json` for
typecheck, plus `vite build` for build. Keep all four overrides either
way. Isolate the consumer from this workspace like the generated
scaffolds do: an empty `pnpm-workspace.yaml` and an `.npmrc` with
`ignore-workspace=true`, `prefer-offline=true` and
`strict-peer-dependencies=false`.

Runtime and compiler prerequisites for the React consumer: React 19
and React DOM (`@zpyoung/quirk-ui` peers on `react`/`react-dom`
`^19.0.0`); the vanilla consumer installs neither. TypeScript must keep
`strict: true` and `lib: ["ES2023", "DOM", "DOM.Iterable"]` — ES2023 is
required for the `Intl` types in the dependency graph (e.g.
`Intl.NumberRangeFormatPart`) — with `target: ES2022`,
`module: ESNext`, `moduleResolution: Bundler` and `jsx: react-jsx`. The
scaffold audit rejects tsconfig `paths` aliases and `skipLibCheck`.

CLI order (the release script runs the same sequence end to end:
build → pack → audit → scaffold → install → typecheck/build →
measure → browser):

```sh
pnpm build
pnpm pack:local
pnpm install --ignore-workspace --no-frozen-lockfile \
  --strict-peer-dependencies=false --offline   # in the consumer dir
pnpm run typecheck
pnpm run build
```

Or one shot from the repo root, keeping the consumers for inspection:
`node scripts/release.mjs --offline --workdir=/tmp/quirk-release`.
`--offline` forces pnpm offline installs, so every non-`@zpyoung`
dependency (React, Zag machines, ProseMirror, TypeScript, Vite) must
already be in the local pnpm store; the default `--prefer-offline`
falls back to the store first. Either way `@zpyoung/*` never comes from
the registry: the overrides always resolve to the packed tarballs.

When serving the static consumer by hand, copy the whole contents of
`vanilla/dist` beside the page — `quirk.js`, `quirk.css`, `chunks/` and
`fonts/` — not just the two entry files, and serve that directory with
any static server.

## What the rehearsal proves

- **Coverage.** All 19 baseline components plus `QuirkProvider` are present
  in the registry, and every spec has a React export, a `createX` vanilla
  factory (or a `factories` entry), an HTML snippet, an accessible example,
  and `render`/`a11y`/`visual`/`cleanup` assertions. Snippets for every spec
  and target are generated and checked for public imports only.
- **Negative fixtures** (`tests/release.spec.ts`, unit tests over
  `scripts/audit.mjs`): a missing vanilla export, a bad (external or
  root-absolute) font URL, an example without an accessible name, a React
  import in the vanilla graph, a `workspace:` specifier surviving into a
  packed `package.json`, an imported-but-undeclared Zag machine, declared
  "use client" leakage, and an over-budget bundle each fail the audit.
- **Graph hygiene.** Packed archives are inspected for framework leakage
  (`react`, `react-dom`, JSX runtimes, `lucide-react`, `@zag-js/react`,
  client directives) in core/css/vanilla, for absolute workspace paths, for
  missing export targets, and for CSS `url()`/`@import` targets that do not
  resolve inside the shipped archive. Declared `@zag-js/*` machines are
  compared with the specifiers actually imported by shipped and source code;
  unused declarations are reported as warnings (they cover components that
  land in later releases).
- **Tree-shaking.** "Single-control" (Button only) and "interactive"
  (Button + the first interactive registry component) library entries are
  bundled with React external. The bundles must not contain other
  components' names — unused machines and components must not leak in.
- **Sizes.** The single-control import, the interactive import, the
  standalone `quirk.js` bundle and `styles.css` are measured raw and gzipped
  against `scripts/budgets.json`. Exceeding a limit fails the rehearsal.

## Import migration

Public entry points (unchanged for existing consumers):

| Before (playground-relative) | After (installed consumer) |
| --- | --- |
| imports from the repo root playground | `@zpyoung/quirk-ui` (React 19 peer required) |
| `ui/styles.css` copied or aliased by hand | `@zpyoung/quirk-ui/styles.css` |
| theme JSON served from the repo root | `@zpyoung/quirk-ui/theme.json` (or `@zpyoung/quirk-css/theme.json`) |
| hand-wired DOM + listeners | `@zpyoung/quirk-vanilla` factories (`createButton`, …), `init`/`destroy` |
| static page with copied assets | whole contents of `@zpyoung/quirk-vanilla/dist` (`quirk.js`, `quirk.css`, `chunks/`, `fonts/`) copied beside the page and the directory served statically; markup uses `data-q-component` + `data-q-options` |
| stylesheet for static pages | `@zpyoung/quirk-css/quirk.css` |

React stays a peer dependency of `@zpyoung/quirk-ui` only. Core, css and
vanilla never import React, and the vanilla consumer tree contains no React
packages at all — the rehearsal asserts this on the installed tree.

## Rollback

Packages are versioned tarballs; there is no registry state to roll back.

1. Consumers pin the previous archives (or the previous version range) and
   reinstall — the four tarballs in `artifacts/` from the last green
   `pnpm release` are the rollback unit. Keep them until the new release is
   verified in production-like consumers.
2. In this repo, revert the release commit (code + `scripts/budgets.json`
   baselines) and re-run `pnpm release`; a green run reproduces the previous
   artifacts byte-for-byte in structure (archive names carry the version).
3. If only sizes regressed, restore the previous `budgets.json` limits and
   revert the offending change rather than raising budgets to match.
