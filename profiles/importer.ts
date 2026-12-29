import { fonts } from "../styles";
import { fromBundle } from "./bundle";
import { readRaster } from "./palette";
import { accepts } from "./policy";
import { cleanScreen } from "./screens";
import type { Choices, Field, Screen, Value } from "./types";

type Suggest = (field: Field, value: unknown, priority: number) => void;
type InputKind = "json" | "css" | "html" | "source" | "image";
type TextInput = { name: string; path: string; text: string };
type PageMetadata = { links: string[]; width?: number; height?: number };

const MiB = 1024 * 1024;
const maxScreens = 6;
const maxCss = 512 * 1024;
const cssComments = /\/\*[\s\S]*?\*\//g;
const extensions: Readonly<Record<string, InputKind>> = {
  json: "json",
  css: "css",
  html: "html",
  htm: "html",
  js: "source",
  jsx: "source",
  ts: "source",
  tsx: "source",
  mjs: "source",
  mts: "source",
  cjs: "source",
  cts: "source",
  png: "image",
  jpg: "image",
  jpeg: "image",
  webp: "image",
};
const object = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

function cssColor(value: unknown): string | undefined {
  if (object(value)) {
    if (
      value.colorSpace !== "srgb" ||
      (value.alpha !== undefined && value.alpha !== 1)
    )
      return;
    if (typeof value.hex === "string") return cssColor(value.hex);
    if (
      Array.isArray(value.components) &&
      value.components.length === 3 &&
      value.components.every(
        (n) => typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 1,
      )
    ) {
      return (
        "#" +
        value.components
          .map((n: number) =>
            Math.round(n * 255)
              .toString(16)
              .padStart(2, "0"),
          )
          .join("")
      );
    }
  }
  if (typeof value !== "string") return;
  const input = value.trim().toLowerCase();
  const srgb =
    /^color\(\s*srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*(?:1(?:\.0+)?|100%))?\s*\)$/.exec(
      input,
    );
  if (srgb)
    return cssColor({
      colorSpace: "srgb",
      components: srgb.slice(1, 4).map(Number),
    });
  if (/^#[0-9a-f]{6}$/i.test(input)) return input;
  if (/^#[0-9a-f]{3}$/i.test(input))
    return "#" + [...input.slice(1)].map((n) => n + n).join("");
  if (/^#[0-9a-f]{6}ff$/i.test(input)) return input.slice(0, 7);
  if (/^#[0-9a-f]{3}f$/i.test(input)) return cssColor(input.slice(0, 4));
  if (/^[+-]?(?:\d+\.?\d*|\.\d+)\s+[\d.]+%\s+[\d.]+%$/.test(input))
    return cssColor(`hsl(${input})`);
  if (
    !/^(?:[a-z]+|(?:rgb|rgba|hsl|hsla)\([\d.,%+\-\s/e]+\))$/.test(input) ||
    typeof document === "undefined"
  )
    return;
  const context = document.createElement("canvas").getContext("2d");
  if (!context) return;
  context.fillStyle = "#000001";
  context.fillStyle = input;
  const color = context.fillStyle;
  if (color !== "#000001" && /^#[0-9a-f]{6}$/.test(color)) return color;
}

function knownFont(value: unknown): string | undefined {
  const stack =
    typeof value === "string"
      ? value.split(",")
      : Array.isArray(value)
        ? value
        : [];
  const families = stack.flatMap((family: unknown) =>
    typeof family === "string"
      ? [
          family
            .trim()
            .replace(/^['"]|['"]$/g, "")
            .toLowerCase()
            .replace(/ variable$/, ""),
        ]
      : [],
  );
  for (const family of families) {
    const supported = Object.keys(fonts).find(
      (font) => font.toLowerCase() === family,
    );
    if (supported) return supported;
  }
  for (const family of families) {
    if (
      [
        "sans-serif",
        "system-ui",
        "ui-sans-serif",
        "arial",
        "helvetica",
        "roboto",
        "segoe ui",
      ].includes(family)
    )
      return "Inter";
    if (["serif", "ui-serif", "georgia", "times new roman"].includes(family))
      return "Lora";
    if (
      [
        "monospace",
        "ui-monospace",
        "menlo",
        "consolas",
        "courier new",
      ].includes(family)
    )
      return "IBM Plex Mono";
  }
}

function metric(
  value: unknown,
  unit: "px" | "ratio" | "tracking" = "px",
): number | undefined {
  if (typeof value === "number")
    return Number.isFinite(value) ? value : undefined;
  if (
    object(value) &&
    typeof value.value === "number" &&
    typeof value.unit === "string"
  ) {
    value = `${value.value}${value.unit}`;
  }
  if (typeof value !== "string") return;
  const match = /^(-?(?:\d+\.?\d*|\.\d+))(px|rem|em|%)?$/i.exec(value.trim());
  if (!match) return;
  const n = Number(match[1]);
  if (!Number.isFinite(n)) return;
  const suffix = match[2]?.toLowerCase();
  if (!suffix || n === 0) return n;
  if (unit === "px")
    return suffix === "px"
      ? n
      : suffix === "rem" || suffix === "em"
        ? n * 16
        : undefined;
  if (suffix === "%") return n / 100;
  if (suffix === "em" || suffix === "rem") return n;
  if (unit === "tracking") return n / 16;
}

function darkMode(value: unknown): boolean | undefined {
  if (typeof value === "boolean") return value;
  if (typeof value !== "string") return;
  switch (value.trim().toLowerCase()) {
    case "dark":
    case "true":
      return true;
    case "light":
    case "false":
      return false;
  }
}

function mapValue(
  key: string,
  value: unknown,
  suggest: Suggest,
  priority: number,
) {
  const normalized = key
    .replace(/([a-z\d])([A-Z])/g, "$1-$2")
    .toLowerCase()
    .replace(/^--/, "")
    .replace(/[._\s]+/g, "-");
  const name = normalized.replace(
    /^(?:(?:tokens?|theme|semantic|q(?:-ui)?|quirk|mui-palette)-)+/,
    "",
  );
  const put = (field: Field, candidate: unknown) =>
    suggest(field, candidate, priority);
  if (
    /^(?:(?:color|palette|colors)-)?(?:accent(?:-color|-default)?|brand(?:-color|-primary|-accent|-default)?|primary(?:-color|-main|-default)?)$/.test(
      name,
    ) ||
    name === "color-action-primary"
  ) {
    put("accent", cssColor(value));
  } else if (
    /^(?:(?:typography|font)-)?(?:font|font-family|font-sans|sans|family|body-font|body-font-family|font-family-body|font-family-sans|font-family-base|font-body|font-base)$/.test(
      name,
    )
  ) {
    put("font", knownFont(value));
  } else if (
    /^(?:radius|border-radius|corner-radius|radius-default|radius-base|radius-md|radii-md|radii-default|border-radius-md|border-radius-default)$/.test(
      name,
    )
  ) {
    put("radius", metric(value));
  } else if (/^(?:button-(?:border-)?radius|radius-button)$/.test(name)) {
    put("buttonRadius", metric(value));
  } else if (
    /^(?:body-size|font-size(?:-body|-base|-md)?|body-font-size|typography-body-font-size|typography-body-size|text-base)$/.test(
      name,
    )
  ) {
    put("bodySize", metric(value));
  } else if (
    /^(?:leading|line-height(?:-body|-base)?|body-line-height|typography-body-line-height)$/.test(
      name,
    )
  ) {
    put("leading", metric(value, "ratio"));
  } else if (
    /^(?:tracking|letter-spacing(?:-body|-base)?|body-letter-spacing|typography-body-letter-spacing)$/.test(
      name,
    )
  ) {
    put("tracking", metric(value, "tracking"));
  } else if (
    /^(?:button-size|button-height|min-button-height|control-height)$/.test(
      name,
    )
  ) {
    put("buttonSize", metric(value));
  } else if (
    /^(?:(?:palette|color)-)?(?:mode|dark|dark-mode|color-mode|color-scheme|appearance|default-mode)$/.test(
      name,
    )
  ) {
    put("dark", darkMode(value));
  } else if (name === "icon-weight" || name === "icon-stroke-width") {
    put("iconWeight", metric(value));
  } else if (name === "heading-case") {
    put("headingCase", value);
  } else if (name === "motion" || name === "reduced-motion") {
    put("motion", value === true || value === "reduce" ? "reduced" : value);
  } else if (/^(?:density|spacing-density)$/.test(name)) {
    put(
      "density",
      value === "compact"
        ? 0
        : ["normal", "comfortable"].includes(String(value))
          ? 1
          : value === "roomy"
            ? 2
            : metric(value),
    );
  } else if (/^(?:gap|spacing-gap|space-gap|spacing-base)$/.test(name)) {
    const gap = metric(value);
    if (gap !== undefined && gap >= 4 && gap <= 48)
      put("density", gap < 18 ? 0 : gap < 25 ? 1 : 2);
  }
}

function readTokens(input: Record<string, unknown>, suggest: Suggest) {
  const entries = new Map<string, unknown>();
  let visited = 0;
  function visit(node: unknown, path: string[]) {
    if (
      ++visited > 5000 ||
      path.length > 12 ||
      path.some((key) => key.startsWith("$"))
    )
      return;
    // Keep explicit mode pairs from silently selecting the dark theme.
    if (
      path.length > 1 &&
      path.slice(0, -1).some((key) => /^(?:dark|light)$/i.test(key))
    )
      return;
    if (object(node)) {
      if (
        "$value" in node ||
        ("value" in node && ("type" in node || typeof node.unit !== "string"))
      ) {
        const value = "$value" in node ? node.$value : node.value;
        if (path.length) entries.set(path.join("."), value);
        if (
          object(value) &&
          /typography/i.test(String(node.$type ?? node.type ?? path[0]))
        ) {
          for (const [key, child] of Object.entries(value))
            visit(child, [...path, key]);
        }
      } else if ("colorSpace" in node || "unit" in node) {
        if (path.length) entries.set(path.join("."), node);
      } else {
        for (const key in node) {
          if (visited >= 5000) break;
          if (Object.hasOwn(node, key)) visit(node[key], [...path, key]);
        }
      }
    } else if (path.length) entries.set(path.join("."), node);
  }
  visit(input, []);
  for (const [path, original] of entries) {
    let value = original;
    const seen = new Set([path]);
    while (
      typeof value === "string" &&
      /^\{[^{}]+\}$/.test(value) &&
      seen.size < 12
    ) {
      const ref = value.slice(1, -1);
      if (seen.has(ref)) break;
      seen.add(ref);
      value = entries.get(ref) ?? entries.get(`tokens.${ref}`);
    }
    const key = path.replace(
      /^(?:(?:tokens|theme|semantic|styles|global|default)\.)+/i,
      "",
    );
    mapValue(
      key.replace(/^typography\.(?:body|base|default)\./i, "body."),
      value,
      suggest,
      /(?:^|\.)(?:md|base|default)$/i.test(key) ? 73 : 75,
    );
  }
}

function collectCss(css: string, suggest: Suggest, inlineSelector = "") {
  const stack = inlineSelector ? [inlineSelector] : [];
  const definitions = new Map<string, { value: string; priority: number }>();
  const ordinary: {
    key: string;
    value: string;
    selector: string;
    priority: number;
  }[] = [];
  let start = 0;
  let parentheses = 0;
  function declaration(end: number) {
    if (!stack.length) return;
    const text = css.slice(start, end).trim();
    const match = /^([\w-]+)\s*:\s*([\s\S]+)$/.exec(text);
    if (!match) return;
    const selector = stack[stack.length - 1];
    if (
      stack.some((part) =>
        /prefers-color-scheme|[.\["'=-](?:dark|light)\b|\bkeyframes\b/i.test(
          part,
        ),
      )
    )
      return;
    const general =
      /(?:^|,\s*)(?::root|html|body|\.q-ui)(?:\s*,|\s*$)/i.test(selector) ||
      /^@theme(?:\s|$)/i.test(selector);
    const key = match[1].toLowerCase();
    const value = match[2].replace(/\s*!important\s*$/i, "").trim();
    if (key.startsWith("--")) {
      const priority = general ? (key === "--radius" ? 69 : 67) : 61;
      if ((definitions.get(key)?.priority ?? 0) <= priority)
        definitions.set(key, { value, priority });
    } else if (!inlineSelector) {
      ordinary.push({ key, value, selector, priority: general ? 57 : 48 });
    }
  }
  for (const match of css.matchAll(
    /\/\*[\s\S]*?\*\/|"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|\\[\s\S]|[(){};]/g,
  )) {
    const at = match.index ?? 0;
    switch (match[0]) {
      case "(":
        parentheses++;
        break;
      case ")":
        if (parentheses) parentheses--;
        break;
      case "{":
        if (!parentheses) {
          stack.push(css.slice(start, at).trim());
          start = at + 1;
        }
        break;
      case "}":
        if (!parentheses) {
          declaration(at);
          stack.pop();
          start = at + 1;
        }
        break;
      case ";":
        if (!parentheses) {
          declaration(at);
          start = at + 1;
        }
        break;
    }
  }
  if (inlineSelector) declaration(css.length);
  function resolve(value: string) {
    const seen = new Set<string>();
    for (let i = 0; i < 8; i++) {
      const ref = /^var\(\s*(--[\w-]+)\s*(?:,\s*([\s\S]+))?\)$/.exec(value);
      if (!ref || seen.has(ref[1])) break;
      seen.add(ref[1]);
      value = definitions.get(ref[1])?.value ?? ref[2] ?? value;
    }
    return value;
  }
  for (const [key, token] of definitions)
    mapValue(key, resolve(token.value), suggest, token.priority);
  const fontSizes = new Map<string, number>();
  for (const { key, value, selector, priority } of ordinary) {
    if (key !== "font-size" || priority < 57) continue;
    const size = metric(resolve(value));
    if (size !== undefined && size > 0) fontSizes.set(selector, size);
  }
  for (const rule of ordinary) {
    const value = resolve(rule.value);
    const button = /(?:\bbutton\b|\bbtn\b|\[role=['"]?button)/i.test(
      rule.selector,
    );
    const primary = /(?:primary|accent|brand|cta)/i.test(rule.selector);
    const card = /\b(?:card|panel|dialog|surface)\b/i.test(rule.selector);
    const heading = /(?:^|[\s,>])h[1-6]\b|\bheading\b/i.test(rule.selector);
    if (rule.key === "border-radius") {
      if (button) mapValue("button-radius", value, suggest, rule.priority + 5);
      else if (card || rule.priority >= 57)
        mapValue("radius", value, suggest, rule.priority);
    } else if (
      rule.key === "accent-color" ||
      (primary && /^(?:background(?:-color)?|color)$/.test(rule.key))
    ) {
      mapValue(
        "accent",
        value,
        suggest,
        rule.priority + (rule.key === "color" ? 0 : 5),
      );
    } else if (button && /^(?:height|min-height)$/.test(rule.key)) {
      mapValue("button-height", value, suggest, rule.priority);
    } else if (heading && rule.key === "text-transform") {
      suggest("headingCase", value.trim().toLowerCase(), rule.priority);
    } else if (button && /^(?:background|background-color)$/.test(rule.key)) {
      const color = cssColor(value);
      if (color) {
        const rgb = [1, 3, 5].map((at) =>
          Number.parseInt(color.slice(at, at + 2), 16),
        );
        if (Math.max(...rgb) - Math.min(...rgb) >= 40)
          suggest("accent", color, rule.priority - 4);
      }
    } else if (
      rule.priority >= 57 &&
      rule.key === "line-height" &&
      /px$/i.test(value)
    ) {
      const height = metric(value);
      if (height !== undefined)
        suggest(
          "leading",
          height /
            (fontSizes.get(rule.selector) ?? fontSizes.get("body") ?? 16),
          rule.priority,
        );
    } else if ((card || rule.priority >= 57) && rule.key === "box-shadow") {
      if (value === "none") suggest("depth", 0, rule.priority);
      else if (
        /^-?(?:\d+(?:\.\d+)?px|0)\s+-?(?:\d+(?:\.\d+)?px|0)\s+/.test(value)
      ) {
        suggest(
          "depth",
          /^\S+\s+\S+\s+(?:0(?:px)?\s+|[#a-z])/i.test(value) ? 2 : 1,
          rule.priority,
        );
      }
    } else if (
      rule.key === "font-family" ||
      rule.key === "color-scheme" ||
      (rule.priority >= 57 &&
        /^(?:font-size|line-height|letter-spacing|gap)$/.test(rule.key))
    ) {
      mapValue(rule.key, value, suggest, rule.priority);
    }
  }
}

function collectStyledControls(root: DocumentFragment, suggest: Suggest) {
  const modes = new Map<Field, Map<Value, number>>();
  function vote(field: Field, value: unknown) {
    if (!accepts(field, value)) return;
    let counts = modes.get(field);
    if (!counts) modes.set(field, (counts = new Map()));
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  function chromatic(color: string | undefined) {
    if (!color) return;
    const channels = [1, 3, 5].map((at) =>
      Number.parseInt(color.slice(at, at + 2), 16),
    );
    if (Math.max(...channels) - Math.min(...channels) >= 45) return color;
  }
  const buttons =
    "button,input:is([type=button],[type=submit],[type=reset]),[role=button],a[href]";
  const cards =
    "article,section,aside,dialog,[role=dialog],[class~=card],[class~=panel]";
  const fills = new Map<string, string | undefined>();
  const hidden = new WeakMap<Element, boolean>();
  function isHidden(node: Element): boolean {
    const cached = hidden.get(node);
    if (cached !== undefined) return cached;
    const style = (node as HTMLElement).style;
    const result =
      node.hasAttribute("hidden") ||
      node.getAttribute("aria-hidden") === "true" ||
      node.matches("dialog:not([open])") ||
      style?.display === "none" ||
      style?.visibility === "hidden" ||
      style?.visibility === "collapse" ||
      (!!style?.opacity && Number(style.opacity) === 0) ||
      (node.parentElement !== null && isHidden(node.parentElement));
    hidden.set(node, result);
    return result;
  }
  for (const node of root.querySelectorAll<HTMLElement>("[style]")) {
    if (node.namespaceURI !== "http://www.w3.org/1999/xhtml") continue;
    const style = node.style;
    const radius = metric(style.borderRadius);
    const rounded = radius !== undefined && radius > 0 ? radius : undefined;
    const button = node.matches(buttons);
    const shadow =
      style.boxShadow !== "" &&
      style.boxShadow !== "none" &&
      !/\binset\b/.test(style.boxShadow);
    const border =
      /^(?:solid|double)$/.test(style.borderTopStyle) &&
      (metric(style.borderTopWidth) ?? 0) > 0;
    const namedCard = node.matches(cards);
    if (!button && !(rounded && (namedCard || shadow))) continue;
    if (isHidden(node)) continue;
    const background = style.backgroundColor;
    if (!fills.has(background)) fills.set(background, cssColor(background));
    const fill = fills.get(background);
    if (button) {
      const accent = chromatic(fill);
      if (accent && !node.matches(":disabled,[aria-disabled=true]"))
        vote("accent", accent);
      // A plain text link is not evidence for button geometry or typography.
      if (!rounded && !accent && !border && !shadow) continue;
      vote("buttonRadius", rounded);
      if (
        node.textContent?.trim() ||
        (node.localName === "input" && node.getAttribute("value"))
      ) {
        vote("font", knownFont(style.fontFamily));
        const size = metric(style.fontSize);
        if (size && size > 0) vote("bodySize", size);
      }
    } else if (
      node.firstElementChild &&
      (namedCard
        ? shadow || border || (fill && node.matches(".card,.panel"))
        : shadow && fill)
    ) {
      vote("radius", rounded);
    }
  }
  for (const [field, counts] of modes) {
    let winner: Value | undefined;
    let best = 1;
    let total = 0;
    for (const [value, count] of counts) {
      total += count;
      if (count > best) {
        winner = value;
        best = count;
      }
    }
    if (winner !== undefined && best * 2 > total) suggest(field, winner, 35);
  }
}

function collectHtml(html: string, suggest: Suggest): PageMetadata {
  const links: string[] = [];
  let width: number | undefined;
  let height: number | undefined;
  function pixels(value: string) {
    if (!/^(?:\d+\.?\d*|\.\d+)px$/i.test(value)) return;
    const size = Number.parseFloat(value);
    if (Number.isFinite(size) && size > 0) return size;
  }
  // Template contents are inert, including URLs and custom elements.
  const template = document.createElement("template");
  template.innerHTML = html.replace(
    /<(\/?)(html|body)(?=[\s/>])/gi,
    "<$1q-import-$2",
  );
  for (const node of template.content.querySelectorAll<HTMLElement>(
    "link[rel][href],style,q-import-html,q-import-body",
  )) {
    const tag = node.localName;
    if (tag === "style" && node.textContent && !node.hasAttribute("media")) {
      collectCss(node.textContent.replace(cssComments, ""), suggest);
    }
    const href = node.getAttribute("href");
    if (
      tag === "link" &&
      node
        .getAttribute("rel")
        ?.toLowerCase()
        .split(/\s+/)
        .includes("stylesheet") &&
      href
    )
      links.push(href);
    if (tag === "q-import-body") {
      width ??= pixels(node.style.width);
      height ??= pixels(node.style.height);
    }
    if (tag === "q-import-html" || tag === "q-import-body") {
      // Root custom properties are explicit tokens, separate from control evidence.
      const inline = node.getAttribute("style");
      if (inline) collectCss(inline.replace(cssComments, ""), suggest, "body");
      const theme =
        node.getAttribute("data-theme") ??
        node.getAttribute("data-mode") ??
        node.getAttribute("data-color-mode");
      if (theme) mapValue("mode", theme, suggest, 68);
      else if (node.classList.contains("dark")) suggest("dark", true, 60);
    }
  }
  collectStyledControls(template.content, suggest);
  return { links, width, height };
}

const literalSource = String.raw`(?:"[^"\r\n]*"|'[^'\r\n]*'|\x60[^\x60\r\n$]*\x60|true|false|-?(?:\d+\.?\d*|\.\d+))`;
const members = new RegExp(
  String.raw`(?:^|[,{;\s])(?:["']([\w-]+)["']|([\w-]+))\s*:\s*(${literalSource})(?=\s*(?:[,;}\n]|$))`,
  "g",
);
const props = new RegExp(
  String.raw`\b([\w-]+)\s*=\s*(?:\{\s*(${literalSource})\s*\}|(${literalSource}))`,
  "g",
);
const widgets =
  /^(?:Button|IconButton|TextField|Input|Field|Select|Slider|Checkbox|Switch|Dialog|Modal|Tabs|Badge|Alert|Card|Table|Navbar|Navigation|Sidebar|Stack|Grid|Heading|Form|Toggle|Drawer|Menu|Tooltip|TextArea|Combobox)$/;

function sourceLiteral(value: string): Value {
  if (/^["'`]/.test(value)) return value.slice(1, -1);
  if (value === "true" || value === "false") return value === "true";
  return Number(value);
}

function collectSource(text: string, suggest: Suggest) {
  const names = new Set<string>();
  const source = text.replace(/\/\*[\s\S]*?\*\/|^\s*\/\/[^\n]*/gm, "");
  if (
    /\b(?:createTheme|defineTheme|extendTheme|styled)\b|\b(?:theme|designTokens)\s*(?::[^=;]+)?=\s*\{|\bstyle\s*=\s*\{\s*\{/.test(
      source,
    )
  ) {
    for (const match of source.matchAll(members))
      mapValue(match[1] ?? match[2], sourceLiteral(match[3]), suggest, 53);
    const primary = new RegExp(
      String.raw`\b(?:primary|accent)\s*:\s*\{[^{}]*?\bmain\s*:\s*(${literalSource})`,
    );
    const match = primary.exec(source);
    if (match) mapValue("primary", sourceLiteral(match[1]), suggest, 54);
  }
  for (const match of source.matchAll(
    /\b(?:css|styled(?:\.\w+|\([^()\r\n]*\)))\s*`([^`$]+)`/g,
  )) {
    collectCss(`.q-ui{${match[1]}}`, (field, value, priority) =>
      suggest(field, value, priority - 12),
    );
  }
  for (const match of source.matchAll(
    /<([A-Z][\w.]*)\b((?:"[^"\r\n]*"|'[^'\r\n]*'|[^'">])*)>/g,
  )) {
    const name = match[1].split(".").pop() ?? "";
    if (widgets.test(name)) names.add(name);
    if (name === "Sidebar") suggest("navigation", "side", 40);
    if (name === "Navbar") suggest("navigation", "top", 40);
    const provider =
      /(?:Theme|DesignSystem|Appearance)(?:Provider|Root)?$/.test(name);
    if (!provider && !widgets.test(name)) continue;
    for (const prop of match[2].matchAll(props)) {
      const key = prop[1];
      const value = sourceLiteral(prop[2] ?? prop[3]);
      if (provider) mapValue(key, value, suggest, 56);
      else if (name === "Button" && key === "variant") {
        const button = {
          primary: "solid",
          solid: "solid",
          contained: "solid",
          secondary: "outline",
          outline: "outline",
          outlined: "outline",
          quiet: "soft",
          soft: "soft",
        };
        const style = Object.entries(button).find(
          ([variant]) => variant === value,
        )?.[1];
        suggest("buttonStyle", style, 48);
      } else if (
        /^(?:Field|TextField|Input)$/.test(name) &&
        key === "labelPosition"
      ) {
        suggest("labelPosition", value, 48);
      } else if (
        /^(?:Field|TextField|Input)$/.test(name) &&
        /^(?:field|variant)$/.test(key)
      ) {
        suggest(
          "field",
          value === "outlined"
            ? "outline"
            : value === "standard"
              ? "underline"
              : value,
          48,
        );
      } else if (
        /^(?:Navigation|Navbar)$/.test(name) &&
        /^(?:variant|layout)$/.test(key)
      ) {
        suggest("navigation", value, 48);
      } else if (name === "Tabs" && key === "variant") {
        suggest(
          "tabs",
          value === "segmented"
            ? "segment"
            : value === "underline"
              ? "line"
              : value,
          48,
        );
      }
    }
  }
  return [...names];
}

function localPath(path: string, ref: string): string | undefined {
  let target: string;
  try {
    target = decodeURIComponent(ref.split(/[?#]/, 1)[0].trim());
  } catch {
    return;
  }
  if (!target || /^(?:[a-z][a-z\d+.-]*:|\/\/)|[\\\x00-\x1f]/i.test(target))
    return;
  const parts = target.startsWith("/") ? [] : path.split("/").slice(0, -1);
  for (const part of target.split("/")) {
    if (part === "..") {
      if (!parts.length) return;
      parts.pop();
    } else if (part && part !== ".") parts.push(part);
  }
  return parts.join("/");
}

function linkedCss(
  file: TextInput,
  links: string[],
  styles: TextInput[],
): string {
  const visited = new Set<TextInput>();
  const ordered: string[] = [];
  let size = 0;
  function add(sheet: TextInput) {
    if (visited.has(sheet)) return;
    visited.add(sheet);
    for (const match of sheet.text.matchAll(
      /@import\s+(?:url\(\s*)?(?:"([^"\n]+)"|'([^'\n]+)'|([^\s;)]+))/gi,
    )) {
      include(sheet.path, match[1] ?? match[2] ?? match[3]);
    }
    if (size + sheet.text.length + 1 > maxCss)
      throw new Error("Linked stylesheets exceed 512 KB.");
    ordered.push(sheet.text);
    size += sheet.text.length + 1;
  }
  function include(parent: string, ref: string) {
    const path = localPath(parent, ref);
    if (!path) return;
    const exact = styles.find((sheet) => sheet.path === path);
    if (exact) {
      add(exact);
      return;
    }
    const basename = path.split("/").pop();
    const sameName = styles.filter(
      (sheet) => sheet.path === sheet.name && sheet.name === basename,
    );
    if (sameName.length === 1) add(sameName[0]);
  }
  for (const ref of links) include(file.path, ref);
  if (!visited.size) for (const sheet of styles) add(sheet);
  return ordered.join("\n");
}

export async function extractDesign(files: File[]): Promise<{
  changes: Choices;
  screens: Screen[];
  evidence: string[];
  locks?: Field[];
}> {
  const candidates = new Map<Field, { value: Value; priority: number }>();
  const screens: Screen[] = [];
  const evidence: string[] = [];
  const issues: string[] = [];
  const styles: TextInput[] = [];
  const pages: ({ file: TextInput } & PageMetadata)[] = [];
  let locks: Field[] | undefined;
  let bundleSeen = false;
  let inputSize = 0;
  let imageSize = 0;
  let previewSize = 0;
  let inputCount = 0;
  let ignored = 0;
  let componentEvidence = false;
  function addScreen(screen: Screen) {
    if (screens.length >= maxScreens)
      throw new Error("Only the first six screen previews are kept.");
    const cleaned = cleanScreen(screen);
    if (!cleaned.image) {
      if (!cleaned.html) throw new Error("No safe screen content remained.");
      const template = document.createElement("template");
      template.innerHTML = cleaned.html;
      const root = template.content.firstElementChild;
      if (
        !template.content.textContent?.trim() &&
        !root?.childElementCount &&
        template.content.childElementCount <= 1
      ) {
        throw new Error("No safe screen content remained.");
      }
    }
    const length = cleaned.image?.length ?? 0;
    const total =
      length + (cleaned.html?.length ?? 0) + (cleaned.css?.length ?? 0);
    if (imageSize + length > 2 * MiB)
      throw new Error("Screen images exceed the 2 MB preview limit.");
    if (previewSize + total > 3 * MiB)
      throw new Error("Screens exceed the 3 MB preview limit.");
    imageSize += length;
    previewSize += total;
    screens.push(cleaned);
    return cleaned;
  }
  for (const file of files) {
    const extension = file.name.split(".").pop()?.toLowerCase();
    const kind =
      extension && Object.hasOwn(extensions, extension)
        ? extensions[extension]
        : undefined;
    if (!kind) {
      ignored++;
      continue;
    }
    const name = file.name.slice(0, 180);
    if (++inputCount > 32) {
      issues.push("Only the first 32 supported files were read.");
      break;
    }
    const maxSize = kind === "json" || kind === "image" ? 8 * MiB : MiB;
    if (file.size > maxSize) {
      issues.push(`${name}: exceeds ${maxSize / MiB} MB.`);
      continue;
    }
    if (inputSize + file.size > 20 * MiB) {
      issues.push(`${name}: skipped because the import exceeds 20 MB.`);
      continue;
    }
    inputSize += file.size;
    const local = new Map<Field, { value: Value; priority: number }>();
    function suggest(field: Field, value: unknown, priority: number) {
      if (
        accepts(field, value) &&
        (local.get(field)?.priority ?? 0) <= priority
      )
        local.set(field, { value, priority });
    }
    let details = "";
    try {
      if (kind === "image") {
        if (screens.length >= maxScreens)
          throw new Error("Only the first six screen previews are kept.");
        const { accent, ...preview } = await readRaster(file);
        const screen = addScreen({ name, ...preview });
        suggest("accent", accent, 15);
        details = `screenshot preview (${screen.width} × ${screen.height})${accent ? `; estimated accent ${accent}` : ""}`;
      } else {
        const text = await file.text();
        const entry = {
          name,
          path: file.webkitRelativePath || file.name,
          text,
        };
        if (kind === "json") {
          const parsed: unknown = JSON.parse(text);
          if (!object(parsed)) throw new Error("No design tokens found.");
          if (parsed.format === "quirk-design/1") {
            if (bundleSeen)
              throw new Error(
                "Only one portable design profile can be imported at a time.",
              );
            const imported = fromBundle(parsed);
            bundleSeen = true;
            locks = imported.locks;
            for (const [field, value] of Object.entries(imported.changes ?? {}))
              suggest(field, value, 100);
            for (const screen of imported.screens ?? []) {
              try {
                addScreen(screen);
              } catch (error) {
                issues.push(
                  `${name} / ${screen.name}: ${error instanceof Error ? error.message : String(error)}`,
                );
              }
            }
            details = "portable Quirk profile";
          } else {
            const style = object(parsed.style) ? parsed.style : parsed;
            const quirk =
              /^quirk(?:-style)?(?:-.*)?\.json$/i.test(file.name) ||
              (typeof style.name === "string" &&
                typeof style.accent === "string" &&
                typeof style.radius === "number" &&
                typeof style.density === "number");
            if (quirk) {
              for (const [field, value] of Object.entries(style))
                suggest(field, value, 90);
              if (object(style.variants)) {
                for (const [field, value] of Object.entries(style.variants))
                  suggest(field, value, 90);
              }
            }
            readTokens(parsed, suggest);
            if (local.size) details = quirk ? "Quirk style" : "design tokens";
            else throw new Error("No supported design tokens found.");
          }
        } else if (kind === "css") {
          styles.push(entry);
          collectCss(text.replace(cssComments, ""), suggest);
          details = local.size
            ? "stylesheet choices"
            : "stylesheet with no supported design choices";
        } else if (kind === "html") {
          pages.push({ file: entry, ...collectHtml(text, suggest) });
          if (local.size) details = "HTML style evidence";
        } else {
          const components = collectSource(text, suggest);
          if (components.length) {
            componentEvidence = true;
            details = `UI source; found ${components.sort().slice(0, 10).join(", ")}${components.length > 10 ? ", and more" : ""}${local.size ? "" : "; no supported design choices"}`;
          } else if (local.size) details = "source theme values";
          else
            throw new Error(
              "No theme values or recognizable UI components found.",
            );
        }
      }
      for (const [field, suggestion] of local) {
        if ((candidates.get(field)?.priority ?? 0) < suggestion.priority)
          candidates.set(field, suggestion);
      }
      if (details)
        evidence.push(
          `${name}: ${details}${local.size ? ` (${[...local.keys()].slice(0, 10).join(", ")}${local.size > 10 ? ", …" : ""})` : ""}.`,
        );
    } catch (error) {
      issues.push(
        `${name}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
  for (const { file, links, width, height } of pages) {
    try {
      let css: string | undefined;
      try {
        css = linkedCss(file, links, styles);
      } catch (error) {
        issues.push(
          `${file.name}: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
      const screen = addScreen({
        name: file.name,
        html: file.text,
        css,
        width: width ?? 1200,
        height: height ?? 800,
      });
      evidence.push(
        `${file.name}: HTML preview (${screen.width} × ${screen.height})${css && screen.css ? " with selected CSS" : ""}.`,
      );
    } catch (error) {
      issues.push(
        `${file.name}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
  if (ignored)
    issues.push(
      `Skipped ${ignored} unsupported ${ignored === 1 ? "file" : "files"}.`,
    );
  if (!candidates.size && !screens.length && !componentEvidence) {
    throw new Error(
      issues.length
        ? `No design could be imported. ${issues.slice(0, 3).join(" ")}`
        : "No design found. Choose a token JSON file, stylesheet, HTML or UI source file, or screen image.",
    );
  }
  return {
    changes: Object.fromEntries(
      [...candidates].map(([field, result]) => [field, result.value]),
    ),
    screens,
    evidence: [...evidence, ...issues],
    ...(locks ? { locks } : {}),
  };
}
