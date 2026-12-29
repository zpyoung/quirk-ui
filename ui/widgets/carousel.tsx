import {
  Children,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import type { ComponentPropsWithRef, ReactNode, RefObject } from "react";
import { mergeProps, normalizeProps, useMachine } from "@zag-js/react";
import {
  carouselConnect,
  carouselMachine,
  carouselPageCount,
  carouselPrefersReducedMotion,
  carouselSnapPoints,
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
  CarouselOptions,
  CarouselSlide,
  CarouselSlideInput,
  CarouselZagPageChange,
} from "@zpyoung/quirk-core";
import { cx } from "../cx";

/** A slide whose `content` is arbitrary React content. */
export interface CarouselReactSlide extends Omit<CarouselSlide, "content"> {
  content?: ReactNode;
}

type CarouselDivProps = Omit<ComponentPropsWithRef<"div">, "children">;

/** Carousel props: native div props plus the shared carousel options. */
export interface CarouselProps
  extends
    CarouselDivProps,
    Omit<
      CarouselOptions,
      "children" | "slides" | "id" | "dir" | "onIndexChange" | "onPageChange"
    > {
  id?: string;
  dir?: "ltr" | "rtl" | string;
  slides?: readonly (string | CarouselReactSlide)[];
  children?: ReactNode;
  onIndexChange?: CarouselOptions["onIndexChange"];
  onPageChange?: CarouselOptions["onPageChange"];
}

function CarouselChevron({ d }: { d: string }) {
  return (
    <svg
      className="q-carousel__icon"
      width="16"
      height="16"
      viewBox="0 0 16 16"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d={d}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function readCarouselInheritedDir(el: HTMLElement | null): "ltr" | "rtl" {
  let node: HTMLElement | null = el?.parentElement ?? null;
  while (node) {
    const dir = node.getAttribute("dir");
    if (dir) return dir === "rtl" ? "rtl" : "ltr";
    node = node.parentElement;
  }
  return typeof document !== "undefined" &&
    document.documentElement.getAttribute("dir") === "rtl"
    ? "rtl"
    : "ltr";
}

function CarouselPlayIcon() {
  return (
    <svg
      className="q-carousel__icon"
      width="16"
      height="16"
      viewBox="0 0 16 16"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M4 2.5v11l9-5.5z" fill="currentColor" />
    </svg>
  );
}

function CarouselPauseIcon() {
  return (
    <svg
      className="q-carousel__icon"
      width="16"
      height="16"
      viewBox="0 0 16 16"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M3.5 2.5h3v11h-3zM9.5 2.5h3v11h-3z" fill="currentColor" />
    </svg>
  );
}

export function Carousel(props: CarouselProps) {
  const {
    id,
    label,
    slides: slidesProp,
    children,
    page,
    index,
    defaultPage,
    defaultIndex,
    loop,
    dir: dirProp,
    orientation,
    slidesPerPage,
    slidesPerMove,
    breakpoints,
    autoplay,
    autoplayDelay,
    allowMouseDrag,
    pauseOnFocus = true,
    pauseOnHover = true,
    spacing,
    padding,
    snapType,
    onIndexChange,
    onPageChange,
    className,
    ref,
    onFocus: restOnFocus,
    onBlur: restOnBlur,
    onPointerEnter: restOnPointerEnter,
    onPointerLeave: restOnPointerLeave,
    "aria-label": ariaLabel,
    ...nativeRest
  } = props;
  const generatedId = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const machineId = id ?? `q-carousel-${generatedId}`;
  const rootRef = useRef<HTMLDivElement | null>(null);
  const slides = useMemo<CarouselSlide[]>(() => {
    const fromProps = normalizeCarouselSlides(
      slidesProp as CarouselSlideInput[] | undefined,
    );
    if (fromProps.length > 0) return fromProps;
    if (children == null) return [];
    return Children.toArray(children).map((child) => ({ content: child }));
  }, [slidesProp, children]);
  const resolvedLabel = resolveCarouselLabel(ariaLabel, label);
  const [inheritedDir, setInheritedDir] = useState(() =>
    typeof document === "undefined" ||
    document.documentElement.getAttribute("dir") !== "rtl"
      ? "ltr"
      : "rtl",
  );
  const resolvedDir = resolveCarouselDir(dirProp, inheritedDir);
  useEffect(() => {
    if (dirProp) return;
    const sync = () => {
      const next = readCarouselInheritedDir(rootRef.current);
      setInheritedDir((prev) => (prev === next ? prev : next));
    };
    sync();
    if (
      typeof MutationObserver === "undefined" ||
      typeof document === "undefined"
    )
      return;
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, {
      attributes: true,
      subtree: true,
      attributeFilter: ["dir"],
    });
    return () => observer.disconnect();
  }, [dirProp]);
  const [reducedMotion, setReducedMotion] = useState(() =>
    typeof window === "undefined"
      ? false
      : carouselPrefersReducedMotion((query) => window.matchMedia(query)),
  );
  useEffect(() => {
    if (typeof window === "undefined") return;
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = (event: MediaQueryListEvent) =>
      setReducedMotion(event.matches);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);
  const effectiveAutoplay = resolveCarouselAutoplay(
    autoplay,
    autoplayDelay,
    reducedMotion,
  );
  const [effectiveSlidesPerPage, setEffectiveSlidesPerPage] = useState(() =>
    resolveCarouselSlidesPerPage({ slidesPerPage, breakpoints }, 0),
  );
  const indexChangeRef = useRef(onIndexChange);
  indexChangeRef.current = onIndexChange;
  const pageChangeRef = useRef(onPageChange);
  pageChangeRef.current = onPageChange;
  const metaRef = useRef({
    pageCount: 0,
    slideCount: slides.length,
    snapPoints: [] as readonly number[],
  });
  metaRef.current = {
    pageCount: carouselPageCount(
      slides.length,
      effectiveSlidesPerPage,
      slidesPerMove,
    ),
    slideCount: slides.length,
    snapPoints: carouselSnapPoints(
      slides.length,
      effectiveSlidesPerPage,
      slidesPerMove,
    ),
  };
  const changeStateRef = useRef<ReturnType<
    typeof createCarouselChangeState
  > | null>(null);
  if (changeStateRef.current === null) {
    changeStateRef.current = createCarouselChangeState(
      resolveCarouselInitialPage(
        { page, index, defaultPage, defaultIndex },
        slides.length,
        effectiveSlidesPerPage,
        slidesPerMove,
      ),
    );
  }
  const handleZagPageChange = useCallback((details: CarouselZagPageChange) => {
    dispatchCarouselIndexChange(
      changeStateRef.current!,
      details,
      metaRef.current,
      (payload) => {
        indexChangeRef.current?.(payload);
        pageChangeRef.current?.(payload);
      },
    );
  }, []);
  const machineProps = useMemo(
    () =>
      toCarouselProps(
        {
          page,
          index,
          defaultPage,
          defaultIndex,
          loop,
          orientation,
          slidesPerPage,
          slidesPerMove,
          breakpoints,
          autoplay,
          autoplayDelay,
          allowMouseDrag,
          spacing,
          padding,
          snapType,
          dir: dirProp,
          slides,
        },
        machineId,
        {
          slidesPerPage: effectiveSlidesPerPage,
          slideCount: slides.length,
          autoplay: effectiveAutoplay,
          dir: resolvedDir,
          onPageChange: handleZagPageChange,
        },
      ),
    [
      page,
      index,
      defaultPage,
      defaultIndex,
      loop,
      orientation,
      slidesPerPage,
      slidesPerMove,
      breakpoints,
      autoplay,
      autoplayDelay,
      allowMouseDrag,
      spacing,
      padding,
      snapType,
      dirProp,
      slides,
      machineId,
      effectiveSlidesPerPage,
      effectiveAutoplay,
      resolvedDir,
      handleZagPageChange,
    ],
  );
  const service = useMachine(carouselMachine, machineProps);
  const api = carouselConnect(service, normalizeProps);
  const trackerRef = useRef<ReturnType<
    typeof createCarouselAutoplayPauseTracker
  > | null>(null);
  if (trackerRef.current === null)
    trackerRef.current = createCarouselAutoplayPauseTracker();
  const tracker = trackerRef.current;
  useEffect(() => {
    const el = rootRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width ?? el.clientWidth;
      const next = resolveCarouselSlidesPerPage(
        { slidesPerPage, breakpoints },
        width,
      );
      setEffectiveSlidesPerPage((prev) => (prev === next ? prev : next));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [slidesPerPage, breakpoints]);
  useEffect(() => {
    const el = rootRef.current;
    if (el)
      syncCarouselHiddenTabStops(el, (slideIndex) => api.isInView(slideIndex));
  });
  const setRootRef = (node: HTMLDivElement | null) => {
    rootRef.current = node;
    if (typeof ref === "function") ref(node);
    else if (ref) (ref as RefObject<HTMLDivElement | null>).current = node;
  };
  const pageCount = api.pageSnapPoints.length;
  const noScroll = !(pageCount > 1);
  const prevDisabled = noScroll || !api.canScrollPrev;
  const nextDisabled = noScroll || !api.canScrollNext;
  const autoplayTriggerProps = mergeProps(api.getAutoplayTriggerProps(), {
    onClick: () => tracker.reset(),
  });
  const renderSlideAction = (slide: CarouselSlide) => {
    if (!slide.actionLabel) return null;
    if (slide.actionHref && !slide.disabled) {
      return (
        <a className="q-carousel__slide-action" href={slide.actionHref}>
          {slide.actionLabel}
        </a>
      );
    }
    return (
      <button
        type="button"
        className="q-carousel__slide-action"
        disabled={slide.disabled}
      >
        {slide.actionLabel}
      </button>
    );
  };
  return (
    <div
      {...mergeProps(api.getRootProps(), nativeRest)}
      ref={setRootRef}
      id={machineId}
      className={cx("q-carousel", className)}
      data-q-component="Carousel"
      data-q-part="root"
      data-state={
        api.isPlaying ? "playing" : api.isDragging ? "dragging" : "idle"
      }
      aria-label={resolvedLabel}
      onFocus={(event) => {
        restOnFocus?.(event);
        if (pauseOnFocus && tracker.engage("focus", api.isPlaying)) api.pause();
      }}
      onBlur={(event) => {
        restOnBlur?.(event);
        const inside =
          rootRef.current?.contains(event.relatedTarget as Node) ?? false;
        if (pauseOnFocus && !inside && tracker.release("focus", api.isPlaying))
          api.play();
      }}
      onPointerEnter={(event) => {
        restOnPointerEnter?.(event);
        if (pauseOnHover && tracker.engage("hover", api.isPlaying)) api.pause();
      }}
      onPointerLeave={(event) => {
        restOnPointerLeave?.(event);
        if (pauseOnHover && tracker.release("hover", api.isPlaying)) api.play();
      }}
    >
      <div
        {...api.getItemGroupProps()}
        className="q-carousel__viewport"
        data-q-part="itemGroup"
        aria-live="off"
      >
        {slides.map((slide, slideIndex) => (
          <div
            key={slide.id ?? slideIndex}
            {...api.getItemProps({ index: slideIndex })}
            className="q-carousel__item"
            data-q-part="item"
          >
            {slide.title ? (
              <p className="q-carousel__slide-title">{slide.title}</p>
            ) : null}
            {slide.text ? (
              <p className="q-carousel__slide-text">{slide.text}</p>
            ) : null}
            {slide.content != null && slide.content !== "" ? (
              <div className="q-carousel__slide-content">
                {slide.content as ReactNode}
              </div>
            ) : null}
            {renderSlideAction(slide)}
          </div>
        ))}
        {slides.length === 0 ? (
          <p className="q-carousel__empty">No slides available.</p>
        ) : null}
      </div>
      <div
        {...api.getControlProps()}
        className="q-carousel__control"
        data-q-part="control"
      >
        <button
          {...api.getPrevTriggerProps()}
          className="q-carousel__trigger q-carousel__prev"
          data-q-part="prevTrigger"
          disabled={prevDisabled}
        >
          <CarouselChevron d="M10 2 4 8l6 6" />
        </button>
        {pageCount > 1 ? (
          <div
            {...api.getIndicatorGroupProps()}
            className="q-carousel__indicators"
            data-q-part="indicatorGroup"
          >
            {api.pageSnapPoints.map((_, pageIndex) => (
              <button
                key={pageIndex}
                {...api.getIndicatorProps({ index: pageIndex })}
                className="q-carousel__indicator"
                data-q-part="indicator"
              />
            ))}
          </div>
        ) : null}
        <button
          {...api.getNextTriggerProps()}
          className="q-carousel__trigger q-carousel__next"
          data-q-part="nextTrigger"
          disabled={nextDisabled}
        >
          <CarouselChevron d="M6 2l6 6-6 6" />
        </button>
        {pageCount > 1 ? (
          <button
            {...autoplayTriggerProps}
            className="q-carousel__trigger q-carousel__autoplay"
            data-q-part="autoplayTrigger"
          >
            {api.isPlaying ? <CarouselPauseIcon /> : <CarouselPlayIcon />}
          </button>
        ) : null}
        <span
          {...api.getProgressTextProps()}
          className="q-carousel__progress"
          data-q-part="progressText"
          role="status"
          aria-live={api.isPlaying ? "off" : "polite"}
        >
          {api.getProgressText()}
        </span>
      </div>
    </div>
  );
}
