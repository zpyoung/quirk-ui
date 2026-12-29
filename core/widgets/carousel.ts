import * as carousel from "@zag-js/carousel";
import { spec } from "../contract";

/** The Zag carousel machine, shared by the React and vanilla adapters. */
export const carouselMachine: typeof carousel.machine = carousel.machine;
/** Connect fn producing root/viewport/item/trigger/indicator props. */
export const carouselConnect = carousel.connect;
export type CarouselMachineProps = carousel.Props;
export type CarouselService = carousel.Service;
export type CarouselApi = carousel.Api;
/**
 * Zag page-change detail. Once the machine measures the DOM, its
 * `pageSnapPoint` is a pixel scroll offset rather than a slide index,
 * so adapters map `page` to the slide index (see
 * dispatchCarouselIndexChange) before emitting to consumers.
 */
export type CarouselZagPageChange = carousel.PageChangeDetails;

/** Zag machine event types the adapters send through the connect API. */
export const CAROUSEL_EVENTS = {
  next: "PAGE.NEXT",
  prev: "PAGE.PREV",
  setPage: "PAGE.SET",
  setIndex: "INDEX.SET",
  refresh: "SNAP.REFRESH",
  play: "AUTOPLAY.START",
  pause: "AUTOPLAY.PAUSE",
} as const;
export type CarouselEventType =
  (typeof CAROUSEL_EVENTS)[keyof typeof CAROUSEL_EVENTS];

/**
 * One slide. `content` carries arbitrary adapter content (ReactNode in
 * React, a DOM node in vanilla); `title`/`text` are the JSON-safe forms
 * that also work in no-build HTML. `actionLabel` renders a real button
 * (or a link when `actionHref` is set) inside the slide.
 */
export interface CarouselSlide {
  id?: string;
  /** Accessible name for the slide group; defaults to "n of total". */
  label?: string;
  title?: string;
  text?: string;
  content?: unknown;
  actionLabel?: string;
  actionHref?: string;
  /** Disables the slide action control. */
  disabled?: boolean;
}

/** A slide given as a plain string is shorthand for `{ text }`. */
export type CarouselSlideInput = string | CarouselSlide;

/** Responsive visible-count rule: at `minWidth` px show this many slides. */
export interface CarouselBreakpoint {
  minWidth: number;
  slidesPerPage: number;
}

/** Autoplay setting: on/off, a delay in ms, or an object with a delay. */
export type CarouselAutoplay = boolean | number | { delay: number };

/** Payload emitted when user interaction changes the current page. */
export interface CarouselIndexChangeDetails {
  /** Index of the first visible slide of the current page. */
  index: number;
  /** Zero-based page (snap point) index. */
  page: number;
  /** Zag-compatible snap point (same slide index as `index`). */
  pageSnapPoint: number;
  /** Total number of pages at the current visible count. */
  pageCount: number;
  /** Total number of slides. */
  slideCount: number;
}

export type CarouselIndexChange = (details: CarouselIndexChangeDetails) => void;

/**
 * Framework-agnostic carousel options shared by the React and vanilla
 * adapters and by the declarative HTML form. `page`/`index` control the
 * current page when supplied; omit them for uncontrolled state seeded by
 * `defaultPage`/`defaultIndex`. External updates never fire the change
 * callbacks. Autoplay is off unless requested, and is suppressed when
 * the user prefers reduced motion.
 */
