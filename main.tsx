import { useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowRight,
  Bookmark,
  Check,
  ChevronDown,
  Columns2,
  Download,
  Layers,
  LayoutDashboard,
  LayoutTemplate,
  Library as LibraryIcon,
  ListChecks,
  ScanEye,
  Undo2,
  Maximize,
  Minimize,
  Monitor,
  Moon,
  PanelLeft,
  RotateCcw,
  Smartphone,
  Square,
  Sun,
  Trash2,
} from "lucide-react";
import "@fontsource-variable/inter/wght.css";
import "@fontsource-variable/manrope/wght.css";
import "@fontsource-variable/space-grotesk/wght.css";
import "@fontsource-variable/nunito/wght.css";
import "@fontsource-variable/fraunces/wght.css";
import "@fontsource/ibm-plex-mono/latin-400.css";
import "@fontsource/lora/latin-400.css";
import "@fontsource/lora/latin-700.css";
import "./main.css";
import { colors, fonts, inMode, presets, tokens, type Style } from "./styles";
import { isDarkTopic } from "./catalog";
import Preview, { useDemo, type Scene } from "./Preview";
import Components, { initialGallery } from "./Components";
import StyleTest, { SampleView } from "./StyleTest";
import {
  allTopics,
  backToTest,
  canUndo,
  continueNew,
  migrateSession,
  remainingDark,
  remainingNew,
  results,
  sessionKey,
  start,
  undo,
  type Session,
} from "./trials";
import { isStudyId, studyGroups, studyId, type StudyId } from "./lab/studies";
import Library, { CopyButton, setup } from "./Library";
import { Drawer, Slider, theme } from "./ui";
import { pageByName, pages } from "./compositions/catalog";
import Studio from "./compositions/Studio";
const scenes = {
  Workspace: "workspace",
  Inbox: "inbox",
  Analytics: "insights",
  Flowchart: "flowchart",
  Article: "typography",
} as const;
type View = Scene | "Components" | keyof typeof scenes | StudyId;

function group<T extends string | number | boolean>(
  label: string,
  values: readonly T[],
  active: T,
  set: (v: T) => void,
  labels: React.ReactNode[],
) {
  return (
    <div className="segment" role="group" aria-label={label}>
      {values.map((v, i) => (
        <button
          key={String(v)}
          aria-pressed={active === v}
          onClick={() => set(v)}
        >
          {labels[i]}
        </button>
      ))}
    </div>
  );
}
const key = "quirk.playground.v1";
const appearanceKey = "quirk.playground.appearance";
function initial(): { pair: Style[]; saved: Style[] } {
  return (
    JSON.parse(localStorage.getItem(key) ?? "null") ?? {
      pair: presets.slice(0, 2),
      saved: [],
    }
  );
}
function savedSession(): Session | null {
  const raw = localStorage.getItem(sessionKey);
  if (!raw) return null;
  try {
    return migrateSession(JSON.parse(raw));
  } catch {
    return null;
  }
}
const { tokens: canonicalTokens, ...canonicalProfile } = theme;
const canonicalStyle = canonicalProfile as unknown as Style;

