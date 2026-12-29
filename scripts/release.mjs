// Local release rehearsal: build all four packages, pack archives with
// `pnpm pack:local`, audit the tarballs, install them into clean isolated
// React 19 and framework-free consumers (packed tarballs only, no workspace
// specifiers), compile and browser-verify the consumers, serve the static
// vanilla bundle with a plain static server, and enforce size budgets.
// Browser verification runs the Playwright suite in tests/release.spec.ts;
// this script prepares the consumers and passes their location via
// QUIRK_RELEASE_WORKDIR / QUIRK_RELEASE_CONSUMERS_READY=1.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  BASELINE_COMPONENTS,
  EXPECTED_PACKAGES,
  ROOT,
  auditLazyEditorGraph,
  auditRegistryCoverage,
  auditSingleControlGraph,
  auditSources,
  auditTarballs,
  checkBudgets,
  extractTarball,
  findTarballs,
  gzipSize,
  lazyEngineChunks,
  loadBudgets,
  readTarPackageJson,
  scanComponentLeakage,
} from "./audit.mjs";

export { BASELINE_COMPONENTS, ROOT };

export function runCommand(
  command,
  args,
  { cwd = ROOT, env = {}, label = "" } = {},
) {
  const r = spawnSync(command, args, {
    cwd,
    stdio: "inherit",
    env: { ...process.env, ...env },
  });
  if (r.error)
    throw new Error(`${label || command} failed to start: ${r.error.message}`);
  if (r.status !== 0)
    throw new Error(`${label || command} exited with ${r.status}`);
  return r;
}

const pnpm = (args, opts, label) =>
  runCommand("pnpm", args, { ...opts, label });

/** Build (unless skipped) and pack the four archives into artifacts/. */
export function ensurePacked({ root = ROOT, skipBuild = false } = {}) {
  if (!skipBuild) pnpm(["build"], { cwd: root }, "pnpm build");
  pnpm(["pack:local"], { cwd: root }, "pnpm pack:local");
  const tarballs = findTarballs(path.join(root, "artifacts"));
  if (tarballs.length !== EXPECTED_PACKAGES.length) {
    throw new Error(
      `expected ${EXPECTED_PACKAGES.length} packed archives in artifacts/, found ${tarballs.length}`,
    );
  }
  return tarballs;
}

export function tarballMap(tarballs) {
  const map = new Map();
  for (const tgz of tarballs) map.set(readTarPackageJson(tgz).name, tgz);
  for (const name of EXPECTED_PACKAGES)
    if (!map.has(name)) throw new Error(`missing packed archive for ${name}`);
  return map;
}

