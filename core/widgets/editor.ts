import { spec } from "../contract";
import type {
  Attrs,
  Mark,
  MarkType,
  Node as ProseMirrorNode,
} from "prosemirror-model";
import type { EditorView } from "prosemirror-view";

/** Version of the serialised rich-text document model. */
export const EDITOR_DOCUMENT_VERSION = 1;

/** ProseMirror-compatible JSON node (the shared document model). */
export interface EditorDocNode {
  type: string;
  attrs?: Record<string, string | number | boolean | null>;
  content?: EditorDocNode[];
  marks?: EditorDocMark[];
  text?: string;
}

export interface EditorDocMark {
  type: string;
  attrs?: { href?: string | null; title?: string | null };
}

export interface RichTextDocument {
  version: 1;
  doc: EditorDocNode;
  html: string;
  text: string;
}

export type EditorDocument = RichTextDocument;

/** Accepted value/defaultValue inputs in every target. */
export type EditorInput =
  | string
  | EditorDocNode
  | RichTextDocument
  | readonly EditorDocNode[]
  | null
  | undefined;

export type EditorCommand =
  | "paragraph"
  | "heading1"
  | "heading2"
  | "heading3"
  | "bold"
  | "italic"
  | "code"
  | "bulletList"
  | "orderedList"
  | "link"
  | "clearFormatting"
  | "undo"
  | "redo";

export interface EditorToolbarState {
  bold: boolean;
  italic: boolean;
  code: boolean;
  link: boolean;
  linkHref: string | null;
  heading: 0 | 1 | 2 | 3;
  paragraph: boolean;
  bulletList: boolean;
  orderedList: boolean;
  canUndo: boolean;
  canRedo: boolean;
  isEmpty: boolean;
}

export interface EditorToolbarButton {
  command: EditorCommand;
  label: string;
  glyph: string;
}

/** Toolbar buttons shared verbatim by the React and vanilla renderers. */
export const EDITOR_TOOLBAR_BUTTONS: readonly EditorToolbarButton[] = [
  { command: "paragraph", label: "Paragraph", glyph: "¶" },
  { command: "heading1", label: "Heading 1", glyph: "H1" },
  { command: "heading2", label: "Heading 2", glyph: "H2" },
  { command: "bold", label: "Bold", glyph: "B" },
  { command: "italic", label: "Italic", glyph: "I" },
  { command: "code", label: "Code", glyph: "< />" },
  { command: "bulletList", label: "Bullet list", glyph: "•≡" },
  { command: "orderedList", label: "Ordered list", glyph: "1." },
  { command: "link", label: "Link", glyph: "Link" },
  { command: "undo", label: "Undo", glyph: "↶" },
  { command: "redo", label: "Redo", glyph: "↷" },
];

export const emptyToolbarState: EditorToolbarState = {
  bold: false,
  italic: false,
  code: false,
  link: false,
  linkHref: null,
  heading: 0,
  paragraph: true,
  bulletList: false,
  orderedList: false,
  canUndo: false,
  canRedo: false,
  isEmpty: true,
};

const SAFE_SCHEMES = new Set(["http", "https", "mailto", "tel"]);

/**
 * The one URL allowlist for links, pasted content and imports:
 * http/https/mailto/tel plus in-page and relative references.
 * Protocol-relative, data:, javascript: and every other scheme fail.
 */
export function sanitizeEditorUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const url = raw.trim();
  if (!url || /[\u0000-\u0020\u007f\\]/.test(url)) return null;
  if (url.startsWith("//")) return null;
  const scheme = /^([A-Za-z][A-Za-z0-9+.-]*):/.exec(url);
  if (scheme) return SAFE_SCHEMES.has(scheme[1].toLowerCase()) ? url : null;
  // A colon before any /, ? or # would have been a scheme; bare relative
  // references such as "page.html", "../up", "/abs" and "#frag" are fine.
  return url;
}

export function isSafeEditorUrl(raw: unknown): boolean {
  return sanitizeEditorUrl(raw) !== null;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}
function escapeAttr(value: string): string {
  return escapeHtml(value).replace(/"/g, "&quot;");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function sanitizeMarks(raw: unknown): EditorDocMark[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: EditorDocMark[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!isRecord(item) || typeof item.type !== "string") continue;
    const type = item.type;
    if (
      type !== "strong" &&
      type !== "em" &&
      type !== "code" &&
      type !== "link"
    )
      continue;
    if (seen.has(type)) continue;
    if (type === "link") {
      const attrs = isRecord(item.attrs) ? item.attrs : {};
      const href = sanitizeEditorUrl(attrs.href);
      if (!href) continue;
      seen.add(type);
      const title =
        typeof attrs.title === "string" && attrs.title
          ? attrs.title.slice(0, 500)
          : null;
      out.push({ type, attrs: { href, title } });
    } else {
      seen.add(type);
      out.push({ type });
    }
  }
  return out.length ? out : undefined;
}

function textNode(text: string, marks?: EditorDocMark[]): EditorDocNode | null {
  if (!text) return null;
  return marks?.length ? { type: "text", text, marks } : { type: "text", text };
}

function paragraphNode(content: EditorDocNode[]): EditorDocNode {
  return content.length
    ? { type: "paragraph", content }
    : { type: "paragraph" };
}

const INLINE_TYPES = new Set(["text", "hard_break"]);

