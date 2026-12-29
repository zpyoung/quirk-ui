import {
  breadcrumbTrail,
  normalizeTimelineItems,
  paginationChangeDetail,
  paginationHref,
  paginationPageLabel,
  paginationRange,
  resolvePagination,
  type BreadcrumbItem,
  type PaginationChangeDetail,
  type ResolvedTimelineItem,
  type TimelineItemInput,
} from "@zpyoung/quirk-core";
import { mount } from "../runtime";
import { createLink, createSeparator, createText } from "./typography";
import { createStatus } from "./feedback";

export type {
  BreadcrumbItem,
  PaginationChangeDetail,
} from "@zpyoung/quirk-core";
export type { TimelineItemInput } from "@zpyoung/quirk-core";

type StyleValue = string | { [key: string]: string | number };
// Every sibling factory returns the shared runtime handle shape; name it
// once here instead of repeating each factory's concrete return type.
interface SiblingHandle {
  element: HTMLElement;
  update(patch: { [key: string]: unknown }): void;
  destroy(): void;
}
type LinkHandle = SiblingHandle;
type SeparatorHandle = SiblingHandle;
type TextHandle = SiblingHandle;
type StatusHandle = SiblingHandle;
function asSibling(value: unknown): SiblingHandle {
  return value as SiblingHandle;
}

interface RootOptions {
  [key: string]: unknown;
  className?: string;
  id?: string;
  title?: string;
  style?: StyleValue;
  hidden?: boolean;
  lang?: string;
  dir?: string;
}

interface InitialRoot {
  id: string;
  title: string;
  lang: string;
  dir: string;
  hidden: boolean;
  classes: string;
  style: string;
}

function captureInitial(element: HTMLElement | undefined): InitialRoot {
  return {
    id: element ? element.id : "",
    title: element ? (element.getAttribute("title") ?? "") : "",
    lang: element ? (element.getAttribute("lang") ?? "") : "",
    dir: element ? (element.getAttribute("dir") ?? "") : "",
    hidden: element ? element.hasAttribute("hidden") : false,
    classes: element ? element.className : "",
    style: element ? element.style.cssText : "",
  };
}

function makeEl(
  doc: Document,
  tag: string,
  className: string,
  part?: string,
): HTMLElement {
  const node = doc.createElement(tag);
  if (className) node.className = className;
  if (part) node.setAttribute("data-q-part", part);
  return node;
}

function setAttr(
  node: HTMLElement,
  name: string,
  value: string | undefined | null,
): void {
  if (value === undefined || value === null || value === "")
    node.removeAttribute(name);
  else node.setAttribute(name, value);
}

function kebab(key: string): string {
  if (key.startsWith("--")) return key;
  return key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
}

function applyStyle(node: HTMLElement, style: StyleValue | undefined): void {
  if (style === undefined) {
    node.style.cssText = "";
    return;
  }
  if (typeof style === "string") {
    node.style.cssText = style;
    return;
  }
  node.style.cssText = "";
  for (const key of Object.keys(style)) {
    const value = style[key];
    if (value !== undefined && value !== null)
      node.style.setProperty(kebab(key), String(value));
  }
}

function applyRoot(
  node: HTMLElement,
  opts: RootOptions,
  component: string,
  baseClass: string,
  initial: InitialRoot,
): void {
  const tokens: string[] = [];
  const addTokens = (value: string | undefined) => {
    if (!value) return;
    for (const token of value.split(/\s+/)) {
      if (token && !tokens.includes(token)) tokens.push(token);
    }
  };
  addTokens(baseClass);
  addTokens(initial.classes);
  addTokens(opts.className);
  node.className = tokens.join(" ");
  node.setAttribute("data-q-component", component);
  node.setAttribute("data-q-part", "root");
  setAttr(node, "id", opts.id ?? (initial.id || undefined));
  setAttr(node, "title", opts.title ?? (initial.title || undefined));
  setAttr(node, "lang", opts.lang ?? (initial.lang || undefined));
  setAttr(node, "dir", opts.dir ?? (initial.dir || undefined));
  if (opts.hidden ?? initial.hidden) node.setAttribute("hidden", "");
  else node.removeAttribute("hidden");
  applyStyle(node, opts.style ?? (initial.style || undefined));
}

