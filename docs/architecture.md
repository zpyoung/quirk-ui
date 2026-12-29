# Architecture Decision Record: one contract, three consumption modes

- Status: Accepted
- Applies to: `@zpyoung/quirk-core`, `@zpyoung/quirk-ui` (React),
  `@zpyoung/quirk-vanilla`, `@zpyoung/quirk-css`, and plain-HTML consumers
  served from the vanilla/CSS builds.

## Context

The same component must work as a React 19 component, as a framework-free
vanilla factory/handle, and as declarative HTML — with identical parts,
state attributes, events and visual tokens. Behavior duplicated per
renderer drifts; behavior invented per renderer is untestable across
targets. A single typed record of each component's public surface, checked
in code and generated into every barrel, registry, fixture and doc, is the
only way the three surfaces stay identical.

## Decision

### 1. The component registry is the contract

Every shipped component has exactly one `ComponentSpec` in
`core/widgets/<slug>.ts`, declared as

```ts
import { spec } from "../contract";

export const buttonSpecs = [
  spec({
    name: "Button",
    description: "Trigger an action.",
    parts: ["root"],
    props: { variant: '"primary" | "secondary" | "quiet" | "danger"', type: "button | submit | reset" },
    events: {},
    accessibility: "Visible children text is the accessible name.",
    example: { variant: "primary", type: "button", children: "Save" },
  }),
];
```

(slug = camelCase file name; only files exporting `<slug>Specs` contribute
to the registry.) The build generator collects all `<slug>Specs` arrays
into `registry` in `core/generated.ts`. **No component metadata is copied
into documentation, tests or barrels by hand** — docs and fixtures are
generated from, or validated against, the registry.

`ComponentSpec` records, per component:

| Field | Records | Consumed as |
| --- | --- | --- |
| `name` | PascalCase public name | React export name, `create<Name>` factory, `data-q-component="<Name>"` |
| `description` | One-line purpose | Generated docs/catalog |
| `targets` | `react` / `vanilla` / `html` | Fixture matrix completeness |
| `parts` | Part names (always includes `root`) | `data-q-part="<part>"`, compound selectors |
| `props` | Public prop/option names -> type description | React props, vanilla options, `data-q-options` keys |
| `defaults` | Default value per prop | Renderer defaults, fixtures |
| `slots` | Named fillable slots | React slot props/children, vanilla/HTML child elements |
| `states` | State names | `data-state="<name>"` plus ARIA equivalents (`aria-checked`, …) |
| `events` | Event/callback names -> payload description | React `on<Event>` callbacks, vanilla `q:change`-family events |
| `methods` | Imperative method names | Vanilla handle methods, React ref API |
| `accessibility` | Accessible-name source | Fixture a11y assertions (label prop, children, `aria-label`, …) |
| `form` | `"none"`, `"native"`, or a short rule | Whether the part is a native form control participating in form submission/reset |
| `tokens` | CSS custom properties consumed | `css/widgets/<slug>.css` under `.q-ui` |
| `preferences` | Saved style-preference keys affecting it | Explicit part/state attributes, never silent restyling |
| `example` | JSON-safe example props | The one example mounted on all three targets |
| `assertions` | Active fixture assertions | `render`, `a11y`, `visual`, `cleanup` (required) plus extras |

`spec()` builds a frozen spec with `targets` defaulted to all three modes,
`defaults`/`slots`/`states`/`methods`/`tokens`/`preferences` to empty,
`form` to `"none"` and `assertions` to the required four. It validates
eagerly, and `validateRegistry(registry)` re-checks a whole registry,
throwing on: duplicate names, letters other than PascalCase in `name`,
missing/unknown/duplicate targets, an empty `parts` list or a list without
`root`, duplicate entries in any list field, empty prop/event descriptions,
blank `description`/`accessibility`/`form`, a non-JSON-safe `example`, and
assertions that are empty, duplicated, malformed or missing any of
`render`/`a11y`/`visual`/`cleanup`. `tests/registry.mjs` runs these checks
(positives and negatives) against the compiled core after a build.

### 2. Package and dependency graph

| Package | May import | Must never import |
| --- | --- | --- |
| `core` | Zag machine packages (individual `@zag-js/*`), nothing else | React, JSX runtimes, `lucide-react`, renderers |
| `ui` (React) | `core`, React 19 (peer), `@zag-js/react`, `lucide-react` | `vanilla` |
| `vanilla` | `core`, `@zag-js/vanilla` | React, JSX runtimes, `lucide-react`, `ui` |
| `css` | — (plain CSS + generated tokens) | any JS package |
| HTML page | vanilla + css builds only | any JS package resolver at runtime |

