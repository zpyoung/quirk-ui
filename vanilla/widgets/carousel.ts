import { VanillaMachine, normalizeProps, spreadProps } from "@zag-js/vanilla";
import {
  carouselConnect,
  carouselMachine,
  carouselPageCount,
  carouselPrefersReducedMotion,
  carouselSnapPoints,
  clampCarouselPage,
  createCarouselAutoplayPauseTracker,
  createCarouselChangeState,
  dispatchCarouselIndexChange,
  normalizeCarouselSlides,
  resolveCarouselAutoplay,
  resolveCarouselDir,
  resolveCarouselInitialPage,
  resolveCarouselLabel,
  resolveCarouselSlidesPerPage,
  syncCarouselHiddenTabStops,
  toCarouselProps,
} from "@zpyoung/quirk-core";
import type {
  CarouselApi,
  CarouselAutoplayPauseTracker,
  CarouselOptions,
  CarouselService,
  CarouselSlide,
} from "@zpyoung/quirk-core";
import { content, mount, uniqueId } from "../runtime";
import type { Handle } from "../runtime";

export type { CarouselOptions } from "@zpyoung/quirk-core";

/** Vanilla carousel options: shared core options plus DOM content controls. */
export interface CarouselVanillaOptions extends CarouselOptions {
  className?: string;
  "aria-label"?: string;
  children?: string | Node | readonly (string | Node)[];
}

export interface CarouselHandle extends Handle<
  CarouselVanillaOptions,
  HTMLElement
> {
  next(): CarouselHandle;
  prev(): CarouselHandle;
  goTo(index: number): CarouselHandle;
  goToPage(page: number): CarouselHandle;
  play(): CarouselHandle;
  pause(): CarouselHandle;
  refresh(): CarouselHandle;
  reset(): CarouselHandle;
  getIndex(): number;
  getPage(): number;
}

const SVG_NS = "http://www.w3.org/2000/svg";

function carouselSvg(
  doc: Document,
  paths: { d: string; fill?: string; stroke?: boolean }[],
): SVGElement {
  const svg = doc.createElementNS(SVG_NS, "svg");
  svg.setAttribute("class", "q-carousel__icon");
  svg.setAttribute("width", "16");
  svg.setAttribute("height", "16");
  svg.setAttribute("viewBox", "0 0 16 16");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  for (const path of paths) {
    const el = doc.createElementNS(SVG_NS, "path");
    el.setAttribute("d", path.d);
    if (path.stroke) {
      el.setAttribute("fill", "none");
      el.setAttribute("stroke", "currentColor");
      el.setAttribute("stroke-width", "2");
      el.setAttribute("stroke-linecap", "round");
      el.setAttribute("stroke-linejoin", "round");
    } else {
      el.setAttribute("fill", path.fill ?? "currentColor");
    }
    svg.appendChild(el);
  }
  return svg;
}

function readCarouselDir(el: HTMLElement): "ltr" | "rtl" {
  let node: HTMLElement | null = el.parentElement;
  while (node) {
    const dir = node.getAttribute("dir");
    if (dir) return dir === "rtl" ? "rtl" : "ltr";
    node = node.parentElement;
  }
  return el.ownerDocument?.documentElement?.getAttribute("dir") === "rtl"
    ? "rtl"
    : "ltr";
}