function addClasses(node: HTMLElement, classes: string): void {
  for (const token of classes.split(/\s+/))
    if (token) node.classList.add(token);
}

function markPart(node: HTMLElement, part: string, classes: string): void {
  node.setAttribute("data-q-part", part);
  addClasses(node, classes);
}

/** Insert `node` after `previous` (or first), skipping the move when it is
 * already there so a focused control is never disconnected by a re-render. */
function placeAfter(
  parent: HTMLElement,
  node: HTMLElement,
  previous: HTMLElement | null,
): void {
  if (node.parentNode === parent && node.previousSibling === previous) return;
  const anchor = previous ? previous.nextSibling : parent.firstChild;
  parent.insertBefore(node, anchor);
}
export interface BreadcrumbVanillaOptions extends RootOptions {
  label?: string;
  "aria-label"?: string;
  items?: readonly BreadcrumbItem[];
  currentId?: string;
  maxItems?: number;
  disabled?: boolean;
  children?: string | Node | readonly (string | Node)[];
  onClick?: (event: MouseEvent) => void;
}
export type BreadcrumbOptions = BreadcrumbVanillaOptions;

interface CrumbRec {
  li: HTMLElement;
  content: HTMLElement | null;
  kind: string;
  link: LinkHandle | null;
  sepWrap: HTMLElement | null;
  sep: SeparatorHandle | null;
}

