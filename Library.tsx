import { useEffect, useState, type ReactNode } from "react";
import {
  ArrowUpRight,
  BookOpen,
  Braces,
  ChartNoAxesCombined,
  Check,
  Code2,
  Copy,
  GitFork,
  Inbox,
  LayoutGrid,
  ListPlus,
  Palette,
  Radio,
  SquareMousePointer,
} from "lucide-react";
import {
  Badge,
  Card,
  Heading,
  Inline,
  NavItem,
  QuirkProvider,
  Sidebar,
  Stack,
} from "./ui";
import { tokens, type Style } from "./styles";
import Tasks from "./examples/Tasks";
import Traffic from "./examples/Traffic";
import Feedback from "./examples/Feedback";
import Messages from "./examples/Messages";
import Process from "./examples/Process";
import Actions from "./examples/Actions";
import { registry, type ComponentSpec } from "@zpyoung/quirk-core";
import {
  generateSnippet,
  rootTag,
  snippetTargets,
  type SnippetTarget,
} from "./scripts/snippets.mjs";
import "./ui/dist/styles.css";
import "./library.css";

const examples = [
  {
    id: "Actions",
    name: "Buttons & layout",
    Icon: SquareMousePointer,
    Demo: Actions,
  },
  { id: "Tasks", name: "Forms", Icon: ListPlus, Demo: Tasks },
  { id: "Feedback", name: "Status & alerts", Icon: Radio, Demo: Feedback },
  { id: "Messages", name: "Inbox", Icon: Inbox, Demo: Messages },
  {
    id: "Traffic",
    name: "Data display",
    Icon: ChartNoAxesCombined,
    Demo: Traffic,
  },
  { id: "Process", name: "Workflow", Icon: GitFork, Demo: Process },
];
const pages = [
  { id: "overview", name: "Overview", Icon: LayoutGrid },
  { id: "setup", name: "Getting started", Icon: BookOpen },
  { id: "theme", name: "Design tokens", Icon: Palette },
  ...examples,
];
const source = import.meta.glob<string>("./examples/*.tsx", {
  query: "?raw",
  import: "default",
  eager: true,
});
const imports = `import '@zpyoung/quirk-ui/styles.css';
import { QuirkProvider } from '@zpyoung/quirk-ui';`;
export const setup = `${imports}
import { Button, Card, Heading } from '@zpyoung/quirk-ui';

export default function App() {
  return (
    <QuirkProvider>
      <Card>
        <Heading>Your project</Heading>
        <Button onClick={() => window.print()}>Print</Button>
      </Card>
    </QuirkProvider>
  );
}`;
function snippet(id: string, dark: boolean) {
  const body = source[`./examples/${id}.tsx`]
    .replace("../ui", "@zpyoung/quirk-ui")
    .replace("export default function", "function");
  return `${imports}\n${body}\nexport default function App() {\n  return <QuirkProvider${dark ? ' theme="dark"' : ""}><${id} /></QuirkProvider>;\n}`;
}

type Labels = { [key in SnippetTarget]: string };
const targetLabels: Labels = {
  react: "React",
  vanilla: "Vanilla JS",
  html: "HTML",
};
const codeLabels: Labels = {
  react: "React · TSX",
  vanilla: "Vanilla JS · ESM",
  html: "Static HTML",
};

function safeSnippet(
  spec: ComponentSpec | undefined,
  target: SnippetTarget,
): string {
  if (!spec) return "";
  try {
    return generateSnippet(spec, target);
  } catch {
    return "";
  }
}

function dynamicFragmentExample(spec: ComponentSpec) {
  return [
    "",
    "// Dynamic markup: initialize a fragment you created at runtime, then",
    "// destroy it before removing its nodes so listeners are released once.",
    "import { destroy, init } from '@zpyoung/quirk-vanilla';",
    "",
    "const fragment = document.createElement('div');",
    `const markup = document.createElement('${rootTag(spec, spec.example)}');`,
    `markup.dataset.qComponent = '${spec.name}';`,
    "markup.dataset.qPart = 'root';",
    "markup.dataset.qOptions = JSON.stringify(options);",
    "fragment.append(markup);",
    "const host = document.querySelector('#root');",
    "if (!host) throw new Error('Quirk UI example: missing #root element');",
    "host.append(fragment);",
    "init(fragment);",
    "// Later, when the fragment is no longer needed:",
    "destroy(fragment);",
    "fragment.remove();",
    "handle.destroy();",
    "",
  ].join("\n");
}

const tabsSpec =
  registry.find((item) => item.name === "Tabs") ??
  registry.find((item) => item.name === "Button") ??
  registry[0];
