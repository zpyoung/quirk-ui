// Standalone, copyable examples for every component in the shipped registry.
//
// Each snippet is a complete file a consumer can use outside this repo:
//   react   -> default-exported App using @zpyoung/quirk-ui (React 19 peer)
//   vanilla -> ESM module using @zpyoung/quirk-vanilla; creates content in
//              #root and shows explicit mount/unmount cleanup for dynamic DOM
//   html    -> static page referencing ./quirk.css and ./quirk.js, the compiled
//              assets from @zpyoung/quirk-vanilla/dist placed beside the page
//
// Only public package specifiers from the shipped manifests are emitted:
//   @zpyoung/quirk-ui (+ ./styles.css), @zpyoung/quirk-vanilla (+ ./quirk.css)

export const snippetTargets = Object.freeze(["react", "vanilla", "html"]);

const NAME = /^[A-Z][A-Za-z0-9]*$/;
const ATTR = /^[A-Za-z_][A-Za-z0-9_-]*$/;

// Root element tag carrying data-q-component/data-q-part="root" for a
// registry component. This map is the single source of truth shared with
// tests/fixture.ts (imported there); unknown names use the generic
// enhancing placeholder div. Only semantic (non-div) hosts are listed;
// Box/Container/Flex/Grid (allowlisted `as`) and Text (`as: "span"`) are
// resolved dynamically in rootTag below.
const ROOT_TAGS = Object.freeze({
  QuirkProvider: "div",
  Stack: "div",
  Inline: "div",
  Card: "div",
  Button: "button",
  Badge: "span",
  Alert: "div",
  Avatar: "span",
  Sidebar: "nav",
  NavItem: "a",
  InboxRow: "button",
  Field: "div",
  TextField: "div",
  SelectField: "div",
  Switch: "label",
  SegmentedControl: "div",
  RadioGroup: "fieldset",
  Link: "a",
  IconButton: "button",
  Spinner: "span",
  Text: "p",
  Separator: "hr",
  Metric: "div",
  Table: "div",
  AreaChart: "figure",
  LineChart: "figure",
  BarChart: "figure",
  Sparkline: "figure",
  Workflow: "figure",
  Toggle: "button",
});

// Tags Box/Container/Flex/Grid may select via their `as` prop (core
// normalizeLayoutTag allowlist); anything else falls back to div.
const LAYOUT_AS_TAGS = new Set([
  "div",
  "section",
  "article",
  "header",
  "footer",
  "main",
  "aside",
  "nav",
  "span",
]);
const LAYOUT_AS_COMPONENTS = new Set(["Box", "Container", "Flex", "Grid"]);

const VOID_TAGS = new Set([
  "area",
  "base",
  "br",
  "col",
  "embed",
  "hr",
  "img",
  "input",
  "link",
  "meta",
  "source",
  "track",
  "wbr",
]);

function pascalName(name) {
  if (/^[A-Z][A-Za-z0-9]*$/.test(name)) return name;
  return name
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join("");
}

/**
 * Root tag for a registry component's data-q-component element.
 * @param {string | object} nameOrSpec spec object or PascalCase name
 * @param {object} [props] merged props: Heading reads props.level (default
 *   h2); Box/Container/Flex/Grid read the allowlisted props.as (default
 *   div); Text reads props.as ("span" stays inline, otherwise p)
 * @returns {string} lowercase tag name (Heading: h1/h2/.../h6, default h2)
 */
export function rootTag(nameOrSpec, props) {
  const spec =
    nameOrSpec === null || typeof nameOrSpec !== "object"
      ? undefined
      : nameOrSpec;
  const raw = spec ? spec.name : nameOrSpec;
  const name = typeof raw === "string" ? pascalName(raw) : "";
  if (name === "Heading") {
    const level = props?.level ?? spec?.example?.level ?? 2;
    return level === 1 ||
      level === 3 ||
      level === 4 ||
      level === 5 ||
      level === 6
      ? `h${level}`
      : "h2";
  }
  if (LAYOUT_AS_COMPONENTS.has(name)) {
    const as = props?.as ?? spec?.example?.as;
    return typeof as === "string" && LAYOUT_AS_TAGS.has(as) ? as : "div";
  }
  if (name === "Text") {
    const as = props?.as ?? spec?.example?.as;
    return as === "span" ? "span" : "p";
  }
  return ROOT_TAGS[name] ?? "div";
}

