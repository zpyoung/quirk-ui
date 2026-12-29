// Release audit helpers: registry coverage, framework leakage, CSS/asset
// resolution, packed-tarball inspection and size-budget checks.
// Pure helpers take plain data so tests can exercise negative fixtures
// (missing vanilla export, bad font URL, inaccessible example, React in the
// vanilla graph) without touching the real packages.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { fileURLToPath, pathToFileURL } from "node:url";

export const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
export const BASELINE_COMPONENTS = [
  "Stack",
  "Inline",
  "Card",
  "Heading",
  "Button",
  "Badge",
  "Alert",
  "Avatar",
  "Sidebar",
  "NavItem",
  "InboxRow",
  "TextField",
  "SelectField",
  "Switch",
  "SegmentedControl",
  "Metric",
  "Table",
  "AreaChart",
  "Workflow",
  "QuirkProvider",
];
export const EXPECTED_PACKAGES = [
  "@zpyoung/quirk-core",
  "@zpyoung/quirk-css",
  "@zpyoung/quirk-ui",
  "@zpyoung/quirk-vanilla",
];
/** Assets every packed archive must ship, whether or not exports mention them. */
export const REQUIRED_SHIPPED_FILES = {
  "@zpyoung/quirk-core": ["dist/index.js", "dist/index.d.ts"],
  "@zpyoung/quirk-css": ["dist/quirk.css"],
  "@zpyoung/quirk-ui": ["dist/styles.css"],
  "@zpyoung/quirk-vanilla": ["dist/quirk.js", "dist/quirk.css"],
};
export const FRAMEWORK_FREE_PACKAGES = new Set([
  "@zpyoung/quirk-core",
  "@zpyoung/quirk-css",
  "@zpyoung/quirk-vanilla",
]);
export const FORBIDDEN_DEPENDENCIES = [
  "react",
  "react-dom",
  "lucide-react",
  "@zag-js/react",
];
export const FORBIDDEN_IMPORTS = [
  "react",
  "react-dom",
  "react/jsx-runtime",
  "react-dom/client",
  "lucide-react",
  "@zag-js/react",
];
const ADAPTER_PACKAGES = new Set(["@zag-js/react", "@zag-js/vanilla"]);
const REQUIRED_ASSERTIONS = ["render", "a11y", "visual", "cleanup"];
const NAME_KEY =
  /^(aria-label|ariaLabel|label|name|title|heading|caption|children|text|alt)$/i;

const escapeRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const FORBIDDEN_IMPORT_RE = new RegExp(
  `\\b(?:from|import|require\\s*\\()\\s*['"](${FORBIDDEN_IMPORTS.map(escapeRegExp).join("|")})(?:['"/]|$)`,
  "g",
);

