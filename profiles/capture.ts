import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { SampleView } from "../StyleTest";
import { fonts, type Style } from "../styles";
import type { Screen } from "./types";

const width = 1080;
const svgNS = "http://www.w3.org/2000/svg";
const htmlNS = "http://www.w3.org/1999/xhtml";

function copyStyles(
  copy: HTMLElement | SVGElement,
  computed: CSSStyleDeclaration,
) {
  for (let index = 0; index < computed.length; index++) {
    const property = computed.item(index);
    if (
      property.startsWith("--") ||
      property === "content" ||
      /^(?:animation|transition)/.test(property)
    )
      continue;
    const value = computed.getPropertyValue(property);
    if (/url\s*\(/i.test(value)) continue;
    copy.style.setProperty(property, value);
  }
}

function pseudo(element: Element, selector: "::before" | "::after") {
  const computed = getComputedStyle(element, selector);
  // The inbox sample uses empty pseudo-elements for its active and unread bars.
  if (computed.content !== '""') return null;
  const span = document.createElement("span");
  copyStyles(span, computed);
  return span;
}

async function referenceFont(style: Style) {
  const family = fonts[style.font].split(",")[0].replaceAll('"', "");
  const rules: { css: string; url: URL }[] = [];
  for (const sheet of Array.from(document.styleSheets)) {
    if (sheet.href && new URL(sheet.href).origin !== location.origin) continue;
    for (const rule of Array.from(sheet.cssRules)) {
      if (!(rule instanceof CSSFontFaceRule)) continue;
      const name = rule.style
        .getPropertyValue("font-family")
        .replace(/['"]/g, "")
        .trim();
      const unicode = rule.style.getPropertyValue("unicode-range");
      if (name !== family || (unicode && !/U\+0+-(?:00)?FF\b/i.test(unicode)))
        continue;
      const file = /url\(["']?([^'")]+)["']?\)/i.exec(
        rule.style.getPropertyValue("src"),
      );
      if (!file) continue;
      const url = new URL(file[1], sheet.href ?? document.baseURI);
      if (url.origin !== location.origin || !/\.woff2$/i.test(url.pathname))
        continue;
      rules.push({ css: rule.cssText, url });
    }
  }
  return (
    await Promise.all(
      rules.map(async ({ css, url }) => {
        const response = await fetch(url, {
          mode: "same-origin",
          redirect: "error",
          signal: AbortSignal.timeout(3000),
        }).catch(() => null);
        if (!response?.ok) return "";
        const font = await response.blob();
        const data = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () =>
            resolve(
              String(reader.result).replace(/^data:[^;,]*/, "data:font/woff2"),
            );
          reader.onerror = () => reject(reader.error);
          reader.readAsDataURL(font);
        });
        return css.replace(
          /src:[^;]+;/i,
          `src:url("${data}") format("woff2");`,
        );
      }),
    )
  ).join("\n");
}

// Render the same themed sample as the playground. The SVG image is self-contained:
// computed styles are copied while the sample is in the document, with no links,
// external assets, or interactive state carried into the exported PNG.
function inline(element: Element): Element {
  const name = element.localName;
  const copy = document.createElementNS(element.namespaceURI ?? htmlNS, name);
  for (const { name: attr, value } of Array.from(element.attributes)) {
    if (
      /^(?:viewBox|d|x|y|x1|x2|y1|y2|cx|cy|r|rx|ry|points|width|height|transform|preserveAspectRatio)$/i.test(
        attr,
      )
    ) {
      copy.setAttribute(attr, value);
    }
  }
  copyStyles(copy as HTMLElement | SVGElement, getComputedStyle(element));
  const before = element instanceof HTMLElement && pseudo(element, "::before");
  if (before) copy.append(before);
  for (const node of Array.from(element.childNodes)) {
    if (node.nodeType === Node.TEXT_NODE)
      copy.append(document.createTextNode(node.textContent ?? ""));
    else if (
      node instanceof Element &&
      !/^(?:script|style|link|iframe|img|image|video|audio|use)$/.test(
        node.localName,
      )
    )
      copy.append(inline(node));
  }
  const after = element instanceof HTMLElement && pseudo(element, "::after");
  if (after) copy.append(after);
  return copy;
}

export async function captureReference(style: Style): Promise<Screen> {
  const host = document.createElement("div");
  host.setAttribute("aria-hidden", "true");
  host.inert = true;
  host.style.cssText = `position:fixed;left:-${width * 2}px;top:0;width:${width}px;pointer-events:none`;
  document.body.append(host);
  const root = createRoot(host);
  let height: number;
  let source: string;
  try {
    flushSync(() =>
      root.render(
        createElement(SampleView, { sample: "inbox", style, target: "react" }),
      ),
    );
    await document.fonts.ready;
    const sample = host.firstElementChild;
    if (!sample) throw new Error("The reference screen could not be rendered.");
    height = Math.ceil(sample.getBoundingClientRect().height);
    const svg = document.createElementNS(svgNS, "svg");
    svg.setAttribute("width", String(width));
    svg.setAttribute("height", String(height));
    const css = await referenceFont(style);
    if (css) {
      const font = document.createElementNS(svgNS, "style");
      font.textContent = css;
      svg.append(font);
    }
    const foreign = document.createElementNS(svgNS, "foreignObject");
    foreign.setAttribute("width", "100%");
    foreign.setAttribute("height", "100%");
    foreign.append(inline(sample));
    svg.append(foreign);
    source = new XMLSerializer().serializeToString(svg);
  } finally {
    root.unmount();
    host.remove();
  }

  const bitmap = new Image();
  bitmap.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(source)}`;
  await bitmap.decode();
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context)
    throw new Error("The browser could not create the reference image.");
  context.drawImage(bitmap, 0, 0);
  return {
    name: "Inbox reference",
    width,
    height,
    image: canvas.toDataURL("image/png"),
  };
}
