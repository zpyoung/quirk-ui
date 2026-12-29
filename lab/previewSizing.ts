import type { Study } from "./types";

// The comparison card owns this viewport's aspect ratio. Only ordinary
// component previews resize the card to their measured content.
export const FULL_PAGE_WIDTH = 1080;
export const FULL_PAGE_HEIGHT = 720;

// One source for the starting floors shared by the parent preview
// (lab/StudyPreview.tsx) and the preview frame itself (lab/frame.tsx),
// so a popup that opens inside a pane is never reported shorter than
// the floor the parent started from. Each side still picks between
// FRAME_MIN_HEIGHT and FRAME_NARROW_MIN_HEIGHT using its own window
// width (viewport in the parent, pane width in the frame).
export const FRAME_MIN_HEIGHT = 300;
export const FRAME_NARROW_MIN_HEIGHT = 260;

// Generous, pair-equal starting heights for popup studies. Both options of
// a pair share the same study (and therefore the same initial height); the
// frame's own height reports can still grow the iframe beyond this floor.
export const POPUP_MIN_HEIGHTS: { [name: string]: number } = {
  DatePicker: 480,
  Select: 460,
  Combobox: 460,
  Menu: 440,
  CommandPalette: 440,
  Popover: 400,
  Tour: 400,
  Dialog: 400,
  Drawer: 400,
  Overlay: 400,
  Tooltip: 360,
};

export function popupFrameMinHeight(study: Study | undefined): number | null {
  if (!study) return null;
  const names = [
    study.name,
    ...(study.parts ? study.parts.map((part) => part.component) : []),
  ];
  for (const name of names) {
    const height = POPUP_MIN_HEIGHTS[name];
    if (height) return height;
  }
  return null;
}