export interface CarouselOptions {
  id?: string;
  /** Accessible name of the carousel region. Defaults to "Carousel". */
  label?: string;
  slides?: readonly CarouselSlideInput[];
  /** Slide content when `slides` is omitted (one slide per child). */
  children?: unknown;
  /** Controlled page index (zero-based snap point). */
  page?: number;
  /** Controlled first-visible slide index (page-aligned). */
  index?: number;
  /** Initial page when uncontrolled. */
  defaultPage?: number;
  /** Initial first-visible slide index when uncontrolled. */
  defaultIndex?: number;
  /** Whether navigation wraps around at both ends. Default true. */
  loop?: boolean;
  dir?: "ltr" | "rtl" | string;
  orientation?: "horizontal" | "vertical";
  /** Base number of slides visible at once. Default 1. */
  slidesPerPage?: number;
  /** Slides scrolled per page move. Default "auto" (the visible count). */
  slidesPerMove?: number | "auto";
  /** Responsive visible counts by container width. */
  breakpoints?: readonly CarouselBreakpoint[];
  /** Autoplay rotation. Default false; suppressed under reduced motion. */
  autoplay?: CarouselAutoplay;
  /** Autoplay delay in ms when `autoplay` is a plain boolean. */
  autoplayDelay?: number;
  /** Whether mouse dragging pages the carousel. Default true. */
  allowMouseDrag?: boolean;
  /** Pause autoplay while focus is inside. Default true. */
  pauseOnFocus?: boolean;
  /** Pause autoplay while hovered. Default true. */
  pauseOnHover?: boolean;
  /** Space between slides (CSS length). Default uses the theme gap. */
  spacing?: string;
  /** Extra space around the scrollable viewport (CSS length). */
  padding?: string;
  snapType?: "mandatory" | "proximity";
  onIndexChange?: CarouselIndexChange;
  /** Alias callback receiving the same payload as `onIndexChange`. */
  onPageChange?: CarouselIndexChange;
}

/** Adapter-resolved machine inputs that depend on the live environment. */
export interface CarouselResolveOptions {
  /** Effective slidesPerPage after responsive resolution. */
  slidesPerPage?: number;
  /** Effective slide count (including children-adopted slides). */
  slideCount?: number;
  /** Effective autoplay after reduced-motion resolution. */
  autoplay?: boolean | { delay: number };
  /** Effective direction after inheritance resolution. */
  dir?: "ltr" | "rtl";
  /** Deduped Zag page-change sink supplied by the adapter. */
  onPageChange?: (details: CarouselZagPageChange) => void;
}

/** Normalize slide inputs: strings become `{ text }` slides. */
export function normalizeCarouselSlides(
  input: readonly CarouselSlideInput[] | null | undefined,
): CarouselSlide[] {
  if (!input) return [];
  const out: CarouselSlide[] = [];
  for (const slide of input) {
    if (typeof slide === "string") out.push({ text: slide });
    else if (slide && typeof slide === "object") out.push({ ...slide });
  }
  return out;
}

/** Slides scrolled per page move for the given machine settings. */
export function carouselSlidesPerMove(
  slidesPerPage: number,
  slidesPerMove: number | "auto" | undefined,
): number {
  if (slidesPerMove === "auto" || slidesPerMove == null)
    return Math.max(1, Math.floor(slidesPerPage));
  return slidesPerMove > 0 ? slidesPerMove : 1;
}

/**
 * Slide indexes that start a page, mirroring the Zag snap-point formula
 * (with at least one page whenever there is a slide).
 */
export function carouselSnapPoints(
  slideCount: number,
  slidesPerPage: number,
  slidesPerMove?: number | "auto",
): number[] {
  if (slideCount === 0 || !(slidesPerPage > 0)) return [];
  const perMove = carouselSlidesPerMove(slidesPerPage, slidesPerMove);
  const points: number[] = [];
  for (let i = 0; slideCount > i; i += perMove) {
    if (i + slidesPerPage > slideCount) break;
    points.push(i);
  }
  return points.length > 0 ? points : [0];
}

/** Number of pages for the given counts (0 when there are no slides). */
export function carouselPageCount(
  slideCount: number,
  slidesPerPage: number,
  slidesPerMove?: number | "auto",
): number {
  return carouselSnapPoints(slideCount, slidesPerPage, slidesPerMove).length;
}

function validSlidesPerPage(value: number | undefined): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? value
    : 1;
}

/**
 * Effective visible count for a container width: the breakpoint with
 * the largest `minWidth` not beyond the width wins, else the base count.
 */
export function resolveCarouselSlidesPerPage(
  options: {
    slidesPerPage?: number;
    breakpoints?: readonly CarouselBreakpoint[];
  },
  width: number,
): number {
  const base = validSlidesPerPage(options.slidesPerPage);
  if (!(width > 0) || !options.breakpoints) return base;
  let chosen = base;
  let chosenMin = -1;
  for (const bp of options.breakpoints) {
    if (width >= bp.minWidth && bp.minWidth > chosenMin) {
      chosenMin = bp.minWidth;
      chosen = validSlidesPerPage(bp.slidesPerPage);
    }
  }
  return chosen;
}