function fail(message) {
  throw new TypeError(message);
}

function assertTarget(target) {
  if (!snippetTargets.includes(target)) {
    fail(
      `Unknown snippet target ${JSON.stringify(target)}; expected one of: ${snippetTargets.join(", ")}`,
    );
  }
}

function assertSpec(spec, target) {
  if (!spec || typeof spec !== "object" || Array.isArray(spec)) {
    fail("generateSnippet requires a ComponentSpec object");
  }
  if (typeof spec.name !== "string" || !NAME.test(spec.name)) {
    fail(
      `ComponentSpec.name must be a PascalCase component name, got ${JSON.stringify(spec.name)}`,
    );
  }
  if (
    spec.example !== undefined &&
    (typeof spec.example !== "object" ||
      spec.example === null ||
      Array.isArray(spec.example))
  ) {
    fail(`ComponentSpec.example for ${spec.name} must be a plain object`);
  }
  if (
    Array.isArray(spec.targets) &&
    spec.targets.length > 0 &&
    !spec.targets.includes(target)
  ) {
    fail(
      `${spec.name} does not ship a '${target}' implementation; available targets: ${spec.targets.join(", ")}`,
    );
  }
}

function jsValue(value, where) {
  if (value === null) return "null";
  const kind = typeof value;
  if (kind === "number" && !Number.isFinite(value)) {
    fail(
      `Cannot serialize non-finite number for ${where}; registry examples must be JSON-safe`,
    );
  }
  if (kind === "string" || kind === "number" || kind === "boolean")
    return JSON.stringify(value);
  if (kind === "object") {
    const json = JSON.stringify(value);
    if (json === undefined)
      fail(`Cannot serialize ${where}; registry examples must be JSON-safe`);
    return json;
  }
  fail(
    `Cannot serialize ${kind} for ${where}; registry examples must be JSON-safe`,
  );
}

function prettyJsValue(value, where) {
  if (
    value === undefined ||
    typeof value === "function" ||
    typeof value === "symbol"
  ) {
    fail(`Cannot serialize ${where}; registry examples must be JSON-safe`);
  }
  if (typeof value === "number" && !Number.isFinite(value)) {
    fail(
      `Cannot serialize non-finite number for ${where}; registry examples must be JSON-safe`,
    );
  }
  const json = JSON.stringify(value, null, 2);
  if (json === undefined)
    fail(`Cannot serialize ${where}; registry examples must be JSON-safe`);
  return json;
}