function builtEntry(root, dir) {
  const pkg = JSON.parse(
    fs.readFileSync(path.join(root, dir, "package.json"), "utf8"),
  );
  const entry =
    pkg.exports?.["."]?.import ??
    pkg.exports?.["."]?.default ??
    pkg.exports?.["."] ??
    pkg.module ??
    pkg.main;
  if (typeof entry !== "string")
    throw new Error(
      `${dir}: cannot resolve built entry from package.json exports`,
    );
  return path.join(root, dir, entry.replace(/^\.\//, ""));
}

async function importBuilt(root, dir) {
  const file = builtEntry(root, dir);
  if (!fs.existsSync(file))
    throw new Error(
      `${path.relative(root, file)} is missing (run pnpm build first)`,
    );
  return import(`${pathToFileURL(file).href}?release=${Date.now()}`);
}

/** Registry specs from the built core package. */
export async function loadRegistry(root = ROOT) {
  const mod = await importBuilt(root, "core");
  if (!Array.isArray(mod.registry) || !mod.registry.length)
    throw new Error("built @zpyoung/quirk-core exports no registry specs");
  return mod.registry;
}

/** Public export coverage: React names, vanilla factories, HTML snippet coverage. */
export async function loadCoverage(root = ROOT, registry = null) {
  const ui = await importBuilt(root, "ui");
  const vanilla = await importBuilt(root, "vanilla");
  // Vanilla coverage mirrors the package's actual named exports only: the
  // factories map is recorded separately and must never synthesise a
  // create* export the built module does not really provide.
  const coverage = {
    react: new Set(Object.keys(ui)),
    vanilla: new Set(Object.keys(vanilla)),
    factories: new Set(Object.keys(vanilla.factories ?? {})),
    html: new Set(),
  };
  if (registry) {
    const { generateSnippet } = await import("./snippets.mjs");
    for (const spec of registry) {
      try {
        if (
          (spec.targets ?? []).includes("html") &&
          generateSnippet(spec, "html").includes(
            `data-q-component="${spec.name}"`,
          )
        ) {
          coverage.html.add(spec.name);
        }
      } catch {
        /* auditSnippets reports snippet failures with context */
      }
    }
  }
  return coverage;
}

function unwrapSnippet(value) {
  if (typeof value === "string") return value;
  if (value && typeof value === "object")
    return String(value.code ?? value.snippet ?? value.source ?? "");
  return String(value ?? "");
}

/** Every registry spec must produce a runnable snippet per target, public imports only. */
export async function auditSnippets(registry) {
  const violations = [];
  let generateSnippet;
  try {
    ({ generateSnippet } = await import("./snippets.mjs"));
  } catch (e) {
    return [`scripts/snippets.mjs: cannot load generateSnippet (${e.message})`];
  }
  const forbiddenPath =
    /(?:['"])(?:@zpyoung\/quirk-\w+\/dist|\.\.\/|\.\/(?![\w-]+\.(?:css|js))|workspace:|link:|file:)/;
  const suppression =
    /@ts-(?:nocheck|ignore|expect-error)|\bas\s+(?:any|unknown|never)\b/;
  const externalAsset = /\b(?:href|src)\s*=\s*['"](?:https?:)?\/\//i;
  for (const spec of registry ?? []) {
    const targets = new Set(spec.targets ?? ["react", "vanilla", "html"]);
    for (const target of ["react", "vanilla", "html"]) {
      const at = `${spec.name}/${target}`;
      if (!targets.has(target)) {
        violations.push(
          `${at}: shipped spec is missing the "${target}" target`,
        );
        continue;
      }
      let snippet;
      try {
        snippet = unwrapSnippet(generateSnippet(spec, target));
      } catch (e) {
        violations.push(`${at}: generateSnippet threw: ${e.message}`);
        continue;
      }
      if (!snippet.trim()) {
        violations.push(`${at}: empty snippet`);
        continue;
      }
      if (target === "react") {
        if (
          !snippet.includes(`from '@zpyoung/quirk-ui'`) &&
          !snippet.includes(`from "@zpyoung/quirk-ui"`)
        )
          violations.push(
            `${at}: snippet must import from '@zpyoung/quirk-ui'`,
          );
        if (
          !snippet.includes(`'@zpyoung/quirk-ui/styles.css'`) &&
          !snippet.includes(`"@zpyoung/quirk-ui/styles.css"`)
        )
          violations.push(
            `${at}: snippet must import '@zpyoung/quirk-ui/styles.css'`,
          );
        if (!snippet.includes(spec.name))
          violations.push(`${at}: snippet must use ${spec.name}`);
        if (!/export\s+default/.test(snippet))
          violations.push(`${at}: snippet must default-export the app`);
      } else if (target === "vanilla") {
        if (!snippet.includes("@zpyoung/quirk-vanilla"))
          violations.push(
            `${at}: snippet must import from '@zpyoung/quirk-vanilla'`,
          );
        if (
          !snippet.includes(`'@zpyoung/quirk-vanilla/quirk.css'`) &&
          !snippet.includes(`"@zpyoung/quirk-vanilla/quirk.css"`)
        )
          violations.push(
            `${at}: snippet must import '@zpyoung/quirk-vanilla/quirk.css'`,
          );
        if (!snippet.includes(`create${spec.name}`))
          violations.push(`${at}: snippet must use create${spec.name}`);
        if (!snippet.includes(`create${spec.name}(options)`))
          violations.push(
            `${at}: snippet must call create${spec.name}(options)`,
          );
        if (!snippet.includes(".destroy()"))
          violations.push(`${at}: snippet must show destroy() cleanup`);
        if (/\bfrom\s+['"](react|lucide-react)/.test(snippet))
          violations.push(`${at}: snippet imports a framework package`);
      } else {
        if (!snippet.includes(`data-q-component="${spec.name}"`))
          violations.push(
            `${at}: snippet must contain data-q-component="${spec.name}"`,
          );
        if (!snippet.includes("./quirk.css") || !snippet.includes("./quirk.js"))
          violations.push(
            `${at}: snippet must reference ./quirk.css and ./quirk.js`,
          );
        if (externalAsset.test(snippet))
          violations.push(
            `${at}: snippet references an external or root-absolute asset`,
          );
      }
      if (target !== "html" && suppression.test(snippet))
        violations.push(
          `${at}: snippet suppresses TypeScript errors or uses a fake cast`,
        );
      if (forbiddenPath.test(snippet))
        violations.push(`${at}: snippet references a workspace-only path`);
    }
  }
  return violations;
}

export function pickSpec(registry, preferred) {
  for (const name of preferred) {
    const spec = (registry ?? []).find((s) => s.name === name);
    if (spec) return spec;
  }
  return (
    (registry ?? []).find((s) => s.name === "Button") ?? registry?.[0] ?? null
  );
}

export function pickInteractiveSpec(registry) {
  const preferred = [
    "Tabs",
    "Accordion",
    "Dialog",
    "Popover",
    "Combobox",
    "Select",
    "Slider",
    "Menu",
    "SegmentedControl",
    "Switch",
    "Tooltip",
  ];
  const spec = pickSpec(registry, preferred);
  if (spec && spec.name !== "Button") return spec;
  return (
    (registry ?? []).find(
      (s) => s.name !== "Button" && Object.keys(s.events ?? {}).length,
    ) ?? spec
  );
}

const DEFAULT_VERSIONS = {
  react: "^19.1.1",
  "react-dom": "^19.1.1",
  typescript: "^5.9.2",
  vite: "^7.1.7",
  "@types/react": "^19.1.0",
  "@types/react-dom": "^19.1.0",
};

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return {};
  }
}

function consumerVersions(root) {
  const versions = { ...DEFAULT_VERSIONS };
  for (const file of [
    path.join(root, "package.json"),
    path.join(root, "ui", "package.json"),
  ]) {
    const pkg = readJson(file);
    for (const key of Object.keys(versions)) {
      const found = pkg.devDependencies?.[key] ?? pkg.dependencies?.[key];
      if (found && !String(found).startsWith("workspace:"))
        versions[key] = found;
    }
  }
  return versions;
}

const quirkFileDeps = (map, names) =>
  Object.fromEntries(names.map((n) => [n, `file:${map.get(n)}`]));

function consumerPackageJson(kind, map, versions) {
  const react = kind === "react";
  const names = react
    ? ["@zpyoung/quirk-core", "@zpyoung/quirk-css", "@zpyoung/quirk-ui"]
    : ["@zpyoung/quirk-core", "@zpyoung/quirk-css", "@zpyoung/quirk-vanilla"];
  return {
    name: `quirk-release-${kind}-consumer`,
    version: "0.0.0",
    private: true,
    type: "module",
    scripts: react
      ? { typecheck: "tsc --noEmit", build: "tsc --noEmit && vite build" }
      : {
          typecheck: "tsc -p tsconfig.check.json",
          build: "tsc -p tsconfig.check.json && vite build",
        },
    dependencies: {
      ...quirkFileDeps(map, names),
      ...(react
        ? { react: versions.react, "react-dom": versions["react-dom"] }
        : {}),
    },
    devDependencies: {
      typescript: versions.typescript,
      vite: versions.vite,
      ...(react
        ? {
            "@types/react": versions["@types/react"],
            "@types/react-dom": versions["@types/react-dom"],
          }
        : {}),
    },
    // Force every transitive quirk dependency (all four packages, whichever
    // the direct deps pull in) onto the packed tarballs so a clean install
    // never reaches for the registry or a workspace path.
    pnpm: { overrides: quirkFileDeps(map, EXPECTED_PACKAGES) },
  };
}

function writeConsumerScaffold(dir, kind, map, versions) {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(path.join(dir, "src"), { recursive: true });
  fs.writeFileSync(
    path.join(dir, "package.json"),
    `${JSON.stringify(consumerPackageJson(kind, map, versions), null, 2)}\n`,
  );
  fs.writeFileSync(
    path.join(dir, "pnpm-workspace.yaml"),
    "# isolated release consumer (not part of the repo workspace)\n",
  );
  fs.writeFileSync(
    path.join(dir, ".npmrc"),
    "ignore-workspace=true\nprefer-offline=true\nstrict-peer-dependencies=false\n",
  );
}

function writeFile(dir, rel, content) {
  const file = path.join(dir, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}

const page = (title, body) =>
  [
    "\x3c!doctype html>",
    '\x3chtml lang="en">',
    "\x3chead>",
    '\x3cmeta charset="utf-8" />',
    '\x3cmeta name="viewport" content="width=device-width, initial-scale=1" />',
    `\x3ctitle>${title}\x3c/title>`,
    "\x3c/head>",
    "\x3cbody>",
    body,
    "\x3c/body>",
    "\x3c/html>",
    "",
  ].join("\n");

/**
 * Write (but do not install) the three isolated consumers under workDir:
 * react-consumer (React 19 app from the react snippet), vanilla-consumer
 * (framework-free JS app from the vanilla snippet) and static-consumer
 * (plain static directory: copied vanilla/dist assets + the html snippet).
 */
export async function createConsumers({
  workDir,
  tarballs,
  registry,
  root = ROOT,
}) {
  const map = tarballs instanceof Map ? tarballs : tarballMap(tarballs);
  const versions = consumerVersions(root);
  const { generateSnippet } = await import("./snippets.mjs");
  const single = pickSpec(registry, ["Button"]);
  const specs = registry ?? [];
  if (!specs.length)
    throw new Error("createConsumers requires a non-empty registry");
  const reactDir = path.join(workDir, "react-consumer");
  const vanillaDir = path.join(workDir, "vanilla-consumer");
  const staticDir = path.join(workDir, "static-consumer");

  // React consumer: every registry snippet verbatim under src/examples/, all
  // mounted by one entry so a single strict tsc pass and a single Vite build
  // type-check and compile the whole shipped sample set (no per-file builds).
  writeConsumerScaffold(reactDir, "react", map, versions);
  const reactImports = [];
  const reactSections = [];
  const interactive = pickInteractiveSpec(specs);
  specs.forEach((spec, i) => {
    const snippet = unwrapSnippet(generateSnippet(spec, "react"));
    if (!/export\s+default/.test(snippet))
      throw new Error(`react snippet for ${spec.name} has no default export`);
    writeFile(reactDir, `src/examples/${spec.name}.tsx`, snippet);
    reactImports.push(`import Example${i} from './examples/${spec.name}';`);
    reactSections.push(
      `      \x3csection key="${spec.name}" data-release-example="${spec.name}">\x3cExample${i} />\x3c/section>`,
    );
  });
  writeFile(
    reactDir,
    "src/main.tsx",
    [
      "import { createRoot } from 'react-dom/client';",
      ...reactImports,
      "",
      "const host = document.getElementById('root');",
      "if (!host) throw new Error('missing #root');",
      "createRoot(host).render(",
      "  \x3c>",
      ...reactSections,
      "  \x3c/>,",
      ");",
      "",
    ].join("\n"),
  );
  // Bundle-measurement entries live in src/ so the same tsc pass checks them.
  writeFile(
    reactDir,
    "src/measure-single.ts",
    `export { ${single.name} } from '@zpyoung/quirk-ui';\n`,
  );
  writeFile(
    reactDir,
    "src/measure-interactive.ts",
    `export { ${single.name}, ${interactive.name} } from '@zpyoung/quirk-ui';\n`,
  );
  writeFile(reactDir, "src/css.d.ts", "declare module '*.css';\n");
  writeFile(
    reactDir,
    "tsconfig.json",
    `${JSON.stringify(
      {
        compilerOptions: {
          target: "ES2022",
          lib: ["ES2023", "DOM", "DOM.Iterable"],
          module: "ESNext",
          moduleResolution: "Bundler",
          jsx: "react-jsx",
          strict: true,
          forceConsistentCasingInFileNames: true,
        },
        include: ["src"],
      },
      null,
      2,
    )}\n`,
  );
  writeFile(
    reactDir,
    "vite.config.ts",
    "import { defineConfig } from 'vite';\n\nexport default defineConfig({ base: '/react/', publicDir: false, build: { outDir: 'dist' } });\n",
  );
  writeFile(
    reactDir,
    "index.html",
    page(
      "Quirk UI - React consumer",
      [
        '\x3cmain id="root" class="q-ui">\x3c/main>',
        '\x3cscript type="module" src="/src/main.tsx">\x3c/script>',
      ].join("\n"),
    ),
  );

  // Vanilla consumer: every registry snippet verbatim under src/examples/
  // (compiled and mounted by the Vite entry), plus one typed check per spec
  // that calls the factory with the registry example. Options are typed
  // from the factory signature: no casts, no empty-object placeholders.
  writeConsumerScaffold(vanillaDir, "vanilla", map, versions);
  const vanillaImports = [];
  for (const spec of specs) {
    const factory = `create${spec.name}`;
    writeFile(
      vanillaDir,
      `src/examples/${spec.name}.js`,
      unwrapSnippet(generateSnippet(spec, "vanilla")),
    );
    vanillaImports.push(`import './examples/${spec.name}.js';`);
    writeFile(
      vanillaDir,
      `src/check/${spec.name}.ts`,
      [
        `import { ${factory} } from '@zpyoung/quirk-vanilla';`,
        "",
        `const options: Parameters\x3ctypeof ${factory}>[0] = ${JSON.stringify(spec.example ?? {})};`,
        `const handle = ${factory}(options);`,
        "handle.destroy();",
        "",
      ].join("\n"),
    );
  }
  writeFile(vanillaDir, "src/main.js", [...vanillaImports, ""].join("\n"));
  writeFile(
    vanillaDir,
    "tsconfig.check.json",
    `${JSON.stringify(
      {
        compilerOptions: {
          target: "ES2022",
          lib: ["ES2023", "DOM", "DOM.Iterable"],
          module: "ESNext",
          moduleResolution: "Bundler",
          strict: true,
        },
        include: ["src/check"],
      },
      null,
      2,
    )}\n`,
  );
  writeFile(
    vanillaDir,
    "vite.config.ts",
    "import { defineConfig } from 'vite';\n\nexport default defineConfig({ base: '/vanilla/', publicDir: false, build: { outDir: 'dist' } });\n",
  );
  writeFile(
    vanillaDir,
    "index.html",
    page(
      "Quirk UI - vanilla consumer",
      [
        '\x3cmain id="root" class="q-ui">\x3c/main>',
        '\x3cscript type="module" src="/src/main.js">\x3c/script>',
      ].join("\n"),
    ),
  );

  // Static consumer: shipped vanilla/dist assets beside the html snippet page.
  fs.rmSync(staticDir, { recursive: true, force: true });
  fs.mkdirSync(staticDir, { recursive: true });
  const extracted = extractTarball(
    map.get("@zpyoung/quirk-vanilla"),
    path.join(workDir, "extracted", "vanilla"),
  );
  const distDir = path.join(extracted, "dist");
  if (
    !fs.existsSync(path.join(distDir, "quirk.js")) ||
    !fs.existsSync(path.join(distDir, "quirk.css"))
  ) {
    throw new Error(
      "@zpyoung/quirk-vanilla archive does not ship dist/quirk.js and dist/quirk.css",
    );
  }
  fs.cpSync(distDir, staticDir, { recursive: true });
  for (const spec of specs) {
    writeFile(
      staticDir,
      `${spec.name}.html`,
      unwrapSnippet(generateSnippet(spec, "html")),
    );
  }
  writeFile(
    staticDir,
    "index.html",
    unwrapSnippet(generateSnippet(single, "html")),
  );
  return {
    reactDir,
    vanillaDir,
    staticDir,
    extractedDir: path.join(workDir, "extracted"),
    single,
    specNames: specs.map((s) => s.name),
    map,
  };
}

/**
 * Isolated-consumer scaffold gate: exact package names and direct quirk
 * dependencies per kind, pnpm overrides pinning all four packed tarballs,
 * no workspace/link specifiers, tsconfig paths, vite aliases or suppressed
 * type checks, and one written example (plus typed vanilla check) per spec.
 */
export function auditConsumerScaffold(workDir, registry = null) {
  const violations = [];
  const expectedDeps = {
    react: ["@zpyoung/quirk-core", "@zpyoung/quirk-css", "@zpyoung/quirk-ui"],
    vanilla: [
      "@zpyoung/quirk-core",
      "@zpyoung/quirk-css",
      "@zpyoung/quirk-vanilla",
    ],
  };
  for (const kind of ["react", "vanilla"]) {
    const dir = path.join(workDir, `${kind}-consumer`);
    const at = `${kind}-consumer`;
    let pkg;
    try {
      pkg = JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8"));
    } catch {
      violations.push(`${at}: missing or unreadable package.json`);
      continue;
    }
    if (pkg.name !== `quirk-release-${kind}-consumer`)
      violations.push(
        `${at}: package name must be "quirk-release-${kind}-consumer", got "${pkg.name}"`,
      );
    const deps = Object.keys(pkg.dependencies ?? {})
      .filter((n) => EXPECTED_PACKAGES.includes(n))
      .sort();
    if (JSON.stringify(deps) !== JSON.stringify([...expectedDeps[kind]].sort()))
      violations.push(
        `${at}: direct @zpyoung dependencies must be exactly ${expectedDeps[kind].join(", ")}, got ${deps.join(", ") || "(none)"}`,
      );
    const overrides = pkg.pnpm?.overrides ?? {};
    for (const name of EXPECTED_PACKAGES) {
      const target = overrides[name];
      if (
        typeof target !== "string" ||
        !target.startsWith("file:") ||
        !target.endsWith(".tgz")
      )
        violations.push(
          `${at}: pnpm override for "${name}" must be the packed tarball file: dependency`,
        );
      else if (!fs.existsSync(target.slice("file:".length)))
        violations.push(
          `${at}: pnpm override tarball for "${name}" does not exist: ${target}`,
        );
    }
    for (const extra of Object.keys(overrides))
      if (!EXPECTED_PACKAGES.includes(extra))
        violations.push(`${at}: unexpected pnpm override "${extra}"`);
    const raw = fs.readFileSync(path.join(dir, "package.json"), "utf8");
    if (/["'](?:workspace|link):/.test(raw))
      violations.push(`${at}: package.json uses a workspace/link specifier`);
    const tsRel = kind === "react" ? "tsconfig.json" : "tsconfig.check.json";
    try {
      const ts = JSON.parse(fs.readFileSync(path.join(dir, tsRel), "utf8"));
      if (ts.compilerOptions?.paths)
        violations.push(
          `${at}: ${tsRel} must not define path aliases into the monorepo`,
        );
      if (ts.compilerOptions?.skipLibCheck === true)
        violations.push(
          `${at}: ${tsRel} must not suppress library type errors (skipLibCheck)`,
        );
      if (ts.compilerOptions?.strict !== true)
        violations.push(`${at}: ${tsRel} must retain strict type checking`);
      const lib = ts.compilerOptions?.lib;
      const requiredLib = ["ES2023", "DOM", "DOM.Iterable"];
      if (
        !Array.isArray(lib) ||
        requiredLib.some((name) => !lib.includes(name))
      )
        violations.push(
          `${at}: ${tsRel} must set lib to ES2023, DOM and DOM.Iterable (@internationalized/number needs Intl.NumberRangeFormatPart)`,
        );
    } catch {
      violations.push(`${at}: missing or unreadable ${tsRel}`);
    }
    try {
      const viteText = fs.readFileSync(
        path.join(dir, "vite.config.ts"),
        "utf8",
      );
      if (viteText.includes("alias"))
        violations.push(
          `${at}: vite.config.ts must not define aliases into the monorepo`,
        );
      const expectedBase = kind === "react" ? "/react/" : "/vanilla/";
      if (!viteText.includes(`base: '${expectedBase}'`))
        violations.push(
          `${at}: vite.config.ts must set base to '${expectedBase}' so built assets load from the ${expectedBase} mount point`,
        );
    } catch {
      violations.push(`${at}: missing vite.config.ts`);
    }
    if (registry) {
      const exDir = path.join(dir, "src", "examples");
      const files = fs.existsSync(exDir) ? fs.readdirSync(exDir) : [];
      for (const spec of registry) {
        const want = kind === "react" ? `${spec.name}.tsx` : `${spec.name}.js`;
        if (!files.includes(want))
          violations.push(`${at}: missing compiled example ${want}`);
        if (
          kind === "vanilla" &&
          !fs.existsSync(path.join(dir, "src", "check", `${spec.name}.ts`))
        )
          violations.push(
            `${at}: missing typed check src/check/${spec.name}.ts`,
          );
      }
    }
  }
  return violations;
}

/** Clean offline-capable install of the packed tarballs (pnpm store preferred, no workspace). */
export function installConsumer(dir, { offline = false } = {}) {
  const args = [
    "install",
    "--ignore-workspace",
    "--no-frozen-lockfile",
    "--strict-peer-dependencies=false",
  ];
  args.push(offline ? "--offline" : "--prefer-offline");
  pnpm(args, { cwd: dir }, `install in ${path.basename(dir)}`);
}

export function installConsumers(workDir, opts = {}) {
  installConsumer(path.join(workDir, "react-consumer"), opts);
  installConsumer(path.join(workDir, "vanilla-consumer"), opts);
}

/** Installed tree must contain no React runtime, JSX runtime or lucide-react. */
export function assertNoFrameworkInConsumer(dir) {
  const violations = [];
  const nm = path.join(dir, "node_modules");
  if (!fs.existsSync(nm))
    return [`${dir}: node_modules missing (consumer was not installed)`];
  const bannedExact = new Set(["react", "react-dom", "lucide-react"]);
  for (const name of bannedExact) {
    if (fs.existsSync(path.join(nm, name)))
      violations.push(`${dir}: forbidden package "${name}" is installed`);
  }
  const pnpmDir = path.join(nm, ".pnpm");
  if (fs.existsSync(pnpmDir)) {
    for (const entry of fs.readdirSync(pnpmDir)) {
      if (
        /^(react|react-dom|react\+|lucide-react|@zag-js\+react)/.test(entry) ||
        entry.includes("+react@") ||
        entry.includes("jsx-runtime")
      ) {
        violations.push(
          `${dir}: forbidden package in dependency graph: ${entry}`,
        );
      }
    }
  }
  const uiPkg = path.join(nm, "@zpyoung", "quirk-ui", "package.json");
  if (fs.existsSync(uiPkg))
    violations.push(
      `${dir}: @zpyoung/quirk-ui must not be installed in the framework-free consumer`,
    );
  for (const pkgName of [
    "quirk-core",
    "quirk-css",
    "quirk-vanilla",
    "quirk-ui",
  ]) {
    const pkgFile = path.join(nm, "@zpyoung", pkgName, "package.json");
    if (!fs.existsSync(pkgFile)) continue;
    const text = fs.readFileSync(pkgFile, "utf8");
    if (text.includes('"workspace:') || text.includes('"link:'))
      violations.push(
        `${dir}: installed @zpyoung/${pkgName} still references a workspace path`,
      );
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch {
      violations.push(
        `${dir}: installed @zpyoung/${pkgName}/package.json is unreadable`,
      );
      continue;
    }
    if (parsed.name !== `@zpyoung/${pkgName}`)
      violations.push(
        `${dir}: installed package at @zpyoung/${pkgName} is named "${parsed.name}"`,
      );
  }
  return violations;
}

function bin(dir, name) {
  const file = path.join(dir, "node_modules", ".bin", name);
  if (!fs.existsSync(file))
    throw new Error(`${file} missing (consumer install incomplete)`);
  return file;
}

/** Runnable compilation: type-check then bundle each npm consumer. */
export function buildConsumers(workDir) {
  const reactDir = path.join(workDir, "react-consumer");
  const vanillaDir = path.join(workDir, "vanilla-consumer");
  runCommand(bin(reactDir, "tsc"), ["--noEmit"], {
    cwd: reactDir,
    label: "react consumer typecheck",
  });
  runCommand(bin(reactDir, "vite"), ["build"], {
    cwd: reactDir,
    label: "react consumer build",
  });
  runCommand(bin(vanillaDir, "tsc"), ["-p", "tsconfig.check.json"], {
    cwd: vanillaDir,
    label: "vanilla consumer typecheck",
  });
  runCommand(bin(vanillaDir, "vite"), ["build"], {
    cwd: vanillaDir,
    label: "vanilla consumer build",
  });
}

function measureDirFiles(files, label = "bundle") {
  if (!files?.length)
    throw new Error(
      `measure ${label}: no files to measure; refusing to report a 0-byte measurement`,
    );
  let sizeBytes = 0;
  let gzipBytes = 0;
  for (const file of files) {
    if (!fs.existsSync(file))
      throw new Error(`measure ${label}: missing measured file ${file}`);
    const data = fs.readFileSync(file);
    if (!data.length)
      throw new Error(`measure ${label}: measured file is empty: ${file}`);
    sizeBytes += data.length;
    gzipBytes += gzipSize(data);
  }
  return { sizeBytes, gzipBytes, files: files.map((f) => path.basename(f)) };
}

/** Fail on missing/empty/zero measurements so a bundle-filter miss cannot pass as 0 bytes. */
export function assertNonEmptyMeasurements(measurements) {
  for (const key of [
    "singleControl",
    "interactive",
    "standaloneBundle",
    "stylesCss",
  ]) {
    const m = measurements?.[key];
    if (
      !m ||
      !Array.isArray(m.files) ||
      !m.files.length ||
      !(m.sizeBytes > 0) ||
      !(m.gzipBytes > 0)
    )
      throw new Error(
        `measure ${key}: missing or empty measurement, got ${JSON.stringify(m ?? null)}`,
      );
  }
  return measurements;
}

function listJsFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  const out = [];
  const walk = (d) => {
    for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (
        entry.name.endsWith(".js") ||
        entry.name.endsWith(".mjs") ||
        entry.name.endsWith(".cjs")
      )
        out.push(full);
    }
  };
  walk(dir);
  return out.sort();
}

/** Build single-control and interactive library entries; measure all bundles. */
export function measureBundles({ workDir, registry, map }) {
  const reactDir = path.join(workDir, "react-consumer");
  const single = pickSpec(registry, ["Button"]);
  const interactive = pickInteractiveSpec(registry);
  writeFile(
    reactDir,
    "src/measure-single.ts",
    `export { ${single.name} } from '@zpyoung/quirk-ui';\n`,
  );
  writeFile(
    reactDir,
    "src/measure-interactive.ts",
    `export { ${single.name}, ${interactive.name} } from '@zpyoung/quirk-ui';\n`,
  );
  const editor = (registry ?? []).find((s) => s.name === "RichTextEditor");
  if (editor)
    writeFile(
      reactDir,
      "src/measure-editor.ts",
      `export { ${editor.name} } from '@zpyoung/quirk-ui';\n`,
    );
  // Production sizes only: measure bundles are minified, and a small
  // plugin records each chunk module graph so machine/engine leakage can
  // be asserted on module ids rather than bundle text.
  writeFile(
    reactDir,
    "vite.measure.mjs",
    [
      "import { defineConfig } from 'vite';",
      "import fs from 'node:fs';",
      "",
      "const graphPlugin = {",
      "  name: 'quirk-measure-graph',",
      "  generateBundle(_options, bundle) {",
      "    const chunks = [];",
      "    for (const [fileName, chunk] of Object.entries(bundle)) {",
      "      if (chunk.type !== 'chunk') continue;",
      "      chunks.push({",
      "        fileName,",
      "        isEntry: Boolean(chunk.isEntry),",
      "        isDynamicEntry: Boolean(chunk.isDynamicEntry),",
      "        imports: chunk.imports ?? [],",
      "        dynamicImports: chunk.dynamicImports ?? [],",
      "        modules: Object.keys(chunk.modules ?? {}),",
      "      });",
      "    }",
      "    if (process.env.MEASURE_GRAPH)",
      "      fs.writeFileSync(process.env.MEASURE_GRAPH, JSON.stringify(chunks));",
      "  },",
      "};",
      "",
      "export default defineConfig({",
      "  plugins: [graphPlugin],",
      "  publicDir: false,",
      "  build: {",
      "    minify: 'esbuild',",
      "    outDir: process.env.MEASURE_OUT,",
      "    lib: { entry: process.env.MEASURE_ENTRY, formats: ['es'], fileName: () => 'bundle.js' },",
      "    rollupOptions: { external: ['react', 'react-dom', 'react/jsx-runtime', 'react-dom/client'] },",
      "  },",
      "});",
      "",
    ]
      .join("\n")
      .replace(/&gt;/g, ">"),
  );
  const buildEntry = (entry, outDir) => {
    const graphFile = path.join(
      reactDir,
      `measure-graph-${entry.replace(/[^A-Za-z0-9-]/g, "-")}.json`,
    );
    runCommand(
      bin(reactDir, "vite"),
      ["build", "--config", "vite.measure.mjs"],
      {
        cwd: reactDir,
        env: {
          MEASURE_ENTRY: path.join(reactDir, "src", entry),
          MEASURE_OUT: outDir,
          MEASURE_GRAPH: graphFile,
        },
        label: `measure ${entry}`,
      },
    );
    const outFull = path.join(reactDir, outDir);
    const files = listJsFiles(outFull);
    if (!files.some((f) => path.basename(f) === "bundle.js")) {
      const found = fs.existsSync(outFull)
        ? fs.readdirSync(outFull).join(", ") || "(empty)"
        : "(missing)";
      throw new Error(
        `measure ${entry}: expected Vite to emit bundle.js in ${outDir}, found: ${found}`,
      );
    }
    if (!fs.existsSync(graphFile))
      throw new Error(
        `measure ${entry}: chunk module graph was not written to ${graphFile}`,
      );
    return { files, graph: JSON.parse(fs.readFileSync(graphFile, "utf8")) };
  };
  const singleBuilt = buildEntry("measure-single.ts", "dist-measure-single");
  const interactiveBuilt = buildEntry(
    "measure-interactive.ts",
    "dist-measure-interactive",
  );
  const editorBuilt = editor
    ? buildEntry("measure-editor.ts", "dist-measure-editor")
    : null;
  const singleFiles = singleBuilt.files;
  const interactiveFiles = interactiveBuilt.files;
  const readAll = (files) =>
    files.map((f) => fs.readFileSync(f, "utf8")).join("\n");
  const allNames = (registry ?? []).map((s) => s.name);
  const leakage = {
    singleControl: scanComponentLeakage(
      readAll(singleFiles),
      [single.name, "QuirkProvider"],
      allNames,
    ),
    interactive: scanComponentLeakage(
      readAll(interactiveFiles),
      [single.name, interactive.name, "QuirkProvider"],
      allNames,
    ),
    singleControlGraph: auditSingleControlGraph(singleBuilt.graph),
    editorLazy: editorBuilt ? auditLazyEditorGraph(editorBuilt.graph) : [],
    editorLazyChunks: editorBuilt ? lazyEngineChunks(editorBuilt.graph) : [],
  };
  const vanillaPkg = extractTarball(
    map.get("@zpyoung/quirk-vanilla"),
    path.join(workDir, "extracted", "vanilla-measure"),
  );
  const standaloneFile = path.join(vanillaPkg, "dist", "quirk.js");
  const uiPkg = extractTarball(
    map.get("@zpyoung/quirk-ui"),
    path.join(workDir, "extracted", "ui-measure"),
  );
  const stylesFile = path.join(uiPkg, "dist", "styles.css");
  const measurements = {
    singleControl: measureDirFiles(singleFiles, "singleControl"),
    interactive: measureDirFiles(interactiveFiles, "interactive"),
    standaloneBundle: measureDirFiles([standaloneFile], "standaloneBundle"),
    stylesCss: measureDirFiles([stylesFile], "stylesCss"),
  };
  assertNonEmptyMeasurements(measurements);
  return {
    measurements,
    leakage,
    single: single.name,
    interactive: interactive.name,
  };
}

/** Record measured baselines and reset limits to 125% of baseline. Review before committing. */
export function updateBudgets(
  measurements,
  budgetsFile = path.join(ROOT, "scripts", "budgets.json"),
) {
  const budgets = loadBudgets(budgetsFile);
  budgets.baselines = budgets.baselines ?? {};
  budgets.limits = budgets.limits ?? {};
  for (const [key, measured] of Object.entries(measurements)) {
    budgets.baselines[key] = {
      sizeBytes: measured.sizeBytes,
      gzipBytes: measured.gzipBytes,
    };
    budgets.limits[key] = {
      maxBytes: Math.ceil(measured.sizeBytes * 1.25),
      maxGzipBytes: Math.ceil(measured.gzipBytes * 1.25),
    };
  }
  fs.writeFileSync(budgetsFile, `${JSON.stringify(budgets, null, 2)}\n`);
  return budgets;
}

export async function runRelease({
  root = ROOT,
  skipBuild = false,
  skipBrowser = false,
  offline = false,
  updateBudgetFile = false,
  workDir = null,
  keepWorkDir = false,
} = {}) {
  const violations = [];
  const warnings = [];
  const tarballs = ensurePacked({ root, skipBuild });
  const map = tarballMap(tarballs);
  const tarballAudit = auditTarballs(path.join(root, "artifacts"));
  violations.push(...tarballAudit.violations);
  warnings.push(...tarballAudit.warnings);
  const sourceAudit = auditSources(root);
  violations.push(...sourceAudit.violations);
  warnings.push(...sourceAudit.warnings);
  const registry = await loadRegistry(root);
  const coverage = await loadCoverage(root, registry);
  violations.push(...auditRegistryCoverage(registry, coverage));
  violations.push(...(await auditSnippets(registry)));

  const createdTemp = !workDir;
  const effectiveWorkDir =
    workDir ?? fs.mkdtempSync(path.join(os.tmpdir(), "quirk-release-"));
  const consumers = await createConsumers({
    workDir: effectiveWorkDir,
    tarballs: map,
    registry,
    root,
  });
  violations.push(...auditConsumerScaffold(effectiveWorkDir, registry));
  let measurements = {};
  let leakage = {
    singleControl: [],
    interactive: [],
    singleControlGraph: [],
    editorLazy: [],
    editorLazyChunks: [],
  };
  if (!violations.length) {
    installConsumers(effectiveWorkDir, { offline });
    violations.push(...assertNoFrameworkInConsumer(consumers.vanillaDir));
    buildConsumers(effectiveWorkDir);
    ({ measurements, leakage } = measureBundles({
      workDir: effectiveWorkDir,
      registry,
      map,
    }));
    violations.push(
      ...checkBudgets(
        measurements,
        loadBudgets(path.join(root, "scripts", "budgets.json")),
      ),
    );
    if (leakage.singleControl.length)
      violations.push(
        `single-control bundle leaks other components (unused code not tree-shaken): ${leakage.singleControl.join(", ")}`,
      );
    if (leakage.interactive.length)
      violations.push(
        `interactive bundle leaks other components (unused code not tree-shaken): ${leakage.interactive.join(", ")}`,
      );
    violations.push(...(leakage.singleControlGraph ?? []));
    violations.push(...(leakage.editorLazy ?? []));
    if (updateBudgetFile)
      updateBudgets(measurements, path.join(root, "scripts", "budgets.json"));
  }

  const report = {
    generatedAt: new Date().toISOString(),
    tarballs: tarballs.map((t) => path.basename(t)),
    components: registry.map((s) => s.name),
    measurements,
    leakage,
    warnings,
    violations,
    workDir: effectiveWorkDir,
  };
  const reportFile = path.join(root, "artifacts", "release-report.json");
  fs.writeFileSync(reportFile, `${JSON.stringify(report, null, 2)}\n`);

  if (!violations.length && !skipBrowser) {
    pnpm(
      [
        "exec",
        "playwright",
        "test",
        "tests/release.spec.ts",
        "--grep",
        "browser:",
        "--timeout=900000",
        "--workers=1",
      ],
      {
        cwd: root,
        env: {
          QUIRK_RELEASE_WORKDIR: effectiveWorkDir,
          QUIRK_RELEASE_CONSUMERS_READY: "1",
          // Measurements/leakage measured above are handed over via the
          // report so the browser suite does not re-bundle to re-measure.
          QUIRK_RELEASE_REPORT: reportFile,
        },
      },
      "browser verification (playwright tests/release.spec.ts)",
    );
  }
  if (createdTemp && !keepWorkDir && !violations.length)
    fs.rmSync(effectiveWorkDir, { recursive: true, force: true });
  if (violations.length) {
    throw new Error(
      `release rehearsal failed with ${violations.length} violation(s); report: ${reportFile}; workDir kept at ${effectiveWorkDir}\n${violations.map((v) => `  - ${v}`).join("\n")}`,
    );
  }
  return report;
}

const isMain =
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  const arg = (name) =>
    process.argv
      .find((a) => a.startsWith(`${name}=`))
      ?.split("=")
      .slice(1)
      .join("=");
  runRelease({
    skipBuild: process.argv.includes("--skip-build"),
    skipBrowser: process.argv.includes("--skip-browser"),
    offline: process.argv.includes("--offline"),
    updateBudgetFile: process.argv.includes("--update-budgets"),
    keepWorkDir: process.argv.includes("--keep-workdir"),
    workDir: arg("--workdir"),
  })
    .then((report) => {
      console.log(
        `release rehearsal ok: ${report.tarballs.length} archives, ${report.components.length} components`,
      );
      for (const [key, m] of Object.entries(report.measurements))
        console.log(`  ${key}: ${m.sizeBytes} bytes (${m.gzipBytes} gzip)`);
    })
    .catch((e) => {
      console.error(e?.message ?? e);
      process.exit(1);
    });
}