/** Clamp a page index into range (0 when there are no pages). */
export function clampCarouselPage(page: number, pageCount: number): number {
  if (!(pageCount > 0)) return 0;
  if (!Number.isFinite(page)) return 0;
  return Math.min(Math.max(0, Math.floor(page)), pageCount - 1);
}

/** Page whose snap point starts at or before a slide index. */
export function carouselPageForIndex(
  index: number,
  snapPoints: readonly number[],
): number {
  let page = 0;
  for (let i = 0; snapPoints.length > i; i += 1) {
    if (index >= snapPoints[i]) page = i;
  }
  return page;
}

/**
 * Effective autoplay machine prop: off by default, and always off when
 * the user prefers reduced motion (manual play remains available).
 */
export function resolveCarouselAutoplay(
  autoplay: CarouselAutoplay | undefined,
  autoplayDelay: number | undefined,
  reducedMotion: boolean,
): boolean | { delay: number } {
  if (reducedMotion || autoplay == null || autoplay === false) return false;
  if (autoplay === true) {
    return autoplayDelay && autoplayDelay > 0 ? { delay: autoplayDelay } : true;
  }
  const delay =
    typeof autoplay === "number"
      ? autoplay
      : autoplay && typeof autoplay === "object"
        ? autoplay.delay
        : 0;
  return delay > 0 ? { delay } : true;
}

/** Whether a matchMedia-like function reports reduced motion. */
export function carouselPrefersReducedMotion(
  matchMedia?: (query: string) => { matches: boolean },
): boolean {
  try {
    return matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  } catch {
    return false;
  }
}

/** Effective direction: explicit value wins, then the inherited dir. */
export function resolveCarouselDir(
  dir: string | null | undefined,
  inherited?: string | null,
): "ltr" | "rtl" {
  const value = dir ?? inherited ?? "ltr";
  return value === "rtl" ? "rtl" : "ltr";
}

/** First non-empty accessible label wins; the region is always named. */
export function resolveCarouselLabel(
  ...values: readonly (string | null | undefined)[]
): string {
  for (const value of values) {
    if (typeof value === "string" && value.trim() !== "") return value;
  }
  return "Carousel";
}

/** Page for `page`/`index`-style values at the given visible count. */
export function resolveCarouselCurrentPage(
  options: { page?: number; index?: number },
  slideCount: number,
  slidesPerPage: number,
  slidesPerMove?: number | "auto",
): number {
  const points = carouselSnapPoints(
    slideCount,
    validSlidesPerPage(slidesPerPage),
    slidesPerMove,
  );
  if (options.page != null)
    return clampCarouselPage(options.page, points.length);
  if (options.index != null) return carouselPageForIndex(options.index, points);
  return 0;
}

/** Initial page: controlled value wins over the default seed. */
export function resolveCarouselInitialPage(
  options: CarouselOptions,
  slideCount: number,
  slidesPerPage: number,
  slidesPerMove?: number | "auto",
): number {
  if (options.page != null || options.index != null) {
    return resolveCarouselCurrentPage(
      options,
      slideCount,
      slidesPerPage,
      slidesPerMove,
    );
  }
  return resolveCarouselCurrentPage(
    { page: options.defaultPage, index: options.defaultIndex },
    slideCount,
    slidesPerPage,
    slidesPerMove,
  );
}

/**
 * Map shared options to Zag machine props. The adapter supplies the
 * environment-resolved slidesPerPage, autoplay, and dir, plus its
 * deduped page-change sink; external controlled updates therefore
 * never reach the consumer callbacks.
 */
