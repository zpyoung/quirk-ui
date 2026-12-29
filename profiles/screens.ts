import { tokens, type Style } from "../styles";
import type { Field, Screen } from "./types";

const htmlTags = new Set(
  `a abbr address article aside b bdi bdo blockquote br button caption cite code col colgroup data dd del details dfn div dl dt em fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 header hgroup hr i img input ins kbd label legend li main mark menu meter nav ol optgroup option output p pre progress q s samp section select small span strong sub summary sup table tbody td textarea tfoot th thead time tr u ul var wbr`.split(
    " ",
  ),
);
const svgTags = new Set(
  `svg g path rect circle ellipse line polyline polygon text tspan title desc`.split(
    " ",
  ),
);
const dropTags = new Set(
  `applet audio base canvas embed frame frameset iframe link math meta noscript object portal script template title video`.split(
    " ",
  ),
);
const htmlAttributes =
  /^(?:class|id|role|lang|dir|title|hidden|aria-[a-z][\w-]*)$/;
const styleDataAttributes =
  /^data-(?:theme|state|variant|size|orientation|side|align|slot|card|surface|muted|disabled|highlighted|selected|placeholder)$/;
const qaDataAttributes = /^data-(?:testid|test-id|test|qa|cy)$/;
const controlAttributes = new Map(
  Object.entries({
    input:
      "type value placeholder checked multiple size min max step disabled readonly",
    button: "disabled",
    select: "size multiple disabled",
    option: "selected disabled label value",
    optgroup: "label disabled",
    textarea: "cols rows placeholder disabled readonly",
    img: "src alt width height",
    ol: "start reversed type",
    li: "value",
    td: "colspan rowspan",
    th: "colspan rowspan scope",
    col: "span",
    colgroup: "span",
    meter: "min max value low high optimum",
    progress: "max value",
    details: "open",
  }).map(([tag, attrs]) => [tag, new Set(attrs.split(" "))]),
);
const svgAttributes =
  /^(?:viewBox|preserveAspectRatio|d|points|x|y|x[12]|y[12]|rx|ry|cx|cy|r|height|width|dx|dy|text-anchor|fill|fill-opacity|fill-rule|stroke|stroke-width|stroke-opacity|stroke-linecap|stroke-linejoin|stroke-dasharray|stroke-dashoffset|clip-rule|opacity|transform)$/;
const inputTypes =
  /^(?:text|search|email|url|tel|number|password|checkbox|radio|range|date|datetime-local|month|time|week|color|button|submit|reset|hidden)$/i;
const imageLimit = 16 * 1024 * 1024;
const htmlLimit = 4 * 1024 * 1024;
const cssLimit = 1024 * 1024;

function raster(value: unknown): string | undefined {
  if (typeof value !== "string" || value.length > imageLimit) return;
  const match =
    /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/i.exec(value);
  if (!match || match[2].length < 16 || match[2].length % 4) return;
  const bytes = atob(match[2].slice(0, 16));
  const kind = match[1].toLowerCase();
  if (
    (kind === "png" && bytes.startsWith("\x89PNG\r\n\x1a\n")) ||
    (kind === "jpeg" && bytes.startsWith("\xff\xd8\xff")) ||
    (kind === "webp" && bytes.startsWith("RIFF") && bytes.slice(8) === "WEBP")
  )
    return value;
}

const properties = new Set(
  `accent-color align-content align-items align-self animation animation-delay animation-direction animation-duration animation-fill-mode animation-iteration-count animation-name animation-play-state animation-timing-function appearance aspect-ratio backdrop-filter background background-blend-mode background-color background-image background-position background-repeat background-size block-size border border-block border-block-color border-block-end border-block-start border-bottom border-bottom-color border-bottom-left-radius border-bottom-right-radius border-bottom-style border-bottom-width border-collapse border-color border-end-end-radius border-end-start-radius border-inline border-inline-color border-inline-end border-inline-start border-left border-left-color border-left-style border-left-width border-radius border-right border-right-color border-right-style border-right-width border-spacing border-start-end-radius border-start-start-radius border-style border-top border-top-color border-top-left-radius border-top-right-radius border-top-style border-top-width border-width bottom box-shadow box-sizing caption-side caret-color clear color color-scheme column-count column-gap column-rule column-width content direction display empty-cells filter flex flex-basis flex-direction flex-flow flex-grow flex-shrink flex-wrap float font font-family font-feature-settings font-kerning font-optical-sizing font-size font-style font-variant font-variant-numeric font-variation-settings font-weight gap grid grid-area grid-auto-columns grid-auto-flow grid-auto-rows grid-column grid-column-end grid-column-start grid-row grid-row-end grid-row-start grid-template grid-template-areas grid-template-columns grid-template-rows height inline-size inset inset-block inset-block-end inset-block-start inset-inline inset-inline-end inset-inline-start isolation justify-content justify-items justify-self left letter-spacing line-height list-style list-style-position list-style-type margin margin-block margin-block-end margin-block-start margin-bottom margin-inline margin-inline-end margin-inline-start margin-left margin-right margin-top max-block-size max-height max-inline-size max-width min-block-size min-height min-inline-size min-width mix-blend-mode object-fit object-position opacity order outline outline-color outline-offset outline-style outline-width overflow overflow-wrap overflow-x overflow-y padding padding-block padding-block-end padding-block-start padding-bottom padding-inline padding-inline-end padding-inline-start padding-left padding-right padding-top perspective place-content place-items place-self position right rotate row-gap scale scrollbar-width table-layout text-align text-decoration text-decoration-color text-decoration-line text-decoration-style text-decoration-thickness text-indent text-overflow text-shadow text-transform text-underline-offset text-wrap top transform transform-origin translate vertical-align visibility white-space width word-break word-spacing writing-mode z-index fill fill-opacity fill-rule stroke stroke-dasharray stroke-dashoffset stroke-linecap stroke-linejoin stroke-opacity stroke-width`.split(
    " ",
  ),
);
for (const key of [
  "animation-composition",
  "animation-timeline",
  "background-attachment",
  "background-clip",
  "background-origin",
  "border-image-outset",
  "border-image-repeat",
  "border-image-slice",
  "border-image-width",
  "clip-path",
  "contain",
  "container",
  "container-name",
  "container-type",
  "cursor",
  "overscroll-behavior",
  "pointer-events",
  "scroll-behavior",
  "text-rendering",
  "transform-style",
  "transition",
  "transition-behavior",
  "transition-delay",
  "transition-duration",
  "transition-property",
  "transition-timing-function",
  "user-select",
])
  properties.add(key);
