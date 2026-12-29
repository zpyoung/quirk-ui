import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import {
  Activity,
  BookOpen,
  Check,
  ChevronDown,
  Copy,
  LayoutGrid,
  ListChecks,
  ScrollText,
  Workflow,
  X,
} from "lucide-react";
import { tokens, type Style } from "../styles";
import { pages, type PageSpec } from "./catalog";
import PageView from "./PageView";
import "./studio.css";

type Props = {
  style: Style;
  page: PageSpec;
  openPage: (name: string) => void;
};

// Icons, the short token list used in the recipe, and the panel swatches.
const pageIcons = {
  "workflow-editor": Workflow,
  "workflow-status": Activity,
  "task-manager": ListChecks,
  explainer: BookOpen,
} as const;

const tokenKeys = [
  "--bg",
  "--surface",
  "--ink",
  "--muted",
  "--accent",
  "--radius",
  "--border",
  "--shadow",
] as const;

const swatches = [
  { name: "Background", key: "--bg" },
  { name: "Surface", key: "--surface" },
  { name: "Accent", key: "--accent" },
  { name: "Ink", key: "--ink" },
] as const;

export default function Studio({ style, page, openPage }: Props) {
  const panelId = useId();
  const panelTitleId = panelId + "-title";
  const rulesButtonRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [layoutOverrides, setLayoutOverrides] = useState<
    Record<string, string>
  >({});

  const chosen =
    layoutOverrides[page.name] ?? style.variants?.[`composition:${page.name}`];
  const activeIndex = Math.max(
    0,
    page.options.findIndex((option) => option.id === chosen),
  );
  const activeLayout = page.options[activeIndex];
  const otherIndex = activeIndex === 0 ? 1 : 0;
  const otherLayout = page.options[otherIndex];
  const tokenMap = tokens(style);
  const rootStyle = { ...tokenMap } as CSSProperties;

  const components = [...new Set(page.parts.map((part) => part.component))];
  const variants = components.flatMap((component) => {
    const value = style.variants?.[`component:${component}`];
    return value ? [{ component, value }] : [];
  });

  const recipe = [
    `# ${page.title}`,
    "",
    `Build this page with \`@zpyoung/quirk-ui\` using the ${activeLayout.label} layout (\`composition:${page.name}\` = \`${activeLayout.id}\`).`,
    page.summary,
    page.layoutNotes[activeIndex],
    ...(page.canvas
      ? [
          "",
          "Lay out the canvas steps with `layoutWorkflow` from `@zpyoung/quirk-core`, then render the placed steps and edge paths it returns.",
        ]
      : []),
    "",
    "## Rules",
    ...page.rules.map((rule) => `- ${rule}`),
    "",
    "## Widgets",
    ...page.parts.map((part) => `- ${part.slot}: \`${part.component}\``),
    ...(variants.length
      ? [
          "",
          "## Component variants",
          ...variants.map(
            (variant) =>
              `- \`component:${variant.component}\` = \`${variant.value}\``,
          ),
        ]
      : []),
    "",
    `Style: ${style.name}, ${style.font}`,
    "",
    "## Tokens",
    ...tokenKeys.map((key) => `- ${key}: ${tokenMap[key]}`),
  ].join("\n");

  function closeRules() {
    setRulesOpen(false);
    rulesButtonRef.current?.focus();
  }

  useEffect(() => {
    setRulesOpen(false);
    setCopied(false);
  }, [page.name]);

  useEffect(() => {
    setCopied(false);
  }, [activeLayout.id]);

  useEffect(() => {
    if (!rulesOpen) return;
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeRules();
    };
    const onPointer = (event: PointerEvent) => {
      const target = event.target;
      if (
        target instanceof Node &&
        !panelRef.current?.contains(target) &&
        !rulesButtonRef.current?.contains(target)
      ) {
        setRulesOpen(false);
      }
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [rulesOpen]);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2200);
    return () => clearTimeout(timer);
  }, [copied]);

  async function copyRecipe() {
    try {
      await navigator.clipboard.writeText(recipe);
      setCopied(true);
    } catch {
      window.prompt("Copy this recipe:", recipe);
    }
  }
  return (
    <div className="qp-studio" style={rootStyle}>
      <div className="qp-studio-bar">
        <nav className="qp-studio-nav" aria-label="Compositions">
          {pages.map((item) => {
            const Icon =
              pageIcons[item.name as keyof typeof pageIcons] ?? LayoutGrid;
            const current = item.name === page.name;
            return (
              <a
                key={item.name}
                href={"#compositions/" + item.name}
                aria-current={current ? "page" : undefined}
                className={
                  "qp-studio-link" + (current ? " qp-studio-link-active" : "")
                }
              >
                <Icon aria-hidden="true" size={15} strokeWidth={1.9} />
                <span>{item.title}</span>
              </a>
            );
          })}
        </nav>
        <div className="qp-studio-tools">
          <label className="qp-studio-layout">
            <span className="qp-studio-layout-label">Layout</span>
            <span className="qp-studio-select">
              <select
                aria-label="Page layout"
                value={activeLayout.id}
                onChange={(event) =>
                  setLayoutOverrides((previous) => ({
                    ...previous,
                    [page.name]: event.target.value,
                  }))
                }
              >
                {page.options.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.label}
                  </option>
                ))}
              </select>
              <ChevronDown aria-hidden="true" size={14} />
            </span>
          </label>
          <button
            ref={rulesButtonRef}
            type="button"
            className="qp-studio-rules"
            aria-expanded={rulesOpen}
            aria-controls={panelId}
            onClick={() => setRulesOpen((open) => !open)}
          >
            <ScrollText aria-hidden="true" size={15} strokeWidth={1.9} />
            <span>Design rules</span>
          </button>
        </div>
      </div>
      <div className="qp-studio-stage">
        <PageView
          key={page.name}
          page={page}
          style={style}
          layout={activeLayout.id}
          openPage={openPage}
        />
        {rulesOpen && (
          <section
            ref={panelRef}
            id={panelId}
            className="qp-studio-panel"
            aria-labelledby={panelTitleId}
          >
            <div className="qp-studio-panel-head">
              <div>
                <p className="qp-studio-eyebrow">Design rules</p>
                <h2 id={panelTitleId}>
                  {page.title}: {activeLayout.label}
                </h2>
              </div>
              <button
                ref={closeRef}
                type="button"
                className="qp-studio-close"
                aria-label="Close design rules"
                onClick={closeRules}
              >
                <X aria-hidden="true" size={16} />
              </button>
            </div>
            <div className="qp-studio-panel-body">
              <p className="qp-studio-summary">{page.summary}</p>
              <div className="qp-studio-layout-note">
                <p>
                  <strong>{activeLayout.label}</strong>:{" "}
                  {page.layoutNotes[activeIndex]}
                </p>
                <p className="qp-studio-other">
                  Other option: {otherLayout.label}:{" "}
                  {page.layoutNotes[otherIndex]}
                </p>
              </div>
              <div className="qp-studio-section">
                <h3>Rules</h3>
                <ul className="qp-studio-rules-list">
                  {page.rules.map((rule) => (
                    <li key={rule}>{rule}</li>
                  ))}
                </ul>
              </div>
              <div className="qp-studio-section">
                <h3>Building blocks</h3>
                <ul className="qp-studio-parts">
                  {page.parts.map((part) => (
                    <li key={part.slot}>
                      <span className="qp-studio-slot">{part.slot}</span>
                      <code>{part.component}</code>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="qp-studio-section">
                <h3>Style</h3>
                <dl className="qp-studio-decisions">
                  <div>
                    <dt>Profile</dt>
                    <dd>
                      {style.name}, {style.font}
                    </dd>
                  </div>
                  <div>
                    <dt>Layout</dt>
                    <dd>{activeLayout.label}</dd>
                  </div>
                  {variants.length > 0 && (
                    <div>
                      <dt>Variants</dt>
                      <dd>
                        {variants
                          .map(
                            (variant) =>
                              variant.component +
                              ": " +
                              variant.value.replace(/-/g, " "),
                          )
                          .join("; ")}
                      </dd>
                    </div>
                  )}
                </dl>
                <div className="qp-studio-swatches" aria-label="Key tokens">
                  {swatches.map((swatch) => (
                    <span key={swatch.key}>
                      <i style={{ background: tokenMap[swatch.key] }} />
                      {swatch.name}
                    </span>
                  ))}
                </div>
              </div>
            </div>
            <div className="qp-studio-panel-foot">
              <button
                type="button"
                className="qp-studio-copy"
                aria-label="Copy recipe"
                onClick={copyRecipe}
              >
                {copied ? (
                  <Check aria-hidden="true" size={15} strokeWidth={2} />
                ) : (
                  <Copy aria-hidden="true" size={15} strokeWidth={1.9} />
                )}
                <span>{copied ? "Copied" : "Copy recipe"}</span>
              </button>
              <span className="qp-studio-sr-only" aria-live="polite">
                {copied ? "Recipe copied" : ""}
              </span>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