function sanitizeInlineList(raw: unknown): EditorDocNode[] {
  if (!Array.isArray(raw)) return [];
  const out: EditorDocNode[] = [];
  for (const item of raw) {
    if (!isRecord(item) || typeof item.type !== "string") continue;
    if (item.type === "text") {
      const node = textNode(
        typeof item.text === "string" ? item.text : "",
        sanitizeMarks(item.marks),
      );
      if (node) out.push(node);
    } else if (item.type === "hard_break") {
      out.push({ type: "hard_break" });
    } else if (Array.isArray(item.content)) {
      // Unknown inline wrapper: keep its children, drop every attribute.
      out.push(...sanitizeInlineList(item.content));
    } else if (typeof item.text === "string") {
      const node = textNode(item.text);
      if (node) out.push(node);
    }
  }
  return out;
}

function sanitizeBlocks(raw: unknown): EditorDocNode[] {
  if (!Array.isArray(raw)) return [];
  const out: EditorDocNode[] = [];
  let inline: EditorDocNode[] = [];
  const flush = () => {
    if (inline.length) {
      out.push(paragraphNode(inline));
      inline = [];
    }
  };
  const pushAll = (nodes: EditorDocNode[]) => {
    flush();
    out.push(...nodes);
  };
  for (const item of raw) {
    if (!isRecord(item) || typeof item.type !== "string") continue;
    const type = item.type;
    if (INLINE_TYPES.has(type)) {
      inline.push(...sanitizeInlineList([item]));
      continue;
    }
    if (type === "paragraph") {
      pushAll([paragraphNode(sanitizeInlineList(item.content))]);
    } else if (type === "heading") {
      const levelRaw = isRecord(item.attrs) ? item.attrs.level : undefined;
      const level =
        typeof levelRaw === "number" && Number.isFinite(levelRaw)
          ? Math.min(3, Math.max(1, Math.round(levelRaw)))
          : 1;
      pushAll([
        {
          type: "heading",
          attrs: { level },
          content: sanitizeInlineList(item.content),
        },
      ]);
    } else if (type === "bullet_list" || type === "ordered_list") {
      flush();
      const items = sanitizeBlocks(item.content)
        .filter((n) => n.type === "list_item")
        .map((n) =>
          n.content?.length
            ? n
            : { type: "list_item", content: [paragraphNode([])] },
        );
      // Non-list children were nested by sanitizeBlocks; wrap stray blocks.
      if (!items.length) {
        const stray = sanitizeBlocks(item.content);
        for (const s of stray)
          if (s.type !== "list_item")
            items.push({
              type: "list_item",
              content: s.type === "paragraph" ? [s] : [paragraphNode([]), s],
            });
      }
      if (items.length) {
        const node: EditorDocNode = { type, content: items };
        if (type === "ordered_list") {
          const orderRaw = isRecord(item.attrs)
            ? (item.attrs.order ?? item.attrs.start)
            : undefined;
          const order =
            typeof orderRaw === "number" &&
            Number.isFinite(orderRaw) &&
            orderRaw >= 1
              ? Math.floor(orderRaw)
              : 1;
          if (order !== 1) node.attrs = { order };
        }
        out.push(node);
      }
    } else if (type === "list_item") {
      const blocks = sanitizeBlocks(item.content);
      // The schema requires a list item to start with a paragraph.
      const content =
        blocks.length && blocks[0].type === "paragraph"
          ? blocks
          : [paragraphNode([]), ...blocks];
      pushAll([{ type: "list_item", content }]);
    } else if (Array.isArray(item.content)) {
      // Unsupported wrapper (div, blockquote, table, ...): unwrap children.
      pushAll(sanitizeBlocks(item.content));
    } else if (typeof item.text === "string" && item.text) {
      inline.push(...sanitizeInlineList([item]));
    }
    // Nodes without content (images and friends) are dropped outright.
  }
  flush();
  return out;
}

function inlineToHtml(nodes: readonly EditorDocNode[] | undefined): string {
  if (!nodes) return "";
  let html = "";
  for (const node of nodes) {
    if (node.type === "hard_break") {
      html += "<br>";
      continue;
    }
    if (node.type !== "text") {
      html += inlineToHtml(node.content);
      continue;
    }
    let part = escapeHtml(node.text ?? "");
    const marks = node.marks ?? [];
    // Apply in reverse so the first-listed mark is outermost, matching
    // the order an HTML parse produces (outer tag first).
    for (let i = marks.length - 1; i >= 0; i--) {
      const mark = marks[i];
      if (mark.type === "strong") part = `<strong>${part}</strong>`;
      else if (mark.type === "em") part = `<em>${part}</em>`;
      else if (mark.type === "code") part = `<code>${part}</code>`;
      else if (mark.type === "link") {
        const href = sanitizeEditorUrl(mark.attrs?.href) ?? "";
        const title = mark.attrs?.title
          ? ` title="${escapeAttr(mark.attrs.title)}"`
          : "";
        part = `<a href="${escapeAttr(href)}"${title}>${part}</a>`;
      }
    }
    html += part;
  }
  return html;
}