const functions = new Set(
  `var calc min max clamp rgb rgba hsl hsla hwb lab lch oklab oklch color color-mix linear-gradient radial-gradient conic-gradient repeating-linear-gradient repeating-radial-gradient repeating-conic-gradient repeat minmax fit-content matrix matrix3d translate translatex translatey translatez translate3d scale scalex scaley scalez scale3d rotate rotatex rotatey rotatez rotate3d skew skewx skewy perspective cubic-bezier steps linear blur brightness contrast drop-shadow grayscale hue-rotate invert opacity saturate sepia counter counters`.split(
    " ",
  ),
);

// Imported declarations cannot contain external resources, even through custom properties.
function safeValue(value: string): boolean {
  if (
    value.length > 4096 ||
    /[\\<>{};@\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value) ||
    /\/\*/.test(value) ||
    /--q-screen-/i.test(value)
  )
    return false;
  for (const match of value.matchAll(/([\w-]+)\s*\(/g)) {
    if (!functions.has(match[1].toLowerCase())) return false;
  }
  return true;
}

const physicalRadius = [
  "border-top-left-radius",
  "border-top-right-radius",
  "border-bottom-left-radius",
  "border-bottom-right-radius",
];

let shorthandsByLonghand: Map<string, string[]> | undefined;

function shorthandIndex(): Map<string, string[]> {
  if (shorthandsByLonghand) return shorthandsByLonghand;
  // Ask CSSOM which longhands each allowed shorthand expands to in this browser.
  const probe = document.createElement("span").style;
  const index = new Map<string, string[]>();
  for (const shorthand of properties) {
    probe.setProperty(shorthand, "initial");
    for (let i = 0; i < probe.length; i++) {
      const longhand = probe[i];
      if (longhand === shorthand) continue;
      const candidates = index.get(longhand);
      if (candidates) candidates.push(shorthand);
      else index.set(longhand, [shorthand]);
    }
    probe.removeProperty(shorthand);
  }
  return (shorthandsByLonghand = index);
}

function declarations(style: CSSStyleDeclaration, scaled = false): string {
  let output = "";
  let handledShorthands: Set<string> | undefined;
  for (let i = 0; i < style.length; i++) {
    let key = style[i];
    let value = style.getPropertyValue(key).trim();
    if (!value && !key.startsWith("--")) {
      // Pending substitutions have blank longhands. Recover only shorthands
      // CSSOM can still serialize, at the first constituent's position.
      for (const shorthand of shorthandIndex().get(key) ?? []) {
        handledShorthands ??= new Set();
        if (handledShorthands.has(shorthand)) continue;
        handledShorthands.add(shorthand);
        const pending = style.getPropertyValue(shorthand).trim();
        if (!/\bvar\(/i.test(pending)) continue;
        key = shorthand;
        value = pending;
        break;
      }
    }
    if (!properties.has(key) && !/^--(?!q-screen-)[\w-]{1,80}$/i.test(key))
      continue;
    if (!value || !safeValue(value)) continue;
    // Keep the app's type hierarchy rather than converting every font size to body size.
    const adjusted =
      scaled &&
      key === "font-size" &&
      /\d(?:px|pt|pc|in|mm|cm|q)\b/i.test(value)
        ? `calc(${value} * var(--q-screen-type-scale))`
        : value;
    const important = style.getPropertyPriority(key) ? "!important" : "";
    output += `${key}:${adjusted}${important};`;
    if (scaled && key === "font") {
      const size = style.getPropertyValue("font-size");
      if (/\d(?:px|pt|pc|in|mm|cm|q)\b/i.test(size) && safeValue(size)) {
        output += `font-size:calc(${size} * var(--q-screen-type-scale))${important};`;
      }
    }
  }
  return output;
}

function rules(
  list: CSSRuleList,
  budget: { remaining: number },
  scaled: boolean,
  depth = 0,
): string {
  if (depth > 6) return "";
  let output = "";
  for (const rule of list) {
    if (--budget.remaining < 0) break;
    if (rule instanceof CSSStyleRule) {
      const selector = rule.selectorText;
      // Keep the parsed selector's CSS escapes, but do not emit literal
      // markup delimiters into the iframe's style tag.
      if (!selector || selector.includes("<")) continue;
      const style = declarations(rule.style, scaled);
      const children = (rule as CSSStyleRule & { cssRules?: CSSRuleList })
        .cssRules;
      const nested = children ? rules(children, budget, scaled, depth + 1) : "";
      if (style || nested) output += `${selector}{${style}${nested}}`;
    } else if (
      rule instanceof CSSMediaRule ||
      rule instanceof CSSSupportsRule
    ) {
      const condition = rule.conditionText;
      if (/[\\<>{};@]/.test(condition)) continue;
      const children = rules(rule.cssRules, budget, scaled, depth + 1);
      if (children)
        output += `@${rule instanceof CSSMediaRule ? "media" : "supports"} ${condition}{${children}}`;
    } else if (
      typeof CSSLayerBlockRule !== "undefined" &&
      rule instanceof CSSLayerBlockRule
    ) {
      if (!/^[-\w.]*$/.test(rule.name) || /^q-profile(?:\.|$)/i.test(rule.name))
        continue;
      const children = rules(rule.cssRules, budget, scaled, depth + 1);
      if (children) output += `@layer ${rule.name}{${children}}`;
    } else if (
      typeof CSSKeyframesRule !== "undefined" &&
      rule instanceof CSSKeyframesRule &&
      /^[-\w]+$/.test(rule.name)
    ) {
      let frames = "";
      for (const item of rule.cssRules) {
        if (--budget.remaining < 0) break;
        const frame = item as CSSKeyframeRule; // A keyframes rule contains only keyframe rules.
        const style = declarations(frame.style);
        if (style) frames += `${frame.keyText}{${style}}`;
      }
      if (frames) output += `@keyframes ${rule.name}{${frames}}`;
    }
  }
  return output;
}

function cleanCss(source: string, scaled = false): string {
  if (
    !source ||
    typeof CSSStyleSheet === "undefined" ||
    typeof CSSStyleSheet.prototype.replaceSync !== "function"
  )
    return "";
  // A constructed sheet is never attached; @import cannot load here.
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(source.slice(0, cssLimit));
  return rules(sheet.cssRules, { remaining: 8000 }, scaled);
}

const trusted = new WeakSet<Screen>();
const safeCopies = new WeakMap<Screen, Screen>();

function copyAttributes(
  from: Element,
  node: Element,
  tag: string,
  svg = false,
) {
  const privateInput =
    tag === "input" &&
    /^(?:password|hidden)$/i.test(from.getAttribute("type") ?? "");
  for (const { name, value } of from.attributes) {
    if (privateInput && name === "value") continue;
    if (
      name === "style" &&
      (from instanceof HTMLElement || from instanceof SVGElement)
    ) {
      const style = declarations(from.style);
      if (style) node.setAttribute("style", style);
    } else if (tag === "img" && name === "src") {
      const local = raster(value);
      if (local) node.setAttribute("src", local);
    } else if (name === "type" && tag === "input") {
      if (inputTypes.test(value)) node.setAttribute("type", value);
    } else if (
      htmlAttributes.test(name) ||
      ((styleDataAttributes.test(name) || qaDataAttributes.test(name)) &&
        /^[\w .:-]{0,80}$/.test(value)) ||
      (svg
        ? svgAttributes.test(name) && safeValue(value)
        : controlAttributes.get(tag)?.has(name))
    ) {
      node.setAttribute(name, value);
    }
  }
}

function cleanMarkup(source: string): { html: string; css: string } {
  // Unlike DOMParser's HTML documents, a template's contents cannot initiate image or frame loads.
  const input = document.createElement("template");
  input.innerHTML = source
    .slice(0, htmlLimit)
    .replace(/<(\/?)(html|body)(?=[\s/>])/gi, "<$1q-import-$2");
  const output = document.createElement("template");
  const owner = output.content.ownerDocument;
  const css: string[] = [];
  const html = owner.createElement("q-import-html");
  const body = owner.createElement("q-import-body");
  html.appendChild(body);
  output.content.appendChild(html);
  const stack: { from: Node; into: Node }[] = [
    { from: input.content, into: body },
  ];
  while (stack.length) {
    const { from, into } = stack.pop()!;
    if (from.nodeType === Node.TEXT_NODE) {
      into.appendChild(owner.createTextNode(from.nodeValue ?? ""));
      continue;
    }
    let target = into;
    if (from instanceof Element) {
      const tag = from.localName;
      const svg = from.namespaceURI === "http://www.w3.org/2000/svg";
      if (tag === "style" && !svg) {
        const media = from.getAttribute("media");
        const text = from.textContent ?? "";
        css.push(
          media && !/[\\<>{};@]/.test(media)
            ? `@media ${media}{${text}}`
            : text,
        );
        continue;
      }
      // Exported screens already have inert wrappers. Keep one canonical
      // pair and sanitize attributes on it just like a fresh import.
      if (
        from.namespaceURI === "http://www.w3.org/1999/xhtml" &&
        (tag === "q-import-html" || tag === "q-import-body")
      )
        copyAttributes(from, tag === "q-import-html" ? html : body, tag);
      if (svg ? !svgTags.has(tag) : dropTags.has(tag)) continue;
      if (
        svg ||
        (htmlTags.has(tag) &&
          from.namespaceURI === "http://www.w3.org/1999/xhtml")
      ) {
        const node = svg
          ? owner.createElementNS(from.namespaceURI, tag)
          : owner.createElement(tag);
        copyAttributes(from, node, tag, svg);
        into.appendChild(node);
        target = node;
      } else if (from.namespaceURI !== "http://www.w3.org/1999/xhtml") {
        continue;
      }
    } else if (from.nodeType !== Node.DOCUMENT_FRAGMENT_NODE) {
      continue;
    }
    for (let child = from.lastChild; child; child = child.previousSibling)
      stack.push({ from: child, into: target });
  }
  return {
    html: body.innerHTML.trim() ? output.innerHTML : "",
    css: css.join("\n"),
  };
}

function dimension(value: number): number {
  if (!Number.isFinite(value) || value <= 0)
    throw new Error("Invalid profile screen dimensions.");
  return Math.max(1, Math.min(4096, Math.round(value)));
}

export function cleanScreen(screen: Screen): Screen {
  if (trusted.has(screen)) return screen;
  const cached = safeCopies.get(screen);
  if (cached) return cached;
  const width = dimension(screen.width);
  const height = dimension(screen.height);
  const image = raster(screen.image);
  const source = typeof screen.html === "string" ? screen.html : "";
  const stylesheet = typeof screen.css === "string" ? screen.css : "";
  const markup =
    typeof document !== "undefined" && source ? cleanMarkup(source) : undefined;
  const embeddedCss = markup?.css;
  const css = cleanCss(
    embeddedCss && stylesheet
      ? `${embeddedCss}\n${stylesheet}`
      : embeddedCss || stylesheet,
  );
  const clean = Object.freeze({
    name:
      typeof screen.name === "string" && screen.name.trim()
        ? screen.name.trim().slice(0, 160)
        : "App screen",
    width,
    height,
    ...(markup?.html ? { html: markup.html } : {}),
    ...(css ? { css } : {}),
    ...(image ? { image } : {}),
  });
  trusted.add(clean);
  safeCopies.set(screen, clean);
  return clean;
}

const controls =
  'button,input:is([type="button"],[type="submit"],[type="reset"]),[role="button"]';
const surfaces =
  'article,fieldset,.card,.panel,.tile,.surface,.widget,#card,#panel,[role="dialog"],[class$="-card"],[class*="-card "],[class$="-panel"],[class*="-panel "],[data-card],[data-surface]';
const formFields =
  'select,textarea,input:not([type="button"],[type="submit"],[type="reset"],[type="checkbox"],[type="radio"],[type="range"],[type="hidden"],[type="color"])';
const muted = "small,figcaption,.muted,.text-muted,[data-muted]";
const selected =
  '[aria-selected="true"],[aria-current]:not([aria-current="false"])';
const headings = 'h1,h2,h3,h4,h5,h6,[role="heading"]';
const text = "p,li,td,th,dt,dd,label,blockquote,figcaption,summary,small,time";
const accentTargets = `a,${controls},input:is([type="range"],[type="checkbox"],[type="radio"]),progress,:is([role="tab"],[role="option"]):is(${selected})`;
const surfaceText = `${headings},${text}`;

const radiusContainers =
  "article,aside,details,div,fieldset,figure,footer,form,header,main,nav,ol,section,ul";
const radiusProperties = [
  ...physicalRadius,
  "border-start-start-radius",
  "border-start-end-radius",
  "border-end-start-radius",
  "border-end-end-radius",
];
const radiusTargets = `:is(${surfaces},[data-q-screen-radius]):not(:is(${controls}))`;

type Markup = {
  html: HTMLElement;
  body: HTMLElement;
  source: RenderedMarkup;
  radiusBody?: string;
  focused: Map<string, RenderedMarkup>;
  sheet?: CSSStyleSheet;
  scaledCss?: string;
};
type RenderedMarkup = { body: string; htmlAttrs: string; bodyAttrs: string };
const markups = new WeakMap<Screen, Markup>();
const attrs = (node: HTMLElement) =>
  Array.from(
    node.attributes,
    ({ name, value }) => ` ${name}="${escape(value)}"`,
  ).join("");
const snapshot = (html: HTMLElement, body: HTMLElement): RenderedMarkup => ({
  body: body.innerHTML,
  htmlAttrs: attrs(html),
  bodyAttrs: attrs(body),
});

function getMarkup(screen: Screen): Markup | undefined {
  if (!screen.html || typeof document === "undefined") return;
  const cached = markups.get(screen);
  if (cached) return cached;
  const template = document.createElement("template");
  template.innerHTML = screen.html;
  const sourceHtml = template.content.querySelector("q-import-html");
  const sourceBody = sourceHtml?.querySelector("q-import-body");
  if (!sourceHtml || !sourceBody) return;
  const owner = template.content.ownerDocument;
  const html = owner.createElement("html");
  const body = owner.createElement("body");
  for (const [from, to] of [
    [sourceHtml, html],
    [sourceBody, body],
  ] as const)
    for (const { name, value } of from.attributes) to.setAttribute(name, value);
  if (!html.hasAttribute("lang")) html.setAttribute("lang", "en");
  while (sourceBody.firstChild) body.appendChild(sourceBody.firstChild);
  html.appendChild(body);
  // Attach to a detached fragment, not a live document; original selectors can
  // match html/body ancestors without allowing anything to load.
  template.content.replaceChildren(html);
  let sheet: CSSStyleSheet | undefined;
  if (screen.css) {
    sheet = new CSSStyleSheet();
    sheet.replaceSync(screen.css);
  }
  const source = snapshot(html, body);
  markRadiusTargets(body, sheet?.cssRules);
  const markup: Markup = { html, body, source, focused: new Map(), sheet };
  markups.set(screen, markup);
  return markup;
}

function markRadiusTargets(body: HTMLElement, rules?: CSSRuleList) {
  const candidates = `:is(${radiusContainers}):not(:is(${surfaces},${controls}))`;
  const authoredRadius = ["border-radius", ...radiusProperties];
  const rounded = (style: CSSStyleDeclaration) =>
    authoredRadius.some((key) => {
      const value = style.getPropertyValue(key);
      return (
        value !== "" &&
        !/^0(?:px|%|em|rem)?(?:(?:\s+|\s*\/\s*)0(?:px|%|em|rem)?)*$/i.test(
          value,
        )
      );
    });
  const outlined = (style: CSSStyleDeclaration) =>
    /^(?:solid|dashed|dotted|double|groove|ridge|inset|outset)$/.test(
      style.borderTopStyle,
    ) && parseFloat(style.borderTopWidth) > 0;
  for (const node of body.querySelectorAll<HTMLElement>(
    `${candidates}[style]`,
  )) {
    const style = node.style;
    const raised = style.boxShadow && style.boxShadow !== "none";
    if (rounded(style) || raised || outlined(style))
      node.setAttribute("data-q-screen-radius", "");
  }
  function visit(list: CSSRuleList, parent?: string) {
    for (const rule of list) {
      if (rule instanceof CSSStyleRule) {
        let selector = rule.selectorText;
        if (parent) {
          const ancestor = `:is(${parent})`;
          let explicit = false;
          selector = selector.replace(
            /\\[\s\S]|"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|&/g,
            (part) => {
              if (part !== "&") return part;
              explicit = true;
              return ancestor;
            },
          );
          if (!explicit) selector = `${ancestor} :is(${selector})`;
        }
        // Older exports can have an outline but no radius because their
        // sanitizer dropped the variable shorthand.
        if (
          authoredRadius.some((key) => rule.style.getPropertyValue(key)) ||
          outlined(rule.style)
        ) {
          for (const node of body.querySelectorAll(
            `${candidates}:is(${selector})`,
          ))
            node.setAttribute("data-q-screen-radius", "");
        }
        const nested = rule as CSSStyleRule & { cssRules?: CSSRuleList };
        if (nested.cssRules) visit(nested.cssRules, selector);
      } else if (rule instanceof CSSMediaRule) {
        // The iframe viewport can differ from the app viewport; a candidate
        // may be defined only at one of the screen's breakpoints.
        visit(rule.cssRules, parent);
      } else if (
        rule instanceof CSSSupportsRule ||
        (typeof CSSLayerBlockRule !== "undefined" &&
          rule instanceof CSSLayerBlockRule)
      )
        visit(rule.cssRules, parent);
    }
  }
  if (rules) visit(rules);
}

type Features = {
  base: boolean;
  surfaces: boolean;
  controls: boolean;
  headings: boolean;
  text: boolean;
  accent: boolean;
  motion: boolean;
  fields: boolean;
  muted: boolean;
  selected: boolean;
};
const features = new WeakMap<Screen, Features>();
const hidden =
  '[hidden], [aria-hidden="true"], input[type="hidden"], [style*="display:none;"], [style*="visibility:hidden;"]';
const visible = `:not(${hidden}, :is(${hidden}) *)`;

function hasVisibleMotion(root: HTMLElement, sheet?: CSSStyleSheet): boolean {
  if (!sheet) return false;
  const names = new Set<string>();
  const animated: CSSStyleRule[] = [];
  function visit(rules: CSSRuleList) {
    for (const rule of rules) {
      if (rule instanceof CSSKeyframesRule && rule.cssRules.length > 1)
        names.add(rule.name);
      else if (rule instanceof CSSStyleRule && rule.style.animationName)
        animated.push(rule);
      else if (
        rule instanceof CSSMediaRule ||
        rule instanceof CSSSupportsRule ||
        (typeof CSSLayerBlockRule !== "undefined" &&
          rule instanceof CSSLayerBlockRule)
      )
        visit(rule.cssRules);
    }
  }
  visit(sheet.cssRules);
  if (!names.size) return false;
  const plays = (style: CSSStyleDeclaration) => {
    const durations = style.animationDuration.split(",");
    const states = style.animationPlayState.split(",");
    const iterations = style.animationIterationCount.split(",");
    return style.animationName
      .split(",")
      .some(
        (name, index) =>
          names.has(name.trim()) &&
          parseFloat(durations[index % durations.length]) > 0 &&
          states[index % states.length].trim() !== "paused" &&
          parseFloat(iterations[index % iterations.length]) !== 0,
      );
  };
  for (const rule of animated)
    if (
      plays(rule.style) &&
      (root.matches(`:is(${rule.selectorText})${visible}`) ||
        root.querySelector(`:is(${rule.selectorText})${visible}`))
    )
      return true;
  if (plays(root.style)) return true;
  for (const node of root.querySelectorAll<HTMLElement | SVGElement>(
    `[style]${visible}`,
  ))
    if (plays(node.style)) return true;
  return false;
}

function featureSet(screen: Screen): Features {
  const cached = features.get(screen);
  if (cached) return cached;
  const markup = getMarkup(screen);
  const root = markup?.body;
  const has = (selector: string) =>
    !!root?.querySelector(`:is(${selector})${visible}`);
  let base = false;
  if (root) {
    const walker = root.ownerDocument.createTreeWalker(
      root,
      NodeFilter.SHOW_TEXT,
    );
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (node.nodeValue?.trim() && !node.parentElement?.closest(hidden)) {
        base = true;
        break;
      }
    }
  }
  const available = {
    base,
    surfaces: has(radiusTargets),
    controls: has(controls),
    headings: has(headings),
    text: has(text),
    accent: has(accentTargets),
    fields: has(formFields),
    muted: has(muted),
    selected: has(`:is(${selected}):not(:is(${controls}))`),
    motion: !!root && hasVisibleMotion(root, markup?.sheet),
  };
  features.set(screen, available);
  return available;
}

export function supportsScreen(screen: Screen, field: Field): boolean {
  const f = featureSet(cleanScreen(screen));
  switch (field) {
    case "radius":
      return f.surfaces;
    case "buttonRadius":
    case "buttonStyle":
    case "buttonSize":
      return f.controls;
    case "accent":
    case "dark:accent":
      return f.accent;
    case "headingCase":
    case "tracking":
      return f.headings;
    case "leading":
      return f.text;
    case "font":
    case "bodySize":
      return f.base;
    case "density":
      return f.surfaces || f.controls;
    case "dark":
    case "tone":
    case "dark:canvas":
      return f.base || f.surfaces;
    case "dark:surface":
    case "dark:border":
    case "dark:shadow":
      return f.surfaces;
    case "dark:ink":
      return f.base;
    case "dark:muted":
      return f.muted;
    case "dark:control":
      return f.fields;
    case "dark:selection":
      return f.selected;
    case "motion":
      return (
        f.motion &&
        typeof matchMedia !== "undefined" &&
        !matchMedia("(prefers-reduced-motion: reduce)").matches
      );
    default:
      return false;
  }
}

const fallbackFonts: Record<Style["font"], string> = {
  Inter: "Inter, system-ui, sans-serif",
  Manrope: "Manrope, Avenir, sans-serif",
  Lora: "Lora, Georgia, serif",
  "IBM Plex Mono": '"IBM Plex Mono", ui-monospace, monospace',
  "Space Grotesk": '"Space Grotesk", "Trebuchet MS", sans-serif',
  Nunito: 'Nunito, "Arial Rounded MT Bold", "Gill Sans", sans-serif',
  Fraunces: "Fraunces, Palatino, serif",
};
const csp =
  "default-src 'none'; script-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src 'none'; connect-src 'none'; form-action 'none'; base-uri 'none'; object-src 'none'; frame-src 'none'; media-src 'none'";
const escape = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (char) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        char
      ]!,
  );

