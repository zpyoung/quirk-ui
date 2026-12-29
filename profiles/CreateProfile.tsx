import { useId, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import { inMode, presets } from "../styles";
import { extractDesign } from "./importer";
import { createProfile } from "./model";
import { questions, withChoice } from "./rounds";
import ScreenView from "./ScreenView";
import type { Choices, Field, Kind, ProfileProps, Screen } from "./types";
import "./create.css";

type Review = {
  changes: Choices;
  screens: Screen[];
  evidence: string[];
  locks?: Field[];
};
type FolderSelection = { files: File[]; skipped: number };
const fileTypes =
  ".json,.css,.html,.htm,.js,.jsx,.ts,.tsx,.png,.jpg,.jpeg,.webp";
const fileExtension = /\.(?:json|css|html?|jsx?|tsx?|png|jpe?g|webp)$/i;
const privateName =
  /(?:^|[._-])(?:env|environment|secrets?|credentials?|passwords?|private|keychain|keystore|auth|api[._-]?keys?)(?:[._-]|$)/i;
const dependencyFolder =
  /^(?:node_modules|bower_components|vendor|deps|dependencies|third[-_]party|packages-cache|dist|build|coverage|out|target|tmp)$/i;
const tokenFile = /(?:^|[._-])(?:tokens?|theme|design|styles?)(?:[._-]|$)/i;
const folderLimit = 24;

function folderCandidates(files: File[]): FolderSelection {
  const candidates = files.filter((file) => {
    const [root, ...path] = file.webkitRelativePath.split("/");
    if (!path.length || root.startsWith(".") || dependencyFolder.test(root))
      return false;
    const directory = path.slice(0, -1);
    if (privateName.test(file.name) || !fileExtension.test(file.name))
      return false;
    if (
      directory.some(
        (part) => privateName.test(part) || dependencyFolder.test(part),
      )
    )
      return false;
    if (
      directory[0] === ".quirk" &&
      path.length === 2 &&
      file.name === "profile.json"
    )
      return true;
    if (
      directory.some((part) => part.startsWith(".")) ||
      file.name.startsWith(".")
    )
      return false;
    if (/\.json$/i.test(file.name))
      return file.name === "profile.json" || tokenFile.test(file.name);
    // Source scans only pull UI components, never scripts, API routes, or repo configuration.
    if (/\.[jt]sx?$/i.test(file.name)) {
      return (
        /\.[jt]sx$/i.test(file.name) &&
        !directory.some((part) =>
          /^(?:api|server|scripts|config|test|tests|__tests__)$/i.test(part),
        )
      );
    }
    return true;
  });
  const priority = (name: string) =>
    /(?:profile\.json|\.css|\.html?)$/i.test(name)
      ? 0
      : /\.json$/i.test(name)
        ? 1
        : /\.(?:png|jpe?g|webp)$/i.test(name)
          ? 2
          : 3;
  candidates.sort(
    (a, b) =>
      priority(a.name) - priority(b.name) ||
      a.webkitRelativePath.localeCompare(b.webkitRelativePath),
  );
  const selected = candidates.slice(0, folderLimit);
  return { files: selected, skipped: files.length - selected.length };
}

const typeHints: Record<Kind, string> = {
  app: "Set a design for one app and decide what its user profiles can change.",
  user: "Personalize an app within the permissions it sets.",
  personal: "Keep a design you can use as a starting point across apps.",
};

export default function CreateProfile({
  space,
  update,
  dark,
  cancel,
}: ProfileProps & { cancel: () => void }) {
  const id = useId();
  const [kind, setKind] = useState<Kind>("app");
  const [start, setStart] = useState("personal");
  const [name, setName] = useState("");
  const [review, setReview] = useState<Review>();
  const [folder, setFolder] = useState<FolderSelection>();
  const [omitted, setOmitted] = useState<Set<File>>(() => new Set());
  const [source, setSource] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const request = useRef(0);

  const startingProfiles = space.profiles.filter(
    (profile) =>
      profile.id !== "personal" &&
      (kind === "user"
        ? profile.kind === "app" || profile.kind === "user"
        : kind === "personal"
          ? profile.kind === "personal"
          : profile.kind !== "user"),
  );
  const hasApps = startingProfiles.some((profile) => profile.kind === "app");
  const previewStyle = useMemo(
    () =>
      inMode(
        Object.entries(review?.changes ?? {}).reduce(
          (style, [field, value]) => withChoice(style, field, value),
          presets[0],
        ),
        dark,
      ),
    [review, dark],
  );

  function clearImport() {
    request.current += 1;
    setBusy(false);
    setSource("");
    setReview(undefined);
    setFolder(undefined);
    setOmitted(new Set());
    setError("");
  }

  async function inspect(files: File[], label: string) {
    const ticket = ++request.current;
    setReview(undefined);
    setSource(label);
    setError("");
    if (
      files.some(
        (file) => privateName.test(file.name) || !fileExtension.test(file.name),
      )
    ) {
      setError(
        "Choose design files only. Configuration, credentials, and unsupported file types can't be imported.",
      );
      return;
    }
    setBusy(true);
    try {
      const result = await extractDesign(files);
      if (ticket !== request.current) return;
      setReview(result);
    } catch (cause) {
      if (ticket === request.current)
        setError(
          cause instanceof Error
            ? cause.message
            : "Couldn't read those files. Try a smaller selection.",
        );
    } finally {
      if (ticket === request.current) setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!name.trim() || !start || (start === "import" && !review)) return;
    try {
      update(
        createProfile(space, {
          name: name.trim(),
          kind,
          parentId: start === "fresh" || start === "import" ? null : start,
          ...(start === "import" && review
            ? {
                changes: review.changes,
                screens: review.screens,
                locks: review.locks,
              }
            : {}),
        }),
      );
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Couldn't create the profile.",
      );
    }
  }

  return (
    <form
      className="pf-card pf-create"
      aria-labelledby={`${id}-title`}
      onSubmit={submit}
    >
      <div>
        <h2 id={`${id}-title`}>New profile</h2>
        <p className="pf-note">
          Choose what to inherit. You can refine the new profile without
          changing its starting point.
        </p>
      </div>
      <div className="pf-create-fields">
        <label className="pf-field">
          Profile name
          <input
            required
            maxLength={80}
            value={name}
            placeholder="e.g. Issue tracker"
            onChange={(event) => setName(event.currentTarget.value)}
          />
        </label>
        <label className="pf-field">
          Profile type
          <select
            value={kind}
            aria-describedby={`${id}-type`}
            onChange={(event) => {
              const next = event.currentTarget.value as Kind;
              setKind(next);
              setStart(
                next === "user"
                  ? (space.profiles.find(
                      (profile) =>
                        profile.kind === "app" && profile.id === space.activeId,
                    )?.id ??
                      space.profiles.find((profile) => profile.kind === "app")
                        ?.id ??
                      "")
                  : "personal",
              );
              clearImport();
            }}
          >
            <option value="app">App</option>
            <option value="user">User</option>
            <option value="personal">Personal</option>
          </select>
        </label>
        <label className="pf-field">
          Starting point
          <select
            value={start}
            required
            aria-describedby={`${id}-start`}
            onChange={(event) => {
              setStart(event.currentTarget.value);
              clearImport();
            }}
          >
            {kind === "user" && !hasApps && (
              <option value="">No app profiles yet</option>
            )}
            {kind !== "user" && (
              <>
                <option value="personal">My design</option>
                <option value="fresh">Fresh start</option>
                {kind === "app" && <option value="import">Existing app</option>}
              </>
            )}
            {startingProfiles.map((profile) => (
              <option key={profile.id} value={profile.id}>
                {profile.name} ({profile.kind})
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="pf-create-hints">
        <p className="pf-note" id={`${id}-type`}>
          {typeHints[kind]}
        </p>
        <p className="pf-note" id={`${id}-start`}>
          {start === "personal"
            ? "Inherit the choices you made in Style test."
            : start === "fresh"
              ? "Start from Quirk UI defaults, without your Style test choices."
              : start === "import"
                ? "Read design choices and screens from files you select."
                : !start
                  ? "Create an app profile first, then use it as the starting point for a user profile."
                  : "Inherit this profile's design. Changes you make here stay in the new profile."}
        </p>
      </div>
      {start === "import" && (
        <div className="pf-import">
          <div className="pf-create-fields">
            <label className="pf-field">
              App files
              <input
                type="file"
                accept={fileTypes}
                multiple
                aria-describedby={`${id}-files`}
                disabled={busy}
                onChange={(event) => {
                  const files = Array.from(event.currentTarget.files ?? []);
                  event.currentTarget.value = "";
                  if (!files.length) return;
                  setFolder(undefined);
                  setOmitted(new Set());
                  void inspect(
                    files,
                    files.length === 1
                      ? files[0].name
                      : `${files.length} selected files`,
                  );
                }}
              />
            </label>
            <label className="pf-field">
              Local repo folder (optional)
              <input
                type="file"
                multiple
                disabled={busy}
                aria-describedby={`${id}-folder`}
                ref={(input) => {
                  input?.setAttribute("webkitdirectory", "");
                }}
                onChange={(event) => {
                  const files = Array.from(event.currentTarget.files ?? []);
                  event.currentTarget.value = "";
                  if (!files.length) return;
                  clearImport();
                  setFolder(folderCandidates(files));
                }}
              />
            </label>
          </div>
          <div className="pf-create-hints">
            <p className="pf-note" id={`${id}-files`}>
              A token JSON file, stylesheet, or JSX/TSX file can be imported on
              its own. Add HTML or a screenshot to preview the app. You can also
              import a Quirk profile package.
            </p>
            <p className="pf-note" id={`${id}-folder`}>
              Folder scanning is optional. Hidden folders, dependency folders,
              and common credential files are skipped. Review the list before
              any file contents are read.
            </p>
          </div>
          {folder && (
            <fieldset className="pf-import-review" disabled={busy}>
              <legend>Files to scan</legend>
              <p className="pf-note">
                {folder.files.length
                  ? `${folder.files.length} candidates. ${folder.skipped} files skipped. Uncheck anything you don't want to import.`
                  : "No eligible design files in this folder. Try App files to choose them individually."}
              </p>
              {!!folder.files.length && (
                <>
                  <div className="pf-file-list">
                    {folder.files.map((file) => (
                      <label
                        className="pf-check"
                        key={file.webkitRelativePath || file.name}
                      >
                        <input
                          type="checkbox"
                          checked={!omitted.has(file)}
                          onChange={(event) => {
                            const unchecked = !event.currentTarget.checked;
                            setOmitted((current) => {
                              const next = new Set(current);
                              if (unchecked) next.add(file);
                              else next.delete(file);
                              return next;
                            });
                            setReview(undefined);
                            setSource("");
                            setError("");
                          }}
                        />
                        {file.webkitRelativePath || file.name}
                      </label>
                    ))}
                  </div>
                  <button
                    className="pf-btn"
                    type="button"
                    disabled={omitted.size === folder.files.length}
                    onClick={() => {
                      const files = folder.files.filter(
                        (file) => !omitted.has(file),
                      );
                      void inspect(
                        files,
                        `${files.length} files from the selected folder`,
                      );
                    }}
                  >
                    Scan selected files
                  </button>
                </>
              )}
            </fieldset>
          )}
          <details className="pf-import-tip">
            <summary>Capture a screen from a running app</summary>
            <p>
              Start your app locally. From the Quirk UI checkout, run this with
              the URL of the page you want and an output folder:
            </p>
            <code>
              pnpm run profile capture http://localhost:3000 ./app-capture
            </code>
            <p>
              Under App files, select <code>screen.html</code> for the layout
              and <code>screen.png</code> for the screenshot and its color
              estimate. Add your token JSON or CSS to import design choices that
              aren't stored in the capture. Only capture pages you're
              comfortable saving in the profile.
            </p>
          </details>
          {busy && (
            <p className="pf-note" role="status">
              Reading {source}…
            </p>
          )}
          {review && (
            <section
              className="pf-import-review"
              aria-labelledby={`${id}-review`}
            >
              <h3 id={`${id}-review`}>Review import</h3>
              <p className="pf-note" role="status">
                {source}: {Object.keys(review.changes).length} design choices,{" "}
                {review.screens.length}{" "}
                {review.screens.length === 1 ? "screen" : "screens"}.
                {Object.keys(review.changes).length
                  ? " Choices not listed below use Quirk UI defaults."
                  : " No design choices were extracted. The profile will start with Quirk UI defaults."}
              </p>
              {!!review.evidence.length && (
                <ul className="pf-evidence">
                  {review.evidence.map((detail, index) => (
                    <li key={`${index}-${detail}`}>{detail}</li>
                  ))}
                </ul>
              )}
              {!!Object.keys(review.changes).length && (
                <details>
                  <summary>Extracted choices</summary>
                  <dl className="pf-extracted-values">
                    {Object.entries(review.changes).map(([field, value]) => (
                      <div key={field}>
                        <dt>
                          {questions.find(
                            (question) => question.field === field,
                          )?.title ?? field}
                        </dt>
                        <dd>
                          {typeof value === "boolean"
                            ? value
                              ? "On"
                              : "Off"
                            : value}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </details>
              )}
              {!!review.screens.length && (
                <div className="pf-import-screens">
                  {review.screens.map((screen, index) => (
                    <figure key={`${index}-${screen.name}`}>
                      <ScreenView
                        screen={screen}
                        style={previewStyle}
                        title="Imported screen"
                      />
                      <figcaption>
                        {screen.name} · {screen.width} × {screen.height}
                      </figcaption>
                    </figure>
                  ))}
                </div>
              )}
            </section>
          )}
        </div>
      )}
      {error && (
        <p className="pf-create-error" role="alert">
          {error}
        </p>
      )}
      <div className="pf-row pf-create-actions">
        <button
          className="pf-btn pf-primary"
          type="submit"
          disabled={
            !name.trim() || !start || busy || (start === "import" && !review)
          }
        >
          Create profile
        </button>
        <button
          className="pf-btn"
          type="button"
          onClick={() => {
            request.current += 1;
            cancel();
          }}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