export function createBreadcrumb(
  options: BreadcrumbVanillaOptions = {},
  element?: HTMLElement,
) {
  const initial = captureInitial(element);
  const el = element ?? document.createElement("div");
  const records: { [key: string]: CrumbRec } = {};
  const handle = mount(el, options, !element, (ctx) => {
    const doc = el.ownerDocument;
    const nav = makeEl(doc, "nav", "q-breadcrumb__nav", "nav");
    const list = makeEl(doc, "ol", "q-breadcrumb__list", "list");
    nav.appendChild(list);
    el.appendChild(nav);
    const destroyRec = (rec: CrumbRec) => {
      if (rec.link) rec.link.destroy();
      if (rec.sep) rec.sep.destroy();
      rec.li.remove();
    };
    ctx.onDestroy(() => {
      for (const key of Object.keys(records)) destroyRec(records[key]);
    });
    // No root click delegation: the sibling Link emits its single q:click
    // and calls the forwarded onClick, so clicks are never duplicated.
    const render = () => {
      const opts = ctx.options;
      applyRoot(el, opts, "Breadcrumb", "q-breadcrumb", initial);
      nav.setAttribute(
        "aria-label",
        String(opts["aria-label"] ?? opts.label ?? "Breadcrumb"),
      );
      if (opts.children != null) {
        for (const key of Object.keys(records)) {
          destroyRec(records[key]);
          delete records[key];
        }
        while (list.firstChild) list.removeChild(list.firstChild);
        const children = opts.children;
        const nodes: Node[] = [];
        const pushChild = (child: string | Node) => {
          nodes.push(
            typeof child === "string" ? doc.createTextNode(child) : child,
          );
        };
        const isChildArray = (
          value: string | Node | readonly (string | Node)[],
        ): value is readonly (string | Node)[] => Array.isArray(value);
        if (isChildArray(children)) children.forEach(pushChild);
        else pushChild(children);
        for (const node of nodes) list.appendChild(node);
        return;
      }
      const disabled = Boolean(opts.disabled);
      const segments = breadcrumbTrail(opts.items, {
        currentId: opts.currentId,
        maxItems: opts.maxItems ?? 0,
      });
      const seen: string[] = [];
      let previousLi: HTMLElement | null = null;
      segments.forEach((segment, segIndex) => {
        const key =
          segment.kind === "item" ? segment.item.id : `ellipsis-${segIndex}`;
        seen.push(key);
        let rec = records[key];
        if (!rec) {
          rec = {
            li: makeEl(doc, "li", "q-breadcrumb__item", "item"),
            content: null,
            kind: "",
            link: null,
            sepWrap: null,
            sep: null,
          };
          records[key] = rec;
        }
        let state: string | undefined;
        if (segment.kind === "item" && segment.item.current) state = "current";
        else if (segment.kind === "item" && (disabled || segment.item.disabled))
          state = "disabled";
        setAttr(rec.li, "data-state", state);
        rec.li.className = "q-breadcrumb__item";
        const kind =
          segment.kind === "ellipsis"
            ? "ellipsis"
            : segment.item.current
              ? "current"
              : disabled || segment.item.disabled
                ? "disabled"
                : segment.item.href
                  ? "link"
                  : "span";
        if (rec.kind !== kind) {
          if (rec.link) {
            rec.link.destroy();
            rec.link = null;
          }
          if (rec.content) rec.content.remove();
          rec.content = null;
          rec.kind = kind;
          if (kind === "link" && segment.kind === "item") {
            const link = asSibling(
              createLink({
                href: segment.item.href ?? "",
                children: segment.item.label,
                onClick: opts.onClick,
              }),
            );
            rec.link = link;
            const wrap = makeEl(doc, "span", "q-breadcrumb__link", "link");
            wrap.appendChild(link.element);
            rec.content = wrap;
          } else if (kind === "ellipsis" && segment.kind === "ellipsis") {
            const wrap = makeEl(
              doc,
              "span",
              "q-breadcrumb__ellipsis",
              "ellipsis",
            );
            const glyph = makeEl(doc, "span", "", undefined);
            glyph.setAttribute("aria-hidden", "true");
            glyph.textContent = "…";
            const hiddenText = makeEl(
              doc,
              "span",
              "q-visually-hidden",
              undefined,
            );
            hiddenText.textContent = `Hidden crumbs: ${segment.hidden.map((entry) => entry.label).join(", ")}`;
            wrap.appendChild(glyph);
            wrap.appendChild(hiddenText);
            rec.content = wrap;
          } else {
            const node = makeEl(
              doc,
              "span",
              kind === "current"
                ? "q-breadcrumb__current"
                : "q-breadcrumb__link",
              kind === "current" ? "current" : "link",
            );
            if (kind === "current") node.setAttribute("aria-current", "page");
            if (kind === "disabled") node.setAttribute("aria-disabled", "true");
            rec.content = node;
          }
        } else if (kind === "link" && rec.link && segment.kind === "item") {
          rec.link.update({
            href: segment.item.href ?? "",
            children: segment.item.label,
            onClick: opts.onClick,
          });
        } else if (
          kind === "ellipsis" &&
          segment.kind === "ellipsis" &&
          rec.content
        ) {
          const hiddenText = rec.content.children[1];
          if (hiddenText)
            hiddenText.textContent = `Hidden crumbs: ${segment.hidden.map((entry) => entry.label).join(", ")}`;
        }
        if (rec.content) {
          markPart(
            rec.content,
            kind === "current"
              ? "current"
              : kind === "ellipsis"
                ? "ellipsis"
                : "link",
            kind === "current"
              ? "q-breadcrumb__current"
              : kind === "ellipsis"
                ? "q-breadcrumb__ellipsis"
                : "q-breadcrumb__link",
          );
          if (kind === "link") rec.content.removeAttribute("aria-current");
          if (kind !== "link" && kind !== "ellipsis" && segment.kind === "item")
            rec.content.textContent = segment.item.label;
          placeAfter(rec.li, rec.content, null);
        }
        const isLast = segIndex === segments.length - 1;
        if (!isLast) {
          if (!rec.sep) {
            const wrap = makeEl(
              doc,
              "span",
              "q-breadcrumb__separator",
              "separator",
            );
            wrap.setAttribute("aria-hidden", "true");
            const sep = asSibling(
              createSeparator({ decorative: true, orientation: "vertical" }),
            );
            wrap.appendChild(sep.element);
            rec.sepWrap = wrap;
            rec.sep = sep;
          }
          if (rec.sepWrap) placeAfter(rec.li, rec.sepWrap, rec.content);
        } else if (rec.sep) {
          rec.sep.destroy();
          rec.sep = null;
          if (rec.sepWrap) rec.sepWrap.remove();
          rec.sepWrap = null;
        }
        placeAfter(list, rec.li, previousLi);
        previousLi = rec.li;
      });
      for (const key of Object.keys(records)) {
        if (!seen.includes(key)) {
          destroyRec(records[key]);
          delete records[key];
        }
      }
    };
    ctx.onUpdate(render);
    render();
  });
  return handle;
}
export interface PaginationVanillaOptions extends RootOptions {
  label?: string;
  "aria-label"?: string;
  page?: number;
  defaultPage?: number;
  pageSize?: number;
  defaultPageSize?: number;
  totalItems?: number;
  totalPages?: number;
  siblingCount?: number;
  boundaryCount?: number;
  hrefTemplate?: string;
  hrefFor?: (page: number) => string;
  disabled?: boolean;
  onPageChange?: (detail: PaginationChangeDetail) => void;
}
export type PaginationOptions = PaginationVanillaOptions;