type FocusRule = readonly [
  selector: string,
  declarations: Readonly<Record<string, string>>,
];
const buttonTargets = `body :is(${controls})`;
const surfaceTargets = `body :is(${radiusTargets})`;
const fieldTargets = `body :is(${formFields})`;
const selectedTargets = `body :is(${selected}):not(:is(${controls}))`;
const mutedTargets = `body :is(${muted}):not(:is(${controls}) *)`;
const inkTargets = `body,body :is(${surfaceText},${formFields}):not(:is(${controls}) *)`;
const headingTargets = `body :is(${headings})`;
const fontTargets =
  "body,body :not(code,code *,kbd,kbd *,pre,pre *,samp,samp *,svg,svg *)";
const accentRules: FocusRule[] = [
  [
    buttonTargets,
    {
      "background-color": "var(--q-screen-button-bg)",
      color: "var(--q-screen-button-ink)",
    },
  ],
  [`${buttonTargets} :not(svg,svg *)`, { color: "inherit" }],
  [
    `body a:not(:is(${controls})),body :is([role="tab"],[role="option"]):is(${selected})`,
    {
      color: "var(--q-screen-accent)",
    },
  ],
  [
    'body :is(input:is([type="range"],[type="checkbox"],[type="radio"]),progress)',
    {
      "accent-color": "var(--q-screen-accent)",
    },
  ],
];
const canvasRules: FocusRule[] = [
  ["html,body", { "background-color": "var(--q-screen-bg)" }],
];
const surfaceRules: FocusRule[] = [
  [surfaceTargets, { "background-color": "var(--q-screen-surface)" }],
];
const inkRules: FocusRule[] = [[inkTargets, { color: "var(--q-screen-ink)" }]];
const mutedRules: FocusRule[] = [
  [mutedTargets, { color: "var(--q-screen-muted)" }],
];
const controlRules: FocusRule[] = [
  [
    fieldTargets,
    { "background-color": "var(--q-screen-control,var(--q-screen-surface))" },
  ],
];
const selectionRules: FocusRule[] = [
  [
    selectedTargets,
    { "background-color": "var(--q-screen-selection,var(--q-screen-surface))" },
  ],
];
const noMotion = {
  "animation-name": "none",
  "transition-property": "none",
  "scroll-behavior": "auto",
};
const motionRules: FocusRule[] = [
  ["html,body,body *", noMotion],
  ["*::before,*::after", noMotion],
];
const sides = [
  "top",
  "right",
  "bottom",
  "left",
  "block-start",
  "block-end",
  "inline-start",
  "inline-end",
];
const outline = Object.fromEntries(
  sides.flatMap((side) =>
    ["width", "style", "color"].map((part) => [
      `border-${side}-${part}`,
      `var(--q-screen-edge-${part})`,
    ]),
  ),
);
const focus: Readonly<Record<string, readonly FocusRule[]>> = {
  radius: [
    [
      surfaceTargets,
      Object.fromEntries(
        radiusProperties.map((key) => [key, "var(--q-screen-radius)"]),
      ),
    ],
  ],
  buttonRadius: [
    [
      buttonTargets,
      Object.fromEntries(
        radiusProperties.map((key) => [key, "var(--q-screen-button-radius)"]),
      ),
    ],
  ],
  buttonSize: [
    [
      buttonTargets,
      {
        "min-height": "var(--q-screen-button-height,32px)",
        height: "var(--q-screen-button-height,32px)",
      },
    ],
  ],
  buttonStyle: [
    ...accentRules.slice(0, 2),
    [buttonTargets, { "box-shadow": "var(--q-screen-button-ring)" }],
  ],
  accent: accentRules,
  "dark:accent": accentRules,
  font: [[fontTargets, { "font-family": "var(--q-screen-font)" }]],
  headingCase: [
    [headingTargets, { "text-transform": "var(--q-screen-heading-case)" }],
  ],
  tracking: [
    [headingTargets, { "letter-spacing": "var(--q-screen-tracking)" }],
  ],
  leading: [
    [`body :is(${text})`, { "line-height": "var(--q-screen-leading)" }],
  ],
  density: [
    [
      surfaceTargets,
      Object.fromEntries(
        sides.map((side) => [`padding-${side}`, "var(--q-screen-gap)"]),
      ),
    ],
    [
      buttonTargets,
      {
        "padding-inline-start": "calc(var(--q-screen-gap) * .7)",
        "padding-inline-end": "calc(var(--q-screen-gap) * .7)",
      },
    ],
  ],
  dark: [
    ["html,body", { "color-scheme": "var(--q-screen-scheme)" }],
    ...canvasRules,
    ...surfaceRules,
    ...inkRules,
    ...mutedRules,
    ...controlRules,
    ...selectionRules,
    ...accentRules,
  ],
  tone: [...canvasRules, ...surfaceRules, ...inkRules],
  "dark:canvas": canvasRules,
  "dark:surface": surfaceRules,
  "dark:border": [[surfaceTargets, outline]],
  "dark:shadow": [[surfaceTargets, { "box-shadow": "var(--q-screen-shadow)" }]],
  "dark:ink": inkRules,
  "dark:muted": mutedRules,
  "dark:control": controlRules,
  "dark:selection": selectionRules,
};

