import { Bookmark, Check, CircleCheck, Info, Plus, X } from "lucide-react";
import type { CSSProperties } from "react";
import { tokens, type Style } from "./styles";
import "./components.css";

const sections = [
  "Buttons",
  "Form fields",
  "Selection controls",
  "Badges",
  "Alerts",
  "Cards",
] as const;
type Section = (typeof sections)[number];
export const initialGallery = {
  section: "All components" as Section | "All components",
  saved: false,
  count: 0,
  name: "Studio",
  role: "Editor",
  enabled: true,
  checked: false,
  plan: "Team",
  dismissed: false,
  expanded: false,
};
type Gallery = typeof initialGallery;

export default function Components({
  style,
  state,
  update,
}: {
  style: Style;
  state: Gallery;
  update: (next: Gallery) => void;
}) {
  function change(patch: Partial<Gallery>) {
    update({ ...state, ...patch });
  }
  const {
    section,
    saved,
    count,
    name,
    role,
    enabled,
    checked,
    plan,
    dismissed,
    expanded,
  } = state;
  const samples: Record<Section, React.ReactNode> = {
    Buttons: (
      <div className="sample-row">
        <button
          className="primary"
          onClick={() => change({ count: count + 1 })}
        >
          <Plus />
          Add{count ? ` (${count})` : ""}
        </button>
        <button
          className="outline"
          aria-pressed={saved}
          onClick={() => change({ saved: !saved })}
        >
          {saved ? <Check /> : <Bookmark />}
          {saved ? "Saved" : "Save"}
        </button>
        <button onClick={() => change({ count: 0, saved: false })}>
          Reset
        </button>
        <button className="primary" disabled>
          Disabled
        </button>
      </div>
    ),
    "Form fields": (
      <div className="sample-fields settings">
        <label>
          Workspace name
          <input
            value={name}
            required
            aria-invalid={!name.trim()}
            onChange={(e) => change({ name: e.target.value })}
          />
          {!name.trim() && <small role="alert">Enter a name.</small>}
        </label>
        <label>
          Access level
          <select
            value={role}
            onChange={(e) => change({ role: e.target.value })}
          >
            <option>Editor</option>
            <option>Viewer</option>
            <option>Admin</option>
          </select>
        </label>
      </div>
    ),
    "Selection controls": (
      <div className="sample-row">
        <label>
          <input
            type="checkbox"
            checked={checked}
            onChange={() => change({ checked: !checked })}
          />
          Remember me
        </label>
        <button
          className="switch"
          role="switch"
          aria-checked={enabled}
          onClick={() => change({ enabled: !enabled })}
        >
          <span />
          Alerts
        </button>
        <div className="period" role="group" aria-label="Plan">
          {["Personal", "Team"].map((p) => (
            <button
              key={p}
              aria-pressed={plan === p}
              onClick={() => change({ plan: p })}
            >
              {p}
            </button>
          ))}
        </div>
      </div>
    ),
    Badges: (
      <div className="sample-row">
        {["Active", "Pending", "Overdue", "Draft"].map((text) => (
          <span className="badge" key={text}>
            {text}
          </span>
        ))}
      </div>
    ),
    Alerts: (
      <div className="notices">
        {dismissed ? (
          <button onClick={() => change({ dismissed: false })}>
            Restore alert
          </button>
        ) : (
          <div className="notice">
            <Info />
            Your trial ends in 7 days.
            <button
              aria-label="Dismiss alert"
              onClick={() => change({ dismissed: true })}
            >
              <X />
            </button>
          </div>
        )}
        <div className="notice success">
          <CircleCheck />
          Changes saved.
        </div>
      </div>
    ),
    Cards: (
      <div className="row">
        <div>
          <h2>Design team</h2>
          <p>8 members · 3 projects</p>
          {expanded && <p>Projects: Website, Mobile app, Brand kit</p>}
        </div>
        <button
          className="outline"
          aria-expanded={expanded}
          onClick={() => change({ expanded: !expanded })}
        >
          {expanded ? "Hide projects" : "View projects"}
        </button>
      </div>
    ),
  };
  return (
    <section
      className="preview gallery"
      style={
        {
          ...tokens(style),
          colorScheme: style.dark ? "dark" : "light",
        } as CSSProperties
      }
    >
      <div className="sheet">
        <div className="row settings-header">
          <h1>Components</h1>
          <select
            aria-label="Component type"
            value={section}
            onChange={(e) =>
              change({ section: e.target.value as Gallery["section"] })
            }
          >
            <option>All components</option>
            {sections.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </div>
        {sections.map((s) =>
          section === "All components" || section === s ? (
            <section className="panel" key={s}>
              <h2>{s}</h2>
              {samples[s]}
            </section>
          ) : null,
        )}
      </div>
    </section>
  );
}