const reactSetup = safeSnippet(tabsSpec, "react") || setup;
const vanillaSetup = tabsSpec
  ? safeSnippet(tabsSpec, "vanilla") + dynamicFragmentExample(tabsSpec)
  : "";
const htmlSetup = safeSnippet(tabsSpec, "html");
export function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (copied) {
      const timer = setTimeout(() => setCopied(false), 1800);
      return () => clearTimeout(timer);
    }
  }, [copied]);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      window.prompt("Copy this example:", text);
    }
  }
  return (
    <button className="btn" aria-label={label} onClick={copy}>
      {copied ? <Check /> : <Copy />}
      <span aria-live="polite">{copied ? "Copied" : label}</span>
    </button>
  );
}
function Code({
  text,
  label = "React · TSX",
}: {
  text: string;
  label?: string;
}) {
  return (
    <div className="lib-code">
      <div>
        <span>
          <Code2 /> {label}
        </span>
        <CopyButton label="Copy code" text={text} />
      </div>
      <pre tabIndex={0}>
        <code>{text}</code>
      </pre>
    </div>
  );
}

function TargetSelector({
  target,
  onTarget,
  available,
}: {
  target: SnippetTarget;
  onTarget: (t: SnippetTarget) => void;
  available?: readonly SnippetTarget[];
}) {
  return (
    <div
      className="lib-targets"
      role="group"
      aria-label="Implementation target"
    >
      {snippetTargets.map((t) => (
        <button
          key={t}
          type="button"
          className="btn"
          aria-pressed={target === t}
          disabled={available !== undefined && !available.includes(t)}
          onClick={() => onTarget(t)}
        >
          {targetLabels[t]}
        </button>
      ))}
    </div>
  );
}
function ChipList({
  items,
  empty,
}: {
  items: readonly string[];
  empty: string;
}) {
  if (items.length === 0) return <p className="lib-empty">{empty}</p>;
  return (
    <div className="lib-chips">
      {items.map((item) => (
        <code className="lib-chip" key={item}>
          {item}
        </code>
      ))}
    </div>
  );
}

function SpecRows({ rows }: { rows: readonly (readonly [string, string])[] }) {
  if (rows.length === 0) return <p className="lib-empty">None documented.</p>;
  return (
    <div>
      {rows.map(([name, detail]) => (
        <div className="lib-spec-row" key={name}>
          <code>{name}</code>
          <span>{detail}</span>
        </div>
      ))}
    </div>
  );
}

function SpecCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card>
      <Heading level={3}>{title}</Heading>
      {children}
    </Card>
  );
}
function ComponentPage({
  spec,
  target,
  onTarget,
  dark,
  palette,
}: {
  spec: ComponentSpec;
  target: SnippetTarget;
  onTarget: (t: SnippetTarget) => void;
  dark: boolean;
  palette: Record<string, string>;
}) {
  let code = "";
  let error = "";
  try {
    code = generateSnippet(spec, target);
  } catch (caught) {
    error = caught instanceof Error ? caught.message : String(caught);
  }
  const previewParams = new URLSearchParams({
    target,
    name: spec.name,
    theme: dark ? "dark" : "light",
  });
  for (const [key, value] of Object.entries(palette)) {
    previewParams.set(key, value);
  }
  const previewSrc = `/tests/fixture.html?${previewParams}`;
  const propRows = Object.entries(spec.props).map(
    ([name, detail]) =>
      [
        name,
        name in spec.defaults
          ? `${detail} (default: ${JSON.stringify(spec.defaults[name])})`
          : String(detail),
      ] as const,
  );
  const eventRows = Object.entries(spec.events).map(
    ([name, detail]) => [name, String(detail)] as const,
  );
  const lifecycle =
    target === "react"
      ? "Unmounting the component removes its listeners and owned nodes; React cleanup is automatic, so there is nothing to destroy by hand."
      : target === "vanilla"
        ? "Call handle.destroy() before removing the element. Destroying releases listeners and restores any element you passed in."
        : "Call destroy(root) from quirk.js before removing the markup, then remove the nodes from the document.";
  return (
    <Stack>
      <Card>
        <Heading>{spec.name}</Heading>
        <p>{spec.description}</p>
        <TargetSelector
          target={target}
          onTarget={onTarget}
          available={spec.targets}
        />
      </Card>
      <div className="lib-split">
        <Stack>
          <Card>
            <Heading level={3}>Isolated {targetLabels[target]} preview</Heading>
            <iframe
              key={previewSrc}
              className="lib-frame"
              title={`${spec.name} ${targetLabels[target]} preview`}
              src={previewSrc}
              sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
            />
            <p className="lib-empty">
              The preview runs in its own frame with the playground palette. The
              sample code uses the package defaults unless you set a theme.
            </p>
          </Card>
        </Stack>
        <Stack>
          {error ? (
            <Card>
              <Heading level={3}>No {targetLabels[target]} snippet</Heading>
              <p>{error}</p>
            </Card>
          ) : (
            <>
              <Code text={code} label={codeLabels[target]} />
              <ThemeUsage target={target} />
            </>
          )}
        </Stack>
      </div>
      <div className="lib-spec-grid">
        <SpecCard title="Props and options">
          <SpecRows rows={propRows} />
        </SpecCard>
        <SpecCard title="Events">
          <SpecRows rows={eventRows} />
        </SpecCard>
        <SpecCard title="Methods">
          <ChipList items={spec.methods} empty="No imperative methods." />
        </SpecCard>
        <SpecCard title="Required parts">
          <ChipList items={spec.parts} empty="No parts documented." />
        </SpecCard>
        <SpecCard title="Slots and states">
          <ChipList
            items={[...spec.slots, ...spec.states]}
            empty="No slots or states."
          />
        </SpecCard>
        <SpecCard title="Accessibility">
          <p>{spec.accessibility}</p>
        </SpecCard>
        <SpecCard title="Form behavior">
          <p>{spec.form}</p>
        </SpecCard>
        <SpecCard title="Style preferences and tokens">
          <ChipList items={spec.preferences} empty="No style preferences." />
          <ChipList items={spec.tokens} empty="No tokens." />
        </SpecCard>
        <SpecCard title="Lifecycle">
          <p>{lifecycle}</p>
          <p className="lib-empty">Targets: {spec.targets.join(", ")}</p>
        </SpecCard>
      </div>
    </Stack>
  );
}
function Tokens({ palette }: { palette: Record<string, string> }) {
  return (
    <Stack>
      <div className="lib-swatches">
        {(["--bg", "--surface", "--ink", "--muted", "--accent"] as const).map(
          (key) => (
            <Card key={key}>
              <div style={{ background: `var(${key})` }} />
              <code>{key}</code>
              {palette[key]}
            </Card>
          ),
        )}
      </div>
      <Card>
        <Heading>Theme variables</Heading>
        <div className="lib-vars">
          {Object.entries(palette).map(([key, value]) => (
            <div key={key}>
              <code>{key}</code>
              <code>{value}</code>
            </div>
          ))}
        </div>
      </Card>
    </Stack>
  );
}
// The packed ui/vanilla manifests depend on @zpyoung/quirk-core, which is
// not published, so consumers must pin every @zpyoung/* package to the
// local tarballs via pnpm.overrides before installing (see
// docs/release.md). Paths are relative to the consumer app; adjust
// ../artifacts if the tarballs live elsewhere.
const pnpmOverrides = `{
  "pnpm": {
    "overrides": {
      "@zpyoung/quirk-core": "file:../artifacts/zpyoung-quirk-core-0.2.0.tgz",
      "@zpyoung/quirk-css": "file:../artifacts/zpyoung-quirk-css-0.2.0.tgz",
      "@zpyoung/quirk-ui": "file:../artifacts/zpyoung-quirk-ui-0.2.0.tgz",
      "@zpyoung/quirk-vanilla": "file:../artifacts/zpyoung-quirk-vanilla-0.2.0.tgz"
    }
  }
}`;
const reactInstall = `pnpm add \\
  file:../artifacts/zpyoung-quirk-core-0.2.0.tgz \\
  file:../artifacts/zpyoung-quirk-css-0.2.0.tgz \\
  file:../artifacts/zpyoung-quirk-ui-0.2.0.tgz \\
  react@^19.1.1 react-dom@^19.1.1

pnpm add -D \\
  vite@^7.1.7 typescript@^5.9.2 \\
  @types/react@^19.1.0 @types/react-dom@^19.1.0`;
const vanillaInstall = `pnpm add \\
  file:../artifacts/zpyoung-quirk-core-0.2.0.tgz \\
  file:../artifacts/zpyoung-quirk-css-0.2.0.tgz \\
  file:../artifacts/zpyoung-quirk-vanilla-0.2.0.tgz

pnpm add -D vite@^7.1.7 typescript@^5.9.2`;
function ThemeUsage({ target }: { target: SnippetTarget }) {
  return (
    <p className="lib-empty">
      {target === "react" ? (
        <>
          For dark mode, use <code>{'<QuirkProvider theme="dark">'}</code>.
        </>
      ) : target === "vanilla" ? (
        <>
          For dark mode, mount into a host with{" "}
          <code>{'class="q-ui" data-theme="dark"'}</code>. You can also pass{" "}
          <code>{'{ theme: "dark" }'}</code> to <code>createQuirkProvider</code>
          .
        </>
      ) : (
        <>
          For dark mode, add <code>{'data-theme="dark"'}</code> to the{" "}
          <code>.q-ui</code> wrapper.
        </>
      )}
    </p>
  );
}