function blockToHtml(node: EditorDocNode): string {
  switch (node.type) {
    case "paragraph":
      return `<p>${inlineToHtml(node.content)}</p>`;
    case "heading": {
      const level =
        node.attrs?.level === 2 || node.attrs?.level === 3
          ? node.attrs.level
          : 1;
      return `<h${level}>${inlineToHtml(node.content)}</h${level}>`;
    }
    case "bullet_list":
      return `<ul>${(node.content ?? []).map(blockToHtml).join("")}</ul>`;
    case "ordered_list": {
      const order =
        typeof node.attrs?.order === "number" && node.attrs.order > 1
          ? node.attrs.order
          : 1;
      const start = order !== 1 ? ` start="${order}"` : "";
      return `<ol${start}>${(node.content ?? []).map(blockToHtml).join("")}</ol>`;
    }
    case "list_item":
      return `<li>${(node.content ?? []).map(blockToHtml).join("")}</li>`;
    default:
      return node.content
        ? node.content.map(blockToHtml).join("")
        : inlineToHtml([node]);
  }
}

function inlineToText(nodes: readonly EditorDocNode[] | undefined): string {
  if (!nodes) return "";
  let text = "";
  for (const node of nodes) {
    if (node.type === "text") text += node.text ?? "";
    else if (node.type === "hard_break") text += "\n";
    else text += inlineToText(node.content);
  }
  return text;
}

function blockToText(node: EditorDocNode): string {
  if (node.type === "paragraph" || node.type === "heading")
    return inlineToText(node.content);
  if (node.type === "list_item")
    return (node.content ?? []).map(blockToText).join("\n");
  if (node.type === "bullet_list" || node.type === "ordered_list") {
    return (node.content ?? []).map(blockToText).join("\n");
  }
  return node.content
    ? node.content.map(blockToText).join("\n")
    : inlineToText([node]);
}

/** Sanitise any accepted input into the versioned document model. */
export function sanitizeEditorDocument(input: unknown): RichTextDocument {
  let blocks: EditorDocNode[] = [];
  if (typeof input === "string") {
    blocks = editorHtmlToDocument(input).doc.content ?? [];
  } else if (Array.isArray(input)) {
    blocks = sanitizeBlocks(input);
  } else if (isRecord(input)) {
    if ("version" in input || "html" in input || "text" in input) {
      const doc = isRecord(input.doc) ? input.doc : null;
      if (doc && doc.type === "doc") blocks = sanitizeBlocks(doc.content);
      else if (typeof input.html === "string")
        blocks = editorHtmlToDocument(input.html).doc.content ?? [];
      else if (typeof input.text === "string")
        blocks = textToEditorDocument(input.text).doc.content ?? [];
    } else if (input.type === "doc") {
      blocks = sanitizeBlocks(input.content);
    } else if (typeof input.type === "string") {
      blocks = sanitizeBlocks([input]);
    }
  }
  const topLevel = blocks.filter((n) => n.type !== "list_item");
  const looseItems: EditorDocNode[] = [];
  for (const n of blocks)
    if (n.type === "list_item") looseItems.push(...(n.content ?? []));
  const content = [...topLevel, ...looseItems];
  if (!content.length) content.push(paragraphNode([]));
  const doc: EditorDocNode = { type: "doc", content };
  return {
    version: EDITOR_DOCUMENT_VERSION,
    doc,
    html: content.map(blockToHtml).join(""),
    text: content.map(blockToText).join("\n"),
  };
}

export function normalizeEditorDocument(input: unknown): RichTextDocument {
  return sanitizeEditorDocument(input);
}
export function createEditorDocument(input?: unknown): RichTextDocument {
  return sanitizeEditorDocument(input);
}
export function normalizeEditorValue(input?: unknown): RichTextDocument {
  return sanitizeEditorDocument(input);
}

export function editorDocumentToHtml(input: unknown): string {
  return sanitizeEditorDocument(input).html;
}
export function editorDocumentToText(input: unknown): string {
  return sanitizeEditorDocument(input).text;
}

export function textToEditorDocument(text: string): RichTextDocument {
  const lines = (text ?? "").replace(/\r\n?/g, "\n").split("\n");
  const content: EditorDocNode[] = lines.map((line) => {
    const trimmed = line.trim();
    return trimmed
      ? paragraphNode([{ type: "text", text: line }])
      : paragraphNode([]);
  });
  if (!content.length) content.push(paragraphNode([]));
  return sanitizeEditorDocument({ type: "doc", content });
}
export function plainTextToEditorDocument(text: string): RichTextDocument {
  return textToEditorDocument(text);
}

const DROP_TAGS = new Set([
  "SCRIPT",
  "STYLE",
  "IFRAME",
  "OBJECT",
  "EMBED",
  "FORM",
  "INPUT",
  "BUTTON",
  "SELECT",
  "TEXTAREA",
  "OPTION",
  "SVG",
  "MATH",
  "IMG",
  "VIDEO",
  "AUDIO",
  "SOURCE",
  "TRACK",
  "LINK",
  "META",
  "TITLE",
  "HEAD",
  "BASE",
  "FRAME",
  "FRAMESET",
  "NOEMBED",
  "NOFRAMES",
  "NOSCRIPT",
  "TEMPLATE",
  "CANVAS",
  "MAP",
  "AREA",
]);

type DomNode = {
  nodeType: number;
  textContent: string | null;
  tagName?: string;
  getAttribute(name: string): string | null;
  childNodes: ArrayLike<DomNode>;
};

function withMark(
  mark: EditorDocMark,
  marks: readonly EditorDocMark[],
): EditorDocMark[] {
  return marks.some((m) => m.type === mark.type)
    ? [...marks]
    : [...marks, mark];
}

