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
export type ControlSampleSection =
  "Form fields" | "Selection controls" | "Badges" | "Alerts";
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

function controlData(s: Style) {
  return {
    "data-field": s.field ?? "outline",
    "data-label-position": s.labelPosition ?? "above",
    "data-badge": s.badge ?? "tint",
    "data-tabs": s.tabs ?? "segment",
    "data-alert": s.alert ?? "tint",
    "data-switch": s.switchShape ?? "round",
  };
}

function GallerySample({
  section,
  state,
  change,
}: {
  section: Section;
  state: Gallery;
  change?: (patch: Partial<Gallery>) => void;
}) {
  const {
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
  if (section === "Buttons") {
    return (
      <div className="sample-row">
        <button
          className="primary"
          onClick={change ? () => change({ count: count + 1 }) : undefined}
        >
          <Plus />
          Add{count ? ` (${count})` : ""}
        </button>
        <button
          className="outline"
          aria-pressed={saved}
          onClick={change ? () => change({ saved: !saved }) : undefined}
        >
          {saved ? <Check /> : <Bookmark />}
          {saved ? "Saved" : "Save"}
        </button>
        <button
          onClick={
            change ? () => change({ count: 0, saved: false }) : undefined
          }
        >
          Reset
        </button>
        <button className="primary" disabled>
          Disabled
        </button>
      </div>
    );
  }
  if (section === "Form fields") {
    return (
      <div className="sample-fields settings">
        <label className="field">
          <span className="field-label">Workspace name</span>
          <input
            value={change ? name : undefined}
            defaultValue={change ? undefined : name}
            required
            aria-invalid={!name.trim()}
            onChange={
              change ? (e) => change({ name: e.target.value }) : undefined
            }
          />
          {!name.trim() && <small role="alert">Enter a name.</small>}
        </label>
        <label className="field">
          <span className="field-label">Access level</span>
          <select
            value={change ? role : undefined}
            defaultValue={change ? undefined : role}
            onChange={
              change ? (e) => change({ role: e.target.value }) : undefined
            }
          >
            <option>Editor</option>
            <option>Viewer</option>
            <option>Admin</option>
          </select>
        </label>
      </div>
    );
  }
  if (section === "Selection controls") {
    return (
      <div className="sample-row">
        <label>
          <input
            type="checkbox"
            checked={change ? checked : undefined}
            defaultChecked={change ? undefined : checked}
            onChange={change ? () => change({ checked: !checked }) : undefined}
          />
          Remember me
        </label>
        <button
          className="switch"
          role="switch"
          aria-checked={enabled}
          onClick={change ? () => change({ enabled: !enabled }) : undefined}
        >
          <span />
          Alerts
        </button>
        <div className="period" role="group" aria-label="Plan">
          {["Personal", "Team"].map((p) => (
            <button
              key={p}
              aria-pressed={plan === p}
              onClick={change ? () => change({ plan: p }) : undefined}
            >
              {p}
            </button>
          ))}
        </div>
      </div>
    );
  }
  if (section === "Badges") {
    return (
      <div className="sample-row">
        {["Active", "Pending", "Overdue", "Draft"].map((text) => (
          <span className="badge" key={text}>
            {text}
          </span>
        ))}
      </div>
    );
  }
  if (section === "Alerts") {
    return (
      <div className="notices">
        {dismissed ? (
          <button
            onClick={change ? () => change({ dismissed: false }) : undefined}
          >
            Restore alert
          </button>
        ) : (
          <>
            <div className="notice">
              <Info />
              <span>Your trial ends in 7 days.</span>
              <button
                aria-label="Dismiss alert"
                onClick={change ? () => change({ dismissed: true }) : undefined}
              >
                <X />
              </button>
            </div>
            <div className="notice success">
              <CircleCheck />
              <span>Changes saved.</span>
            </div>
          </>
        )}
      </div>
    );
  }
  return (
    <div className="row">
      <div>
        <h2>Design team</h2>
        <p>8 members · 3 projects</p>
        {expanded && <p>Projects: Website, Mobile app, Brand kit</p>}
      </div>
      <button
        className="outline"
        aria-expanded={expanded}
        onClick={change ? () => change({ expanded: !expanded }) : undefined}
      >
        {expanded ? "Hide projects" : "View projects"}
      </button>
    </div>
  );
}

export function ControlSample({
  style,
  section,
}: {
  style: Style;
  section: ControlSampleSection;
}) {
  return (
    <section className="gallery control-sample" {...controlData(style)}>
      <div className="panel">
        <h2>{section}</h2>
        <div inert>
          <GallerySample section={section} state={initialGallery} />
        </div>
      </div>
    </section>
  );
}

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
  const { section } = state;
  return (
    <section
      className="preview gallery"
      style={
        {
          ...tokens(style),
          colorScheme: style.dark ? "dark" : "light",
        } as CSSProperties
      }
      {...controlData(style)}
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
              <GallerySample section={s} state={state} change={change} />
            </section>
          ) : null,
        )}
      </div>
    </section>
  );
}