function savedStyle(): Style {
  const saved = savedSession();
  return saved ? results(saved).style : canonicalStyle;
}
function compositionNameFromHash(hash: string): string | null {
  const parts = hash.replace(/^#\/?/, "").split("/").filter(Boolean);
  if (parts[0] !== "compositions") return null;
  let name: string | undefined = parts[1];
  if (name) {
    try {
      name = decodeURIComponent(name);
    } catch {
      name = undefined;
    }
  }
  return name && pageByName.has(name) ? name : (pages[0]?.name ?? null);
}
function isLibraryHash(hash: string): boolean {
  return hash.replace(/^#\/?/, "").split("/")[0] === "library";
}
function App() {
  const [data, setData] = useState(initial);
  const { pair, saved } = data;
  useEffect(() => localStorage.setItem(key, JSON.stringify(data)), [data]);
  const [dark, setDark] = useState(
    () => localStorage.getItem(appearanceKey) === "dark",
  );
  function toggleAppearance() {
    const next = !dark;
    setDark(next);
    localStorage.setItem(appearanceKey, next ? "dark" : "light");
    setData((current) => ({
      ...current,
      pair: current.pair.map((s) => inMode(s, next)),
    }));
  }
  const [compare, setCompare] = useState(false);
  const [compositionName, setCompositionName] = useState(() =>
    compositionNameFromHash(location.hash),
  );
  const compositionRef = useRef(compositionName);
  const lastLibraryHash = useRef(
    isLibraryHash(location.hash) ? location.hash : "#library",
  );
  const [profileStyle, setProfileStyle] = useState(savedStyle);
  const [library, setLibrary] = useState(() => compositionName === null);
  const [test, setTest] = useState<Session | null>(null);
  useEffect(() => {
    if (test) localStorage.setItem(sessionKey, JSON.stringify(test));
  }, [test]);
  const [newWaiting, setNewWaiting] = useState<number | null>(null);
  useEffect(() => {
    if (!library) return;
    const saved = savedSession();
    setNewWaiting(saved ? remainingNew(saved).length : null);
  }, [library]);
  const [active, select] = useState(0);
  const [mobile, setMobile] = useState(false);
  const [open, setOpen] = useState(() => innerWidth > 800);
  const [narrow, setNarrow] = useState(
    () => matchMedia("(max-width: 800px)").matches,
  );
  const narrowRef = useRef(narrow);
  useEffect(() => {
    const query = matchMedia("(max-width: 800px)");
    const update = () => {
      narrowRef.current = query.matches;
      setNarrow(query.matches);
    };
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  useEffect(() => {
    const sync = () => {
      const name = compositionNameFromHash(location.hash);
      if (name) {
        if (compositionRef.current === null) {
          setLibrary(false);
          setTest(null);
          setCompare(false);
          setProfileStyle(savedStyle());
        }
        compositionRef.current = name;
        setCompositionName(name);
        return;
      }
      if (isLibraryHash(location.hash)) {
        lastLibraryHash.current = location.hash;
      }
      if (compositionRef.current !== null) {
        compositionRef.current = null;
        setCompositionName(null);
        setLibrary(true);
        setTest(null);
        setCompare(false);
      }
    };
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);
  const [scene, setScene] = useState<View>("Dashboard");
  const [gallery, setGallery] = useState(initialGallery);
  const demo = useDemo();
  const style = pair[active];
  const replace = (next: Style) =>
    setData({
      ...data,
      pair: pair.map((s, i) => (i === active ? next : s)),
    });
  const change = (patch: Partial<Style>) => replace({ ...style, ...patch });
  function openComposition(name?: string) {
    const target =
      name && pageByName.has(name)
        ? name
        : (compositionRef.current ?? pages[0]?.name);
    if (!target) return;
    if (isLibraryHash(location.hash)) lastLibraryHash.current = location.hash;
    if (compositionRef.current === null) {
      setProfileStyle(savedStyle());
    }
    compositionRef.current = target;
    setCompositionName(target);
    setLibrary(false);
    setTest(null);
    setCompare(false);
    const hash = "#compositions/" + target;
    if (location.hash !== hash) location.hash = hash;
  }
  function switchMode(
    mode: "library" | "compositions" | "single" | "compare" | "test",
  ) {
    if (mode === "compositions") {
      openComposition();
      return;
    }
    compositionRef.current = null;
    setCompositionName(null);
    setLibrary(mode === "library");
    if (mode === "library") setProfileStyle(savedStyle());
    if (mode === "test") {
      setCompare(false);
      setTest(savedSession() ?? start(style));
    } else {
      setTest(null);
      setCompare(mode === "compare");
    }
    if (compositionNameFromHash(location.hash)) {
      if (mode === "library") location.hash = lastLibraryHash.current;
      else history.replaceState(null, "", location.pathname + location.search);
    }
  }
  function continueNewOnly() {
    compositionRef.current = null;
    setCompositionName(null);
    setLibrary(false);
    setTest(continueNew(savedSession() ?? start(style)));
  }
  const index = saved.findIndex(
    (s) => JSON.stringify(s) === JSON.stringify(style),
  );
  const remove = (i: number) =>
    setData({ ...data, saved: saved.filter((_, n) => i !== n) });
  const currentProfile = inMode(profileStyle, dark);
  const darkPreferences = useMemo(() => {
    const entries = Object.entries(profileStyle.variants ?? {}).filter(([id]) =>
      isDarkTopic(id),
    );
    return entries.length ? Object.fromEntries(entries) : undefined;
  }, [profileStyle.variants]);
  function withDarkPreferences(s: Style): Style {
    return darkPreferences
      ? { ...s, variants: { ...darkPreferences, ...s.variants } }
      : s;
  }
  function download(style: Style, libraryExport = false) {
    const a = document.createElement("a");
    const profile = {
      ...style,
      tokens:
        libraryExport && !dark && profileStyle === canonicalStyle
          ? canonicalTokens
          : tokens(style),
    };
    a.href =
      "data:application/json;charset=utf-8," +
      encodeURIComponent(JSON.stringify(profile, null, 2));
    a.download = libraryExport
      ? "quirk-style.json"
      : `quirk-${style.name.toLowerCase()}.json`;
    a.click();
  }
  const choose = (i: number) => {
    select(i);
    if (!narrow) setOpen(true);
  };
  const controls = (
    <>
      {!narrow && (
        <div className="between">
          <h2>Style presets</h2>
          <button
            className="icon"
            aria-label="Hide controls"
            title="Hide controls"
            onClick={() => setOpen(false)}
          >
            <PanelLeft />
          </button>
        </div>
      )}
      {compare &&
        group("Edit style", [0, 1], active, choose, ["Edit A", "Edit B"])}
      <div className="presets">
        {presets.map((s) => (
          <button
            key={s.name}
            aria-pressed={style.name === s.name}
            onClick={() => replace(s)}
            style={{
              background: tokens(s)["--bg"],
              color: tokens(s)["--ink"],
            }}
          >
            <b style={{ fontFamily: fonts[s.font], color: s.accent }}>Aa</b>
            {s.name}
            {s.name === style.name && (
              <i>
                <Check />
              </i>
            )}
          </button>
        ))}
      </div>
      {!!saved.length && (
        <div className="saved">
          <h3>Saved styles</h3>
          {saved.map((s, i) => (
            <div key={i} className="between">
              <button onClick={() => replace(s)}>
                <i style={{ background: s.accent }} />
                {s.name} · {s.radius}px · {s.font}
              </button>
              <button
                className="icon"
                aria-label={`Remove saved ${s.name}`}
                onClick={() => remove(i)}
              >
                <Trash2 />
              </button>
            </div>
          ))}
        </div>
      )}
      <div className="between divider">
        <h2>Customize</h2>
        <button
          className="reset"
          onClick={() => replace(presets.find((p) => p.name === style.name)!)}
        >
          <RotateCcw />
          Reset
        </button>
      </div>
      <div>
        <h3>Appearance</h3>
        {group(
          "Appearance",
          [false, true],
          style.dark,
          (dark) => change({ dark }),
          [
            <>
              <Sun />
              Light
            </>,
            <>
              <Moon />
              Dark
            </>,
          ],
        )}
      </div>
      <div>
        <h3>Accent color</h3>
        <div className="between swatches">
          {colors.map((accent, i) => (
            <button
              key={accent}
              aria-label={
                [
                  "Charcoal",
                  "Indigo",
                  "Blue",
                  "Green",
                  "Orange",
                  "Pink",
                  "Violet",
                  "Teal",
                  "Red",
                  "Ochre",
                  "Olive",
                  "Brown",
                  "Coral",
                ][i]
              }
              style={{ background: accent }}
              aria-pressed={style.accent === accent}
              onClick={() => change({ accent })}
            >
              {style.accent === accent && <Check />}
            </button>
          ))}
          <label
            style={{
              background: colors.includes(style.accent)
                ? undefined
                : style.accent,
            }}
          >
            <input
              aria-label="Custom accent color"
              type="color"
              value={style.accent}
              onChange={(e) => change({ accent: e.target.value })}
            />
          </label>
        </div>
      </div>
      <label>
        <h3>Typeface</h3>
        <div className="dropdown" style={{ fontFamily: fonts[style.font] }}>
          <select
            value={style.font}
            onChange={(e) => change({ font: e.target.value as Style["font"] })}
          >
            {Object.keys(fonts).map((f) => (
              <option key={f}>{f}</option>
            ))}
          </select>
          <ChevronDown />
        </div>
      </label>
      <Slider
        label="Corner radius"
        thumbLabels="Corner radius"
        name="radius"
        min={0}
        max={24}
        step={1}
        value={style.radius}
        valueSuffix="px"
        onValueChange={(radius) => change({ radius })}
      />
      <div>
        <h3 className="between">
          Button radius
          {style.buttonRadius !== undefined && (
            <button
              className="reset"
              onClick={() => change({ buttonRadius: undefined })}
            >
              Link to corners
            </button>
          )}
          <output>
            {style.buttonRadius === undefined
              ? "Auto"
              : `${style.buttonRadius}px`}
          </output>
        </h3>
        <Slider
          thumbLabels="Button radius"
          name="buttonRadius"
          min={0}
          max={20}
          step={1}
          showValue={false}
          valueSuffix="px"
          value={style.buttonRadius ?? Math.round(style.radius * 0.72)}
          onValueChange={(buttonRadius) => change({ buttonRadius })}
        />
      </div>
      <div>
        <h3>Density</h3>
        {group(
          "Density",
          [0, 1, 2],
          style.density,
          (density) => change({ density }),
          ["Compact", "Default", "Roomy"],
        )}
      </div>
      <div>
        <h3>Elevation</h3>
        {group(
          "Elevation",
          [0, 1, 2],
          style.depth,
          (depth) => change({ depth }),
          ["Flat", "Subtle", "Offset"],
        )}
      </div>
    </>
  );
  const newTotal = studyGroups.reduce((n, g) => n + g.studies.length, 0);
  const newLeft = newWaiting ?? newTotal;
  // Caught-up review mirrors StyleTest: no way back into a finished
  // test, while All topics above still opens the full list to browse.
  let hasUnfinishedWork = false;
  if (test?.review) {
    hasUnfinishedWork = test.newOnly?.dark
      ? remainingDark(test).length > 0
      : test.newOnly?.topics.length
        ? remainingNew(test).length > 0
        : [...results(test).tracks.values()].some((t) => t.pair);
  }
  return (
    <div className="app" data-theme={dark ? "dark" : "light"}>
      <header>
        <div className="wordmark">
          <svg width="30" height="30" viewBox="0 0 32 32" aria-hidden="true">
            {Array.from({ length: 8 }, (_, i) => (
              <rect
                key={i}
                x="13"
                y="1"
                width="6"
                height="17"
                rx="3"
                transform={`rotate(${45 * i} 16 16)`}
                fill="#5751ed"
              />
            ))}
            <circle cx="16" cy="16" r="4" fill="white" />
          </svg>
          Quirk UI <span>Playground</span>
          <button
            className="icon appearance-toggle"
            aria-label="Dark mode"
            aria-pressed={dark}
            title="Dark mode"
            onClick={toggleAppearance}
          >
            {dark ? <Sun /> : <Moon />}
          </button>
        </div>
        {group(
          "View",
          ["library", "compositions", "single", "compare", "test"] as const,
          compositionName
            ? "compositions"
            : library
              ? "library"
              : test
                ? "test"
                : compare
                  ? "compare"
                  : "single",
          switchMode,
          [
            <>
              <LibraryIcon />
              Library
            </>,
            <>
              <LayoutTemplate />
              Compositions
            </>,
            <>
              <Square />
              Single
            </>,
            <>
              <Columns2 />
              Compare
            </>,
            <>
              <ScanEye />
              Style test
            </>,
          ],
        )}
        {compositionName ? (
          <div className="actions" />
        ) : library ? (
          <div className="actions">
            {newWaiting === 0 ? (
              <span className="btn continue-new caught-up" role="status">
                <Check />
                <span className="continue-label-full">
                  Caught up with new topics
                </span>
                <span className="continue-label-short">Caught up</span>
              </span>
            ) : (
              <button
                className="btn continue-new"
                aria-label="Continue new only"
                title={
                  newWaiting === null
                    ? "Answer just the new questions"
                    : newWaiting > 0
                      ? newWaiting +
                        (newWaiting === 1
                          ? " new question waiting"
                          : " new questions waiting")
                      : "The new questions are answered"
                }
                onClick={continueNewOnly}
              >
                <ArrowRight />
                <span className="continue-label-full">
                  Continue new only{newLeft > 0 ? ` · ${newLeft} left` : ""}
                </span>
                <span className="continue-label-short">
                  New only{newLeft > 0 ? ` · ${newLeft}` : ""}
                </span>
              </button>
            )}
            <CopyButton
              label="Copy setup"
              text={
                dark
                  ? setup.replace(
                      "<QuirkProvider>",
                      '<QuirkProvider theme="dark">',
                    )
                  : setup
              }
            />
            <button
              className="btn black"
              aria-label="Export theme"
              onClick={() => download(currentProfile, true)}
            >
              <Download />
              <span>Export theme</span>
            </button>
          </div>
        ) : test ? (
          <div className="actions">
            {!!test.newOnly && (
              <button
                className="btn"
                aria-label="All topics"
                onClick={() => setTest(allTopics(test))}
              >
                <Layers />
                <span>All topics</span>
              </button>
            )}
            <button
              className="btn"
              disabled={!canUndo(test)}
              onClick={() => setTest(undo(test))}
              aria-label="Undo choice"
              title="Undo choice (Backspace)"
            >
              <Undo2 />
              <span>Undo</span>
            </button>
            {/* Caught-up review: no return into a finished test (StyleTest
                hides its own Back to test too); All topics still browses. */}
            {(!test.review || hasUnfinishedWork) && (
              <button
                className="btn black"
                aria-label={test.review ? "Return to test" : "View results"}
                onClick={() =>
                  setTest(
                    test.review ? backToTest(test) : { ...test, review: true },
                  )
                }
              >
                {test.review ? (
                  <>
                    <ScanEye />
                    <span>Back to test</span>
                  </>
                ) : (
                  <>
                    <ListChecks />
                    <span>Results</span>
                  </>
                )}
              </button>
            )}
          </div>
        ) : (
          <div className="actions">
            <button
              className="btn"
              aria-label={index < 0 ? "Save style" : "Unsave style"}
              aria-pressed={index >= 0}
              onClick={() =>
                index < 0
                  ? setData({ ...data, saved: [...saved, style] })
                  : remove(index)
              }
            >
              <Bookmark fill={index < 0 ? "none" : "currentColor"} />
              <span>{index < 0 ? "Save style" : "Saved"}</span>
            </button>
            <button
              className="btn black"
              onClick={() => download(withDarkPreferences(style))}
              aria-label="Export style"
            >
              <Download />
              <span>Export</span>
            </button>
          </div>
        )}
      </header>
      {compositionName ? (
        <div className="compositions-shell">
          <Studio
            page={pageByName.get(compositionName) ?? pages[0]}
            style={currentProfile}
            openPage={openComposition}
          />
        </div>
      ) : library ? (
        <Library style={currentProfile} />
      ) : test ? (
        <StyleTest
          session={test}
          dark={dark}
          update={setTest}
          base={style}
          download={download}
          apply={(result) => {
            setProfileStyle(result);
            replace(result);
            switchMode("single");
          }}
        />
      ) : (
        <main>
          {open && !narrow && <aside>{controls}</aside>}
          <div className="workspace">
            <div className="toolbar">
              {narrow ? (
                <Drawer.Root
                  open={open}
                  onOpenChange={(next) => {
                    // A close fired while the Drawer unmounts on resize
                    // to desktop must not clear the shared open state,
                    // or returning to mobile would not restore it.
                    if (next || narrowRef.current) setOpen(next);
                  }}
                  edge="start"
                >
                  <Drawer.Trigger>
                    <PanelLeft />
                    <span className="sr-only">Open controls</span>
                  </Drawer.Trigger>
                  <Drawer.Backdrop className="playground-backdrop" />
                  <Drawer.Positioner>
                    <Drawer.Content
                      className="q-ui playground-drawer"
                      data-theme={dark ? "dark" : "light"}
                    >
                      <Drawer.Header>
                        <Drawer.Title>Style presets</Drawer.Title>
                        <Drawer.Close />
                      </Drawer.Header>
                      <Drawer.Body>
                        <div className="controls">{controls}</div>
                      </Drawer.Body>
                    </Drawer.Content>
                  </Drawer.Positioner>
                </Drawer.Root>
              ) : (
                !open && (
                  <button
                    className="icon"
                    aria-label="Open controls"
                    onClick={() => setOpen(true)}
                  >
                    <PanelLeft />
                  </button>
                )
              )}
              <div className="dropdown">
                <LayoutDashboard />
                <select
                  aria-label="Preview scene"
                  value={scene}
                  onChange={(e) => setScene(e.target.value as View)}
                >
                  <option>Dashboard</option>
                  <option>Components</option>
                  {Object.keys(scenes).map((scene) => (
                    <option key={scene}>{scene}</option>
                  ))}
                  {studyGroups.map((studyGroup) => (
                    <optgroup key={studyGroup.name} label={studyGroup.name}>
                      {studyGroup.studies.map((study) => (
                        <option key={studyId(study)} value={studyId(study)}>
                          {study.title}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                  <option>Transactions</option>
                  <option>Settings</option>
                </select>
                <ChevronDown />
              </div>
              <div className="devices">
                <button
                  className="icon"
                  aria-label="Desktop"
                  aria-pressed={!mobile}
                  onClick={() => setMobile(false)}
                >
                  <Monitor />
                </button>
                <button
                  className="icon"
                  aria-label="Mobile"
                  aria-pressed={mobile}
                  onClick={() => setMobile(true)}
                >
                  <Smartphone />
                </button>
              </div>
              <button
                className="icon"
                aria-label={open ? "Expand preview" : "Restore controls"}
                onClick={() => setOpen(!open)}
              >
                {open ? <Maximize /> : <Minimize />}
              </button>
            </div>
            <div className={"canvas" + (compare ? " compare" : "")}>
              {pair.map((entry, i) => {
                if (!compare && i !== active) return null;
                const s = withDarkPreferences(entry);
                return (
                  <article key={i} className={mobile ? "mobile" : ""}>
                    {compare && (
                      <button
                        className="pick"
                        aria-pressed={i === active}
                        onClick={() => choose(i)}
                      >
                        {i ? "B" : "A"} · {s.name}
                        {i === active && <Check />}
                      </button>
                    )}
                    <div className="frame">
                      {scene === "Components" ? (
                        <Components
                          style={s}
                          state={gallery}
                          update={setGallery}
                        />
                      ) : isStudyId(scene) ? (
                        <SampleView sample={scene} style={s} target="react" />
                      ) : scene === "Dashboard" ||
                        scene === "Settings" ||
                        scene === "Transactions" ? (
                        <Preview style={s} scene={scene} d={demo} />
                      ) : (
                        <SampleView sample={scenes[scene]} style={s} />
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </main>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