function htmlInline(
  node: DomNode,
  marks: readonly EditorDocMark[],
): EditorDocNode[] {
  if (node.nodeType === 3) {
    const text = node.textContent ?? "";
    return text
      ? [{ type: "text", text, ...(marks.length ? { marks: [...marks] } : {}) }]
      : [];
  }
  if (node.nodeType !== 1) return [];
  const tag = node.tagName ?? "";
  if (DROP_TAGS.has(tag)) return [];
  if (tag === "BR") return [{ type: "hard_break" }];
  let next = marks;
  if (tag === "STRONG" || tag === "B")
    next = withMark({ type: "strong" }, marks);
  else if (tag === "EM" || tag === "I") next = withMark({ type: "em" }, marks);
  else if (tag === "CODE" || tag === "KBD" || tag === "SAMP")
    next = withMark({ type: "code" }, marks);
  else if (tag === "A") {
    const href = sanitizeEditorUrl(node.getAttribute("href"));
    if (href) {
      const title = node.getAttribute("title");
      next = withMark(
        {
          type: "link",
          attrs: { href, title: title ? title.slice(0, 500) : null },
        },
        marks,
      );
    }
  }
  const out: EditorDocNode[] = [];
  for (const child of Array.from(node.childNodes))
    out.push(...htmlInline(child, next));
  return out;
}

function htmlBlocks(node: DomNode): EditorDocNode[] {
  if (node.nodeType === 3) {
    return (node.textContent ?? "").trim()
      ? [paragraphNode([{ type: "text", text: node.textContent ?? "" }])]
      : [];
  }
  if (node.nodeType !== 1) return [];
  const tag = node.tagName ?? "";
  if (DROP_TAGS.has(tag)) return [];
  if (/^H[1-6]$/.test(tag)) {
    const level = Math.min(3, Number(tag[1]) || 1);
    const content: EditorDocNode[] = [];
    for (const child of Array.from(node.childNodes))
      content.push(...htmlInline(child, []));
    return [{ type: "heading", attrs: { level }, content }];
  }
  if (tag === "P") {
    const content: EditorDocNode[] = [];
    for (const child of Array.from(node.childNodes))
      content.push(...htmlInline(child, []));
    return [paragraphNode(content)];
  }
  if (tag === "UL" || tag === "OL") {
    const items: EditorDocNode[] = [];
    for (const child of Array.from(node.childNodes)) {
      const childTag = (child as DomNode).tagName ?? "";
      if (child.nodeType === 1 && childTag === "LI") {
        const inner = htmlBlocksFromChildren(child);
        items.push({
          type: "list_item",
          content: inner.length ? inner : [paragraphNode([])],
        });
      } else if (child.nodeType === 1 && !DROP_TAGS.has(childTag)) {
        for (const b of htmlBlocks(child))
          items.push({ type: "list_item", content: [b] });
      }
    }
    if (!items.length) return [];
    const list: EditorDocNode = {
      type: tag === "UL" ? "bullet_list" : "ordered_list",
      content: items,
    };
    if (tag === "OL") {
      const start = Number(node.getAttribute("start"));
      if (Number.isFinite(start) && start > 1)
        list.attrs = { order: Math.floor(start) };
    }
    return [list];
  }
  return htmlBlocksFromChildren(node);
}

function htmlBlocksFromChildren(node: DomNode): EditorDocNode[] {
  const out: EditorDocNode[] = [];
  let inline: EditorDocNode[] = [];
  const flush = () => {
    if (inline.length) {
      out.push(paragraphNode(inline));
      inline = [];
    }
  };
  for (const child of Array.from(node.childNodes)) {
    const tag = (child as DomNode).tagName ?? "";
    const isBlock =
      child.nodeType === 1 &&
      (tag === "P" ||
        /^H[1-6]$/.test(tag) ||
        tag === "UL" ||
        tag === "OL" ||
        tag === "LI" ||
        tag === "DIV" ||
        tag === "SECTION" ||
        tag === "ARTICLE" ||
        tag === "BLOCKQUOTE" ||
        tag === "TABLE" ||
        tag === "THEAD" ||
        tag === "TBODY" ||
        tag === "TR" ||
        tag === "TD" ||
        tag === "TH");
    if (child.nodeType === 1 && DROP_TAGS.has(tag)) continue;
    if (isBlock) {
      flush();
      out.push(...htmlBlocks(child));
    } else inline.push(...htmlInline(child, []));
  }
  flush();
  return out;
}

function decodeEntities(text: string): string {
  return text
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, (_m, n) => String.fromCodePoint(Number(n) || 0));
}

function htmlFallbackDocument(html: string): RichTextDocument {
  const stripped = html
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|h[1-6])>/gi, "\n")
    .replace(/<[^>]*>/g, "");
  return textToEditorDocument(decodeEntities(stripped).trim());
}

/**
 * Parse HTML into the sanitised document model using the one allowlist.
 * Uses the supplied document's DOMParser when available (the normal
 * browser path for both adapters); falls back to a tag-stripper outside
 * a DOM so pure Node callers still get a document rather than a throw.
 */
