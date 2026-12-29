import { useEffect, useState } from "react";
import {
  ArrowUpRight,
  BookOpen,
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
  theme,
} from "./ui";
import Tasks from "./examples/Tasks";
import Traffic from "./examples/Traffic";
import Feedback from "./examples/Feedback";
import Messages from "./examples/Messages";
import Process from "./examples/Process";
import Actions from "./examples/Actions";
import "./ui/styles.css";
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
function snippet(id: string) {
  const body = source[`./examples/${id}.tsx`]
    .replace("../ui", "@zpyoung/quirk-ui")
    .replace("export default function", "function");
  return `${imports}\n${body}\nexport default function App() {\n  return <QuirkProvider><${id} /></QuirkProvider>;\n}`;
}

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
function Code({ text }: { text: string }) {
  return (
    <div className="lib-code">
      <div>
        <span>
          <Code2 /> React · TSX
        </span>
        <CopyButton label="Copy code" text={text} />
      </div>
      <pre tabIndex={0}>
        <code>{text}</code>
      </pre>
    </div>
  );
}
function Tokens() {
  return (
    <Stack>
      <div className="lib-swatches">
        {(["--bg", "--surface", "--ink", "--muted", "--accent"] as const).map(
          (key) => (
            <Card key={key}>
              <div style={{ background: theme.tokens[key] }} />
              <code>{key}</code>
              {theme.tokens[key]}
            </Card>
          ),
        )}
      </div>
      <Card>
        <Heading>Theme variables</Heading>
        <div className="lib-vars">
          {Object.entries(theme.tokens).map(([key, value]) => (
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
function GettingStarted() {
  return (
    <div className="lib-split">
      <Card>
        <Heading>Use Quirk UI in a React 19 app</Heading>
        <p>
          Run <code>pnpm pack</code> in the Quirk UI repository. Install the
          resulting package in your app with{" "}
          <code>pnpm add ./zpyoung-quirk-ui-0.1.0.tgz lucide-react</code>,
          adjusting the path to the archive.
        </p>
        <p>
          Import the stylesheet once and wrap your interface in{" "}
          <code>QuirkProvider</code>. The provider applies the saved theme
          without changing the rest of the page.
        </p>
        <Heading level={3}>Building with an agent</Heading>
        <p>
          Use Stack and Inline for spacing, Card for grouped content, and one
          primary Button per action group. Use the theme variables instead of
          hardcoded colors, corners or shadows.
        </p>
      </Card>
      <Code text={setup} />
    </div>
  );
}

function currentPage() {
  return location.hash.split("/")[1] ?? "overview";
}
export default function Library() {
  const [page, setPage] = useState(currentPage);
  useEffect(() => {
    const sync = () => setPage(currentPage());
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);
  const example = examples.find((item) => item.id === page);
  const current = pages.find((item) => item.id === page) ?? pages[0];
  return (
    <QuirkProvider className="lib">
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
              aria-current={current.id === id ? "page" : undefined}
              icon={<Icon />}
            >
              {name}
            </NavItem>
          </div>
        ))}
      </Sidebar>
      <div className="lib-scroll" key={current.id}>
        <div className="lib-content">
          <div className="lib-title">
            <Inline>
              <Heading level={1}>
                {current.id === "overview" ? "Component library" : current.name}
              </Heading>
              <Badge tone="info">v0.1.0</Badge>
            </Inline>
            {current.id === "overview" && (
              <a href="#library/setup">
                Getting started <ArrowUpRight />
              </a>
            )}
          </div>
          {example ? (
            <div className="lib-split">
              <example.Demo />
              <Code text={snippet(example.id)} />
            </div>
          ) : current.id === "setup" ? (
            <GettingStarted />
          ) : current.id === "theme" ? (
            <Tokens />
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
