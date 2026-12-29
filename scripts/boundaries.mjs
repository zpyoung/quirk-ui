// Cross-package boundary + framework-leakage checks for package sources.
// Run standalone (`node scripts/boundaries.mjs`) or imported by build.mjs.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const PACKAGES = ["core", "ui", "vanilla", "css"];
const NAMES = {
  core: "@zpyoung/quirk-core",
  ui: "@zpyoung/quirk-ui",
  vanilla: "@zpyoung/quirk-vanilla",
  css: "@zpyoung/quirk-css",
};
// Public subpaths consumers may import in source (declared in each manifest's exports).
const SUBPATHS = {
  "@zpyoung/quirk-core": [""],
  "@zpyoung/quirk-ui": ["", "/styles.css", "/theme.json"],
  "@zpyoung/quirk-vanilla": ["", "/quirk.js", "/quirk.css"],
  "@zpyoung/quirk-css": ["/quirk.css", "/theme.json"],
};
const REACT = [
  "react",
  "react-dom",
  "react/jsx-runtime",
  "lucide-react",
  "@zag-js/react",
];
// Lazy rich-text engine: declared only by quirk-core and reached only via
// dynamic import() there (or import-type / export-type re-exports), so
// entry points and adapters never eagerly load it.
const PROSEMIRROR = [
  "prosemirror-commands",
  "prosemirror-history",
  "prosemirror-keymap",
  "prosemirror-model",
  "prosemirror-schema-basic",
  "prosemirror-schema-list",
  "prosemirror-state",
  "prosemirror-view",
];
const SRC = /\.(ts|tsx|js|jsx|mts|cts)$/;
const SPEC =
  /(?:\bimport\s+(?:[^'";]*?\s+from\s+)?["']|\bexport\s+[^'";]*?\s+from\s+["']|\bimport\s*\(\s*["']|\brequire\s*\(\s*["'])([^"']+)["']/g;
const CLIENT = /^\s*["']use client["'];/m;

function* walk(dir) {
  if (!existsSync(dir)) return;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.name === "dist" || e.name === "node_modules") continue;
    const p = join(dir, e.name);
    if (e.isDirectory()) yield* walk(p);
    else if (e.isFile() && SRC.test(e.name)) yield p;
  }
}

function ownerOf(file) {
  const rel = relative(ROOT, file).split(sep).join("/");
  return PACKAGES.find((p) => rel.startsWith(`${p}/`)) ?? null;
}

function isReactSpec(spec) {
  return (
    REACT.includes(spec) ||
    spec.startsWith("react/") ||
    spec === "react-dom/client"
  );
}

function isProseMirrorSpec(spec) {
  return PROSEMIRROR.some((p) => spec === p || spec.startsWith(`${p}/`));
}

// True for `import type … from`, `export type … from`, and brace lists
// whose every named binding is inline `type …` (no value bindings).
function isTypeOnlyImport(stmt) {
  if (/^(?:import|export)\s+type\b/.test(stmt)) return true;
  const braces = stmt.match(/^import\s*\{([^}]*)\}\s*from\b/);
  return (
    !!braces &&
    braces[1]
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .every((s) => s.startsWith("type "))
  );
}

export function checkBoundaries() {
  const violations = [];
  const pkgDir = Object.fromEntries(PACKAGES.map((p) => [p, join(ROOT, p)]));

  // Manifest-level leakage: non-React packages must not depend on React at all.
  for (const p of ["core", "ui", "vanilla", "css"]) {
    const manifest = join(pkgDir[p], "package.json");
    if (!existsSync(manifest)) continue;
    const json = JSON.parse(readFileSync(manifest, "utf8"));
    for (const field of [
      "dependencies",
      "peerDependencies",
      "optionalDependencies",
    ]) {
      for (const dep of Object.keys(json[field] ?? {})) {
        if (p !== "ui" && (isReactSpec(dep) || dep === "@zag-js/react")) {
          violations.push(
            `${p}/package.json: ${field} "${dep}" — React/lucide/@zag-js/react only allowed in @zpyoung/quirk-ui`,
          );
        }
        if (p !== "core" && isProseMirrorSpec(dep)) {
          violations.push(
            `${p}/package.json: ${field} "${dep}" — ProseMirror only allowed in @zpyoung/quirk-core (lazy editor engine)`,
          );
        }
      }
    }
  }

  for (const p of PACKAGES) {
    for (const file of walk(pkgDir[p])) {
      const rel = relative(ROOT, file).split(sep).join("/");
      const text = readFileSync(file, "utf8");
      const lineOf = (i) => text.slice(0, i).split("\n").length;

      if (p !== "ui" && CLIENT.test(text)) {
        violations.push(
          `${rel}: "use client" directive only allowed in @zpyoung/quirk-ui`,
        );
      }

      for (const m of text.matchAll(SPEC)) {
        const spec = m[1];
        const at = `${rel}:${lineOf(m.index)}`;
        if (spec.startsWith("/")) {
          violations.push(
            `${at} "${spec}" — absolute imports not allowed; use a public package specifier`,
          );
        } else if (spec.startsWith(".")) {
          const target = resolve(dirname(file), spec);
          const owner = ownerOf(target);
          if (owner && owner !== p) {
            violations.push(
              `${at} "${spec}" — cross-package relative import; use public "${NAMES[owner]}" specifier`,
            );
          } else if (!owner) {
            // Escaping the package root is only tolerated for repo-root JSON
            // data, which bundlers inline into the artifact.
            const inside = target.startsWith(pkgDir[p] + sep);
            if (!inside && !spec.endsWith(".json")) {
              violations.push(
                `${at} "${spec}" — relative import escapes ${NAMES[p]}; use a public package specifier`,
              );
            }
          }
        } else if (spec.startsWith("@zpyoung/")) {
          const rest = spec.slice("@zpyoung/".length);
          const slash = rest.indexOf("/");
          const name = `@zpyoung/${slash < 0 ? rest : rest.slice(0, slash)}`;
          const sub = slash < 0 ? "" : rest.slice(slash);
          if (!(name in SUBPATHS))
            violations.push(`${at} "${spec}" — unknown workspace package`);
          else if (!SUBPATHS[name].includes(sub))
            violations.push(
              `${at} "${spec}" — not a public export of ${name}; allowed: ${SUBPATHS[name].map((s) => `${name}${s}`).join(", ") || name}`,
            );
          else if (name === NAMES[p])
            violations.push(
              `${at} "${spec}" — self-import; use a relative import inside the package`,
            );
          else if (p === "core")
            violations.push(
              `${at} "${spec}" — quirk-core must not depend on adapter/css packages`,
            );
          else if (p === "ui" && name === NAMES.vanilla)
            violations.push(
              `${at} "${spec}" — React package must not import the vanilla renderer`,
            );
          else if (p === "vanilla" && name === NAMES.ui)
            violations.push(
              `${at} "${spec}" — vanilla package must not import the React renderer`,
            );
          else if (p === "css")
            violations.push(
              `${at} "${spec}" — quirk-css ships no JS; found a JS import of ${name}`,
            );
        } else if (isProseMirrorSpec(spec)) {
          const stmt = m[0].trim();
          const dynamic = /^import\s*\(/.test(stmt);
          if (p !== "core") {
            violations.push(
              `${at} "${spec}" — ProseMirror must be reached only through the lazy @zpyoung/quirk-core editor engine; import its types from @zpyoung/quirk-core instead`,
            );
          } else if (!dynamic && !isTypeOnlyImport(stmt)) {
            violations.push(
              `${at} "${spec}" — static ProseMirror value import would eagerly load the editor engine; use dynamic import("…") (import type for types) in quirk-core`,
            );
          }
        } else if (isReactSpec(spec)) {
          if (p !== "ui")
            violations.push(
              `${at} "${spec}" — React/lucide/@zag-js/react leaked into ${NAMES[p]}`,
            );
        } else if (
          spec === "@zag-js/react" ||
          spec.startsWith("@zag-js/react/")
        ) {
          if (p !== "ui")
            violations.push(
              `${at} "${spec}" — @zag-js/react leaked into ${NAMES[p]}`,
            );
        } else if (
          p === "core" &&
          (spec === "@zag-js/vanilla" || spec.startsWith("@zag-js/vanilla/"))
        ) {
          violations.push(
            `${at} "${spec}" — quirk-core must not import renderer adapters`,
          );
        } else if (
          p === "ui" &&
          (spec === "@zag-js/vanilla" || spec.startsWith("@zag-js/vanilla/"))
        ) {
          violations.push(
            `${at} "${spec}" — React package must not import @zag-js/vanilla`,
          );
        }
      }
    }
  }
  return [...new Set(violations)].sort();
}

const isMain =
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (isMain) {
  const violations = checkBoundaries();
  if (violations.length) {
    console.error(
      `Package boundary violations (${violations.length}):\n${violations.map((v) => `  ${v}`).join("\n")}`,
    );
    process.exit(1);
  }
  console.log("Package boundaries OK");
}