function focusedCss(
  style: Style,
  rules: readonly FocusRule[],
  scaleType: boolean,
) {
  const map = tokens(style);
  const values = Object.entries(map)
    .filter(([, value]) => value != null && safeValue(String(value)))
    .map(
      ([key, value]) =>
        `--q-screen${key.slice(1)}:${String(value).replaceAll("var(--", "var(--q-screen-")};`,
    )
    .join("");
  const font = Object.hasOwn(fallbackFonts, style.font)
    ? fallbackFonts[style.font]
    : fallbackFonts.Inter;
  const size = style.bodySize ?? 16;
  const bodySize = Number.isFinite(size) && size > 0 ? size : 16;
  const [, width, line, color] =
    /^(\d+px) (solid) (.+)$/.exec(map["--border"]) ?? [];
  const edge =
    color && safeValue(color)
      ? `--q-screen-edge-width:${width};--q-screen-edge-style:${line};--q-screen-edge-color:${color.replaceAll("var(--", "var(--q-screen-")};`
      : "";
  const scheme = style.dark ? "dark" : "light";
  const overrides = rules
    .map(
      ([selector, declarations]) =>
        `${selector}{${Object.entries(declarations)
          .map(([key, value]) => `${key}:${value}!important;`)
          .join("")}}`,
    )
    .join("");
  return `@layer q-profile{
    :root{${values}${edge}--q-screen-font:${font};--q-screen-type-scale:${bodySize / 16};--q-screen-scheme:${scheme};}
    ${scaleType ? ":where(html){font-size:var(--q-screen-body-size,16px)}" : ""}
    ${overrides}
  }`;
}

