import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ComponentType,
} from "react";
import { createRoot } from "react-dom/client";
import "@zpyoung/quirk-ui/styles.css";
import * as reactWidgets from "@zpyoung/quirk-ui";
import { factories } from "@zpyoung/quirk-vanilla";
import { registry } from "@zpyoung/quirk-core";
import { studyById, type StudyId } from "./studies";
import {
  FRAME_MIN_HEIGHT,
  FRAME_NARROW_MIN_HEIGHT,
  popupFrameMinHeight,
} from "./previewSizing";
import type { Look, Props, Study } from "./types";
import {
  tokenNames,
  tokens as styleTokens,
  type Style,
  type TokenMap,
} from "../styles";
import { rootTag } from "../scripts/snippets.mjs";
import PageView from "../compositions/PageView";
import { pageByName } from "../compositions/catalog";
import.meta.glob("./*.css", { eager: true });

type Target = "react" | "vanilla" | "both";
type Entry = {
  key: string;
  component: string;
  props: Props;
  items?: string[];
  cellStudy: string;
  cellVariant: string;
  cellSlot: string;
};
const THEME_MSG = "quirk-lab-theme";
const HEIGHT_MSG = "quirk-lab-height";
const READY_MSG = "quirk-lab-ready";
const OVERLAY_MIN_HEIGHT = 390;
const POPUP_SPACING = 24;
// Full-page compositions render at a fixed desktop size and are scaled
// to the iframe width (see .lab-fullpage-scale in frame.css).
const FULL_PAGE_WIDTH = 1080;
const FULL_PAGE_HEIGHT = 720;
function studyMinHeight(study: Study | undefined): number {
  const popup = popupFrameMinHeight(study);
  if (popup) return popup;
  // Inside the iframe, window.innerWidth is the pane width.
  return typeof window !== "undefined" && window.innerWidth > 480
    ? FRAME_MIN_HEIGHT
    : FRAME_NARROW_MIN_HEIGHT;
}
const registryByName = new Map(registry.map((s) => [s.name, s] as const));
const reactByName: { [key: string]: unknown } = reactWidgets as unknown as {
  [key: string]: unknown;
};
const vanillaByName: { [key: string]: unknown } = factories as unknown as {
  [key: string]: unknown;
};

