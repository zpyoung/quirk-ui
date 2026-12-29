import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Style } from "../styles";
import {
  FRAME_MIN_HEIGHT,
  FRAME_NARROW_MIN_HEIGHT,
  FULL_PAGE_HEIGHT,
  FULL_PAGE_WIDTH,
  popupFrameMinHeight,
} from "./previewSizing";
import { studyById, type StudyId } from "./studies";
import { pageByName } from "../compositions/catalog";
import type { Study } from "./types";

type Target = "react" | "vanilla" | "both";
const THEME_MSG = "quirk-lab-theme";
const HEIGHT_MSG = "quirk-lab-height";
const READY_MSG = "quirk-lab-ready";
const MAX_HEIGHT = 5000;
function initialMinHeight(study: Study | undefined): number {
  const popup = popupFrameMinHeight(study);
  if (popup) return popup;
  // In the parent, window.innerWidth is the viewport width.
  return typeof window !== "undefined" && window.innerWidth > 640
    ? FRAME_MIN_HEIGHT
    : FRAME_NARROW_MIN_HEIGHT;
}

export default function StudyPreview(props: {
  sample: StudyId;
  style: Style;
  target: Target;
}) {
  const study = studyById.get(props.sample);
  const fullPage = !!study && pageByName.has(study.name);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const [readySrcKey, setReadySrcKey] = useState<string | null>(null);
  const [height, setHeight] = useState(() => initialMinHeight(study));
  const srcKey = props.sample + "|" + props.target;
  const minHeight = initialMinHeight(study);
  const ready = readySrcKey === srcKey;
  const src =
    "/lab/preview.html?sample=" +
    encodeURIComponent(props.sample) +
    "&target=" +
    encodeURIComponent(props.target);
  useEffect(() => {
    if (!ready) return;
    iframeRef.current?.contentWindow?.postMessage(
      { type: THEME_MSG, style: props.style },
      window.location.origin,
    );
  }, [ready, props.style]);
  useLayoutEffect(() => {
    setReadySrcKey(null);
    setHeight(minHeight);
    const handler = (event: MessageEvent) => {
      if (
        event.origin !== window.location.origin ||
        event.source !== iframeRef.current?.contentWindow
      )
        return;
      const data = event.data as { type?: unknown; height?: unknown } | null;
      if (!data || typeof data !== "object") return;
      if (data.type === READY_MSG) {
        setReadySrcKey(srcKey);
        return;
      }
      if (fullPage || data.type !== HEIGHT_MSG) return;
      const next = Math.min(
        MAX_HEIGHT,
        Math.max(minHeight, Math.round(data.height as number)),
      );
      if (Number.isFinite(next))
        setHeight((prev) => (Math.abs(next - prev) > 1 ? next : prev));
    };
    window.addEventListener("message", handler);
    // No focus policing needed: the preview body is inert from first
    // paint (lab/preview.html), so inner autofocus cannot move focus
    // to this iframe in the first place.
    return () => {
      window.removeEventListener("message", handler);
    };
  }, [srcKey, minHeight, fullPage]);
  if (!study)
    return (
      <div
        role="img"
        aria-label="Preview not available"
        style={{ minHeight, padding: 16 }}
      >
        This preview is not available.
      </div>
    );
  return (
    <iframe
      key={srcKey}
      ref={(el: HTMLIFrameElement | null) => {
        iframeRef.current = el;
      }}
      src={src}
      title={study.title + " preview"}
      tabIndex={-1}
      inert
      style={{
        display: "block",
        width: "100%",
        height: fullPage ? "auto" : height,
        aspectRatio: fullPage
          ? `${FULL_PAGE_WIDTH} / ${FULL_PAGE_HEIGHT}`
          : undefined,
        border: 0,
        pointerEvents: "none",
      }}
    />
  );
}