export function toCarouselProps(
  options: CarouselOptions,
  id?: string,
  resolved?: CarouselResolveOptions,
): Omit<CarouselMachineProps, "id"> & { id?: string } {
  const slides = normalizeCarouselSlides(options.slides);
  const slideCount = resolved?.slideCount ?? slides.length;
  const slidesPerPage = validSlidesPerPage(
    resolved?.slidesPerPage ?? options.slidesPerPage,
  );
  const slidesPerMove = options.slidesPerMove ?? "auto";
  const controlled = resolveCarouselCurrentPage(
    options,
    slideCount,
    slidesPerPage,
    slidesPerMove,
  );
  const initial = resolveCarouselInitialPage(
    options,
    slideCount,
    slidesPerPage,
    slidesPerMove,
  );
  const isControlled = options.page != null || options.index != null;
  const effectiveId = id ?? options.id;
  return {
    ...(effectiveId ? { id: effectiveId } : {}),
    dir: resolved?.dir ?? resolveCarouselDir(options.dir),
    orientation: options.orientation ?? "horizontal",
    loop: options.loop ?? true,
    slidesPerPage,
    slidesPerMove,
    slideCount,
    ...(isControlled ? { page: controlled } : { defaultPage: initial }),
    autoplay:
      resolved?.autoplay ??
      resolveCarouselAutoplay(options.autoplay, options.autoplayDelay, false),
    allowMouseDrag: options.allowMouseDrag ?? true,
    spacing: options.spacing ?? "var(--gap)",
    ...(options.padding ? { padding: options.padding } : {}),
    snapType: options.snapType ?? "mandatory",
    translations: {
      item: (index: number, count: number) =>
        slides[index]?.label ?? `${index + 1} of ${count}`,
      progressText: ({ page, totalPages }) =>
        totalPages > 0 ? `${page} of ${totalPages}` : "0 of 0",
    },
    onPageChange:
      resolved?.onPageChange ??
      ((details) => {
        const slideIndex =
          carouselSnapPoints(slideCount, slidesPerPage, slidesPerMove)[
            details.page
          ] ?? details.page;
        const payload: CarouselIndexChangeDetails = {
          index: slideIndex,
          page: details.page,
          pageSnapPoint: slideIndex,
          pageCount: carouselPageCount(
            slideCount,
            slidesPerPage,
            slidesPerMove,
          ),
          slideCount,
        };
        options.onIndexChange?.(payload);
        options.onPageChange?.(payload);
      }),
  };
}

/** Dedupes Zag page changes so each real page change emits once. */
export interface CarouselChangeState {
  lastPage: number | null;
}

export function createCarouselChangeState(
  initialPage?: number,
): CarouselChangeState {
  return { lastPage: initialPage ?? null };
}

export function dispatchCarouselIndexChange(
  state: CarouselChangeState,
  details: CarouselZagPageChange,
  meta: {
    pageCount: number;
    slideCount: number;
    /** Slide index starting each page; maps Zag's pixel snap point to an index. */
    snapPoints?: readonly number[];
  },
  emit: (details: CarouselIndexChangeDetails) => void,
): void {
  if (state.lastPage === details.page) return;
  state.lastPage = details.page;
  const slideIndex = meta.snapPoints?.[details.page] ?? details.page;
  emit({
    index: slideIndex,
    page: details.page,
    pageSnapPoint: slideIndex,
    pageCount: meta.pageCount,
    slideCount: meta.slideCount,
  });
}

/**
 * Pause-on-focus/hover guard: remembers whether rotation was playing
 * when the first interruption source engaged, and reports when the
 * last source releases so the adapter can resume only then. Manual
 * play/pause through the autoplay trigger calls `reset`.
 */
export interface CarouselAutoplayPauseTracker {
  engage(source: string, isPlaying: boolean): boolean;
  release(source: string, isPlaying: boolean): boolean;
  reset(): void;
  readonly active: boolean;
}

export function createCarouselAutoplayPauseTracker(): CarouselAutoplayPauseTracker {
  const sources = new Set();
  let wasPlaying = false;
  return {
    engage(source, isPlaying) {
      if (sources.size === 0 && isPlaying) wasPlaying = true;
      sources.add(source);
      return wasPlaying && isPlaying;
    },
    release(source, isPlaying) {
      sources.delete(source);
      if (sources.size > 0) return false;
      const resume = wasPlaying && !isPlaying;
      wasPlaying = false;
      return resume;
    },
    reset() {
      sources.clear();
      wasPlaying = false;
    },
    get active() {
      return sources.size > 0;
    },
  };
}