export function editorHtmlToDocument(
  html: string,
  ownerDocument?: Document,
): RichTextDocument {
  const source = typeof html === "string" ? html : "";
  if (!source.trim()) return sanitizeEditorDocument(null);
  const doc =
    ownerDocument ?? (typeof document !== "undefined" ? document : undefined);
  const parserCtor = doc
    ? (doc.defaultView?.DOMParser ??
      (typeof DOMParser !== "undefined" ? DOMParser : undefined))
    : undefined;
  if (!parserCtor) return htmlFallbackDocument(source);
  try {
    const parsed = new parserCtor().parseFromString(source, "text/html");
    const body = parsed.body as unknown as DomNode;
    const content = htmlBlocksFromChildren(body);
    return sanitizeEditorDocument({ type: "doc", content });
  } catch {
    return htmlFallbackDocument(source);
  }
}
export function htmlToEditorDocument(
  html: string,
  ownerDocument?: Document,
): RichTextDocument {
  return editorHtmlToDocument(html, ownerDocument);
}

/** Sanitise an HTML string into canonical HTML built only from allowlisted markup. */
export function sanitizeEditorHtml(
  html: string,
  ownerDocument?: Document,
): string {
  return editorHtmlToDocument(html, ownerDocument).html;
}

/* ------------------------------------------------------------------ */
/* Lazy ProseMirror engine (MIT). Loaded only on demand via dynamic   */
/* import of the separate prosemirror-* modules, so pages that never  */
/* mount an Editor never fetch or evaluate that package.              */
/* ------------------------------------------------------------------ */

export interface EditorEngineHandle {
  getDocument(): RichTextDocument;
  setDocument(doc: EditorInput, opts?: { emitChange?: boolean }): void;
  exec(command: EditorCommand, arg?: string | null): boolean;
  undo(): boolean;
  redo(): boolean;
  focus(): void;
  setEditable(editable: boolean): void;
  setAttributes(attrs: {
    ariaLabel?: string | null;
    placeholder?: string | null;
    describedBy?: string | null;
    invalid?: boolean;
    required?: boolean;
    readOnly?: boolean;
  }): void;
  destroy(): void;
}

export interface EditorEngineOptions {
  editable: boolean;
  ariaLabel?: string | null;
  placeholder?: string | null;
  describedBy?: string | null;
  invalid?: boolean;
  required?: boolean;
  readOnly?: boolean;
  onChange?: (doc: RichTextDocument) => void;
  onState?: (state: EditorToolbarState) => void;
}

function loadEngineModules() {
  return Promise.all([
    import("prosemirror-model"),
    import("prosemirror-state"),
    import("prosemirror-view"),
    import("prosemirror-commands"),
    import("prosemirror-history"),
    import("prosemirror-keymap"),
    import("prosemirror-schema-list"),
  ]).then(([model, state, view, commands, history, keymap, schemaList]) => ({
    model,
    state,
    view,
    commands,
    history,
    keymap,
    schemaList,
  }));
}

let enginePromise: ReturnType<typeof loadEngineModules> | null = null;

/** Dynamically load the ProseMirror modules; cached by the module loader. */
export function loadEditorEngine() {
  if (!enginePromise) {
    enginePromise = loadEngineModules().catch((error: unknown) => {
      // Do not cache a failed lazy load forever; the next mount retries.
      enginePromise = null;
      throw error;
    });
  }
  return enginePromise;
}

function editorAttributes(opts: EditorEngineOptions): Record<string, string> {
  const attrs: Record<string, string> = {
    class: "q-editor__content q-editor__prose",
    role: "textbox",
    "aria-multiline": "true",
    "aria-label": opts.ariaLabel ?? "RichTextEditor",
    spellcheck: "true",
  };
  if (opts.placeholder) attrs["data-placeholder"] = opts.placeholder;
  if (opts.describedBy) attrs["aria-describedby"] = opts.describedBy;
  if (opts.invalid) attrs["aria-invalid"] = "true";
  if (opts.required) attrs["aria-required"] = "true";
  if (opts.readOnly) attrs["aria-readonly"] = "true";
  return attrs;
}

/**
 * Create a ProseMirror view mounted on `place`. The place element
 * itself becomes the editor DOM node (ProseMirror's `{ mount }`
 * form), so markup rendered before the engine loads (same parts and
 * classes) is adopted seamlessly as the single editing surface:
 * passing the element directly would instead append a second,
 * nested contenteditable inside it.
 */