function escapeHtml(text) {
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/\u003c/g, "&lt;")
    .replace(/\u003e/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function escapeAttr(text) {
  // Escape for a single-quoted HTML attribute value.
  return String(text).replace(/&/g, "&amp;").replace(/'/g, "&#39;");
}

function eventNames(spec) {
  if (!spec.events) return [];
  const names = Array.isArray(spec.events)
    ? spec.events
    : Object.keys(spec.events);
  return names.filter((n) => typeof n === "string" && n.length > 0);
}

function reactEventProp(event, spec) {
  if (/^on[A-Z]/.test(event)) return event;
  // A bare DOM name (e.g. `change`) may be the vanilla alias of a React
  // callback already named in spec.events (Toggle's `onPressedChange`);
  // prefer that actual prop name so the snippet emits it once — via the
  // caller's seen-set — instead of a second `onChange` the React
  // component does not accept.
  const specific = eventNames(spec).find(
    (name) =>
      /^on[A-Z]/.test(name) &&
      name.slice(2).toLowerCase().endsWith(event.toLowerCase()),
  );
  return specific ?? `on${event[0].toUpperCase()}${event.slice(1)}`;
}

function vanillaEventName(event, spec) {
  if (!/^on[A-Z]/.test(event)) return event;
  // Alias pair (Toggle's onPressedChange/change): vanilla emits only the
  // bare name, so the on-prefixed alias must resolve to it (and dedupe
  // with the bare listener) instead of a name that never fires.
  const bare = spec
    ? eventNames(spec).find(
        (name) =>
          !/^on[A-Z]/.test(name) &&
          event.slice(2).toLowerCase().endsWith(name.toLowerCase()),
      )
    : undefined;
  return bare ?? event[2].toLowerCase() + event.slice(3);
}

function reactEventHandler(spec, event, prop) {
  // The parameter is deliberately unannotated: TypeScript infers its exact
  // type from the prop it is assigned to (native MouseEvent/ChangeEvent
  // for DOM handlers, the typed detail payload for controlled callbacks,
  // the value string for SegmentedControl), so the copied snippet needs
  // neither a lossy unknown annotation nor a cast.
  const param = prop === "onClick" ? "event" : "detail";
  return `(${param}) => console.log(${JSON.stringify(vanillaEventName(event, spec))}, ${param})`;
}

function splitChildren(example) {
  const { children, ...props } = example;
  return {
    children: typeof children === "string" ? children : undefined,
    props,
    rawChildren: children,
  };
}

function jsxChildren(child) {
  // Plain text stays readable; anything with JSX-significant characters is
  // emitted as a string expression so the snippet always compiles (and
  // preserves exact whitespace instead of JSX text collapsing).
  return /[{}\u003c\u003e&\n\r]/.test(child)
    ? `{${JSON.stringify(child)}}`
    : child;
}

function reactSnippet(spec, example) {
  const name = spec.name;
  const { children, props, rawChildren } = splitChildren(example);
  const attrs = [];
  for (const [key, value] of Object.entries(props)) {
    if (!ATTR.test(key))
      fail(`Cannot emit JSX attribute ${JSON.stringify(key)} for ${name}`);
    // JSX attribute string literals cannot carry quotes or other
    // JSX-significant characters (JSON escapes are not decoded there), so
    // such values are emitted as expression containers instead.
    attrs.push(
      typeof value === "string" && !/["\u003c\u003e&{}\n\r]/.test(value)
        ? `${key}="${value}"`
        : `${key}={${jsValue(value, `${name}.${key}`)}}`,
    );
  }
  if (rawChildren !== undefined && children === undefined) {
    attrs.push(`children={${jsValue(rawChildren, `${name}.children`)}}`);
  }
  const seen = new Set(attrs.map((a) => a.split("=")[0]));
  for (const event of eventNames(spec)) {
    const prop = reactEventProp(event, spec);
    if (seen.has(prop)) continue;
    seen.add(prop);
    attrs.push(`${prop}={${reactEventHandler(spec, event, prop)}}`);
  }
  const indent = "      ";
  const attrLines = attrs.map((a) => `${indent}${a}`).join("\n");
  const isProvider = name === "QuirkProvider";
  const imports = isProvider
    ? "import { QuirkProvider } from '@zpyoung/quirk-ui';"
    : `import { ${name}, QuirkProvider } from '@zpyoung/quirk-ui';`;
  const open = attrs.length ? `\n${attrLines}\n    ` : "";
  const closeTag = (tag) => `\u003c/${tag}>`;
  const body =
    children !== undefined
      ? `\u003c${name}${open}>\n        ${jsxChildren(children)}\n      ${closeTag(name)}`
      : `\u003c${name}${open} />`;
  const element = isProvider
    ? body
    : `\u003cQuirkProvider>\n      ${body}\n    ${closeTag("QuirkProvider")}`;
  return [
    `// ${name} - React. Requires react and react-dom ^19 (peers of @zpyoung/quirk-ui).`,
    `import '@zpyoung/quirk-ui/styles.css';`,
    imports,
    "",
    "export default function App() {",
    "  return (",
    `    ${element}`,
    "  );",
    "}",
    "",
  ].join("\n");
}

function vanillaSnippet(spec, example) {
  const factory = `create${spec.name}`;
  const options = prettyJsValue(example, `${spec.name} options`);
  const indented = options
    .split("\n")
    .map((line, i) => (i === 0 ? line : `  ${line}`))
    .join("\n");
  const listenerNames = [
    ...new Set(eventNames(spec).map((event) => vanillaEventName(event, spec))),
  ];
  const listeners = listenerNames
    .map(
      (eventName) =>
        `  handle.on(${JSON.stringify(eventName)}, (detail) => console.log(${JSON.stringify(eventName)}, detail));`,
    )
    .join("\n");
  return [
    `// ${spec.name} - framework-free vanilla JS (no React runtime is imported).`,
    `import '@zpyoung/quirk-vanilla/quirk.css';`,
    `import { ${factory} } from '@zpyoung/quirk-vanilla';`,
    "",
    `const options = ${indented};`,
    "",
    "export function mountExample(host = document.querySelector('#root')) {",
    "  if (!(host instanceof Element)) {",
    "    throw new Error('Quirk UI example: missing #root element');",
    "  }",
    `  const handle = ${factory}(options);`,
    "  host.append(handle.element);",
    ...(listeners ? [listeners] : []),
    "  return handle;",
    "}",
    "",
    "// Dynamic markup: call destroy() on the handle before removing its",
    "// element, so listeners and owned nodes are released exactly once.",
    "export function unmountExample(handle) {",
    "  handle?.destroy();",
    "}",
    "",
    "export const handle = mountExample();",
    "",
  ].join("\n");
}

const closeTag = (tag) => `\u003c/${tag}>`;

function htmlSnippet(spec, example) {
  const options = escapeAttr(JSON.stringify(example));
  const child =
    typeof example.children === "string" ? escapeHtml(example.children) : "";
  const events = [
    ...new Set(eventNames(spec).map((event) => vanillaEventName(event, spec))),
  ];
  const tag = rootTag(spec, example);
  const rootAttrs = `data-q-component="${spec.name}" data-q-part="root" data-q-options='${options}'`;
  const rootElement = VOID_TAGS.has(tag)
    ? `\u003c${tag} ${rootAttrs}>`
    : `\u003c${tag} ${rootAttrs}>${child}${closeTag(tag)}`;
  const notes = [
    "    \u003c!-- Copy the contents of @zpyoung/quirk-vanilla/dist (quirk.css, quirk.js, chunks/ and fonts/) next to this file, then serve this directory with any static server. -->",
    "    \u003c!-- quirk.js auto-initializes [data-q-component] on load; it reads the JSON in data-q-options without evaluating it. -->",
    ...(events.length
      ? [
          `    \u003c!-- Component events bubble as q:* CustomEvents (for example q:${events.map(vanillaEventName).join(", q:")}); listen on the root element from your own module script. -->`,
        ]
      : []),
  ];
  return [
    "\u003c!doctype html>",
    '\u003chtml lang="en">',
    "  \u003chead>",
    '    \u003cmeta charset="utf-8" />',
    '    \u003cmeta name="viewport" content="width=device-width, initial-scale=1" />',
    `    \u003ctitle>Quirk UI · ${escapeHtml(spec.name)}\u003c/title>`,
    '    \u003clink rel="stylesheet" href="./quirk.css" />',
    `  ${closeTag("head")}`,
    "  \u003cbody>",
    '    \u003cmain id="root" class="q-ui">',
    `      ${rootElement}`,
    "    \u003c/main>",
    ...notes,
    '    \u003cscript type="module" src="./quirk.js">\u003c/script>',
    "  \u003c/body>",
    "\u003c/html>",
    "",
  ].join("\n");
}

/**
 * Return a complete, standalone source file for one registry component.
 * @param {import('@zpyoung/quirk-core').ComponentSpec} spec
 * @param {'react' | 'vanilla' | 'html'} target
 * @returns {string}
 */
export function generateSnippet(spec, target) {
  assertTarget(target);
  assertSpec(spec, target);
  const example = spec.example ?? {};
  if (target === "react") return reactSnippet(spec, example);
  if (target === "vanilla") return vanillaSnippet(spec, example);
  return htmlSnippet(spec, example);
}
