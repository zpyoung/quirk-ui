// Builds the four publishable packages in dependency order:
//   generate -> boundaries -> clean -> node scripts/css.mjs -> core -> vanilla -> ui
// JS: esbuild, single-file ESM bundles with package imports external
// (core additionally enables splitting so its dynamic imports — the lazy
// ProseMirror editor engine — stay out of the entry bundle and load only
// on demand; vanilla/auto.ts is the exception: a standalone browser
// bundle with splitting, no npm). Declarations: TypeScript program API extending the
// shared tsconfig.library.json base with per-package rootDir/outDir.
import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build as esbuild } from "esbuild";
import ts from "typescript";
import { checkBoundaries } from "./boundaries.mjs";
import { generate } from "./generate.mjs";

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const PACKAGES = ["core", "css", "ui", "vanilla"];
const LEAK =
  /(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)["'](react|react-dom|react\/[^"']*|lucide-react|@zag-js\/react(?:\/[^"']*)?)["']/;
const CLIENT = /^\s*["']use client["'];/m;

function runCss() {
  const script = join(ROOT, "scripts", "css.mjs");
  if (!existsSync(script))
    throw new Error(
      "scripts/css.mjs missing — CSS build (FAB-526) must land before bundling",
    );
  const r = spawnSync(process.execPath, [script], {
    cwd: ROOT,
    stdio: "inherit",
  });
  if (r.status !== 0)
    throw new Error(`node scripts/css.mjs exited with ${r.status}`);
}

function copyTheme() {
  const src = join(ROOT, "quirk-style.json");
  if (!existsSync(src))
    throw new Error("quirk-style.json missing at repo root");
  JSON.parse(readFileSync(src, "utf8")); // validate before shipping
  for (const pkg of ["ui", "css"])
    copyFileSync(src, join(ROOT, pkg, "dist", "theme.json"));
}

function declarations(pkg) {
  const cfgPath = join(ROOT, "tsconfig.library.json");
  const read = ts.readConfigFile(cfgPath, ts.sys.readFile);
  if (read.error)
    throw new Error(
      `Cannot read tsconfig.library.json: ${ts.flattenDiagnosticMessageText(read.error.messageText, "\n")}`,
    );
  const parsed = ts.parseJsonConfigFileContent(
    read.config,
    ts.sys,
    ROOT,
    undefined,
    cfgPath,
  );
  const paths = {};
  for (const p of PACKAGES) {
    const name = `@zpyoung/quirk-${p}`;
    paths[name] = [`${p}/dist/index.d.ts`];
    paths[`${name}/*`] = [`${p}/dist/*`];
  }
  const options = {
    ...parsed.options,
    rootDir: join(ROOT, pkg),
    outDir: join(ROOT, pkg, "dist"),
    baseUrl: ROOT,
    paths,
    declaration: true,
    declarationMap: false,
    emitDeclarationOnly: true,
    noEmit: false,
    sourceMap: false,
    jsx: pkg === "ui" ? ts.JsxEmit.ReactJSX : ts.JsxEmit.Preserve,
  };
  const program = ts.createProgram([join(ROOT, pkg, "index.ts")], options);
  const errors = ts
    .getPreEmitDiagnostics(program)
    .filter((d) => d.category === ts.DiagnosticCategory.Error)
    .filter(
      (d) => !d.file || !d.file.fileName.includes(`${sep}node_modules${sep}`),
    );
  if (errors.length) {
    throw new Error(
      `Declaration build failed for ${pkg}:\n${errors
        .map((d) => {
          const pos =
            d.file && d.start != null
              ? d.file.getLineAndCharacterOfPosition(d.start)
              : null;
          const where = d.file
            ? `${d.file.fileName.split(`${sep}quirk-ui${sep}`).pop()}${pos ? `:${pos.line + 1}:${pos.character + 1}` : ""}`
            : "";
          return `  ${where} ${ts.flattenDiagnosticMessageText(d.messageText, "\n")}`;
        })
        .join("\n")}`,
    );
  }
  const emit = program.emit(
    undefined,
    (name, data) => {
      mkdirSync(dirname(name), { recursive: true });
      writeFileSync(name, data);
    },
    undefined,
    true, // emitOnlyDtsFiles
  );
  const emitErrors = emit.diagnostics.filter(
    (d) => d.category === ts.DiagnosticCategory.Error,
  );
  if (emitErrors.length)
    throw new Error(
      `Declaration emit failed for ${pkg}: ${emitErrors.map((d) => ts.flattenDiagnosticMessageText(d.messageText, " ")).join("; ")}`,
    );
}

const PURE = "/* @__PURE__ */ ";

// Annotate metadata construction calls (`spec({...})`, `createRegistry([...])`)
// as pure so downstream tree-shakers (Rollup/Vite/esbuild) can drop them —
// and every widget name they carry — when a consumer imports only e.g.
// Button or Switch and never the registry or spec lists. The patterns are
// anchored on the object/array literal argument every call site uses, so
// function definitions (`function spec(input)`) never match.
function annotatePureMetadata(text) {
  return text
    .replace(/(^|[^\w$.])spec\(\{/gm, `$1${PURE}spec({`)
    .replace(/(^|[^\w$.])createRegistry\(\[/gm, `$1${PURE}createRegistry([`);
}

function pureMetadataPlugin() {
  return {
    name: "pure-metadata",
    setup(api) {
      api.onLoad(
        { filter: /core[\\/]+(?:widgets[\\/][^\\/]+|toggle|generated)\.ts$/ },
        (args) => ({
          contents: annotatePureMetadata(readFileSync(args.path, "utf8")),
          loader: "ts",
        }),
      );
    },
  };
}

async function bundleLib(pkg, extra = {}) {
  await esbuild({
    entryPoints: [join(ROOT, pkg, "index.ts")],
    // Splitting requires outdir instead of a single outfile (core).
    ...(extra.outdir ? {} : { outfile: join(ROOT, pkg, "dist", "index.js") }),
    bundle: true,
    format: "esm",
    platform: "neutral",
    target: "es2022",
    packages: "external",
    treeShaking: true,
    sourcemap: false,
    logLevel: "warning",
    plugins: [pureMetadataPlugin()],
    ...extra,
  });
}

function annotateDistPureMetadata(pkg) {
  const file = join(ROOT, pkg, "dist", "index.js");
  const text = readFileSync(file, "utf8");
  const annotated = annotatePureMetadata(text);
  if (annotated !== text) writeFileSync(file, annotated);
}

function* jsFiles(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) yield* jsFiles(p);
    else if (e.isFile() && e.name.endsWith(".js")) yield p;
  }
}

function assertNoLeakage(pkg) {
  for (const file of jsFiles(join(ROOT, pkg, "dist"))) {
    const text = readFileSync(file, "utf8");
    if (LEAK.test(text))
      throw new Error(
        `${file} leaks a React/lucide import into the ${pkg} bundle`,
      );
    if (CLIENT.test(text))
      throw new Error(
        `${file} carries a "use client" directive in the ${pkg} bundle`,
      );
  }
}

// Entry bundles must never statically import the lazy ProseMirror editor
// engine: quirk-core reaches it only via dynamic import() (dynamic
// specifiers stay lazy, internal ones split into dist/chunks), and the
// adapters reach it only through core. `import(` is dynamic and allowed;
// static `from "prosemirror-…"` / `import "prosemirror-…"` is not. Lazy
// chunk files themselves are not entry points and are exempt.
const STATIC_PM = /(?:\bfrom\s*|\bimport\s+)["']prosemirror-[^"']*["']/;

function assertNoStaticProseMirror(pkg) {
  const file = join(ROOT, pkg, "dist", "index.js");
  const text = readFileSync(file, "utf8");
  if (STATIC_PM.test(text))
    throw new Error(
      `${file} statically imports the ProseMirror engine; it must stay lazy (dynamic import in quirk-core only)`,
    );
}

function assertOutputs(relativePaths) {
  const missing = relativePaths.filter((p) => !existsSync(join(ROOT, p)));
  if (missing.length)
    throw new Error(
      `Build did not produce expected outputs:\n${missing.map((p) => `  ${p}`).join("\n")}`,
    );
}

export async function build() {
  generate();
  const violations = checkBoundaries();
  if (violations.length)
    throw new Error(
      `Package boundary violations:\n${violations.map((v) => `  ${v}`).join("\n")}`,
    );

  for (const p of PACKAGES) {
    const dist = join(ROOT, p, "dist");
    if (!dist.startsWith(ROOT + sep))
      throw new Error(`Refusing to clean outside workspace: ${dist}`);
    rmSync(dist, { recursive: true, force: true });
    mkdirSync(dist, { recursive: true });
  }

  runCss(); // writes css/dist/quirk.css, ui/dist/styles.css, vanilla/dist/quirk.css (+ assets)
  copyTheme(); // ui/dist/theme.json, css/dist/theme.json

  // Splitting: the entry never inlines dynamic-import targets (the lazy
  // ProseMirror engine), so importing quirk-core — or either adapter,
  // which imports core with packages external — never eagerly loads it.
  await bundleLib("core", {
    splitting: true,
    outdir: join(ROOT, "core", "dist"),
    entryNames: "[name]",
    chunkNames: "chunks/[name]-[hash]",
  });
  annotateDistPureMetadata("core");
  declarations("core");

  await bundleLib("vanilla");
  declarations("vanilla");
  // Standalone browser entry: everything inlined, lazy chunks split out.
  await esbuild({
    entryPoints: [join(ROOT, "vanilla", "auto.ts")],
    outdir: join(ROOT, "vanilla", "dist"),
    entryNames: "quirk",
    chunkNames: "chunks/[name]-[hash]",
    bundle: true,
    format: "esm",
    platform: "browser",
    target: "es2022",
    splitting: true,
    treeShaking: true,
    sourcemap: false,
    logLevel: "warning",
    plugins: [pureMetadataPlugin()],
  });

  await bundleLib("ui", { banner: { js: '"use client";' } });
  declarations("ui");

  assertNoLeakage("core");
  assertNoLeakage("vanilla");
  assertNoStaticProseMirror("core");
  assertNoStaticProseMirror("vanilla");
  assertNoStaticProseMirror("ui");
  const uiJs = readFileSync(join(ROOT, "ui", "dist", "index.js"), "utf8");
  if (!uiJs.startsWith('"use client";'))
    throw new Error(
      'ui/dist/index.js must start with the "use client" boundary',
    );

  assertOutputs([
    "core/dist/index.js",
    "core/dist/index.d.ts",
    "css/dist/quirk.css",
    "css/dist/theme.json",
    "ui/dist/index.js",
    "ui/dist/index.d.ts",
    "ui/dist/styles.css",
    "ui/dist/theme.json",
    "vanilla/dist/index.js",
    "vanilla/dist/index.d.ts",
    "vanilla/dist/quirk.js",
    "vanilla/dist/quirk.css",
  ]);
}

const isMain =
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (isMain) {
  build().catch((e) => {
    console.error(e?.message ?? e);
    process.exit(1);
  });
}