Cross-package imports use public package names only; inside a package,
relative imports. `ui/index.ts` keeps every baseline export, then adds
`./generated` widgets, `./toggle` fixture wiring and the React adapter,
with React as its only peer. The vanilla graph therefore contains no React
peer, transitive React package, JSX runtime or client directive — verified
by importing the compiled vanilla/core builds in a plain Node/browser
fixture with no React installed.

### 3. Baseline inventory (19 components plus the provider)

Current `ui/index.ts` exports, unchanged in name and call-site shape:

| Component | Baseline source | Native base |
| --- | --- | --- |
| `QuirkProvider` | `ui/core.tsx` | `div.q-ui` root (sets theme tokens) |
| `Stack`, `Inline`, `Card` | `ui/core.tsx` | `div` layout primitives |
| `Heading` | `ui/core.tsx` | `h1`–`h3` via `level` |
| `Button` | `ui/core.tsx` | `button` |
| `Badge` | `ui/core.tsx` | `span` |
| `Alert` | `ui/core.tsx` | `div` with `status`/`alert` role |
| `Avatar` | `ui/core.tsx` | `span` (named, decorative image) |
| `Sidebar`, `NavItem` | `ui/core.tsx` | `nav`, `a` |
| `InboxRow` | `ui/core.tsx` | `button` row |
| `TextField`, `SelectField` | `ui/forms.tsx` | `input`, `select` (labelled fields) |
| `Switch` | `ui/forms.tsx` | `input[type=checkbox][role=switch]` |
| `SegmentedControl` | `ui/forms.tsx` | single-select group |
| `Metric`, `Table`, `AreaChart` | `ui/data.tsx` | `div`, `table`, `figure` |
| `Workflow` | `ui/workflow.tsx` | `figure` diagram |

Plus the non-component `theme` export and the per-component `…Props`
types. New widgets follow the same pattern in `ui/widgets/<slug>.tsx`
(PascalCase name, `<Name>Props` type), `vanilla/widgets/<slug>.ts`
(`create<Name>(options, element?)`), `core/widgets/<slug>.ts` (logic +
`<slug>Specs`) and `css/widgets/<slug>.css`.

### 4. Native element, shared function, or Zag machine

Behavior lives **outside renderers**. React and vanilla adapters only map
props/options to DOM attributes and translate DOM/machine events back to
callbacks; neither re-implements state transitions the other has.

Choose the weakest mechanism that fully covers the interaction:

1. **Native element first.** If a semantic HTML element plus attributes
   already implement the behavior (focus, keyboard, form participation,
   disabled), use it and pass native props/attributes through. Examples:
   `Button` (`<button>`), `TextField`/`SelectField` (`<input>`/`<select>`),
   baseline `Switch` (checkbox with `role="switch"`), `Sidebar`/`NavItem`.
   No machine, no shared logic beyond attribute mapping.
2. **Shared TypeScript function in core** when the reusable part is pure
   or single-instance state logic with no multi-part coordination: value
   derivation, formatting, ID/part helpers, and toggle-style state rapidly
   exercised by both adapters (the `core/toggle.ts` fixture:
   start/update/reset/stop fed identically to React and vanilla). Core
   functions take plain data in and return plain data/events out; they
   never render and never touch React.
3. **Zag machine** (`@zag-js/*` v1.50.0, machine imported individually,
   `@zag-js/react` / `@zag-js/vanilla` connect layers only in the
   renderers) when interaction needs coordinated multi-part state:
   focus trapping/restoration, dismissal, portals, roving tabindex,
   typeahead, list navigation, open/close lifecycles. `Dialog` is the
   canonical case. The machine lives in core; adapters subscribe and apply
   the machine's props (`data-state`, ARIA, part attributes) verbatim, so
   keyboard/pointer traces are machine-defined, not renderer-defined.

Escalate only on evidence: a native control that cannot express the
required keyboard/focus behavior, or pure logic duplicated in two
renderers, must move down this list in the same change.

### 5. Consumption mapping: React <-> vanilla <-> HTML

One JSON-safe options object is the shared prop shape. A spec's `example`
is exactly that object, so the same data mounts on every target.

- **Props/options.** React props (minus callbacks, refs and React nodes)
  == vanilla factory options == HTML `data-q-options` JSON. HTML content
  and React children are the same slot: existing element children for
  HTML/vanilla-enhanced elements, `children` otherwise. Icon/node props
  are React-only extras and never appear in JSON.