export async function mountEditorEngine(
  place: HTMLElement,
  initial: EditorInput,
  options: EditorEngineOptions,
): Promise<EditorEngineHandle> {
  const pm = await loadEditorEngine();
  const {
    model,
    state: stateMod,
    view: viewMod,
    commands,
    history,
    keymap: keymapMod,
    schemaList,
  } = pm;
  const schema = new model.Schema({
    nodes: {
      doc: { content: "block+" },
      paragraph: {
        group: "block",
        content: "inline*",
        parseDOM: [{ tag: "p" }],
        toDOM: () => ["p", 0],
      },
      heading: {
        group: "block",
        content: "inline*",
        defining: true,
        attrs: { level: { default: 1 } },
        parseDOM: [1, 2, 3].map((level) => ({
          tag: `h${level}`,
          attrs: { level },
        })),
        toDOM: (node) => [`h${node.attrs.level}`, 0],
      },
      text: { group: "inline" },
      hard_break: {
        group: "inline",
        inline: true,
        atom: true,
        selectable: false,
        parseDOM: [{ tag: "br" }],
        toDOM: () => ["br"],
      },
      bullet_list: {
        group: "block",
        content: "list_item+",
        parseDOM: [{ tag: "ul" }],
        toDOM: () => ["ul", 0],
      },
      ordered_list: {
        group: "block",
        content: "list_item+",
        attrs: { order: { default: 1 } },
        parseDOM: [
          {
            tag: "ol",
            getAttrs: (dom: HTMLElement) => {
              const start = Number(dom.getAttribute("start"));
              return {
                order:
                  Number.isFinite(start) && start >= 1 ? Math.floor(start) : 1,
              };
            },
          },
        ],
        toDOM: (node) =>
          node.attrs.order === 1
            ? ["ol", 0]
            : ["ol", { start: node.attrs.order }, 0],
      },
      list_item: {
        content: "paragraph block*",
        defining: true,
        parseDOM: [{ tag: "li" }],
        toDOM: () => ["li", 0],
      },
    },
    marks: {
      strong: {
        parseDOM: [{ tag: "strong" }, { tag: "b" }],
        toDOM: () => ["strong", 0],
      },
      em: { parseDOM: [{ tag: "em" }, { tag: "i" }], toDOM: () => ["em", 0] },
      code: {
        parseDOM: [{ tag: "code" }, { tag: "kbd" }, { tag: "samp" }],
        toDOM: () => ["code", 0],
      },
      link: {
        attrs: { href: { default: null }, title: { default: null } },
        inclusive: false,
        parseDOM: [
          {
            tag: "a[href]",
            getAttrs: (dom: HTMLElement) => {
              const href = sanitizeEditorUrl(dom.getAttribute("href"));
              return href ? { href, title: dom.getAttribute("title") } : false;
            },
          },
        ],
        toDOM: (mark) => {
          const attrs: Record<string, string> = { href: mark.attrs.href ?? "" };
          if (mark.attrs.title) attrs.title = mark.attrs.title;
          attrs.rel = "noopener noreferrer";
          return ["a", attrs, 0];
        },
      },
    },
  });

  const initialDoc = sanitizeEditorDocument(initial);
  let currentOptions = { ...options };
  let destroyed = false;

  const toggle = (mark: MarkType, attrs?: Attrs | null) =>
    commands.toggleMark(mark, attrs ?? null);
  const customKeys = {
    "Mod-b": toggle(schema.marks.strong),
    "Mod-i": toggle(schema.marks.em),
    "Mod-`": toggle(schema.marks.code),
    "Mod-z": history.undo,
    "Mod-y": history.redo,
    "Mod-Shift-z": history.redo,
  };

  let view: EditorView;

  const getDocument = (): RichTextDocument =>
    sanitizeEditorDocument(view.state.doc.toJSON());

  const toolbarState = (): EditorToolbarState => {
    const st = view.state;
    const sel = st.selection;
    // A cursor reports its stored marks (or the marks at the cursor).
    // A range selection must instead be read from the marks inside
    // the range: sel.$from.marks() reports the marks of the node
    // *before* the selection start, so a bold/link range following
    // plain text would wrongly report the mark as inactive. This
    // mirrors toggleMark, which decides add-vs-remove with
    // doc.rangeHasMark() over exactly these ranges.
    let bold = false;
    let italic = false;
    let code = false;
    let link = false;
    let linkHref: string | null = null;
    if (sel.empty) {
      const active: readonly Mark[] = st.storedMarks ?? sel.$from.marks();
      const has = (name: string) => active.some((m) => m.type.name === name);
      bold = has("strong");
      italic = has("em");
      code = has("code");
      const linkMark = active.find((m) => m.type.name === "link");
      link = Boolean(linkMark);
      linkHref = linkMark ? (linkMark.attrs?.href ?? null) : null;
    } else {
      for (const range of sel.ranges) {
        if (
          st.doc.rangeHasMark(
            range.$from.pos,
            range.$to.pos,
            schema.marks.strong,
          )
        )
          bold = true;
        if (
          st.doc.rangeHasMark(range.$from.pos, range.$to.pos, schema.marks.em)
        )
          italic = true;
        if (
          st.doc.rangeHasMark(range.$from.pos, range.$to.pos, schema.marks.code)
        )
          code = true;
        if (!link) {
          st.doc.nodesBetween(range.$from.pos, range.$to.pos, (node) => {
            const linkMark = node.marks.find((m) => m.type.name === "link");
            if (linkMark) {
              link = true;
              linkHref = linkMark.attrs?.href ?? null;
            }
          });
        }
      }
    }
    let heading: EditorToolbarState["heading"] = 0;
    let paragraph = false;
    let bulletList = false;
    let orderedList = false;
    for (let depth = sel.$from.depth; depth >= 1; depth--) {
      const node = sel.$from.node(depth);
      const type = node.type.name as string;
      if (type === "heading")
        heading = (node.attrs.level ?? 1) as EditorToolbarState["heading"];
      else if (type === "paragraph") paragraph = true;
      else if (type === "bullet_list") bulletList = true;
      else if (type === "ordered_list") orderedList = true;
    }
    if (heading === 0 && !bulletList && !orderedList) {
      const parent = sel.$from.parent;
      if (parent?.type?.name === "heading")
        heading = (parent.attrs.level ?? 1) as EditorToolbarState["heading"];
      else if (parent?.type?.name === "paragraph") paragraph = true;
    }
    return {
      bold,
      italic,
      code,
      link,
      linkHref,
      heading,
      paragraph,
      bulletList,
      orderedList,
      canUndo: history.undoDepth(st) > 0,
      canRedo: history.redoDepth(st) > 0,
      isEmpty: st.doc.textContent.trim() === "",
    };
  };

  const state = stateMod.EditorState.create({
    schema,
    doc: schema.nodeFromJSON(initialDoc.doc),
    plugins: [
      // prosemirror-schema-list has no keymap export; build the list
      // keymap from its commands (as its own docs prescribe).
      keymapMod.keymap({
        Enter: commands.chainCommands(
          schemaList.splitListItem(schema.nodes.list_item),
          commands.createParagraphNear,
          commands.liftEmptyBlock,
          commands.splitBlock,
        ),
        Tab: schemaList.sinkListItem(schema.nodes.list_item),
        "Mod-[": schemaList.liftListItem(schema.nodes.list_item),
        "Mod-]": schemaList.sinkListItem(schema.nodes.list_item),
      }),
      keymapMod.keymap(customKeys),
      keymapMod.keymap(commands.baseKeymap),
      history.history(),
    ],
  });

  // The adapters render the initial document into `place` as a
  // fallback before the engine loads; ProseMirror renders its own
  // document into the mounted node, so start from an empty node.
  place.replaceChildren();

  view = new viewMod.EditorView(
    { mount: place },
    {
      state,
      editable: () => currentOptions.editable,
      attributes: editorAttributes(currentOptions),
      transformPastedHTML: (html: string) =>
        sanitizeEditorHtml(html, place.ownerDocument),
      dispatchTransaction(tr) {
        if (destroyed) return;
        const newState = view.state.apply(tr);
        view.updateState(newState);
        const suppress = tr.getMeta("qExternal") === true;
        if (tr.docChanged && !suppress)
          currentOptions.onChange?.(getDocument());
        currentOptions.onState?.(toolbarState());
      },
    },
  );

  const setDocument = (
    docInput: EditorInput,
    opts?: { emitChange?: boolean },
  ) => {
    if (destroyed) return;
    const next = sanitizeEditorDocument(docInput);
    const current = getDocument();
    if (next.html === current.html) return;
    const from = view.state.selection.from;
    const to = view.state.selection.to;
    const node: ProseMirrorNode = schema.nodeFromJSON(next.doc);
    const tr = view.state.tr.replaceWith(
      0,
      view.state.doc.content.size,
      node.content,
    );
    tr.setMeta("qExternal", true);
    const max = tr.doc.content.size;
    const anchor = Math.max(0, Math.min(from, max));
    const head = Math.max(anchor, Math.min(to, max));
    tr.setSelection(stateMod.TextSelection.create(tr.doc, anchor, head));
    view.dispatch(tr);
    if (opts?.emitChange) currentOptions.onChange?.(getDocument());
    currentOptions.onState?.(toolbarState());
  };

  const execCommand = (
    command: EditorCommand,
    arg?: string | null,
  ): boolean => {
    if (destroyed || !currentOptions.editable) return false;
    switch (command) {
      case "bold":
        return toggle(schema.marks.strong)(view.state, view.dispatch, view);
      case "italic":
        return toggle(schema.marks.em)(view.state, view.dispatch, view);
      case "code":
        return toggle(schema.marks.code)(view.state, view.dispatch, view);
      case "paragraph":
        return commands.setBlockType(schema.nodes.paragraph)(
          view.state,
          view.dispatch,
          view,
        );
      case "heading1":
        return commands.setBlockType(schema.nodes.heading, { level: 1 })(
          view.state,
          view.dispatch,
          view,
        );
      case "heading2":
        return commands.setBlockType(schema.nodes.heading, { level: 2 })(
          view.state,
          view.dispatch,
          view,
        );
      case "heading3":
        return commands.setBlockType(schema.nodes.heading, { level: 3 })(
          view.state,
          view.dispatch,
          view,
        );
      case "bulletList":
        return toolbarState().bulletList
          ? schemaList.liftListItem(schema.nodes.list_item)(
              view.state,
              view.dispatch,
              view,
            )
          : schemaList.wrapInList(schema.nodes.bullet_list)(
              view.state,
              view.dispatch,
              view,
            );
      case "orderedList":
        return toolbarState().orderedList
          ? schemaList.liftListItem(schema.nodes.list_item)(
              view.state,
              view.dispatch,
              view,
            )
          : schemaList.wrapInList(schema.nodes.ordered_list)(
              view.state,
              view.dispatch,
              view,
            );
      case "link": {
        const st = toolbarState();
        if (st.link)
          return toggle(schema.marks.link)(view.state, view.dispatch, view);
        const href = sanitizeEditorUrl(arg);
        if (!href) return false;
        return toggle(schema.marks.link, { href, title: null })(
          view.state,
          view.dispatch,
          view,
        );
      }
      case "clearFormatting": {
        const { from, to } = view.state.selection;
        const tr = view.state.tr;
        tr.removeMark(from, to, schema.marks.strong);
        tr.removeMark(from, to, schema.marks.em);
        tr.removeMark(from, to, schema.marks.code);
        tr.removeMark(from, to, schema.marks.link);
        if (tr.steps.length) {
          view.dispatch(tr);
          return true;
        }
        return false;
      }
      case "undo":
        return history.undo(view.state, view.dispatch, view);
      case "redo":
        return history.redo(view.state, view.dispatch, view);
      default:
        return false;
    }
  };

  const handle: EditorEngineHandle = {
    getDocument,
    setDocument,
    exec: execCommand,
    undo: () => execCommand("undo"),
    redo: () => execCommand("redo"),
    focus: () => {
      if (!destroyed) view.focus();
    },
    setEditable: (editable: boolean) => {
      currentOptions = { ...currentOptions, editable };
      if (!destroyed) {
        // view.setProps re-renders the outer decoration, which is
        // what patches contenteditable on the mounted node.
        view.setProps({ editable: () => editable });
        currentOptions.onState?.(toolbarState());
      }
    },
    setAttributes: (attrs) => {
      // `!== undefined` (not `??`) so an explicit null clears the
      // attribute instead of keeping the previous value; adapters
      // always pass every key.
      currentOptions = {
        ...currentOptions,
        ariaLabel:
          attrs.ariaLabel !== undefined
            ? attrs.ariaLabel
            : currentOptions.ariaLabel,
        placeholder:
          attrs.placeholder !== undefined
            ? attrs.placeholder
            : currentOptions.placeholder,
        describedBy:
          attrs.describedBy !== undefined
            ? attrs.describedBy
            : currentOptions.describedBy,
        invalid:
          attrs.invalid !== undefined ? attrs.invalid : currentOptions.invalid,
        required:
          attrs.required !== undefined
            ? attrs.required
            : currentOptions.required,
        readOnly:
          attrs.readOnly !== undefined
            ? attrs.readOnly
            : currentOptions.readOnly,
      };
      if (!destroyed)
        view.setProps({ attributes: editorAttributes(currentOptions) });
    },
    destroy: () => {
      if (destroyed) return;
      destroyed = true;
      view.destroy();
    },
  };

  currentOptions.onState?.(toolbarState());
  return handle;
}

