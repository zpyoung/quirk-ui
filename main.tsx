import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Bookmark,
  Check,
  ChevronDown,
  Columns2,
  Download,
  LayoutDashboard,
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
  X,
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
import { colors, fonts, presets, tokens, type Style } from "./styles";
import Preview, { useDemo, type Scene } from "./Preview";
import Components, { initialGallery } from "./Components";
import StyleTest, { SampleView } from "./StyleTest";
import { sessionKey, start, undo, type Session } from "./trials";
import Library, { CopyButton, setup } from "./Library";
import { theme } from "./ui";
const scenes = {
  Workspace: "workspace",
  Inbox: "inbox",
  Analytics: "insights",
  Flowchart: "flowchart",
  Article: "typography",
} as const;
type View = Scene | "Components" | keyof typeof scenes;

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
function initial(): { pair: Style[]; saved: Style[] } {
  return (
    JSON.parse(localStorage.getItem(key) ?? "null") ?? {
      pair: presets.slice(0, 2),
      saved: [],
    }
  );
}
function App() {
  const [data, setData] = useState(initial);
  const { pair, saved } = data;
  useEffect(() => localStorage.setItem(key, JSON.stringify(data)), [data]);
  const [compare, setCompare] = useState(false);
  const [library, setLibrary] = useState(true);
  const [test, setTest] = useState<Session | null>(null);
  useEffect(() => {
    if (test) localStorage.setItem(sessionKey, JSON.stringify(test));
  }, [test]);
  const [active, select] = useState(0);
  const [mobile, setMobile] = useState(false);
  const [open, setOpen] = useState(() => innerWidth > 800);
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
  function switchMode(mode: "library" | "single" | "compare" | "test") {
    setLibrary(mode === "library");
    if (mode === "test") {
      const savedTest = localStorage.getItem(sessionKey);
      setTest(savedTest ? JSON.parse(savedTest) : start(style));
    } else {
      setTest(null);
      setCompare(mode === "compare");
    }
  }
  const index = saved.findIndex(
    (s) => JSON.stringify(s) === JSON.stringify(style),
  );
  const remove = (i: number) =>
    setData({ ...data, saved: saved.filter((_, n) => i !== n) });
  function download(style: Style | typeof theme) {
    const a = document.createElement("a");
    const profile =
      "tokens" in style ? style : { ...style, tokens: tokens(style) };
    a.href =
      "data:application/json;charset=utf-8," +
      encodeURIComponent(JSON.stringify(profile, null, 2));
    a.download =
      style === theme
        ? "quirk-style.json"
        : `quirk-${style.name.toLowerCase()}.json`;
    a.click();
  }
  const choose = (i: number) => {
    select(i);
    if (innerWidth > 800) setOpen(true);
  };
  return (
    <div className="app">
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
        </div>
        {group(
          "View",
          ["library", "single", "compare", "test"] as const,
          library ? "library" : test ? "test" : compare ? "compare" : "single",
          switchMode,
          [
            <>
              <LibraryIcon />
              Library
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
        {library ? (
          <div className="actions">
            <CopyButton label="Copy setup" text={setup} />
            <button
              className="btn black"
              aria-label="Export theme"
              onClick={() => download(theme)}
            >
              <Download />
              <span>Export theme</span>
            </button>
          </div>
        ) : test ? (
          <div className="actions">
            <button
              className="btn"
              disabled={!test.votes.length}
              onClick={() => setTest(undo(test))}
              aria-label="Undo choice"
              title="Undo choice (Backspace)"
            >
              <Undo2 />
              <span>Undo</span>
            </button>
            <button
              className="btn black"
              aria-label={test.review ? "Return to test" : "View results"}
              onClick={() => setTest({ ...test, review: !test.review })}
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
              onClick={() => download(style)}
              aria-label="Export style"
            >
              <Download />
              <span>Export</span>
            </button>
          </div>
        )}
      </header>
      {library ? (
        <Library />
      ) : test ? (
        <StyleTest
          session={test}
          update={setTest}
          base={style}
          download={download}
          apply={(result) => {
            replace(result);
            switchMode("single");
          }}
        />
      ) : (
        <main>
          {open && (
            <>
              <button
                className="scrim"
                aria-label="Close controls"
                onClick={() => setOpen(false)}
              />
              <aside>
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
                {compare &&
                  group("Edit style", [0, 1], active, choose, [
                    "Edit A",
                    "Edit B",
                  ])}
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
                      <b style={{ fontFamily: fonts[s.font], color: s.accent }}>
                        Aa
                      </b>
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
                    onClick={() =>
                      replace(presets.find((p) => p.name === style.name)!)
                    }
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
                  <div
                    className="dropdown"
                    style={{ fontFamily: fonts[style.font] }}
                  >
                    <select
                      value={style.font}
                      onChange={(e) =>
                        change({ font: e.target.value as Style["font"] })
                      }
                    >
                      {Object.keys(fonts).map((f) => (
                        <option key={f}>{f}</option>
                      ))}
                    </select>
                    <ChevronDown />
                  </div>
                </label>
                <label>
                  <h3 className="between">
                    Corner radius <output>{style.radius}px</output>
                  </h3>
                  <input
                    type="range"
                    min="0"
                    max="24"
                    value={style.radius}
                    onChange={(e) => change({ radius: +e.target.value })}
                  />
                </label>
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
                  <input
                    type="range"
                    min="0"
                    max="20"
                    aria-label="Button radius"
                    value={
                      style.buttonRadius ?? Math.round(style.radius * 0.72)
                    }
                    onChange={(e) => change({ buttonRadius: +e.target.value })}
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
                <button className="btn close" onClick={() => setOpen(false)}>
                  <X />
                  Close controls
                </button>
              </aside>
            </>
          )}
          <div className="workspace">
            <div className="toolbar">
              {!open && (
                <button
                  className="icon"
                  aria-label="Open controls"
                  onClick={() => setOpen(true)}
                >
                  <PanelLeft />
                </button>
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
              {pair.map((s, i) =>
                compare || i === active ? (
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
                      ) : scene === "Dashboard" ||
                        scene === "Settings" ||
                        scene === "Transactions" ? (
                        <Preview style={s} scene={scene} d={demo} />
                      ) : (
                        <SampleView sample={scenes[scene]} style={s} />
                      )}
                    </div>
                  </article>
                ) : null,
              )}
            </div>
          </div>
        </main>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