- **Controlled vs uncontrolled.** Presence of the value prop
  (`checked`, `open`, `value`) makes the instance controlled; its
  `default<Name>` counterpart seeds uncontrolled state once at mount.
  Controlled: renderers reflect the prop verbatim and report requested
  changes only through the callback/event. Uncontrolled: the component
  owns state, seeded from the default (or `defaults`).
- **Callbacks/events.** Each spec event is React `on<Event>` (semantic
  callbacks such as `onOpenChange`, or the baseline native handler where
  the spec event is the native one), called **once per user action, never
  for external updates** (prop changes, `handle.update` patches). Vanilla
  equivalents: the same callback in JS options where the spec declares
  one (not available in HTML JSON), `handle.on("<event>", listener)`
  receiving the identical payload, and a bubbling, cancelable DOM
  `CustomEvent` `q:<event>` (`q:change` for value/open changes, `q:click`
  for button activation) whose `detail` is that payload. The spec's event
  description is authoritative for its exact payload. Baseline native
  props (`onClick`, and `Switch`'s native `onChange` for its spec
  `change` event) still receive the native event object in React, while
  vanilla/HTML receive the same event as the `q:<event>` detail — no
  double firing.
- **Updates.** React: re-render with new props. Vanilla:
  `handle.update(patch)` merges into the live options and re-renders
  affected parts/attributes without emitting. HTML: re-running the
  vanilla handle's `update` is the only mutation path; editing attributes
  alone does not reconfigure a live instance.
- **Methods/focus.** Spec `methods` map to handle methods (`focus()`,
  widget verbs) and to the React ref/imperative API where one exists.
- **Form.** Components whose spec `form` is `native` render a real native
  control (name/value participate in submission, reset and
  `FormData`); others are `none` and must not fake submission. The
  declared behavior is identical on all targets because the same DOM is
  produced.

#### Button (native, stateless)

```tsx
// React 19 — controlled by the caller, nothing to control internally
<Button variant="primary" type="button" onClick={() => save()}>Save</Button>
```

```ts
// Vanilla JS — create or enhance; native click stays native
import { createButton } from "@zpyoung/quirk-vanilla";
const handle = createButton({ variant: "primary", type: "button", children: "Save" });
handle.element.addEventListener("click", () => save()); // native click; q:click detail mirrors it
handle.update({ variant: "secondary" }); // external restyle, no event
handle.focus();
handle.destroy();
```

```html
<!-- HTML — enhance existing markup inside a .q-ui scope -->
<button data-q-component="Button" data-q-options='{"variant":"primary","type":"button"}'>Save</button>
```

#### Switch (native control, boolean value state)

```tsx
// React — controlled
const [on, setOn] = useState(false);
<Switch label="Wi-Fi" checked={on} onChange={(e) => setOn(e.currentTarget.checked)} />
// React — uncontrolled (seed only)
<Switch label="Wi-Fi" defaultChecked onChange={(e) => setOn(e.currentTarget.checked)} />
```

```ts
// Vanilla — controlled seed, external updates emit nothing
const handle = createSwitch({ label: "Wi-Fi", checked: false });
handle.on("change", (checked: boolean) => persist(checked)); // user toggles only
handle.update({ checked: true }); // external control: state + attributes, no q:change
```

```html
<label data-q-component="Switch" data-q-options='{"label":"Wi-Fi","checked":false}'></label>
<script>
  document.querySelector("[data-q-component='Switch']")
    .addEventListener("q:change", (event) => persist(event.detail));
</script>
```

#### Dialog (Zag machine, boolean open state, portal + focus lifecycle)

```tsx
// React — controlled
<Dialog title="Delete file?" open={open} onOpenChange={setOpen}>
  <p>This cannot be undone.</p>
</Dialog>
// React — uncontrolled, trigger-owned by the component
<Dialog title="Delete file?" defaultOpen={false} onOpenChange={setOpen}>…</Dialog>
```

```ts
// Vanilla — options carry open state; update() is the external control path
const handle = createDialog({ title: "Delete file?", defaultOpen: false });
handle.on("change", (open: boolean) => syncExternalButton(open));
handle.update({ open: true }); // open externally: no change event fires
handle.destroy();
```

```html
<!-- HTML — declarative seed; observe q:change for user-driven open/close -->
<section data-q-component="Dialog" data-q-options='{"title":"Delete file?","defaultOpen":false}'>
  <p>This cannot be undone.</p>
</section>
```

Typed exhibits of exactly these mappings (default and externally controlled
state for all three components) are checked in `tests/contracts.ts`; it is
type-only and imports no renderer at runtime.