const editorTokens = [
  "--accent",
  "--danger",
  "--ink",
  "--line",
  "--muted",
  "--on-accent",
  "--radius",
  "--surface",
  "--subtle",
  "--focus-ring",
  "--font",
  "--tracking",
];

export const editorSpecs = [
  spec({
    name: "RichTextEditor",
    description:
      "A lazy-loaded ProseMirror rich-text editor with paragraphs, headings, emphasis, links and lists. The engine package is dynamic-imported only when a RichTextEditor mounts. Values use a versioned document model (ProseMirror JSON) with sanitised HTML and plain-text derivations; pasted and imported markup passes one allowlist and links are restricted to http/https/mailto/tel and relative references. Integrates the Field label/hint/error contract, a hidden form field for submission, native reset restoration, keyboard undo/redo and an accessible toolbar that preserves the editor selection.",
    parts: [
      "root",
      "label",
      "toolbar",
      "toolbarButton",
      "content",
      "input",
      "hint",
      "error",
    ],
    props: {
      label:
        "string; accessible name shown above the toolbar and associated with the editing surface",
      hint: "string; hint text referenced from the editing surface via aria-describedby",
      error:
        "string; error text referenced via aria-describedby, sets aria-invalid and the error state, announced with role=alert",
      id: "string; editing-surface id, from which hint and error ids derive; generated when omitted",
      describedBy:
        "string; external element ids merged into aria-describedby ahead of hint and error ids",
      required:
        "boolean; shows a required marker and sets aria-required on the editing surface",
      disabled:
        "boolean; disables the toolbar and editing surface and excludes the field from FormData",
      readOnly:
        "boolean; makes the editing surface read-only and disables formatting commands",
      name: "string; hidden field name used for form submission (the submitted value is sanitised HTML)",
      form: "string; id of the form the hidden field is associated with",
      value:
        "RichTextDocument | ProseMirror doc JSON | sanitised HTML or plain-text string; controlled value ({version:1,doc,html,text} on output)",
      defaultValue:
        "same value types as value; uncontrolled initial document, restored on form reset",
      placeholder: "string; placeholder shown over the empty document",
      className: "string; extra classes on the root",
    },
    defaults: { required: false, disabled: false, readOnly: false },
    slots: [],
    states: ["valid", "error", "disabled", "readonly", "required"],
    events: {
      valueChange:
        "Detail is the sanitised RichTextDocument {version,doc,html,text} after a user edit, emitted on every document change; external updates and form reset do not emit.",
    },
    methods: ["focus", "getValue", "setValue", "clear", "exec", "undo", "redo"],
    accessibility:
      "The editing surface is a labelled textbox (aria-multiline) named by label; hint and error merge into aria-describedby and errors set aria-invalid with role=alert. The toolbar is a labelled toolbar of pressed-state toggle buttons operable by keyboard, and mouse activation preserves the editor selection. ProseMirror supplies IME composition, keyboard shortcuts (Mod-b/i/`), Mod-z undo and Mod-y/Mod-Shift-z redo.",
    form: "Submits sanitised HTML under name through a hidden input, honours the form attribute, and restores defaultValue on form reset. Disabled editors are excluded from FormData.",
    tokens: editorTokens,
    preferences: ["field"],
    example: {
      label: "Body",
      name: "body",
      hint: "Use headings, emphasis and links.",
      placeholder: "Start writing…",
      defaultValue: {
        version: 1,
        doc: {
          type: "doc",
          content: [
            {
              type: "paragraph",
              content: [
                { type: "text", text: "Hello " },
                { type: "text", text: "world", marks: [{ type: "strong" }] },
                { type: "text", text: " — add links, lists and headings." },
              ],
            },
          ],
        },
        html: "<p>Hello <strong>world</strong> — add links, lists and headings.</p>",
        text: "Hello world — add links, lists and headings.",
      },
    },
  }),
];
