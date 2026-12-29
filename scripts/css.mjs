#!/usr/bin/env node
// Build-time CSS compiler: generated .q-ui defaults from quirk-style.json,
// recursive flattening, Inter fonts with relative URLs, PostCSS validation.
// Outputs: css/dist/quirk.css, ui/dist/styles.css, vanilla/dist/quirk.css.
// QUIRK_CSS_OUT_ROOT redirects every generated output to an alternate root
// (tests use a temp dir so the real dist is never mutated during a run).
import { createRequire } from "node:module";
import darkTheme from "../dark-theme.json" with { type: "json" };
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const stylePath = process.env.QUIRK_STYLE_PATH
  ? path.resolve(process.env.QUIRK_STYLE_PATH)
  : path.join(root, "quirk-style.json");
const tokensPath = path.join(root, "css/dist/tokens.css");
const outRoot = process.env.QUIRK_CSS_OUT_ROOT
  ? path.resolve(process.env.QUIRK_CSS_OUT_ROOT)
  : root;
const outTokensPath = path.join(outRoot, "css/dist/tokens.css");
const outputs = [
  path.join(outRoot, "css/dist/quirk.css"),
  path.join(outRoot, "ui/dist/styles.css"),
  path.join(outRoot, "vanilla/dist/quirk.css"),
];
const REQUIRED_TOKENS = [
  "--bg",
  "--surface",
  "--ink",
  "--muted",
  "--line",
  "--accent",
  "--on-accent",
  "--font",
  "--button-bg",
  "--button-ink",
  "--button-ring",
  "--button-height",
  "--button-icon",
  "--button-icon-order",
  "--icon-weight",
  "--heading-case",
  "--tracking",
  "--body-size",
  "--leading",
  "--avatar-radius",
  "--radius",
  "--button-radius",
  "--gap",
  "--border",
  "--shadow",
];
const SEMANTIC_TOKENS = [
  "--danger",
  "--positive",
  "--subtle",
  "--tint",
  "--focus-ring",
];
const FONT_EXTS = new Set([".woff2", ".woff", ".ttf", ".otf"]);
const fail = (message) => {
  throw new Error(message);
};
const rel = (file) => path.relative(root, file);
function loadProfile() {
  let profile;
  try {
    profile = JSON.parse(readFileSync(stylePath, "utf8"));
  } catch (error) {
    fail(`${rel(stylePath)}: cannot read style JSON (${error.message})`);
  }
  const tokens = profile?.tokens;
  if (!tokens || typeof tokens !== "object" || Array.isArray(tokens)) {
    fail(`${rel(stylePath)}: missing "tokens" object`);
  }
  const missing = REQUIRED_TOKENS.filter((name) => !(name in tokens));
  if (missing.length) {
    fail(`${rel(stylePath)}: missing required token(s): ${missing.join(", ")}`);
  }
  if ("dark" in profile && typeof profile.dark !== "boolean") {
    fail(`${rel(stylePath)}: "dark" must be a boolean when present`);
  }
  for (const [name, value] of Object.entries(tokens)) {
    if (!/^--[a-zA-Z0-9-]+$/.test(name))
      fail(`${rel(stylePath)}: invalid token name "${name}"`);
    if (typeof value !== "string" && typeof value !== "number") {
      fail(`${rel(stylePath)}: token ${name} must be a string or number`);
    }
    const text = String(value).trim();
    if (!text || /[;{}]/.test(text) || /[\r\n]/.test(text)) {
      fail(`${rel(stylePath)}: token ${name} has an invalid value "${value}"`);
    }
    let depth = 0;
    for (const ch of text) {
      if (ch === "(") depth += 1;
      if (ch === ")") depth -= 1;
      if (Math.min(depth, 0) !== 0)
        fail(`${rel(stylePath)}: token ${name} has unbalanced parentheses`);
    }
    if (depth !== 0)
      fail(`${rel(stylePath)}: token ${name} has unbalanced parentheses`);
  }
  return profile;
}
const NAMED_COLORS = new Set([
  "black",
  "blue",
  "brown",
  "cyan",
  "currentcolor",
  "gray",
  "green",
  "grey",
  "magenta",
  "orange",
  "pink",
  "purple",
  "red",
  "transparent",
  "white",
  "yellow",
]);
function normalizeColor(value) {
  const text = String(value).trim().toLowerCase().replace(/\s+/g, " ");
  const hex = text.match(/^#([0-9a-f]{3,8})$/);
  if (hex) {
    let digits = hex[1];
    if (digits.length === 3 || digits.length === 4)
      digits = [...digits].map((ch) => ch + ch).join("");
    return `#${digits}`;
  }
  if (/^(?:rgb|rgba|hsl|hsla|oklch|oklab|lab|lch|color|color-mix)\(/.test(text))
    return text
      .replace(/\s*,\s*/g, ",")
      .replace(/\(\s+/, "(")
      .replace(/\s+\)/, ")");
  if (NAMED_COLORS.has(text)) return text;
  return null;
}
function generateTokens(profile) {
  // A token whose saved color duplicates an earlier token's color is
  // emitted as var(--earlier) instead of a fixed copy (e.g. --button-bg
  // equals --accent in the saved profile). The computed default color is
  // unchanged, but a runtime override of the source token (inline
  // --accent on a .q-ui root, including a nested one) now propagates,
  // while a direct override of this token still wins over the alias.
  const firstByColor = new Map();
  for (const [name, value] of Object.entries(profile.tokens)) {
    const key = normalizeColor(value);
    if (key && !firstByColor.has(key)) firstByColor.set(key, name);
  }
  const lines = [];
  const common = [];
  const aliases = [];
  for (const [name, value] of Object.entries(profile.tokens)) {
    const text = String(value).trim();
    const key = normalizeColor(text);
    const alias = key ? firstByColor.get(key) : null;
    const emitted = alias && alias !== name ? `var(${alias})` : text;
    const line = `  ${name}: ${emitted};`;
    lines.push(line);
    if (alias && alias !== name) aliases.push(line);
    if (!(name in darkTheme)) common.push(line);
  }
  // Unthemed nested roots (including portal hosts) inherit their nearest
  // palette. Explicit light roots must also clear dark-only properties.
  const reset = Object.keys(darkTheme)
    .filter(
      (name) =>
        !(name in profile.tokens) &&
        !["--danger", "--positive", "--warning", "--on-tone"].includes(name),
    )
    .map((name) => `  ${name}: initial;`);
  return [
    "/* Generated from quirk-style.json and dark-theme.json; do not edit. */",
    // Aliases resolve where declared: rebind them to nested accent overrides.
    ".q-ui .q-ui:not(:where([data-theme], .q-overlay-host)) {",
    ...aliases,
    "}",
    '.q-ui:not(:where(.q-ui .q-ui)), .q-ui[data-theme="light"] {',
    ...lines,
    `  color-scheme: ${profile.dark ? "dark" : "light"};`,
    "}",
    '.q-ui[data-theme="light"] {',
    ...reset,
    "}",
    '.q-ui[data-theme="dark"]:not(.q-overlay-host) {',
    ...common,
    ...Object.entries(darkTheme).map(([name, value]) => `  ${name}: ${value};`),
    "  color-scheme: dark;",
    "}",
    "",
  ].join("\n");
}
const keyOf = (file) => {
  try {
    return realpathSync(file);
  } catch {
    return path.resolve(file);
  }
};
const visited = new Set();
const assets = new Map();
let fontLicense = null;
const requireFromHere = createRequire(import.meta.url);

function noteFontLicense(file) {
  const marker = `${path.sep}node_modules${path.sep}@fontsource-variable${path.sep}inter${path.sep}`;
  if (!file.includes(marker)) return;
  const license = path.join(
    root,
    "node_modules/@fontsource-variable/inter/LICENSE",
  );
  if (existsSync(license)) fontLicense = license;
}

function resolveImport(spec, fromFile) {
  if (/^(?:https?:)?\/\//.test(spec) || spec.startsWith("data:")) return null;
  if (spec.startsWith(".")) return path.resolve(path.dirname(fromFile), spec);
  if (spec.startsWith("/")) return path.join(root, spec);
  const inModules = path.join(root, "node_modules", spec);
  if (existsSync(inModules) && statSync(inModules).isFile()) return inModules;
  try {
    return requireFromHere.resolve(spec);
  } catch {
    /* handled below */
  }
  fail(`Cannot resolve @import "${spec}" from ${rel(fromFile)}`);
}
function rebaseUrls(cssText, sourceFile) {
  return cssText.replace(
    /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*?))\s*\)/g,
    (whole, dq, sq, bare) => {
      const raw = (dq ?? sq ?? bare ?? "").trim();
      if (
        !raw ||
        /^(?:data:|https?:)?\/\//.test(raw) ||
        raw.startsWith("#") ||
        raw.startsWith("/")
      ) {
        return whole;
      }
      const match = raw.match(/^([^?#]*)([?#].*)?$/);
      const filePart = match[1];
      const suffix = match[2] ?? "";
      const source = path.resolve(path.dirname(sourceFile), filePart);
      if (!existsSync(source))
        fail(`Missing asset "${raw}" referenced from ${rel(sourceFile)}`);
      const dir = FONT_EXTS.has(path.extname(filePart).toLowerCase())
        ? "fonts"
        : "assets";
      let destRel = `${dir}/${path.basename(filePart)}`;
      if (assets.has(destRel) && assets.get(destRel) !== source) {
        fail(
          `Asset name collision for ${destRel} (${rel(source)} vs ${rel(assets.get(destRel))})`,
        );
      }
      assets.set(destRel, source);
      return `url(./${destRel}${suffix})`;
    },
  );
}
let virtualTokens = "";

function inlineFile(file) {
  const resolved = path.resolve(file);
  const virtualKey = path.resolve(tokensPath);
  const isVirtual = resolved === virtualKey;
  if (!isVirtual && !existsSync(resolved))
    fail(`Missing CSS file ${rel(resolved)}`);
  const key = isVirtual ? virtualKey : keyOf(resolved);
  if (visited.has(key)) return "";
  visited.add(key);
  const content = isVirtual ? virtualTokens : readFileSync(resolved, "utf8");
  if (!isVirtual) noteFontLicense(resolved);
  const importRe =
    /@import\s+(?:url\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*?))\s*\)|"([^"]*)"|'([^']*)')\s*([^;]*);/g;
  let out = "";
  let last = 0;
  for (const match of content.matchAll(importRe)) {
    out += rebaseUrls(content.slice(last, match.index), resolved);
    const spec = (
      match[1] ??
      match[2] ??
      match[3] ??
      match[4] ??
      match[5] ??
      ""
    ).trim();
    const condition = (match[6] ?? "").trim();
    const target = resolveImport(spec, resolved);
    if (target === null) {
      out += match[0];
    } else {
      const inner = inlineFile(target);
      if (!condition) {
        out += inner;
      } else if (/^(?:supports|layer)\b/.test(condition)) {
        fail(
          `Unsupported @import condition "${condition}" in ${rel(resolved)}`,
        );
      } else {
        out += `@media ${condition} {\n${inner}}\n`;
      }
    }
    last = match.index + match[0].length;
  }
  out += rebaseUrls(content.slice(last), resolved);
  return out;
}
function cssFiles(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => name.endsWith(".css"))
    .map((name) => path.join(dir, name))
    .filter((file) => statSync(file).isFile())
    .sort();
}