interface PageControlRec {
  li: HTMLElement;
  control: HTMLElement | null;
  wrap: HTMLElement | null;
  kind: string;
  link: LinkHandle | null;
}

export function createPagination(
  options: PaginationVanillaOptions = {},
  element?: HTMLElement,
) {
  const initial = captureInitial(element);
  const el = element ?? document.createElement("div");
  const records: { [key: string]: PageControlRec } = {};
  const handle = mount(el, options, !element, (ctx) => {
    const doc = el.ownerDocument;
    let internalPage = ctx.options.page ?? ctx.options.defaultPage ?? 1;
    let pendingFocus = false;
    const nav = makeEl(doc, "nav", "q-pagination__nav", "nav");
    const list = makeEl(doc, "ol", "q-pagination__list", "list");
    nav.appendChild(list);
    el.appendChild(nav);
    const summary = makeEl(doc, "span", "q-pagination__summary", "summary");
    summary.setAttribute("role", "status");
    const summaryText = asSibling(createText({ as: "span", children: "" }));
    summary.appendChild(summaryText.element);
    el.appendChild(summary);
    const destroyRec = (rec: PageControlRec) => {
      if (rec.link) rec.link.destroy();
      rec.li.remove();
    };
    ctx.onDestroy(() => {
      summaryText.destroy();
      for (const key of Object.keys(records)) destroyRec(records[key]);
    });
    const hrefForPage = (opts: PaginationVanillaOptions, target: number) => {
      if (typeof opts.hrefFor === "function") return opts.hrefFor(target);
      if (opts.hrefTemplate) return paginationHref(opts.hrefTemplate, target);
      return undefined;
    };
    const stateOf = (opts: PaginationVanillaOptions) =>
      resolvePagination({
        page: opts.page !== undefined ? opts.page : internalPage,
        defaultPage: opts.defaultPage,
        pageSize: opts.pageSize,
        defaultPageSize: opts.defaultPageSize,
        totalItems: opts.totalItems,
        totalPages: opts.totalPages,
        siblingCount: opts.siblingCount ?? 1,
        boundaryCount: opts.boundaryCount ?? 1,
      });
    const navigate = (target: number) => {
      const opts = ctx.options;
      const state = stateOf(opts);
      if (!(state.totalPages > 0)) return;
      const clamped = Math.min(
        Math.max(1, Math.floor(target)),
        state.totalPages,
      );
      if (clamped === state.page) return;
      const detail = paginationChangeDetail({ ...state, page: clamped });
      const ok = ctx.emit("pageChange", detail);
      if (!ok) return;
      if (opts.page === undefined) internalPage = clamped;
      pendingFocus = true;
      if (typeof opts.onPageChange === "function") opts.onPageChange(detail);
      render();
    };
    ctx.listen(el, "click", (event: MouseEvent) => {
      const targetEl = event.target instanceof Element ? event.target : null;
      const hit = targetEl ? targetEl.closest("[data-nav-page]") : null;
      if (!(hit instanceof HTMLElement)) return;
      const value = hit.getAttribute("data-nav-page");
      if (value !== null) navigate(Number(value));
    });
    const render = () => {
      const opts = ctx.options;
      const activeBefore = doc.activeElement;
      const focusWasInside = Boolean(activeBefore && el.contains(activeBefore));
      applyRoot(el, opts, "Pagination", "q-pagination", initial);
      nav.setAttribute(
        "aria-label",
        String(opts["aria-label"] ?? opts.label ?? "Pagination"),
      );
      const state = stateOf(opts);
      if (opts.page === undefined && internalPage !== state.page)
        internalPage = state.page;
      summaryText.update({
        children: `Page ${state.page} of ${state.totalPages}`,
      });
      const disabledAll = Boolean(opts.disabled);
      const seen: string[] = [];
      const ensureRec = (key: string) => {
        seen.push(key);
        let rec = records[key];
        if (!rec) {
          rec = {
            li: makeEl(doc, "li", "q-pagination__item", "item"),
            control: null,
            wrap: null,
            kind: "",
            link: null,
          };
          records[key] = rec;
        }
        return rec;
      };
      const buildControl = (
        rec: PageControlRec,
        part: string,
        target: number,
        content: string,
        accessibleName: string,
        isDisabled: boolean,
        isCurrent: boolean,
      ) => {
        const href = hrefForPage(opts, target);
        const kind = isDisabled
          ? href !== undefined
            ? "span"
            : "button"
          : href !== undefined
            ? "link"
            : "button";
        if (rec.kind !== kind) {
          if (rec.link) {
            rec.link.destroy();
            rec.link = null;
          }
          if (rec.wrap) rec.wrap.remove();
          else if (rec.control) rec.control.remove();
          rec.wrap = null;
          rec.control = null;
          rec.kind = kind;
          if (kind === "link") {
            const link = asSibling(
              createLink({ href: href ?? "", children: content }),
            );
            rec.link = link;
            rec.control = link.element;
          } else if (kind === "button") {
            const btn = makeEl(doc, "button", "", undefined);
            btn.setAttribute("type", "button");
            rec.control = btn;
          } else {
            rec.control = makeEl(doc, "span", "", undefined);
          }
          if (rec.control) {
            const wrap = makeEl(doc, "span", "q-pagination__controlwrap", part);
            setAttr(wrap, "aria-disabled", isDisabled ? "true" : undefined);
            wrap.appendChild(rec.control);
            rec.wrap = wrap;
          }
        }
        const control = rec.control;
        if (!control) return;
        if (rec.wrap)
          setAttr(rec.wrap, "aria-disabled", isDisabled ? "true" : undefined);
        const managed = [
          "q-pagination__control",
          "q-pagination__previous",
          "q-pagination__next",
          "q-pagination__page",
          "q-pagination__current",
        ];
        for (const token of managed) control.classList.remove(token);
        addClasses(control, "q-pagination__control");
        addClasses(
          control,
          part === "previous"
            ? "q-pagination__previous"
            : part === "next"
              ? "q-pagination__next"
              : "q-pagination__page",
        );
        if (isCurrent) addClasses(control, "q-pagination__current");
        setAttr(
          control,
          "data-state",
          isCurrent ? "current" : isDisabled ? "disabled" : undefined,
        );
        if (part === "page") control.setAttribute("data-page", String(target));
        else control.removeAttribute("data-page");
        control.setAttribute("aria-label", accessibleName);
        setAttr(control, "aria-current", isCurrent ? "page" : undefined);
        if (kind === "link") {
          if (rec.link)
            rec.link.update({ href: href ?? "", children: content });
          if (rec.control) {
            for (const token of [
              "q-pagination__control",
              "q-pagination__previous",
              "q-pagination__next",
              "q-pagination__page",
              "q-pagination__current",
            ])
              rec.control.classList.remove(token);
            addClasses(rec.control, "q-pagination__control");
            addClasses(
              rec.control,
              part === "previous"
                ? "q-pagination__previous"
                : part === "next"
                  ? "q-pagination__next"
                  : "q-pagination__page",
            );
            if (isCurrent) addClasses(rec.control, "q-pagination__current");
            // The sibling Link owns data-q-part="root" on the anchor; the
            // wrapper span carries this control's part, matching React.
            setAttr(
              rec.control,
              "data-state",
              isCurrent ? "current" : undefined,
            );
            if (part === "page")
              rec.control.setAttribute("data-page", String(target));
            rec.control.setAttribute("aria-label", accessibleName);
            setAttr(
              rec.control,
              "aria-current",
              isCurrent ? "page" : undefined,
            );
            control.removeAttribute("aria-disabled");
          }
          if (control !== rec.control) return;
        } else {
          control.textContent = content;
        }
        if (kind === "button") {
          const btn = control as HTMLButtonElement;
          btn.disabled = isDisabled;
          btn.removeAttribute("aria-disabled");
          control.removeAttribute("data-nav-page");
          if (!isDisabled)
            control.setAttribute("data-nav-page", String(target));
        } else if (kind === "link") {
          control.setAttribute("data-nav-page", String(target));
        } else {
          control.setAttribute("aria-disabled", "true");
          control.removeAttribute("data-nav-page");
        }
        placeAfter(rec.li, rec.wrap ?? control, null);
      };
      let previousPlacedLi: HTMLElement | null = null;
      const prevRec = ensureRec("previous");
      buildControl(
        prevRec,
        "previous",
        state.page - 1,
        "Previous",
        "Go to previous page",
        disabledAll || !(state.page > 1),
        false,
      );
      placeAfter(list, prevRec.li, null);
      previousPlacedLi = prevRec.li;
      paginationRange(state).forEach((token, tokenIndex) => {
        if (token === "ellipsis") {
          const rec = ensureRec(`ellipsis-${tokenIndex}`);
          if (!rec.control) {
            const dots = makeEl(
              doc,
              "span",
              "q-pagination__ellipsis",
              "ellipsis",
            );
            dots.setAttribute("aria-hidden", "true");
            dots.textContent = "…";
            rec.control = dots;
            rec.kind = "ellipsis";
          }
          placeAfter(rec.li, rec.control, null);
          placeAfter(list, rec.li, previousPlacedLi);
          previousPlacedLi = rec.li;
          return;
        }
        const isCurrent = token === state.page;
        const rec = ensureRec(`page-${token}`);
        buildControl(
          rec,
          "page",
          token,
          String(token),
          paginationPageLabel(token, isCurrent),
          disabledAll,
          isCurrent,
        );
        placeAfter(list, rec.li, previousPlacedLi);
        previousPlacedLi = rec.li;
      });
      const nextRec = ensureRec("next");
      buildControl(
        nextRec,
        "next",
        state.page + 1,
        "Next",
        "Go to next page",
        disabledAll || !(state.totalPages > state.page),
        false,
      );
      placeAfter(list, nextRec.li, previousPlacedLi);
      for (const key of Object.keys(records)) {
        if (!seen.includes(key)) {
          destroyRec(records[key]);
          delete records[key];
        }
      }
      const activeAfter = doc.activeElement;
      const lostFocus =
        focusWasInside &&
        (!activeAfter ||
          activeAfter === doc.body ||
          activeAfter === null ||
          !el.contains(activeAfter));
      const activeDisabled = Boolean(
        activeAfter instanceof HTMLElement &&
        ((activeAfter instanceof HTMLButtonElement && activeAfter.disabled) ||
          activeAfter.getAttribute("aria-disabled") === "true"),
      );
      if (lostFocus || (pendingFocus && focusWasInside && activeDisabled)) {
        const current = el.querySelector('[aria-current="page"]');
        if (current instanceof HTMLElement) current.focus();
      }
      pendingFocus = false;
    };
    ctx.onUpdate(render);
    render();
  });
  return handle;
}
export interface TimelineVanillaOptions extends RootOptions {
  items?: readonly TimelineItemInput[];
  reverse?: boolean;
  live?: boolean;
  emptyLabel?: string;
  formatTime?: (date: Date, raw: string | number | Date) => string | undefined;
  onAction?: (detail: { id: string; actionId: string; label: string }) => void;
}
export type TimelineOptions = TimelineVanillaOptions;