const carouselFocusableSelector =
  "a[href],button,input,select,textarea,[tabindex]";
const carouselOriginalTabIndex = new WeakMap();

/**
 * Keep controls inside out-of-view slides out of the tab order: they
 * receive tabindex="-1" (and the slide goes inert once it no longer
 * contains focus), restoring their original tabindex in view. The
 * slide holding focus is never made inert, so keyboard paging from a
 * slide control keeps the user's place.
 */
export function syncCarouselHiddenTabStops(
  root: HTMLElement,
  isInView: (index: number) => boolean,
): void {
  const doc = root.ownerDocument;
  const items = root.querySelectorAll('[data-q-part="item"]');
  items.forEach((item, position) => {
    const el = item;
    const index = Number(el.getAttribute("data-index") ?? position);
    const inView = Number.isFinite(index) && isInView(index);
    if (inView) {
      el.removeAttribute("inert");
    } else if (doc?.activeElement && !el.contains(doc.activeElement)) {
      el.setAttribute("inert", "");
    }
    el.querySelectorAll(carouselFocusableSelector).forEach((node) => {
      if (inView) {
        if (carouselOriginalTabIndex.has(node)) {
          const original = carouselOriginalTabIndex.get(node);
          if (original == null) node.removeAttribute("tabindex");
          else node.setAttribute("tabindex", original);
          carouselOriginalTabIndex.delete(node);
        }
      } else {
        if (!carouselOriginalTabIndex.has(node)) {
          carouselOriginalTabIndex.set(node, node.getAttribute("tabindex"));
        }
        node.setAttribute("tabindex", "-1");
      }
    });
  });
  // Mirror Zag's own viewport tab index, recomputed after this sync:
  // the scrollable viewport itself is only a tab stop when no slide
  // control is (keyboard paging then works from the viewport), and
  // stays out of the tab order (-1) while a visible slide control is
  // reachable. Evaluating this before hidden stops are applied (as
  // the machine's mount effect does on the first, pre-intersection
  // render) would strand the viewport at tabindex 0 in front of the
  // visible slide action.
  const group = root.querySelector('[data-q-part="itemGroup"]');
  if (group) {
    let hasTabbable = false;
    group.querySelectorAll(carouselFocusableSelector).forEach((node) => {
      const el = node as HTMLElement;
      if (!("disabled" in el) || !(el as HTMLButtonElement).disabled) {
        if (el.tabIndex >= 0) hasTabbable = true;
      }
    });
    group.setAttribute("tabindex", hasTabbable ? "-1" : "0");
  }
}