### 6. Ownership, IDs, portals, cleanup, failures

- **Ownership.** The mounting side owns lifetime: React owns render/effects;
  a vanilla factory owns DOM it creates, and merely *enhances* a supplied
  element (recording its original attributes/children for restoration).
  Core machines/functions own transitions only — never DOM nodes, timers or
  globals. No module-level mutable state; every service instance is local
  to one mounted component, so two instances (or two roots) never interact.
- **Stable IDs.** Every instance gets a unique, stable id: React via
  `useId()` (sanitized to `[A-Za-z0-9_-]` with a `q-` prefix, identical
  across server render and hydration for the same tree position); vanilla
  generates one at mount if the root/part has none. Caller-supplied ids are
  preserved and part ids derive deterministically from the root id.
  Destroyed ids are never reused by a later instance in the same page.
- **Portals.** Overlays (Dialog and kin) portal to a container outside the
  component subtree (default: `body`) that itself carries the `q-ui` class,
  so `.q-ui`-scoped CSS applies identically. The adapter that created the
  portal node removes it on close/destroy; machine unmount runs before DOM
  removal so focus returns before the node disappears.
- **Cleanup.** Teardown is idempotent and total: unsubscribe machine/store
  subscriptions, remove every listener registered through the owned
  context, cancel pending timers/animation frames, remove portal nodes,
  and — for enhanced elements — restore original attributes and children.
  After destroy, no listener, callback or event can fire. React Strict
  Mode double-mount and repeated vanilla init/destroy must both leave zero
  residue (asserted by the `cleanup` fixture assertion).
- **Initialization failures.** Factories validate options and required
  structure *before* mutating the DOM or registering listeners, then fail
  atomically with a named `Error` — a half-enhanced element is never left
  behind. Declarative HTML init isolates failures per element: malformed
  `data-q-options` JSON or a missing factory leaves that element untouched
  and does not abort the scan of sibling elements (React-owned subtrees
  marked `data-q-react` are skipped entirely). Missing optional assets
  (CSS/fonts) degrade styling only, never behavior, and are not swallowed
  as initialization success.

### 7. Adding a component

1. `core/widgets/<slug>.ts`: logic (native mapping, shared function or Zag
   machine per §4) plus `<slug>Specs = [spec({ …complete metadata… })]`,
   including a JSON-safe `example` and the required assertions.
2. `ui/widgets/<slug>.tsx`: PascalCase React renderer, `<Name>Props` type,
   same parts/`data-state` attributes; keep behavior in core.
3. `vanilla/widgets/<slug>.ts`: `create<Name>(options, element?)` returning
   a handle (`element`, `update`, `on`, `destroy`, `focus`, spec methods).
4. `css/widgets/<slug>.css`: `q-*` classes scoped under `.q-ui`, consuming
   only the spec's declared tokens.
5. `tests/<slug>.spec.ts`: `scenario(...)` coverage for behavior, keyboard/
   pointer, form participation and teardown on all targets.
6. Build (regenerates barrels and the registry — never hand-edit generated
   files), then run the type checks, `node tests/registry.mjs`, parity
   fixtures and the packed-consumer checks (React 19 app; vanilla app with
   no React installed).

### 8. Versioning incompatible changes

The spec is the public contract, so a change is classified by its effect
on any of the three surfaces:

| Change | Class |
| --- | --- |
| New optional prop/option, event, part, state, token, method or assertion; new component | Minor |
| Documentation, fixture or assertion-internal changes with no surface change | Patch |
| Removing/renaming a prop, event, part, state or method; changing a payload type, a default's semantics, control-mode detection, or the `form` rule; narrowing `targets` | **Major (breaking)** |

Breaking changes land atomically across core and every affected renderer:
spec metadata, all adapters, CSS, fixtures and examples change together,
the registry gate proves parity, and the major version of `quirk-core`
and of each renderer package whose surface changed is bumped in the same
release. Prefer deprecating for one minor release (old name kept, marked
deprecated in its spec description) over removing outright. Defaults are
behavior: changing one is breaking even if no name changes. Generated
files are never versioned by hand — they are regenerated from the spec
change that causes them.

## Consequences

- Adding a component is mechanical but complete: the registry gate fails if
  any target, part, event, accessibility or assertion metadata is missing.
- React-only conveniences (nodes, icons, refs) are explicitly non-shared
  and must not leak into options JSON or core.
- The migration cost is one-time: baseline components keep their names,
  props and CSS classes, so existing call sites are preserved while their
  behavior moves behind the contract.
