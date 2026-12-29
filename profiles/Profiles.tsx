import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import {
  ArrowDownToLine,
  GitBranch,
  History,
  Plus,
  ShieldCheck,
  SlidersHorizontal,
} from "lucide-react";
import CreateProfile from "./CreateProfile";
import Evolution from "./Evolution";
import Permissions from "./Permissions";
import Refine from "./Refine";
import { downloadBundle, makeBundle } from "./bundle";
import { captureReference } from "./capture";
import { activeProfile } from "./model";
import type { Kind, ProfileProps, Space } from "./types";
import "./profiles.css";

const kindLabel: Record<Kind, string> = {
  personal: "Personal profile",
  app: "App profile",
  user: "User profile",
};

const views = [
  { name: "Refine", icon: SlidersHorizontal, Content: Refine },
  { name: "History", icon: History, Content: Evolution },
  { name: "Permissions", icon: ShieldCheck, Content: Permissions },
] as const;

type ExportStatus = { state: "working" | "done" | "error"; message: string };

function detail(error: unknown) {
  return error instanceof Error && error.message ? ` ${error.message}` : "";
}

export default function Profiles({ space, update, dark }: ProfileProps) {
  const id = useId();
  const [tab, setTab] = useState(0);
  const [creating, setCreating] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [exportStatus, setExportStatus] = useState<ExportStatus>();
  const picker = useRef<HTMLSelectElement>(null);
  const newButton = useRef<HTMLButtonElement>(null);
  const creationPanel = useRef<HTMLDivElement>(null);
  const profile = activeProfile(space);
  const parent = space.profiles.find((item) => item.id === profile.parentId);
  const isBaseline = profile.id === "personal";
  const { Content } = views[tab];

  useEffect(() => {
    picker.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    if (creating) creationPanel.current?.focus();
  }, [creating]);

  function apply(next: Space) {
    try {
      update(next);
      setSaveError("");
      return true;
    } catch (error) {
      setSaveError(`Couldn't save your profile changes.${detail(error)}`);
      return false;
    }
  }

  function finishCreation() {
    setCreating(false);
    newButton.current?.focus();
  }

  function moveTab(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let next: number;
    switch (event.key) {
      case "ArrowLeft":
        next = (index + views.length - 1) % views.length;
        break;
      case "ArrowRight":
        next = (index + 1) % views.length;
        break;
      case "Home":
        next = 0;
        break;
      case "End":
        next = views.length - 1;
        break;
      default:
        return;
    }
    event.preventDefault();
    setTab(next);
    event.currentTarget.parentElement
      ?.querySelectorAll<HTMLButtonElement>("[role='tab']")
      [next]?.focus();
  }

  async function exportProfile() {
    setExportStatus({
      state: "working",
      message: `Preparing the package for ${profile.name}…`,
    });
    try {
      const bundle = makeBundle(space);
      const packageWithReference = bundle.screens.length
        ? bundle
        : { ...bundle, screens: [await captureReference(bundle.style)] };
      await downloadBundle(packageWithReference);
      setExportStatus({
        state: "done",
        message: "Download started.",
      });
    } catch (error) {
      setExportStatus({
        state: "error",
        message: `Couldn't export the package for ${profile.name}.${detail(error)}`,
      });
    }
  }

  return (
    <section
      className="pf-workbench"
      data-theme={dark ? "dark" : "light"}
      aria-label="Profiles"
    >
      <div className="pf-workbench-inner">
        <div className="pf-overview">
          <div className="pf-overview-meta">
            <h2>{profile.name}</h2>
            <div className="pf-inheritance">
              <GitBranch aria-hidden="true" />
              <span>
                {parent ? (
                  <>
                    From <strong>{parent.name}</strong>
                  </>
                ) : isBaseline ? (
                  "Saved Style test choices"
                ) : (
                  "Quirk defaults"
                )}
              </span>
            </div>
          </div>
          <div className="pf-overview-actions">
            <div className="pf-field">
              <select
                ref={picker}
                aria-label="Design profile"
                value={space.activeId}
                onChange={(event) => {
                  if (apply({ ...space, activeId: event.target.value })) {
                    setCreating(false);
                    setTab(0);
                  }
                }}
              >
                {space.profiles.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name} ({kindLabel[item.kind]})
                  </option>
                ))}
              </select>
            </div>
            <button
              ref={newButton}
              type="button"
              className="pf-btn pf-primary"
              aria-expanded={creating}
              aria-controls={`${id}-create`}
              onClick={() => {
                if (creating) finishCreation();
                else {
                  setCreating(true);
                  setSaveError("");
                }
              }}
            >
              <Plus aria-hidden="true" /> New profile
            </button>
            <button
              className="pf-btn"
              type="button"
              disabled={exportStatus?.state === "working"}
              aria-busy={exportStatus?.state === "working"}
              onClick={() => void exportProfile()}
            >
              <ArrowDownToLine aria-hidden="true" /> Export package
            </button>
          </div>
        </div>

        {saveError && (
          <p className="pf-feedback" role="alert">
            {saveError}
          </p>
        )}
        {exportStatus?.state === "error" && (
          <p className="pf-feedback" role="alert">
            {exportStatus.message}
          </p>
        )}
        <div className="pf-export-status" role="status">
          {exportStatus?.state !== "error" && exportStatus?.message}
          {exportStatus?.state === "done" && (
            <>
              {" "}
              Save it as <code>.quirk/profile.json</code> in your repo, then run{" "}
              <code>pnpm run profile</code>.
            </>
          )}
        </div>

        <div
          id={`${id}-create`}
          ref={creationPanel}
          className="pf-creation"
          role="region"
          aria-label="New profile"
          tabIndex={-1}
          hidden={!creating}
        >
          {creating && (
            <CreateProfile
              space={space}
              dark={dark}
              cancel={finishCreation}
              update={(next) => {
                if (apply(next)) {
                  setTab(0);
                  finishCreation();
                }
              }}
            />
          )}
        </div>
        {!creating && (
          <>
            <div
              className="pf-tabs"
              role="tablist"
              aria-label="Profile workspace"
            >
              {views.map(({ name, icon: Icon }, index) => (
                <button
                  type="button"
                  key={name}
                  id={`${id}-tab-${index}`}
                  role="tab"
                  aria-selected={tab === index}
                  tabIndex={tab === index ? 0 : -1}
                  aria-controls={`${id}-panel-${index}`}
                  onKeyDown={(event) => moveTab(event, index)}
                  onClick={() => setTab(index)}
                >
                  <Icon aria-hidden="true" /> {name}
                </button>
              ))}
            </div>
            {views.map(({ name }, index) => (
              <div
                className="pf-view"
                key={name}
                id={`${id}-panel-${index}`}
                role="tabpanel"
                tabIndex={0}
                aria-labelledby={`${id}-tab-${index}`}
                hidden={tab !== index}
              >
                {tab === index && (
                  <Content
                    key={profile.id}
                    space={space}
                    dark={dark}
                    update={apply}
                  />
                )}
              </div>
            ))}
          </>
        )}
      </div>
    </section>
  );
}