/** Violations for React/JSX/lucide imports or a client directive in `text`. */
export function findFrameworkLeakage(text, where = "input") {
  const violations = [];
  const source = String(text ?? "");
  for (const match of source.matchAll(FORBIDDEN_IMPORT_RE)) {
    violations.push(
      `${where}: forbidden framework import "${match[1]}" in framework-free graph`,
    );
  }
  if (/['"]use client['"]/.test(source)) {
    violations.push(
      `${where}: "use client" directive leaked into framework-free graph`,
    );
  }
  return violations;
}

export function collectImportSpecifiers(text) {
  const specifiers = new Set();
  const re = /\b(?:from|import)\s*(?:\(\s*)?['"]([^'"]+)['"]/g;
  for (const match of String(text ?? "").matchAll(re)) specifiers.add(match[1]);
  return specifiers;
}

/**
 * CSS must be flattenable for static serving: no external or root-absolute
 * font/asset URLs and no bare-package @imports. Relative url() targets are
 * checked against `fileExists` when supplied (packed-tarball file set).
 */
export function auditCss(text, where = "css", fileExists = null) {
  const violations = [];
  const source = String(text ?? "");
  for (const match of source.matchAll(
    /@import\s+(?:url\(\s*)?(['"])([^'"]+)\1/g,
  )) {
    const target = match[2];
    if (!target.startsWith("./") && !target.startsWith("../")) {
      violations.push(
        `${where}: @import "${target}" is not a relative path (CSS is shipped flattened)`,
      );
    }
  }
  for (const match of source.matchAll(/url\(\s*(['"]?)([^)'"]+)\1\s*\)/g)) {
    const url = match[2].trim();
    if (!url || url.startsWith("data:") || url.startsWith("#")) continue;
    if (/^(https?:)?\/\//i.test(url)) {
      violations.push(
        `${where}: external asset URL "${url}" (fonts/assets must be bundled with relative URLs)`,
      );
    } else if (url.startsWith("/")) {
      violations.push(
        `${where}: root-absolute asset URL "${url}" breaks static serving from any path`,
      );
    } else if (fileExists && !fileExists(url.split(/[?#]/)[0])) {
      violations.push(`${where}: unresolved relative asset URL "${url}"`);
    }
  }
  return violations;
}

/** Words that can introduce an accessible-name source in a contract sentence. */
const NAME_SOURCE_WORD =
  /\b(?:label|name|aria-label|heading|caption|title|text|content)\b/i;

const hasTextValue = (value) => {
  if (typeof value === "string") return value.trim() !== "";
  if (Array.isArray(value)) return value.some(hasTextValue);
  if (value && typeof value === "object")
    return Object.values(value).some(hasTextValue);
  return false;
};

const specIsInteractive = (spec) =>
  Boolean(spec?.events && Object.keys(spec.events).length > 0) ||
  (Array.isArray(spec?.methods) && spec.methods.includes("focus")) ||
  Object.keys(spec?.props ?? {}).some((key) =>
    /^(?:onClick|onKeyDown|onKeyUp|onChange|onInput|onPressedChange)$/.test(
      key,
    ),
  );

/**
 * Decorative by design: the contract explicitly exposes no accessible name
 * (aria-hidden ornament, separator, ...) and the component is not
 * interactive. Interactive components can never claim this exemption.
 */
function declaresDecorativeNoName(spec) {
  if (specIsInteractive(spec)) return false;
  const text = String(spec?.accessibility ?? "").toLowerCase();
  if (!text) return false;
  const noName =
    /\bno accessible name\b|\bwithout an? accessible name\b|\bdoes not (?:have|expose|carry) an? accessible name\b|\bno semantics\b[^.]*\baccessible name\b/.test(
      text,
    );
  const decorative =
    /\bdecorative\b/.test(text) &&
    /\baria-hidden\b|\bno accessible name\b|\bhidden from\b|\bpresentational\b|\bno semantics\b/.test(
      text,
    );
  return noName || decorative;
}

/**
 * Plain pass-through containers (Stack, Card, ...): no semantics of their
 * own and descendants keep their own names. The contract is valid, but the
 * example must still show descendant content, which the generic name check
 * (children/text) enforces.
 */
function declaresPlainContainer(spec) {
  if (specIsInteractive(spec)) return false;
  const text = String(spec?.accessibility ?? "").toLowerCase();
  return (
    /\bplain\s+(?:[a-z-]+\s+)?(?:div|span|section|article|header|footer|main|nav|figure|figcaption|ul|ol|li|element|block|container)\b/.test(
      text,
    ) &&
    /\bno (?:added )?semantics\b|\badds no semantics\b|\bchildren keep their own\b|\bdescendants keep their own\b/.test(
      text,
    )
  );
}

/**
 * Components whose accessible name comes from one specific, meaningful
 * source. Only that source counts for them: a look-alike prop (a form
 * `name`, a root `title` attribute, panel body text) is not the name.
 * Collections require the field on every entry (each Accordion trigger,
 * Timeline event and Splitter pane is named); plain containers require
 * named descendant content via `children`.
 */
const MEANINGFUL_NAME_SOURCES = {
  Calendar: {
    field: "label",
    contract: /\blabel(?:led|labeled|ling|s)?\b/i,
  },
  Accordion: {
    collection: "items",
    field: "title",
    contract: /\b(?:items?\s*\.\s*title|title|trigger)\b/i,
  },
  Timeline: {
    collection: "items",
    field: "heading",
    contract: /\bheading\b/i,
  },
  Splitter: {
    collection: "panels",
    field: "label",
    contract: /\blabels?\b/i,
  },
  Box: { field: "children", plainContainer: true },
  Container: { field: "children", plainContainer: true },
  Flex: { field: "children", plainContainer: true },
};

/** Contract check for a mapped name source; null when the spec is unmapped. */
function contractNamesMeaningfulSource(spec) {
  const source = MEANINGFUL_NAME_SOURCES[spec?.name];
  if (!source) return null;
  if (source.plainContainer) return declaresPlainContainer(spec);
  return source.contract.test(String(spec?.accessibility ?? ""));
}

function accessibilityContractNamesSource(spec) {
  const meaningful = contractNamesMeaningfulSource(spec);
  if (meaningful !== null) return meaningful;
  return (
    NAME_SOURCE_WORD.test(spec.accessibility) ||
    declaresDecorativeNoName(spec) ||
    declaresPlainContainer(spec) ||
    Object.keys(spec?.props ?? {}).some((key) =>
      new RegExp(`\\b${escapeRegExp(key)}\\b`).test(spec.accessibility),
    )
  );
}

/**
 * True when the spec example satisfies the accessibility contract: an
 * explicitly decorative no-name component, a generic name/content prop at
 * the top level, or the component-specific string props the contract names
 * as the name source (e.g. InboxRow is named by its sender + subject text,
 * not by a label prop). Nested labels (option rows, table columns) do not
 * count as the component's own name.
 */
export function exampleHasAccessibleName(spec) {
  const example = spec?.example;
  if (!example || typeof example !== "object" || !Object.keys(example).length)
    return false;
  const source = MEANINGFUL_NAME_SOURCES[spec?.name];
  if (source) {
    if (source.collection) {
      const items = example[source.collection];
      return (
        Array.isArray(items) &&
        items.length > 0 &&
        items.every(
          (item) =>
            typeof item?.[source.field] === "string" &&
            item[source.field].trim() !== "",
        )
      );
    }
    if (source.field === "children") return hasTextValue(example.children);
    return (
      typeof example[source.field] === "string" &&
      example[source.field].trim() !== ""
    );
  }
  if (declaresDecorativeNoName(spec)) return true;
  for (const [key, value] of Object.entries(example))
    if (NAME_KEY.test(key) && hasTextValue(value)) return true;
  const accessibility = String(spec?.accessibility ?? "");
  const candidates = Object.keys(spec?.props ?? {}).filter(
    (key) =>
      !NAME_KEY.test(key) &&
      /^string\b/.test(String(spec.props[key] ?? "").trim()) &&
      new RegExp(`\\b${escapeRegExp(key)}\\b`).test(accessibility),
  );
  return (
    candidates.length > 0 &&
    candidates.every(
      (key) => typeof example[key] === "string" && example[key].trim() !== "",
    )
  );
}

const toSet = (v) => new Set(v ?? []);

/** Per-spec contract checks. `coverage` may hold react/vanilla/html name sets. */
export function auditSpec(spec, coverage = null) {
  const violations = [];
  const name = spec?.name ?? "unknown";
  const at = `[${name}]`;
  if (!/^[A-Z][A-Za-z0-9]*$/.test(name))
    violations.push(`${at}: spec name must be PascalCase`);
  if (!spec?.description?.trim()) violations.push(`${at}: missing description`);
  if (!Array.isArray(spec?.parts) || !spec.parts.includes("root"))
    violations.push(`${at}: parts must include "root"`);
  if (!spec?.accessibility?.trim())
    violations.push(`${at}: missing accessibility contract`);
  else if (!accessibilityContractNamesSource(spec))
    violations.push(
      `${at}: accessibility contract must name the accessible-name source (or explicitly declare a decorative/no-name or plain-container contract)`,
    );
  const assertions = new Set(spec?.assertions ?? []);
  for (const required of REQUIRED_ASSERTIONS)
    if (!assertions.has(required))
      violations.push(`${at}: missing required assertion "${required}"`);
  if (
    !spec?.example ||
    typeof spec.example !== "object" ||
    !Object.keys(spec.example).length
  )
    violations.push(`${at}: missing example`);
  else if (!exampleHasAccessibleName(spec))
    violations.push(
      `${at}: example has no accessible name (label/name/title/children/heading/caption, the props the contract names as its source, or an explicit decorative/no-name contract)`,
    );
  const targets = new Set(spec?.targets ?? ["react", "vanilla", "html"]);
  for (const target of ["react", "vanilla", "html"]) {
    if (!targets.has(target))
      violations.push(`${at}: shipped spec must include target "${target}"`);
  }
  if (coverage) {
    if (coverage.react && !toSet(coverage.react).has(name))
      violations.push(`${at}: missing React export "${name}"`);
    const vanilla = toSet(coverage.vanilla);
    const factories = toSet(coverage.factories);
    if (
      coverage.vanilla &&
      !vanilla.has(`create${name}`) &&
      !factories.has(name)
    )
      violations.push(`${at}: missing vanilla export "create${name}"`);
    if (coverage.html && targets.has("html") && !toSet(coverage.html).has(name))
      violations.push(
        `${at}: missing HTML coverage (data-q-component="${name}" snippet)`,
      );
  }
  return violations;
}

/** Registry gate: every baseline component present, every spec fully covered. */
export function auditRegistryCoverage(
  specs,
  coverage = null,
  { baseline = BASELINE_COMPONENTS } = {},
) {
  const violations = [];
  if (!Array.isArray(specs) || !specs.length)
    return ["registry: no component specs found in built @zpyoung/quirk-core"];
  const seen = new Set();
  for (const spec of specs) {
    if (seen.has(spec?.name))
      violations.push(`registry: duplicate spec "${spec.name}"`);
    seen.add(spec?.name);
    violations.push(...auditSpec(spec, coverage));
  }
  for (const name of baseline) {
    if (!seen.has(name))
      violations.push(
        `registry: baseline component "${name}" is missing (19 baseline components + QuirkProvider must ship)`,
      );
  }
  return violations;
}

/** Packed package.json rules: no workspace:/link: specifiers; framework-free packages stay clean. */
export function auditPackageJson(pkg, { frameworkFree = false } = {}) {
  const violations = [];
  const name = pkg?.name ?? "package";
  const deps = {
    ...(pkg?.dependencies ?? {}),
    ...(pkg?.peerDependencies ?? {}),
    ...(pkg?.optionalDependencies ?? {}),
  };
  for (const [dep, spec] of Object.entries(deps)) {
    const range = String(spec);
    if (/^(workspace|link):/.test(range))
      violations.push(
        `${name}: dependency "${dep}" still uses "${range}" in a packed artifact (must be rewritten to a version)`,
      );
    else if (/^file:\//.test(range))
      violations.push(
        `${name}: dependency "${dep}" uses local absolute path "${range}"`,
      );
  }
  if (frameworkFree) {
    for (const dep of FORBIDDEN_DEPENDENCIES) {
      if (deps[dep])
        violations.push(
          `${name}: framework-free package must not depend on "${dep}"`,
        );
    }
  }
  return violations;
}

export function declaredMachines(packages) {
  const declared = new Set();
  for (const pkg of packages ?? []) {
    for (const dep of Object.keys(pkg?.dependencies ?? {})) {
      if (dep.startsWith("@zag-js/") && !ADAPTER_PACKAGES.has(dep))
        declared.add(dep);
    }
  }
  return declared;
}

/**
 * Compare declared @zag-js machine packages with the specifiers actually
 * imported by shipped/source code. Undeclared imports are violations;
 * declared-but-unused machines are returned as `unused` (warnings by
 * default, violations with strictUnused) because packages declare machines
 * for components that land in later releases.
 */
export function auditDeclaredMachines(
  packages,
  usedSpecifiers,
  { strictUnused = false } = {},
) {
  const declared = declaredMachines(packages);
  const used = new Set(
    [...(usedSpecifiers ?? [])].filter(
      (s) => s.startsWith("@zag-js/") && !ADAPTER_PACKAGES.has(s),
    ),
  );
  const violations = [];
  const unused = [];
  for (const dep of used)
    if (!declared.has(dep))
      violations.push(
        `undeclared machine package "${dep}" is imported but not declared as a dependency`,
      );
  for (const dep of declared) {
    if (!used.has(dep)) {
      unused.push(dep);
      if (strictUnused)
        violations.push(
          `declared machine "${dep}" is never imported (unused machine)`,
        );
    }
  }
  return { violations, unused: unused.sort() };
}

export function gzipSize(data) {
  return gzipSync(data).length;
}

export function loadBudgets(file = path.join(ROOT, "scripts", "budgets.json")) {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

/** measurements: { key: { sizeBytes, gzipBytes } }; budgets: { limits: { key: { maxBytes, maxGzipBytes } } } */
export function checkBudgets(measurements, budgets) {
  const violations = [];
  const limits = budgets?.limits ?? budgets ?? {};
  for (const key of Object.keys(measurements ?? {}))
    if (!(key in limits))
      violations.push(`budget ${key}: no limit defined for measured bundle`);
  for (const [key, limit] of Object.entries(limits)) {
    const boundOk = (value) => Number.isFinite(value) && value > 0;
    if (!boundOk(limit?.maxBytes) || !boundOk(limit?.maxGzipBytes)) {
      violations.push(
        `budget ${key}: limit must define positive maxBytes and maxGzipBytes`,
      );
      continue;
    }
    const measured = measurements?.[key];
    if (!measured) {
      violations.push(`budget ${key}: no measurement recorded`);
      continue;
    }
    if (!boundOk(measured.sizeBytes) || !boundOk(measured.gzipBytes)) {
      violations.push(`budget ${key}: measurement must be positive bytes`);
      continue;
    }
    if (measured.sizeBytes > limit.maxBytes)
      violations.push(
        `budget ${key}: ${measured.sizeBytes} bytes exceeds limit ${limit.maxBytes}`,
      );
    if (measured.gzipBytes > limit.maxGzipBytes)
      violations.push(
        `budget ${key}: ${measured.gzipBytes} gzip bytes exceeds limit ${limit.maxGzipBytes}`,
      );
  }
  return violations;
}

/** Component names (quoted) found in a bundle that are not in `allowed`. Used to catch tree-shaking leakage. */
export function scanComponentLeakage(bundleText, allowedNames, allNames) {
  const allowed = toSet(allowedNames);
  const leaked = [];
  for (const name of allNames ?? []) {
    if (allowed.has(name)) continue;
    if (
      bundleText.includes(`"${name}"`) ||
      bundleText.includes(`'${name}'`) ||
      bundleText.includes(`\`${name}\``)
    )
      leaked.push(name);
  }
  return leaked;
}

/** Machine and editor-engine package ids found in bundle module ids. */
export function modulePackages(moduleIds) {
  const machines = new Set();
  const engine = new Set();
  for (const raw of moduleIds ?? []) {
    const id = String(raw).replace(/\\/g, "/");
    for (const m of id.matchAll(/@zag-js\+([a-z0-9-]+)@/g))
      machines.add(`@zag-js/${m[1]}`);
    for (const m of id.matchAll(/\/@zag-js\/([a-z0-9-]+)\//g))
      machines.add(`@zag-js/${m[1]}`);
    for (const m of id.matchAll(/prosemirror\+([a-z-]+)@/g))
      engine.add(`prosemirror-${m[1]}`);
    for (const m of id.matchAll(/\/prosemirror-([a-z-]+)\//g))
      engine.add(`prosemirror-${m[1]}`);
  }
  return { machines: [...machines].sort(), engine: [...engine].sort() };
}

function graphReachability(graph) {
  const chunks = Array.isArray(graph) ? graph : (graph?.chunks ?? []);
  const byName = new Map(chunks.map((c) => [c.fileName, c]));
  const entries = chunks.filter((c) => c.isEntry);
  const closure = (seeds, followDynamic) => {
    const seen = new Set();
    const queue = [...seeds];
    while (queue.length) {
      const name = queue.shift();
      if (!name || seen.has(name)) continue;
      const chunk = byName.get(name);
      if (!chunk) continue;
      seen.add(name);
      queue.push(...(chunk.imports ?? []));
      if (followDynamic) queue.push(...(chunk.dynamicImports ?? []));
    }
    return seen;
  };
  const staticSeen = closure(
    entries.map((c) => c.fileName),
    false,
  );
  const lazySeeds = [];
  for (const name of staticSeen)
    lazySeeds.push(...(byName.get(name)?.dynamicImports ?? []));
  const lazySeen = closure(lazySeeds, false);
  return { byName, entries, staticSeen, lazySeen };
}

function packagesInChunks(byName, names) {
  const modules = [];
  for (const name of names) modules.push(...(byName.get(name)?.modules ?? []));
  return modulePackages(modules);
}

/**
 * A single-control entry must be self-contained: its static or lazy graph
 * may not pull in any other @zag-js machine (the adapter package is not a
 * machine) or the optional editor engine.
 */
export function auditSingleControlGraph(graph) {
  const { byName, entries, staticSeen, lazySeen } = graphReachability(graph);
  if (!entries.length) return ["single-control graph: no entry chunk found"];
  const pkgs = packagesInChunks(byName, new Set([...staticSeen, ...lazySeen]));
  const violations = [];
  const machines = pkgs.machines.filter((m) => !ADAPTER_PACKAGES.has(m));
  if (machines.length)
    violations.push(
      `single-control graph must not include other machines: ${machines.join(", ")}`,
    );
  if (pkgs.engine.length)
    violations.push(
      `single-control graph must not include the editor engine: ${pkgs.engine.join(", ")}`,
    );
  return violations;
}

/**
 * The editor entry must keep the optional ProseMirror engine out of its
 * static graph and load it only from lazy (dynamic) chunks, which must
 * actually be present.
 */
export function auditLazyEditorGraph(graph) {
  const { byName, entries, staticSeen, lazySeen } = graphReachability(graph);
  if (!entries.length) return ["editor graph: no entry chunk found"];
  const violations = [];
  const inEntry = packagesInChunks(byName, staticSeen);
  if (inEntry.engine.length)
    violations.push(
      `editor engine must load from lazy chunks, not the entry graph: ${inEntry.engine.join(", ")}`,
    );
  const lazy = packagesInChunks(byName, lazySeen);
  if (!lazy.engine.length)
    violations.push(
      "editor entry has no lazy engine chunk (prosemirror-* must be dynamically imported)",
    );
  return violations;
}

/** File names of dynamic chunks carrying editor-engine modules. */
export function lazyEngineChunks(graph) {
  const chunks = Array.isArray(graph) ? graph : (graph?.chunks ?? []);
  return chunks
    .filter(
      (c) => c.isDynamicEntry && modulePackages(c.modules ?? []).engine.length,
    )
    .map((c) => c.fileName)
    .sort();
}

export function findTarballs(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".tgz"))
    .sort()
    .map((f) => path.join(dir, f));
}

export function listTarballFiles(tgz) {
  return execFileSync("tar", ["-tzf", tgz], { encoding: "utf8" })
    .split("\n")
    .filter(Boolean);
}

export function readTarFile(tgz, entry) {
  return execFileSync("tar", ["-xzOf", tgz, entry]);
}

export function readTarPackageJson(tgz) {
  return JSON.parse(readTarFile(tgz, "package/package.json").toString("utf8"));
}

export function extractTarball(tgz, destDir) {
  fs.mkdirSync(destDir, { recursive: true });
  execFileSync("tar", ["-xzf", tgz, "-C", destDir], { stdio: "inherit" });
  return path.join(destDir, "package");
}

function exportTargets(pkg) {
  const targets = new Set();
  const walk = (value) => {
    if (typeof value === "string") {
      if (value.startsWith("./")) targets.add(value.slice(2));
    } else if (value && typeof value === "object")
      Object.values(value).forEach(walk);
  };
  walk(pkg?.exports ?? {});
  return targets;
}

/** Inspect packed archives: expected packages, shipped files, leakage, CSS assets. */
export function auditTarballs(dir, { root = ROOT } = {}) {
  const violations = [];
  const warnings = [];
  const packages = new Map();
  for (const tgz of findTarballs(dir)) {
    let pkg;
    try {
      pkg = readTarPackageJson(tgz);
    } catch {
      violations.push(`${tgz}: unreadable package/package.json`);
      continue;
    }
    if (packages.has(pkg.name))
      violations.push(`${pkg.name}: duplicate packed archive`);
    packages.set(pkg.name, {
      path: tgz,
      pkg,
      files: listTarballFiles(tgz),
      usedSpecifiers: new Set(),
    });
  }
  for (const expected of EXPECTED_PACKAGES)
    if (!packages.has(expected))
      violations.push(
        `${expected}: missing packed archive in ${dir} (run pnpm pack:local)`,
      );
  for (const name of packages.keys())
    if (!EXPECTED_PACKAGES.includes(name))
      violations.push(`${name}: unexpected package in artifacts`);
  for (const [name, info] of packages) {
    violations.push(
      ...auditPackageJson(info.pkg, {
        frameworkFree: FRAMEWORK_FREE_PACKAGES.has(name),
      }),
    );
    const fileSet = new Set(info.files.map((f) => f.replace(/^package\//, "")));
    const required = exportTargets(info.pkg);
    for (const rel of REQUIRED_SHIPPED_FILES[name] ?? []) required.add(rel);
    for (const rel of required)
      if (!fileSet.has(rel))
        violations.push(
          `${name}: export target "${rel}" is not shipped in the archive`,
        );
    const frameworkFree = FRAMEWORK_FREE_PACKAGES.has(name);
    for (const file of info.files) {
      if (
        !/\.(js|mjs|d\.ts|css|json)$/.test(file) ||
        file === "package/package.json"
      )
        continue;
      let text;
      try {
        text = readTarFile(info.path, file).toString("utf8");
      } catch {
        continue;
      }
      const rel = file.replace(/^package\//, "");
      for (const s of collectImportSpecifiers(text)) {
        info.usedSpecifiers.add(s);
        if (/^(workspace|link|file):/.test(s))
          violations.push(
            `${name}:${rel}: workspace-only specifier "${s}" shipped in packed artifact`,
          );
      }
      if (frameworkFree)
        violations.push(...findFrameworkLeakage(text, `${name}:${rel}`));
      if (file.endsWith(".css")) {
        const base = path.posix.dirname(rel);
        violations.push(
          ...auditCss(text, `${name}:${rel}`, (url) =>
            fileSet.has(path.posix.normalize(path.posix.join(base, url))),
          ),
        );
      }
      if (root && text.includes(root))
        violations.push(
          `${name}:${rel}: absolute workspace path leaked into packed artifact`,
        );
    }
  }
  const pkgs = [...packages.values()].map((i) => i.pkg);
  const used = new Set(
    [...packages.values()].flatMap((i) => [...i.usedSpecifiers]),
  );
  const machines = auditDeclaredMachines(pkgs, used);
  violations.push(...machines.violations);
  if (machines.unused.length)
    warnings.push(
      `declared machine packages not imported by shipped entry code: ${machines.unused.join(", ")}`,
    );
  return { violations, warnings, packages };
}

function walkSourceFiles(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === "dist") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkSourceFiles(full, out);
    else if (
      /\.(ts|tsx|js|jsx|css)$/.test(entry.name) &&
      !entry.name.endsWith(".d.ts")
    )
      out.push(full);
  }
  return out;
}

/** Source-level graph audit for core/vanilla/css plus declared-machine usage across ui. */
export function auditSources(root = ROOT) {
  const violations = [];
  const warnings = [];
  const used = new Set();
  const readPkg = (dir) => {
    try {
      return JSON.parse(
        fs.readFileSync(path.join(root, dir, "package.json"), "utf8"),
      );
    } catch {
      return null;
    }
  };
  const pkgs = ["core", "ui", "vanilla"].map(readPkg).filter(Boolean);
  for (const dir of ["core", "vanilla", "css"]) {
    for (const file of walkSourceFiles(path.join(root, dir))) {
      const text = fs.readFileSync(file, "utf8");
      const rel = path.relative(root, file);
      for (const s of collectImportSpecifiers(text)) used.add(s);
      if (file.endsWith(".css")) violations.push(...auditCss(text, rel));
      else violations.push(...findFrameworkLeakage(text, rel));
    }
  }
  for (const file of walkSourceFiles(path.join(root, "ui"))) {
    for (const s of collectImportSpecifiers(fs.readFileSync(file, "utf8")))
      used.add(s);
  }
  const machines = auditDeclaredMachines(pkgs, used);
  violations.push(...machines.violations);
  if (machines.unused.length)
    warnings.push(
      `declared machine packages not yet imported (planned components): ${machines.unused.join(", ")}`,
    );
  return { violations, warnings, usedSpecifiers: used };
}

const isMain =
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  const artifacts =
    process.argv.find((a) => a.startsWith("--artifacts="))?.split("=")[1] ??
    path.join(ROOT, "artifacts");
  const tarballs = auditTarballs(artifacts);
  const sources = auditSources(ROOT);
  const violations = [...tarballs.violations, ...sources.violations];
  for (const w of [...tarballs.warnings, ...sources.warnings])
    console.warn(`warning: ${w}`);
  if (violations.length) {
    console.error("release audit failed:");
    for (const v of violations) console.error(`  - ${v}`);
    process.exit(1);
  }
  console.log(
    `release audit ok: ${tarballs.packages.size} packages, ${findTarballs(artifacts).length} archives`,
  );
}