function lookFor(study: Study, id: string | undefined): Look {
  return study.options.find((o) => o.id === id) ?? study.options[0];
}
function withProviderTokens(
  component: string,
  props: Props,
  tokens: TokenMap,
  theme: "dark" | "light",
): Props {
  if (component !== "QuirkProvider") return props;
  const merged: { [key: string]: unknown } = {};
  for (const [k, v] of Object.entries(tokens))
    if (v !== undefined) merged[k] = String(v);
  const own = props.tokens;
  if (own && typeof own === "object" && !Array.isArray(own)) {
    for (const [k, v] of Object.entries(own))
      if (v !== undefined) merged[k] = v;
  }
  return { ...props, tokens: merged, theme };
}
function buildEntries(
  study: Study,
  sample: string,
  style: Style,
  tokenMap: TokenMap,
): { entries: Entry[]; sig: string } {
  const variants = (style.variants ?? {}) as {
    [key: string]: string | undefined;
  };
  const top = lookFor(study, variants[sample as StudyId]);
  const theme = style.dark ? "dark" : "light";
  let entries: Entry[];
  if (study.parts && study.parts.length > 0) {
    entries = study.parts.map((part, i) => {
      const nested = studyById.get(("component:" + part.component) as StudyId);
      const nestedLook = nested
        ? lookFor(
            nested,
            variants["component:" + part.component] ?? variants[part.component],
          )
        : undefined;
      return {
        key: part.slot + "-" + i,
        component: part.component,
        props: withProviderTokens(
          part.component,
          { ...nestedLook?.props, ...part.props },
          tokenMap,
          theme,
        ),
        items: part.items,
        cellStudy: part.component,
        cellVariant: nestedLook?.id ?? top.id,
        cellSlot: part.slot,
      };
    });
  } else {
    entries = [
      {
        key: "main",
        component: study.name,
        props: withProviderTokens(
          study.name,
          {
            ...registryByName.get(study.name)?.example,
            ...study.props,
            ...top.props,
          },
          tokenMap,
          theme,
        ),
        items: study.items,
        cellStudy: study.name,
        cellVariant: top.id,
        cellSlot: "main",
      },
    ];
  }
  const sig =
    entries.map((e) => e.cellVariant).join("|") +
    (entries.some((e) => e.component === "QuirkProvider")
      ? "|" + theme + "|" + Object.values(tokenMap).join("|")
      : "");
  return { entries, sig };
}
function cellAttrs(entry: Entry, study: Study, layout: string) {
  const attrs: { [key: string]: string } = {
    "data-study": entry.cellStudy,
    "data-variant": entry.cellVariant,
    "data-cell": entry.cellSlot,
    "data-component": entry.component,
  };
  if (study.parts && study.parts.length > 0) {
    attrs["data-composition"] = study.name;
    attrs["data-layout"] = layout;
  }
  return attrs;
}
type Destroyable = { destroy?: () => void };
function mountVanilla(
  entry: Entry,
  host: HTMLElement,
): Destroyable | undefined {
  const factory = vanillaByName[entry.component] as (
    o: Props,
    e: HTMLElement,
  ) => Destroyable;
  const doc = host.ownerDocument;
  const props: Props = entry.items
    ? {
        ...entry.props,
        children: entry.items.map((text) => {
          const s = doc.createElement("span");
          s.className = "lab-item";
          s.textContent = text;
          return s;
        }),
      }
    : entry.props;
  const el = doc.createElement(rootTag(entry.component, props));
  el.setAttribute("data-q-component", entry.component);
  el.setAttribute("data-q-part", "root");
  host.appendChild(el);
  return factory(props, el);
}
const POPUP_CLASS =
  /__panel|__menu|__popup|__popover|__listbox|__dropdown|__tooltip|__calendar|__tour/i;