export const carouselSpecs = [
  spec({
    name: "Carousel",
    description:
      "A labeled, paged viewport over slides with previous/next triggers, page indicators, an autoplay pause/play trigger, and a progress status. Built on the Zag carousel machine: native scroll-snap paging powers swipe and drag, arrow/Home/End keys page from the viewport and indicators (direction-aware in RTL), and timers stop on destroy.",
    parts: [
      "root",
      "itemGroup",
      "item",
      "control",
      "prevTrigger",
      "nextTrigger",
      "indicatorGroup",
      "indicator",
      "autoplayTrigger",
      "progressText",
    ],
    props: {
      id: "string; root and machine scope id; generated when omitted",
      label:
        "string; accessible name of the carousel region (default 'Carousel')",
      slides:
        "array of {id?, label?, title?, text?, content?, actionLabel?, actionHref?, disabled?} or strings; slide content in every target (content is ReactNode/Node, the rest are strings)",
      children:
        "string | Node (ReactNode in React); one slide per child when slides is omitted",
      page: "number; controlled zero-based page index; wins over index aliases for the same target page",
      index: "number; controlled first-visible slide index (page-aligned)",
      defaultPage: "number; initial page when uncontrolled (default 0)",
      defaultIndex:
        "number; initial first-visible slide index when uncontrolled",
      loop: "boolean; wrap around at both ends (default true)",
      dir: "'ltr' | 'rtl'; inherited from the document when omitted",
      orientation: "'horizontal' | 'vertical' (default 'horizontal')",
      slidesPerPage:
        "number; slides visible at once at the base width (default 1, fractions allowed)",
      slidesPerMove:
        "number | 'auto'; slides scrolled per page move (default 'auto')",
      breakpoints:
        "array of {minWidth, slidesPerPage}; responsive visible counts by container width",
      autoplay:
        "boolean | number | {delay}; automatic rotation, off by default and suppressed under prefers-reduced-motion",
      autoplayDelay:
        "number; rotation delay in ms when autoplay is a plain boolean",
      allowMouseDrag:
        "boolean; mouse drag paging in addition to touch swipe (default true)",
      pauseOnFocus:
        "boolean; pause autoplay while focus is inside (default true)",
      pauseOnHover: "boolean; pause autoplay while hovered (default true)",
      spacing: "string; CSS length between slides (default var(--gap))",
      padding: "string; CSS length around the scrollable viewport",
      snapType: "'mandatory' | 'proximity' (default 'mandatory')",
      onIndexChange:
        "function; called with the index-change payload when user interaction changes the page",
      onPageChange:
        "function; alias for onIndexChange receiving the same payload",
      className:
        "string; extra classes on the root element (React and vanilla)",
    },
    defaults: {
      loop: true,
      slidesPerPage: 1,
      slidesPerMove: "auto",
      autoplay: false,
      allowMouseDrag: true,
      pauseOnFocus: true,
      pauseOnHover: true,
      orientation: "horizontal",
      snapType: "mandatory",
      dir: "ltr",
      spacing: "var(--gap)",
    },
    slots: ["children"],
    states: ["idle", "playing", "dragging"],
    events: {
      indexChange:
        "{index, page, pageSnapPoint, pageCount, slideCount}; fired once per user-driven page change, never for external updates or the initial render. Vanilla emits q:indexChange with this detail.",
    },
    methods: [
      "next",
      "prev",
      "goTo",
      "goToPage",
      "play",
      "pause",
      "refresh",
      "reset",
      "getIndex",
      "getPage",
      "focus",
    ],
    accessibility:
      "The root is a region with aria-roledescription 'carousel' named by label. Each slide is a group with aria-roledescription 'slide' named 'n of total' (or its label). Out-of-view slides are aria-hidden, inert once unfocused, and their controls carry tabindex -1 so hidden controls leave the tab order; the focused slide is never made inert. The viewport announces nothing itself (aria-live off); the visible progress text is a polite status announcing 'page of pages', silenced while autoplay plays. Previous/next buttons are named by aria-label and disabled at the ends unless loop wraps. Indicators are buttons named 'Go to slide n' with data-current on the active page; arrow, Home, and End keys move between pages from the focused viewport or indicator group, flipping Left/Right in RTL. The autoplay trigger is named Start/Stop slide rotation and exposes data-pressed. Autoplay pauses while focus or hover is inside (when enabled) and never starts under prefers-reduced-motion; paging scrolls instantly then, and CSS motion is disabled.",
    form: "none; the carousel is not a form control. Slide actions render as type='button' buttons (or anchors with actionHref), so they never submit an enclosing form.",
    tokens: [
      "--surface",
      "--subtle",
      "--tint",
      "--ink",
      "--muted",
      "--line",
      "--accent",
      "--on-accent",
      "--radius",
      "--gap",
      "--border",
      "--shadow",
      "--font",
    ],
    preferences: ["radius", "density"],
    example: {
      label: "Featured stories",
      loop: true,
      slides: [
        {
          title: "Alpha launch",
          text: "The first release ships to every workspace today.",
          actionLabel: "Open Alpha launch",
        },
        {
          title: "Beta preview",
          text: "A hands-on look at the redesigned inbox.",
          actionLabel: "Open Beta preview",
        },
        {
          title: "Gamma release",
          text: "Performance gains across search and sync.",
          actionLabel: "Open Gamma release",
        },
        {
          title: "Delta update",
          text: "New filters for saved views and reports.",
          actionLabel: "Open Delta update",
        },
      ],
    },
  }),
];