function focusedMarkup(
  markup: Markup,
  rules: readonly FocusRule[],
  fields: readonly string[],
  scaleType: boolean,
  mode: "light" | "dark" | undefined,
): RenderedMarkup {
  const key = `${fields.join(",")}:${mode ?? ""}`;
  const cached = markup.focused.get(key);
  if (cached) return cached;
  const { html, body, source } = markup;
  const original = new Map<HTMLElement | SVGElement, string>();
  const surfaceFocus = rules.some(([selector]) => selector === surfaceTargets);
  const styleSelector = scaleType ? "[style]" : '[style*="!important"]';
  let bodyChanged = false;
  for (const node of html.parentNode!.querySelectorAll<
    HTMLElement | SVGElement
  >(styleSelector)) {
    const inline = node.getAttribute("style");
    if (!inline) continue;
    const scaled = scaleType ? declarations(node.style, true) : inline;
    if (scaled !== inline) node.setAttribute("style", scaled);
    for (const [selector, overrides] of rules) {
      if (!inline.includes("!important") || !node.matches(selector)) continue;
      for (const [key, value] of Object.entries(overrides)) {
        if (node.style.getPropertyPriority(key))
          node.style.setProperty(key, value, "important");
      }
    }
    if (inline !== node.getAttribute("style")) {
      original.set(node, inline);
      bodyChanged ||= node !== html && node !== body;
    }
  }
  const themes =
    mode &&
    [html, body].map((node) => {
      const classes = node.getAttribute("class");
      const theme = node.getAttribute("data-theme");
      node.classList.remove(mode === "light" ? "dark" : "light");
      node.classList.add(mode);
      if (theme === "light" || theme === "dark")
        node.setAttribute("data-theme", mode);
      return { node, classes, theme };
    });
  let renderedBody = source.body;
  if (bodyChanged) {
    const markers = surfaceFocus
      ? undefined
      : body.querySelectorAll("[data-q-screen-radius]");
    if (markers)
      for (const node of markers) node.removeAttribute("data-q-screen-radius");
    renderedBody = body.innerHTML;
    if (markers)
      for (const node of markers) node.setAttribute("data-q-screen-radius", "");
  } else if (surfaceFocus) {
    renderedBody = markup.radiusBody ??= body.innerHTML;
  }
  const rendered = {
    body: renderedBody,
    htmlAttrs: attrs(html),
    bodyAttrs: attrs(body),
  };
  for (const [node, inline] of original) node.setAttribute("style", inline);
  if (themes)
    for (const { node, classes, theme } of themes) {
      if (classes === null) node.removeAttribute("class");
      else node.setAttribute("class", classes);
      if (theme !== null) node.setAttribute("data-theme", theme);
    }
  if (markup.focused.size >= 8) markup.focused.clear();
  markup.focused.set(key, rendered);
  return rendered;
}