export function createCarousel(
  options: CarouselVanillaOptions,
  element?: HTMLElement,
): CarouselHandle {
  const initial: CarouselVanillaOptions = { ...options };
  const baseDoc = element ? element.ownerDocument : document;
  const isSnippetRoot = Boolean(
    element && element.dataset.qComponent === "Carousel",
  );
  let rootEl: HTMLElement;
  let host: HTMLElement;
  let owned: boolean;
  if (element && isSnippetRoot) {
    rootEl = element;
    host = element;
    owned = false;
  } else if (element) {
    rootEl = baseDoc.createElement("div");
    element.appendChild(rootEl);
    host = element;
    owned = false;
  } else {
    rootEl = baseDoc.createElement("div");
    host = rootEl;
    owned = true;
  }
  const machineId = options.id ?? uniqueId(rootEl, "q-carousel");
  const adoptedNodes: Node[] = isSnippetRoot
    ? Array.from(rootEl.childNodes).filter(
        (node) =>
          node.nodeType === 1 ||
          (node.nodeType === 3 && (node.textContent ?? "").trim() !== ""),
      )
    : [];
  let serviceRef: CarouselService | undefined;
  let currentApi: CarouselApi | undefined;
  let observer: ResizeObserver | undefined;
  let dirObserver: MutationObserver | undefined;
  let unsubscribe: (() => void) | undefined;
  let lastPlaying: boolean | null = null;
  let factoryInitialPage = 0;
  let factorySlideSnapPoints: readonly number[] = [];
  let factoryTracker: CarouselAutoplayPauseTracker | undefined;

  const handle = mount(rootEl, options, owned, (ctx) => {
    const doc = rootEl.ownerDocument;
    let reducedMotion = carouselPrefersReducedMotion((query) =>
      doc.defaultView?.matchMedia(query)?.matches
        ? { matches: true }
        : { matches: false },
    );
    const resolveSlides = (): CarouselSlide[] => {
      const fromOptions = normalizeCarouselSlides(ctx.options.slides);
      if (fromOptions.length > 0) return fromOptions;
      if (adoptedNodes.length > 0)
        return adoptedNodes.map((node) => ({ content: node }));
      const kids = ctx.options.children;
      if (kids == null) return [];
      if (Array.isArray(kids)) return kids.map((kid) => ({ content: kid }));
      return [{ content: kids }];
    };
    let effectiveSlidesPerPage = resolveCarouselSlidesPerPage(
      ctx.options,
      rootEl.clientWidth,
    );
    const initialSlides = resolveSlides();
    const initialPage = resolveCarouselInitialPage(
      initial,
      initialSlides.length,
      effectiveSlidesPerPage,
      initial.slidesPerMove,
    );
    const changeState = createCarouselChangeState(initialPage);
    const tracker = createCarouselAutoplayPauseTracker();
    factoryInitialPage = initialPage;
    factoryTracker = tracker;
    const handleZagPageChange = (details: {
      page: number;
      pageSnapPoint: number;
    }) => {
      const slidesNow = resolveSlides();
      dispatchCarouselIndexChange(
        changeState,
        details,
        {
          pageCount:
            currentApi?.pageSnapPoints.length ??
            carouselPageCount(
              slidesNow.length,
              effectiveSlidesPerPage,
              ctx.options.slidesPerMove,
            ),
          slideCount: slidesNow.length,
          snapPoints: carouselSnapPoints(
            slidesNow.length,
            effectiveSlidesPerPage,
            ctx.options.slidesPerMove,
          ),
        },
        (payload) => {
          ctx.options.onIndexChange?.(payload);
          ctx.options.onPageChange?.(payload);
          ctx.emit("indexChange", payload);
        },
      );
    };
    let lastDir: "ltr" | "rtl" | null = null;
    const machineProps = () => {
      const dir = resolveCarouselDir(ctx.options.dir, readCarouselDir(rootEl));
      lastDir = dir;
      return toCarouselProps(
        { ...ctx.options, slides: resolveSlides() },
        machineId,
        {
          slidesPerPage: effectiveSlidesPerPage,
          slideCount: resolveSlides().length,
          autoplay: resolveCarouselAutoplay(
            ctx.options.autoplay,
            ctx.options.autoplayDelay,
            reducedMotion,
          ),
          dir,
          onPageChange: handleZagPageChange,
        },
      );
    };
    const machine = new VanillaMachine(carouselMachine, machineProps());
    const cleanups = new Map<Element, () => void>();
    const itemGroupEl = doc.createElement("div");
    const controlEl = doc.createElement("div");
    const emptyEl = doc.createElement("p");
    emptyEl.className = "q-carousel__empty";
    emptyEl.textContent = "No slides available.";
    const prevBtn = doc.createElement("button");
    prevBtn.appendChild(
      carouselSvg(doc, [{ d: "M10 2 4 8l6 6", stroke: true }]),
    );
    const nextBtn = doc.createElement("button");
    nextBtn.appendChild(
      carouselSvg(doc, [{ d: "M6 2l6 6-6 6", stroke: true }]),
    );
    const indicatorGroupEl = doc.createElement("div");
    const autoplayBtn = doc.createElement("button");
    const playIcon = carouselSvg(doc, [{ d: "M4 2.5v11l9-5.5z" }]);
    const pauseIcon = carouselSvg(doc, [
      { d: "M3.5 2.5h3v11h-3zM9.5 2.5h3v11h-3z" },
    ]);
    const progressEl = doc.createElement("span");
    controlEl.append(
      prevBtn,
      indicatorGroupEl,
      nextBtn,
      autoplayBtn,
      progressEl,
    );
    rootEl.append(itemGroupEl, controlEl);
    let itemEls: HTMLElement[] = [];
    let indicatorEls: HTMLElement[] = [];
    let lastSlideKey = "";
    let lastContentNodes: unknown[] = [];
    const fillSlide = (itemEl: HTMLElement, slide: CarouselSlide) => {
      while (itemEl.firstChild) itemEl.removeChild(itemEl.firstChild);
      if (slide.title) {
        const titleEl = doc.createElement("p");
        titleEl.className = "q-carousel__slide-title";
        titleEl.textContent = slide.title;
        itemEl.appendChild(titleEl);
      }
      if (slide.text) {
        const textEl = doc.createElement("p");
        textEl.className = "q-carousel__slide-text";
        textEl.textContent = slide.text;
        itemEl.appendChild(textEl);
      }
      if (slide.content != null && slide.content !== "") {
        const contentEl = doc.createElement("div");
        contentEl.className = "q-carousel__slide-content";
        if (
          typeof slide.content === "string" ||
          typeof slide.content === "number" ||
          slide.content instanceof Node
        ) {
          content(contentEl, slide.content as string | Node);
        } else {
          contentEl.textContent = String(slide.content);
        }
        itemEl.appendChild(contentEl);
      }
      if (slide.actionLabel) {
        let actionEl: HTMLElement;
        if (slide.actionHref && !slide.disabled) {
          const linkEl = doc.createElement("a");
          linkEl.setAttribute("href", slide.actionHref);
          actionEl = linkEl;
        } else {
          const buttonEl = doc.createElement("button");
          buttonEl.setAttribute("type", "button");
          if (slide.disabled) buttonEl.disabled = true;
          actionEl = buttonEl;
        }
        actionEl.className = "q-carousel__slide-action";
        actionEl.textContent = slide.actionLabel;
        itemEl.appendChild(actionEl);
      }
    };
    const reconcileSlides = (slides: CarouselSlide[]) => {
      const key = JSON.stringify(
        slides.map((slide) => [
          slide.id ?? "",
          slide.label ?? "",
          slide.title ?? "",
          slide.text ?? "",
          slide.actionLabel ?? "",
          slide.actionHref ?? "",
          slide.disabled ? 1 : 0,
          typeof slide.content === "string" || typeof slide.content === "number"
            ? String(slide.content)
            : "",
        ]),
      );
      const nodes = slides.map((slide) => slide.content);
      const sameNodes =
        nodes.length === lastContentNodes.length &&
        nodes.every((node, i) => node === lastContentNodes[i]);
      if (key === lastSlideKey && sameNodes && itemEls.length === slides.length)
        return;
      lastSlideKey = key;
      lastContentNodes = nodes;
      while (itemEls.length > slides.length) {
        const extra = itemEls.pop();
        if (extra) {
          cleanups.get(extra)?.();
          cleanups.delete(extra);
          extra.remove();
        }
      }
      slides.forEach((slide, slideIndex) => {
        let itemEl = itemEls[slideIndex];
        if (!itemEl) {
          itemEl = doc.createElement("div");
          itemEls[slideIndex] = itemEl;
          itemGroupEl.appendChild(itemEl);
        }
        fillSlide(itemEl, slide);
      });
      if (slides.length === 0) {
        if (emptyEl.parentNode !== itemGroupEl)
          itemGroupEl.appendChild(emptyEl);
      } else if (emptyEl.parentNode === itemGroupEl) {
        emptyEl.remove();
      }
    };
    const reconcileIndicators = (pageCount: number) => {
      const show = pageCount > 1;
      if (show && indicatorGroupEl.parentNode !== controlEl)
        controlEl.insertBefore(indicatorGroupEl, nextBtn);
      if (!show && indicatorGroupEl.parentNode === controlEl)
        indicatorGroupEl.remove();
      if (show && autoplayBtn.parentNode !== controlEl)
        controlEl.insertBefore(autoplayBtn, progressEl);
      if (!show && autoplayBtn.parentNode === controlEl) autoplayBtn.remove();
      while (indicatorEls.length > pageCount) {
        const extra = indicatorEls.pop();
        if (extra) {
          cleanups.get(extra)?.();
          cleanups.delete(extra);
          extra.remove();
        }
      }
      for (let p = 0; pageCount > p; p += 1) {
        if (!indicatorEls[p]) {
          const btn = doc.createElement("button");
          indicatorEls[p] = btn;
          indicatorGroupEl.appendChild(btn);
        }
      }
    };
    const sweepCleanups = () => {
      for (const cleanup of cleanups.values()) cleanup();
      cleanups.clear();
    };
    const render = (service: CarouselService) => {
      serviceRef = service;
      const api = carouselConnect(service, normalizeProps);
      currentApi = api;
      const slides = resolveSlides();
      factorySlideSnapPoints = carouselSnapPoints(
        slides.length,
        effectiveSlidesPerPage,
        ctx.options.slidesPerMove,
      );
      const pageCount = api.pageSnapPoints.length;
      const noScroll = !(pageCount > 1);
      reconcileSlides(slides);
      reconcileIndicators(pageCount);
      if (lastPlaying !== api.isPlaying) {
        lastPlaying = api.isPlaying;
        while (autoplayBtn.firstChild)
          autoplayBtn.removeChild(autoplayBtn.firstChild);
        autoplayBtn.appendChild(api.isPlaying ? pauseIcon : playIcon);
      }
      const spread = (el: Element, props: Record<string, unknown>) => {
        cleanups.set(el, spreadProps(el, props, machineId));
      };
      spread(rootEl, {
        ...api.getRootProps(),
        id: machineId,
        class: ["q-carousel", ctx.options.className].filter(Boolean).join(" "),
        "data-q-component": "Carousel",
        "data-q-part": "root",
        "data-state": api.isPlaying
          ? "playing"
          : api.isDragging
            ? "dragging"
            : "idle",
        "aria-label": resolveCarouselLabel(
          ctx.options["aria-label"],
          ctx.options.label,
        ),
      });
      spread(itemGroupEl, {
        ...api.getItemGroupProps(),
        class: "q-carousel__viewport",
        "data-q-part": "itemGroup",
        "aria-live": "off",
      });
      itemEls.forEach((itemEl, slideIndex) => {
        spread(itemEl, {
          ...api.getItemProps({ index: slideIndex }),
          class: "q-carousel__item",
          "data-q-part": "item",
        });
      });
      spread(controlEl, {
        ...api.getControlProps(),
        class: "q-carousel__control",
        "data-q-part": "control",
      });
      spread(prevBtn, {
        ...api.getPrevTriggerProps(),
        class: "q-carousel__trigger q-carousel__prev",
        "data-q-part": "prevTrigger",
        disabled: noScroll || !api.canScrollPrev,
      });
      if (pageCount > 1) {
        spread(indicatorGroupEl, {
          ...api.getIndicatorGroupProps(),
          class: "q-carousel__indicators",
          "data-q-part": "indicatorGroup",
        });
        indicatorEls.forEach((btn, pageIndex) => {
          spread(btn, {
            ...api.getIndicatorProps({ index: pageIndex }),
            class: "q-carousel__indicator",
            "data-q-part": "indicator",
          });
        });
      }
      spread(nextBtn, {
        ...api.getNextTriggerProps(),
        class: "q-carousel__trigger q-carousel__next",
        "data-q-part": "nextTrigger",
        disabled: noScroll || !api.canScrollNext,
      });
      if (pageCount > 1) {
        spread(autoplayBtn, {
          ...api.getAutoplayTriggerProps(),
          class: "q-carousel__trigger q-carousel__autoplay",
          "data-q-part": "autoplayTrigger",
        });
      }
      spread(progressEl, {
        ...api.getProgressTextProps(),
        class: "q-carousel__progress",
        "data-q-part": "progressText",
        role: "status",
        "aria-live": api.isPlaying ? "off" : "polite",
      });
      const progressText = api.getProgressText();
      if (progressEl.textContent !== progressText)
        progressEl.textContent = progressText;
      syncCarouselHiddenTabStops(rootEl, (slideIndex) =>
        api.isInView(slideIndex),
      );
    };
    unsubscribe = machine.subscribe(render);
    // Render before starting the machine: Zag's mount effects locate
    // the viewport and slides by the ids/classes this render spreads,
    // measure pixel snap points, and observe intersections/resizes.
    // Starting first would strand those effects with no elements, so
    // snap points would stay slide indexes and slidesInView would
    // never populate (every slide aria-hidden and out of the tab order).
    render(machine.service);
    machine.start();
    render(machine.service);
    if (typeof MutationObserver !== "undefined" && doc.documentElement) {
      dirObserver = new MutationObserver(() => {
        const next = resolveCarouselDir(
          ctx.options.dir,
          readCarouselDir(rootEl),
        );
        if (next !== lastDir) machine.updateProps(machineProps());
      });
      dirObserver.observe(doc.documentElement, {
        attributes: true,
        subtree: true,
        attributeFilter: ["dir"],
      });
    }
    const motionQuery = doc.defaultView?.matchMedia(
      "(prefers-reduced-motion: reduce)",
    );
    if (motionQuery) {
      ctx.listen(motionQuery, "change", (event: MediaQueryListEvent) => {
        reducedMotion = event.matches;
        machine.updateProps(machineProps());
      });
    }
    ctx.listen(rootEl, "focusin", () => {
      if (
        (ctx.options.pauseOnFocus ?? true) &&
        tracker.engage("focus", currentApi?.isPlaying ?? false)
      )
        currentApi?.pause();
    });
    ctx.listen(rootEl, "focusout", (event: FocusEvent) => {
      const inside =
        event.relatedTarget instanceof Node &&
        rootEl.contains(event.relatedTarget);
      if (
        (ctx.options.pauseOnFocus ?? true) &&
        !inside &&
        tracker.release("focus", currentApi?.isPlaying ?? false)
      )
        currentApi?.play();
    });
    ctx.listen(rootEl, "pointerenter", () => {
      if (
        (ctx.options.pauseOnHover ?? true) &&
        tracker.engage("hover", currentApi?.isPlaying ?? false)
      )
        currentApi?.pause();
    });
    ctx.listen(rootEl, "pointerleave", () => {
      if (
        (ctx.options.pauseOnHover ?? true) &&
        tracker.release("hover", currentApi?.isPlaying ?? false)
      )
        currentApi?.play();
    });
    ctx.listen(autoplayBtn, "click", () => tracker.reset());
    if (typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver((entries) => {
        const width = entries[0]?.contentRect.width ?? rootEl.clientWidth;
        const next = resolveCarouselSlidesPerPage(ctx.options, width);
        if (next !== effectiveSlidesPerPage) {
          effectiveSlidesPerPage = next;
          machine.updateProps(machineProps());
        }
      });
      observer.observe(rootEl);
    }
    ctx.onUpdate(() => {
      machine.updateProps(machineProps());
    });
    ctx.onDestroy(() => {
      unsubscribe?.();
      observer?.disconnect();
      dirObserver?.disconnect();
      sweepCleanups();
      machine.stop();
      if (rootEl !== host) rootEl.remove();
    });
  });

  const enriched = Object.assign(handle, {
    next(): CarouselHandle {
      currentApi?.scrollNext();
      return enriched;
    },
    prev(): CarouselHandle {
      currentApi?.scrollPrev();
      return enriched;
    },
    goTo(slideIndex: number): CarouselHandle {
      currentApi?.scrollToIndex(slideIndex);
      return enriched;
    },
    goToPage(pageIndex: number): CarouselHandle {
      currentApi?.scrollTo(pageIndex);
      return enriched;
    },
    play(): CarouselHandle {
      factoryTracker?.reset();
      currentApi?.play();
      return enriched;
    },
    pause(): CarouselHandle {
      factoryTracker?.reset();
      currentApi?.pause();
      return enriched;
    },
    refresh(): CarouselHandle {
      currentApi?.refresh();
      return enriched;
    },
    reset(): CarouselHandle {
      const pageCount = currentApi?.pageSnapPoints.length ?? 0;
      currentApi?.scrollTo(
        clampCarouselPage(factoryInitialPage, pageCount),
        true,
      );
      return enriched;
    },
    getIndex(): number {
      if (!currentApi) return factoryInitialPage;
      // The machine's snap points are pixel scroll offsets once it
      // has measured the DOM; the slide index is the snap point for
      // the current page in slide units.
      return factorySlideSnapPoints[currentApi.page] ?? currentApi.page;
    },
    getPage(): number {
      return currentApi?.page ?? factoryInitialPage;
    },
    focus(): CarouselHandle {
      const viewport = rootEl.querySelector<HTMLElement>(
        '[data-q-part="itemGroup"]',
      );
      try {
        if (viewport) viewport.focus({ preventScroll: true });
        else handle.focus();
      } catch {
        handle.focus();
      }
      return enriched;
    },
  }) as CarouselHandle;

  return enriched;
}