interface TimelineRec {
  li: HTMLElement;
  marker: HTMLElement;
  content: HTMLElement;
  headingWrap: HTMLElement | null;
  body: TextHandle | null;
  bodyWrap: HTMLElement | null;
  time: HTMLElement | null;
  statusWrap: HTMLElement | null;
  status: StatusHandle | null;
  action: HTMLElement | null;
  actionKind: string;
  actionLink: LinkHandle | null;
}

export function createTimeline(
  options: TimelineVanillaOptions = {},
  element?: HTMLElement,
) {
  const initial = captureInitial(element);
  const el = element ?? document.createElement("div");
  const records: { [key: string]: TimelineRec } = {};
  const handle = mount(el, options, !element, (ctx) => {
    const doc = el.ownerDocument;
    const list = makeEl(doc, "ol", "q-timeline__list", "list");
    el.appendChild(list);
    const destroyRec = (rec: TimelineRec) => {
      if (rec.body) rec.body.destroy();
      if (rec.status) rec.status.destroy();
      if (rec.actionLink) rec.actionLink.destroy();
      rec.li.remove();
    };
    let currentItems: ResolvedTimelineItem[] = [];
    let emptyHandle: TextHandle | null = null;
    let emptyEl: HTMLElement | null = null;
    ctx.onDestroy(() => {
      if (emptyHandle) emptyHandle.destroy();
      for (const key of Object.keys(records)) destroyRec(records[key]);
    });
    ctx.listen(el, "click", (event: MouseEvent) => {
      const targetEl = event.target instanceof Element ? event.target : null;
      const hit = targetEl ? targetEl.closest('[data-q-part="action"]') : null;
      if (!(hit instanceof HTMLElement)) return;
      if (hit.getAttribute("aria-disabled") === "true") return;
      const li = hit.closest('[data-q-part="item"]');
      const eventId = li ? li.getAttribute("data-event-id") : null;
      const item = currentItems.find((entry) => entry.id === eventId);
      if (!item || !item.action) return;
      const detail = {
        id: item.id,
        actionId: item.action.id,
        label: item.action.label,
      };
      const ok = ctx.emit("action", detail);
      if (!ok) {
        event.preventDefault();
        return;
      }
      const raw = ctx.options.items ? ctx.options.items[item.index] : undefined;
      const rawAction = raw && raw.action ? raw.action : undefined;
      const rawWithClick: { onClick?: unknown } | undefined = rawAction as {
        onClick?: unknown;
      };
      const rawClick = rawWithClick ? rawWithClick.onClick : undefined;
      if (typeof rawClick === "function")
        (rawClick as (e: MouseEvent) => void)(event);
      if (typeof ctx.options.onAction === "function")
        ctx.options.onAction(detail);
    });
    const render = () => {
      const opts = ctx.options;
      applyRoot(el, opts, "Timeline", "q-timeline", initial);
      const resolved = normalizeTimelineItems(opts.items, {
        reverse: Boolean(opts.reverse),
        formatTime: opts.formatTime,
      });
      currentItems = resolved;
      el.setAttribute("data-state", resolved.length > 0 ? "ready" : "empty");
      setAttr(list, "aria-live", opts.live ? "polite" : undefined);
      setAttr(list, "aria-relevant", opts.live ? "additions" : undefined);
      const seen: string[] = [];
      let previousLi: HTMLElement | null = null;
      for (const item of resolved) {
        seen.push(item.id);
        let rec = records[item.id];
        if (!rec) {
          const li = makeEl(doc, "li", "q-timeline__item", "item");
          const marker = makeEl(doc, "span", "q-timeline__marker", "marker");
          marker.setAttribute("aria-hidden", "true");
          const content = makeEl(doc, "div", "q-timeline__content", "content");
          rec = {
            li,
            marker,
            content,
            headingWrap: null,
            body: null,
            bodyWrap: null,
            time: null,
            statusWrap: null,
            status: null,
            action: null,
            actionKind: "",
            actionLink: null,
          };
          records[item.id] = rec;
        }
        rec.li.setAttribute("data-event-id", item.id);
        rec.li.setAttribute("data-tone", item.tone);
        rec.marker.className = `q-timeline__marker q-${item.tone}`;
        placeAfter(rec.li, rec.marker, null);
        placeAfter(rec.li, rec.content, rec.marker);
        let previousPiece: HTMLElement | null = null;
        if (!rec.headingWrap) {
          rec.headingWrap = makeEl(doc, "h3", "q-timeline__heading", "heading");
        }
        rec.headingWrap.textContent = item.heading;
        placeAfter(rec.content, rec.headingWrap, previousPiece);
        previousPiece = rec.headingWrap;
        if (item.hasTime && item.timeLabel !== "") {
          if (!rec.time)
            rec.time = makeEl(doc, "time", "q-timeline__time", "time");
          setAttr(rec.time, "datetime", item.dateTime);
          rec.time.textContent = item.timeLabel;
          placeAfter(rec.content, rec.time, previousPiece);
          previousPiece = rec.time;
        } else if (rec.time) {
          rec.time.remove();
          rec.time = null;
        }
        if (item.body !== undefined) {
          if (!rec.body) {
            rec.body = asSibling(createText({ as: "p", children: item.body }));
            rec.bodyWrap = makeEl(doc, "span", "q-timeline__body", "body");
            rec.bodyWrap.appendChild(rec.body.element);
          } else rec.body.update({ children: item.body });
          if (rec.bodyWrap) {
            placeAfter(rec.content, rec.bodyWrap, previousPiece);
            previousPiece = rec.bodyWrap;
          }
        } else if (rec.body) {
          rec.body.destroy();
          rec.body = null;
          if (rec.bodyWrap) rec.bodyWrap.remove();
          rec.bodyWrap = null;
        }
        if (item.status) {
          if (!rec.status) {
            rec.statusWrap = makeEl(
              doc,
              "span",
              "q-timeline__status",
              "status",
            );
            rec.status = asSibling(
              createStatus({
                label: item.status.label,
                tone: item.status.tone,
                pending: item.status.pending,
                live: item.status.live,
              }),
            );
            rec.statusWrap.appendChild(rec.status.element);
          } else {
            rec.status.update({
              label: item.status.label,
              tone: item.status.tone,
              pending: item.status.pending,
              live: item.status.live,
            });
          }
          if (rec.statusWrap) {
            placeAfter(rec.content, rec.statusWrap, previousPiece);
            previousPiece = rec.statusWrap;
          }
        } else {
          if (rec.status) rec.status.destroy();
          rec.status = null;
          if (rec.statusWrap) rec.statusWrap.remove();
          rec.statusWrap = null;
        }
        if (item.action) {
          const action = item.action;
          const kind = action.disabled
            ? "span"
            : action.href
              ? "link"
              : "button";
          if (rec.actionKind !== kind) {
            if (rec.actionLink) rec.actionLink.destroy();
            rec.actionLink = null;
            if (rec.action) rec.action.remove();
            rec.action = null;
            rec.actionKind = kind;
            if (kind === "link") {
              const link = asSibling(
                createLink({ href: action.href ?? "", children: action.label }),
              );
              rec.actionLink = link;
              const wrap = makeEl(doc, "span", "q-timeline__action", "action");
              wrap.appendChild(link.element);
              rec.action = wrap;
            } else if (kind === "button") {
              const btn = makeEl(doc, "button", "q-timeline__action", "action");
              btn.setAttribute("type", "button");
              rec.action = btn;
            } else {
              rec.action = makeEl(doc, "span", "q-timeline__action", "action");
            }
          }
          if (rec.action) {
            if (kind === "link" && rec.actionLink) {
              rec.actionLink.update({
                href: action.href ?? "",
                children: action.label,
              });
              markPart(rec.action, "action", "q-timeline__action");
              rec.action.removeAttribute("aria-disabled");
            } else {
              rec.action.textContent = action.label;
              markPart(rec.action, "action", "q-timeline__action");
              if (kind === "span")
                rec.action.setAttribute("aria-disabled", "true");
              else rec.action.removeAttribute("aria-disabled");
            }
            placeAfter(rec.content, rec.action, previousPiece);
            previousPiece = rec.action;
          }
        } else {
          if (rec.actionLink) rec.actionLink.destroy();
          rec.actionLink = null;
          if (rec.action) rec.action.remove();
          rec.action = null;
          rec.actionKind = "";
        }
        placeAfter(list, rec.li, previousLi);
        previousLi = rec.li;
      }
      for (const key of Object.keys(records)) {
        if (!seen.includes(key)) {
          destroyRec(records[key]);
          delete records[key];
        }
      }
      if (resolved.length === 0) {
        const label = opts.emptyLabel ?? "No events yet.";
        if (!emptyHandle) {
          emptyHandle = asSibling(createText({ as: "p", children: label }));
          emptyEl = makeEl(doc, "span", "q-timeline__empty", "empty");
          emptyEl.appendChild(emptyHandle.element);
        } else emptyHandle.update({ children: label });
        if (emptyEl) placeAfter(el, emptyEl, list);
      } else if (emptyHandle) {
        emptyHandle.destroy();
        emptyHandle = null;
        if (emptyEl) emptyEl.remove();
        emptyEl = null;
      }
    };
    ctx.onUpdate(render);
    render();
  });
  return handle;
}