function frameHeight(frame: HTMLElement, minHeight: number): number {
  // A scaled full page has an exact height: the fixed canvas height
  // times the scale that fits it to the iframe width. Reporting the
  // generic scroll height (or a min-height floor) would leave a large
  // blank area below the page, so return the scaler's height as-is.
  const fullPageScale = frame.querySelector(".lab-fullpage-scale");
  if (fullPageScale)
    return Math.round(fullPageScale.getBoundingClientRect().height);
  const top = frame.getBoundingClientRect().top;
  const scrollHeight = frame.scrollHeight;
  let height = scrollHeight;
  let maxBottom = scrollHeight;
  let popup = false;
  // A fixed element filling the whole viewport (a modal backdrop) has a
  // bottom equal to the iframe height itself; counting it would make
  // every report grow the iframe by POPUP_SPACING in a loop.
  const isViewportFiller = (el: Element) => {
    if (window.getComputedStyle(el).position !== "fixed") return false;
    const rect = el.getBoundingClientRect();
    return !(rect.top - top > 1) && rect.height - window.innerHeight > -1;
  };
  const noteBottom = (el: Element, bottom: number) => {
    if (bottom > maxBottom && !isViewportFiller(el)) maxBottom = bottom;
  };
  // Widgets whose overlays live inside a pane (not portalled to body) are
  // still descendants of the frame, so their bottoms count here too.
  for (const el of frame.querySelectorAll("*")) {
    noteBottom(el, el.getBoundingClientRect().bottom - top);
    if (!popup) {
      const cls = el.getAttribute("class");
      const role = el.getAttribute("role");
      if (
        (cls && POPUP_CLASS.test(cls)) ||
        role === "dialog" ||
        role === "menu" ||
        role === "listbox"
      )
        popup = true;
    }
  }
  for (const child of document.body.children) {
    if (child.id === "root") continue;
    popup = true;
    noteBottom(child, child.getBoundingClientRect().bottom - top);
    for (const el of child.querySelectorAll("*"))
      noteBottom(el, el.getBoundingClientRect().bottom - top);
  }
  if (maxBottom > height) height = maxBottom;
  // A popup extending past the frame's own scroll height needs its bottom
  // plus breathing room, or the parent iframe clips it.
  if (popup && maxBottom > scrollHeight + 1)
    height = Math.max(height, maxBottom + POPUP_SPACING);
  return Math.round(
    Math.max(minHeight, popup ? OVERLAY_MIN_HEIGHT : 0, height),
  );
}
function nextFrame(): Promise<void> {
  return new Promise<void>((resolve) => {
    if (typeof requestAnimationFrame === "function")
      requestAnimationFrame(() => resolve());
    else setTimeout(resolve, 0);
  });
}
function startTours(root: HTMLElement | null): void {
  if (!root) return;
  // The preview body is inert from first paint, but a programmatic
  // click() still fires on inert elements, so tours start without
  // lifting inert (which would let their autofocus steal focus).
  for (const trigger of root.querySelectorAll<HTMLElement>(
    ".q-tour__trigger",
  )) {
    trigger.click();
  }
}
function ReactCells(props: {
  entries: Entry[];
  study: Study;
  layout: string;
  sig: string;
}) {
  const cells = props.entries.map((entry) => {
    const Comp = reactByName[entry.component] as ComponentType<Props>;
    const widgetProps: Props = entry.items
      ? {
          ...entry.props,
          children: entry.items.map((text, i) => (
            <span key={i} className="lab-item">
              {text}
            </span>
          )),
        }
      : entry.props;
    return (
      <div
        key={entry.key}
        className="lab-cell"
        {...cellAttrs(entry, props.study, props.layout)}
      >
        <Comp key={props.sig} {...widgetProps} />
      </div>
    );
  });
  if (props.study.parts && props.study.parts.length > 0)
    return (
      <div
        className="lab-scene"
        data-composition={props.study.name}
        data-layout={props.layout}
      >
        {cells}
      </div>
    );
  return <>{cells}</>;
}
function VanillaCells(props: {
  entries: Entry[];
  study: Study;
  layout: string;
  sig: string;
}) {
  const refs = useRef({} as { [key: string]: HTMLElement | null });
  useEffect(() => {
    const handles: Destroyable[] = [];
    for (const entry of props.entries) {
      const host = refs.current[entry.key];
      if (!host) continue;
      const handle = mountVanilla(entry, host);
      if (handle) handles.push(handle);
    }
    return () => {
      for (const h of handles.reverse()) h.destroy?.();
      for (const entry of props.entries)
        refs.current[entry.key]?.replaceChildren();
    };
  }, [props.sig]);
  const cells = props.entries.map((entry) => (
    <div
      key={entry.key}
      className="lab-cell"
      {...cellAttrs(entry, props.study, props.layout)}
      ref={(el: HTMLElement | null) => {
        refs.current[entry.key] = el;
      }}
    />
  ));
  if (props.study.parts && props.study.parts.length > 0)
    return (
      <div
        className="lab-scene"
        data-composition={props.study.name}
        data-layout={props.layout}
      >
        {cells}
      </div>
    );
  return <>{cells}</>;
}
function parseInitial() {
  const params = new URLSearchParams(window.location.search);
  const rawTarget = params.get("target");
  const target: Target =
    rawTarget === "react" || rawTarget === "vanilla" ? rawTarget : "both";
  return { sample: params.get("sample") ?? "", target };
}
function FrameApp() {
  const [initial] = useState(parseInitial);
  const [style, setStyle] = useState<Style | undefined>(undefined);
  const theme = style?.dark ? "dark" : "light";
  const frameRef = useRef(null as HTMLElement | null);
  const scaleHostRef = useRef(null as HTMLElement | null);
  const [pageScale, setPageScale] = useState(() =>
    typeof window === "undefined" ? 1 : window.innerWidth / FULL_PAGE_WIDTH,
  );
  const study = studyById.get(initial.sample as StudyId);
  const fullPage = study ? pageByName.get(study.name) : undefined;
  const tokenMap = useMemo(
    () => (style ? styleTokens(style) : undefined),
    [style],
  );
  const topLook = study
    ? lookFor(study, style?.variants?.[initial.sample as StudyId])
    : undefined;
  const showFullPage = Boolean(
    fullPage && study && topLook && style && tokenMap,
  );
  const { entries, sig } = useMemo(
    () =>
      !fullPage && study && style && tokenMap
        ? buildEntries(study, initial.sample, style, tokenMap)
        : { entries: [] as Entry[], sig: topLook?.id ?? "" },
    [fullPage, study, style, tokenMap, initial.sample, topLook],
  );
  const tokenSig = tokenMap ? Object.values(tokenMap).join("|") : "";
  const settleKey =
    initial.sample +
    "|" +
    initial.target +
    "|" +
    sig +
    "|" +
    tokenSig +
    "|" +
    String(style?.dark);
  const postedHeightRef = useRef(-1);
  const postHeight = useCallback(() => {
    const frame = frameRef.current;
    if (!frame || window.parent === window) return;
    const next = frameHeight(
      frame,
      studyMinHeight(studyById.get(initial.sample as StudyId)),
    );
    // Skip unchanged reports: the parent resizing this iframe can retrigger
    // the ResizeObserver below, and reposting the same height would loop.
    if (Math.abs(next - postedHeightRef.current) > 1) {
      postedHeightRef.current = next;
      window.parent.postMessage(
        { type: HEIGHT_MSG, height: next },
        window.location.origin,
      );
    }
  }, []);
  useLayoutEffect(() => {
    delete document.documentElement.dataset.ready;
    document.title = study ? study.title + " preview" : "Component preview";
    document.body.dataset.study = study
      ? study.name
      : (initial.sample.split(":").pop() ?? "unknown");
    document.body.dataset.variant = topLook ? topLook.id : "missing";
    document.body.dataset.sample = initial.sample;
    if (study && study.parts && study.parts.length > 0 && topLook) {
      document.body.dataset.composition = study.name;
      document.body.dataset.layout = topLook.id;
    } else {
      delete document.body.dataset.composition;
      delete document.body.dataset.layout;
    }
    for (const name of tokenNames) document.body.style.removeProperty(name);
    if (tokenMap) {
      for (const [k, v] of Object.entries(tokenMap))
        if (v !== undefined) document.body.style.setProperty(k, String(v));
    }
    document.body.dataset.theme = theme;
    document.body.style.colorScheme = theme;
  }, [settleKey]);
  // Measure in a layout effect, before the ready effect below marks
  // the document ready, so the first ready paint already has the
  // correct scale. The host fills the iframe width, so its client
  // width is the exact width available to the fixed canvas.
  useLayoutEffect(() => {
    if (!showFullPage) return;
    const host = scaleHostRef.current;
    if (!host) return;
    const measure = () => {
      const width = host.clientWidth;
      if (width > 0) setPageScale(width / FULL_PAGE_WIDTH);
    };
    measure();
    const resize =
      typeof ResizeObserver === "function"
        ? new ResizeObserver(measure)
        : undefined;
    resize?.observe(host);
    return () => resize?.disconnect();
  }, [showFullPage]);
  useEffect(() => {
    const handler = (event: MessageEvent) => {
      if (
        event.origin !== window.location.origin ||
        event.source !== window.parent
      )
        return;
      const data = event.data as { type?: unknown; style?: unknown } | null;
      if (!data || typeof data !== "object" || data.type !== THEME_MSG) return;
      const next = data.style as Style | undefined;
      if (!next || typeof next !== "object") return;
      setStyle(next);
    };
    window.addEventListener("message", handler);
    window.parent.postMessage({ type: READY_MSG }, window.location.origin);
    return () => window.removeEventListener("message", handler);
  }, []);
  useEffect(() => {
    const frame = frameRef.current;
    postHeight();
    const resize =
      frame && typeof ResizeObserver === "function"
        ? new ResizeObserver(() => postHeight())
        : undefined;
    if (frame) resize?.observe(frame);
    // Portals appended to document.body outside #root are already inert
    // because the body itself is inert (lab/preview.html); this observer
    // only reports height changes when popup content mounts or unmounts.
    const observer = new MutationObserver(() => postHeight());
    observer.observe(document.body, { childList: true, subtree: true });
    return () => {
      resize?.disconnect();
      observer.disconnect();
    };
  }, [postHeight]);
  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      if (document.fonts) await document.fonts.ready;
      await nextFrame();
      await nextFrame();
      if (cancelled || !style || !study || !topLook) return;
      startTours(frameRef.current);
      await nextFrame();
      if (cancelled) return;
      postHeight();
      document.documentElement.dataset.ready = "true";
    };
    run();
    return () => {
      cancelled = true;
      delete document.documentElement.dataset.ready;
    };
  }, [settleKey, postHeight, style, study, topLook]);
  const themeStyle = tokenMap as unknown as CSSProperties | undefined;
  const both = initial.target === "both";
  return (
    <div
      className={"lab-frame" + (fullPage ? " lab-frame-fullpage" : "")}
      ref={(el: HTMLElement | null) => {
        frameRef.current = el;
      }}
    >
      <div
        className={
          "q-ui lab-frame-theme" + (fullPage ? " lab-frame-theme-fullpage" : "")
        }
        data-theme={theme}
        style={themeStyle}
      >
        {study && topLook && style && tokenMap && (
          <>
            {fullPage ? (
              <section
                className="lab-pane lab-fullpage-pane"
                data-pane-target="react"
                inert
              >
                <div
                  className="lab-fullpage-scale"
                  ref={(el: HTMLElement | null) => {
                    scaleHostRef.current = el;
                  }}
                  style={{ height: FULL_PAGE_HEIGHT * pageScale }}
                >
                  <div
                    className="lab-fullpage-canvas"
                    style={
                      {
                        width: FULL_PAGE_WIDTH,
                        height: FULL_PAGE_HEIGHT,
                        transform: `scale(${pageScale})`,
                        // Keep fine canvas marks at least one physical pixel wide
                        // when a desktop layout is scaled to a comparison card.
                        "--preview-pixel": `${1 / pageScale}px`,
                      } as CSSProperties
                    }
                  >
                    <PageView
                      page={fullPage}
                      style={style}
                      layout={topLook.id}
                      preview
                    />
                  </div>
                </div>
              </section>
            ) : (
              <>
                {initial.target !== "vanilla" && (
                  <section className="lab-pane" data-pane-target="react" inert>
                    {both && <div className="lab-pane-label">React</div>}
                    <ReactCells
                      entries={entries}
                      study={study}
                      layout={topLook.id}
                      sig={sig}
                    />
                  </section>
                )}
                {initial.target !== "react" && (
                  <section
                    className="lab-pane"
                    data-pane-target="vanilla"
                    inert
                  >
                    {both && <div className="lab-pane-label">Vanilla</div>}
                    <VanillaCells
                      entries={entries}
                      study={study}
                      layout={topLook.id}
                      sig={sig}
                    />
                  </section>
                )}
              </>
            )}
          </>
        )}
        {!study && (
          <div className="lab-missing">This preview is not available.</div>
        )}
      </div>
    </div>
  );
}
const rootEl = document.getElementById("root");
if (rootEl) createRoot(rootEl).render(<FrameApp />);