function GettingStarted({
  target,
  onTarget,
}: {
  target: SnippetTarget;
  onTarget: (t: SnippetTarget) => void;
}) {
  const text =
    target === "react"
      ? reactSetup
      : target === "vanilla"
        ? vanillaSetup
        : htmlSetup;
  return (
    <div className="lib-split">
      <Stack>
        <Card>
          <Heading>Choose an implementation</Heading>
          <TargetSelector target={target} onTarget={onTarget} />
          {target === "react" && (
            <>
              <p>
                Run <code>pnpm pack:local</code> in the Quirk UI repository so
                the four tarballs land in <code>artifacts/</code>. In your app,
                add these <code>pnpm.overrides</code> to{" "}
                <code>package.json</code> <strong>before</strong> installing:
                the ui package depends on unpublished{" "}
                <code>@zpyoung/quirk-core</code>, so without the override pnpm
                would look it up on the registry. Adjust{" "}
                <code>../artifacts</code> to the path from your app to the
                tarballs if needed.
              </p>
              <Code
                text={pnpmOverrides}
                label="package.json · pnpm overrides"
              />
              <Code text={reactInstall} label="Terminal · React 19" />
              <p>
                Import the stylesheet once and wrap your interface in{" "}
                <code>QuirkProvider</code>. Keep TypeScript on React 19 types
                with <code>strict: true</code>, <code>target: ES2022</code>,{" "}
                <code>module: ESNext</code>,{" "}
                <code>moduleResolution: Bundler</code>,{" "}
                <code>jsx: react-jsx</code> and{" "}
                <code>lib: ["ES2023", "DOM", "DOM.Iterable"]</code> — ES2023 is
                required for the <code>Intl</code> types (for example{" "}
                <code>Intl.NumberRangeFormatPart</code>) in the dependency
                graph.
              </p>
            </>
          )}
          {target === "vanilla" && (
            <>
              <p>
                Run <code>pnpm pack:local</code> in the Quirk UI repository so
                the four tarballs land in <code>artifacts/</code>. In your app,
                add these <code>pnpm.overrides</code> to{" "}
                <code>package.json</code> <strong>before</strong> installing:
                the vanilla package depends on unpublished{" "}
                <code>@zpyoung/quirk-core</code>, so without the override pnpm
                would look it up on the registry. Adjust{" "}
                <code>../artifacts</code> to the path from your app to the
                tarballs if needed.
              </p>
              <Code
                text={pnpmOverrides}
                label="package.json · pnpm overrides"
              />
              <Code text={vanillaInstall} label="Terminal · Vanilla" />
              <p>
                Import factories such as the one below from{" "}
                <code>@zpyoung/quirk-vanilla</code> and its{" "}
                <code>quirk.css</code> once. No React runtime is involved. If
                you type-check, use <code>tsconfig.check.json</code> with{" "}
                <code>strict: true</code>, <code>target: ES2022</code>,{" "}
                <code>module: ESNext</code>,{" "}
                <code>moduleResolution: Bundler</code> and{" "}
                <code>lib: ["ES2023", "DOM", "DOM.Iterable"]</code> — ES2023 is
                required for the <code>Intl</code> types (for example{" "}
                <code>Intl.NumberRangeFormatPart</code>) in the dependency
                graph.
              </p>
            </>
          )}
          {target === "html" && (
            <p>
              Run <code>pnpm pack:local</code> (or <code>pnpm build:ui</code>)
              in the Quirk UI repository, then copy the contents of{" "}
              <code>vanilla/dist</code> (<code>quirk.css</code>,
              <code>quirk.js</code>, <code>chunks/</code> and{" "}
              <code>fonts/</code>) next to the page and serve the directory with
              any static file server. The bundle auto-initializes
              <code>[data-q-component]</code> markup on load.
            </p>
          )}
          <ThemeUsage target={target} />
          <p className="lib-empty">
            All three versions render the same registry example data, so
            switching targets keeps the example (and the theme) unchanged.
          </p>
        </Card>
        <Card>
          <Heading level={3}>Building with an agent</Heading>
          <p>
            Use Stack and Inline for spacing, Card for grouped content, and one
            primary Button per action group. Use the theme variables instead of
            hardcoded colors, corners or shadows.
          </p>
        </Card>
      </Stack>
      <Code text={text} label={codeLabels[target]} />
    </div>
  );
}
type Route = { page: string; componentName?: string; target?: SnippetTarget };