async function loadPostcss() {
  try {
    const entry = requireFromHere.resolve("postcss");
    return (await import(pathToFileURL(entry).href)).default;
  } catch {
    /* fall through to the pnpm store lookup */
  }
  const store = path.join(root, "node_modules/.pnpm");
  if (existsSync(store)) {
    for (const name of readdirSync(store)
      .filter((n) => n.startsWith("postcss@"))
      .sort()) {
      const entry = path.join(
        store,
        name,
        "node_modules/postcss/lib/postcss.js",
      );
      if (existsSync(entry))
        return (await import(pathToFileURL(entry).href)).default;
    }
  }
  return null;
}
function validateCompiled(cssText, postcss) {
  if (/@import\b/.test(cssText))
    fail("Compiled CSS still contains @import (not flattened)");
  if (cssText.includes("@fontsource"))
    fail("Compiled CSS still contains a bare @fontsource reference");
  if (!/font-family:\s*['"]Inter Variable['"]/.test(cssText)) {
    fail(
      "Compiled CSS is missing the Inter Variable @font-face (check ui/styles.css font import)",
    );
  }
  const defined = new Set();
  const requiredRefs = new Set();
  const scanValue = (value) => {
    for (const match of value.matchAll(/var\(\s*(--[\w-]+)\s*(,)?/g)) {
      if (!match[2]) requiredRefs.add(match[1]);
    }
  };
  if (postcss) {
    let ast;
    try {
      ast = postcss.parse(cssText);
    } catch (error) {
      fail(`PostCSS parse failed: ${error.message}`);
    }
    ast.walkDecls((decl) => {
      if (decl.prop.startsWith("--")) defined.add(decl.prop);
      scanValue(decl.value);
    });
  } else {
    for (const match of cssText.matchAll(/(--[\w-]+)\s*:/g))
      defined.add(match[1]);
    scanValue(cssText);
  }
  for (const name of [...REQUIRED_TOKENS, ...SEMANTIC_TOKENS]) {
    if (!defined.has(name))
      fail(`Compiled CSS is missing token definition ${name}`);
  }
  const missingRefs = [...requiredRefs]
    .filter((name) => !defined.has(name))
    .sort();
  if (missingRefs.length) {
    fail(
      `Compiled CSS references undefined custom properties without fallback: ${missingRefs.join(", ")}`,
    );
  }
}
function writeFileAtomic(file, content) {
  mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp-${process.pid}`;
  writeFileSync(tmp, content);
  renameSync(tmp, file);
}

function writeOutputs(cssText) {
  const banner = [
    "/* Generated by scripts/css.mjs from quirk-style.json, ui/*.css and css/widgets/*.css.",
    "   Inter Variable is bundled under ./fonts/ (SIL Open Font License 1.1, see LICENSE). */",
    "",
  ].join("\n");
  const full = banner + cssText;
  mkdirSync(path.dirname(outTokensPath), { recursive: true });
  writeFileAtomic(outTokensPath, virtualTokens);
  for (const outFile of outputs) {
    const outDir = path.dirname(outFile);
    mkdirSync(outDir, { recursive: true });
    rmSync(path.join(outDir, "fonts"), { recursive: true, force: true });
    rmSync(path.join(outDir, "assets"), { recursive: true, force: true });
    rmSync(path.join(outDir, "LICENSE"), { force: true });
    for (const [destRel, source] of assets) {
      const dest = path.join(outDir, destRel);
      mkdirSync(path.dirname(dest), { recursive: true });
      const tmp = `${dest}.tmp-${process.pid}`;
      copyFileSync(source, tmp);
      renameSync(tmp, dest);
    }
    writeFileAtomic(outFile, full);
    if (fontLicense) copyFileSync(fontLicense, path.join(outDir, "LICENSE"));
  }
}
async function main() {
  const profile = loadProfile();
  virtualTokens = generateTokens(profile);
  const entry = path.join(root, "css/index.css");
  if (!existsSync(entry)) fail(`Missing CSS entry ${rel(entry)}`);
  const parts = [inlineFile(entry)];
  for (const file of cssFiles(path.join(root, "ui")))
    parts.push(inlineFile(file));
  for (const file of cssFiles(path.join(root, "css/widgets")))
    parts.push(inlineFile(file));
  const cssText = parts.filter(Boolean).join("\n");
  if (!cssText.trim()) fail("Compiled CSS is empty");
  validateCompiled(cssText, await loadPostcss());
  if (assets.size && !fontLicense) {
    fail(
      "Bundled font assets found but the Inter LICENSE could not be located",
    );
  }
  writeOutputs(cssText.endsWith("\n") ? cssText : `${cssText}\n`);
  console.log(
    `css: wrote ${outputs.map((file) => rel(file)).join(", ")} ` +
      `(+ ${rel(outTokensPath)}, ${assets.size} asset(s))`,
  );
}

main().catch((error) => {
  console.error(`css.mjs: ${error.message}`);
  process.exit(1);
});
