import { useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Style } from "../styles";
import { cleanScreen, screenDocument } from "./screens";
import type { Screen } from "./types";
import "./screens.css";

export default function ScreenView({
  screen,
  style,
  title,
  fields,
}: {
  screen: Screen;
  style: Style;
  title: string;
  fields?: readonly string[];
}) {
  const clean = useMemo(() => cleanScreen(screen), [screen]);
  const raster = !clean.html && clean.image;
  const source = useMemo(
    () => (raster ? undefined : screenDocument(clean, style, fields)),
    [clean, raster, style, fields],
  );
  const frame = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  useLayoutEffect(() => {
    if (raster || !frame.current) return;
    const element = frame.current;
    const fit = () => setScale(element.clientWidth / clean.width);
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(element);
    return () => observer.disconnect();
  }, [clean.width, raster]);

  return (
    <div
      className="pf-screen"
      ref={frame}
      style={{
        aspectRatio: `${clean.width} / ${clean.height}`,
        maxWidth: `min(${clean.width}px, ${(72 * clean.width) / clean.height}svh)`,
      }}
    >
      {raster ? (
        <img src={raster} alt={`${title}: ${clean.name}`} draggable={false} />
      ) : (
        <iframe
          title={`${title}: ${clean.name}`}
          sandbox=""
          referrerPolicy="no-referrer"
          tabIndex={-1}
          srcDoc={source}
          style={{
            width: clean.width,
            height: clean.height,
            transform: `scale(${scale})`,
          }}
        />
      )}
    </div>
  );
}