function asTarget(value: string | undefined): SnippetTarget | undefined {
  return value === "react" || value === "vanilla" || value === "html"
    ? value
    : undefined;
}

function parseRoute(): Route {
  const parts = location.hash.replace(/^#\/?/, "").split("/").filter(Boolean);
  if (parts[1] === "component") {
    return {
      page: "component",
      componentName: parts[2],
      target: asTarget(parts[3]),
    };
  }
  return { page: parts[1] ?? "overview", target: asTarget(parts[2]) };
}

export default function Library({ style }: { style: Style }) {
  const [route, setRoute] = useState<Route>(parseRoute);
  useEffect(() => {
    const sync = () =>
      setRoute((prev) => {
        const next = parseRoute();
        return { ...next, target: next.target ?? prev.target };
      });
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);
  const target: SnippetTarget = route.target ?? "react";
  const goTarget = (next: SnippetTarget) => {
    setRoute((prev) => ({ ...prev, target: next }));
    const hash =
      route.page === "component" && route.componentName
        ? `#library/component/${route.componentName}/${next}`
        : `#library/${route.page}/${next}`;
    history.replaceState(null, "", hash);
  };
  const spec =
    route.page === "component"
      ? registry.find((item) => item.name === route.componentName)
      : undefined;
  const example = examples.find((item) => item.id === route.page);
  const current = pages.find((item) => item.id === route.page) ?? pages[0];
  const heading =
    route.page === "component"
      ? (spec?.name ?? route.componentName ?? "Component")
      : current.id === "overview"
        ? "Component library"
        : current.name;
  const palette = Object.fromEntries(
    Object.entries(tokens(style)).flatMap(([key, value]) =>
      value == null ? [] : [[key, String(value)] as const],
    ),
  );
  return (
    <QuirkProvider
      className="lib"
      theme={style.dark ? "dark" : "light"}
      tokens={palette}
    >
      <Sidebar label="Library sections" className="lib-nav">
        {pages.map(({ id, name, Icon }, i) => (
          <div key={id}>
            {(i === 0 || i === 3) && (
              <div className="lib-kicker">
                {i === 0 ? "Library" : "Components"}
              </div>
            )}
            <NavItem
              href={`#library/${id}`}
              aria-current={route.page === id ? "page" : undefined}
              icon={<Icon />}
            >
              {name}
            </NavItem>
          </div>
        ))}
        <div className="lib-kicker">Registry</div>
        {registry.map((item) => (
          <NavItem
            key={item.name}
            href={`#library/component/${item.name}/${target}`}
            aria-current={
              route.page === "component" && route.componentName === item.name
                ? "page"
                : undefined
            }
            icon={<Braces />}
          >
            {item.name}
          </NavItem>
        ))}
      </Sidebar>
      <div
        className="lib-scroll"
        key={route.page + "/" + (route.componentName ?? "")}
      >
        <div className="lib-content">
          <div className="lib-title">
            <Inline>
              <Heading level={1}>{heading}</Heading>
              <Badge tone="info">v0.2.0</Badge>
            </Inline>
            {route.page === "overview" && (
              <a href="#library/setup">
                Getting started <ArrowUpRight />
              </a>
            )}
          </div>
          {route.page === "component" ? (
            spec ? (
              <ComponentPage
                spec={spec}
                target={target}
                onTarget={goTarget}
                dark={style.dark}
                palette={palette}
              />
            ) : (
              <Card>
                <Heading>Unknown component</Heading>
                <p>No registry entry named {route.componentName ?? ""}.</p>
              </Card>
            )
          ) : example ? (
            <div className="lib-split">
              <example.Demo />
              <Code text={snippet(example.id, style.dark)} />
            </div>
          ) : route.page === "setup" ? (
            <GettingStarted target={target} onTarget={goTarget} />
          ) : route.page === "theme" ? (
            <Tokens palette={palette} />
          ) : (
            <div className="lib-overview">
              {[examples[1], examples[4], examples[3], examples[2]].map(
                ({ id, Demo, name }) => (
                  <section key={id}>
                    <a className="lib-caption" href={`#library/${id}`}>
                      <span>{name}</span>
                      <span>
                        <Code2 /> View code
                      </span>
                    </a>
                    <Demo />
                  </section>
                ),
              )}
            </div>
          )}
        </div>
      </div>
    </QuirkProvider>
  );
}