const fallbackCss = ":where(html){background-color:Canvas;color:CanvasText}";
const rasterSheet =
  "html,body{height:100%} body{margin:0;display:grid;place-items:center} img{width:100%;height:100%;object-fit:contain}";

export function screenDocument(
  screen: Screen,
  style: Style,
  fields?: readonly string[],
): string {
  const safe = cleanScreen(screen);
  const markup = getMarkup(safe);
  const active =
    markup && fields?.length
      ? [...new Set(fields)]
          .filter((field) => supportsScreen(safe, field))
          .sort()
      : [];
  const scaleType = active.includes("bodySize");
  const motion = active.includes("motion") && style.motion === "reduced";
  const overrides = active.flatMap((field) =>
    Object.hasOwn(focus, field) ? focus[field] : [],
  );
  if (motion) overrides.push(...motionRules);
  const mode = active.includes("dark")
    ? style.dark
      ? "dark"
      : "light"
    : undefined;
  const rendered =
    markup && (overrides.length || scaleType)
      ? focusedMarkup(
          markup,
          overrides,
          motion ? [...active, "reduced-motion"] : active,
          scaleType,
          mode,
        )
      : markup?.source;
  const body =
    rendered?.body ??
    (safe.image ? `<img src="${safe.image}" alt="${escape(safe.name)}">` : "");
  let appCss = markup ? (safe.css ?? "") : rasterSheet;
  if (scaleType && markup?.sheet) {
    markup.scaledCss ??= rules(
      markup.sheet.cssRules,
      { remaining: 8000 },
      true,
    );
    appCss = markup.scaledCss;
  }
  const overrideCss =
    overrides.length || scaleType
      ? focusedCss(style, overrides, scaleType)
      : "";
  return `<!doctype html><html${rendered?.htmlAttrs ?? ' lang="en"'}><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${escape(csp)}"><meta name="viewport" content="width=device-width,initial-scale=1"><style>@layer q-profile;${fallbackCss}${overrideCss}${appCss}</style></head><body${rendered?.bodyAttrs ?? ""} inert>${body}</body></html>`;
}
