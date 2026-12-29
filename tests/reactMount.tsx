import { createElement, type ComponentType } from "react";
import { createRoot, type Root } from "react-dom/client";
import * as ui from "../ui/index";

export type ReactMountProps = { [key: string]: unknown };

export interface ReactMountHandle {
  element: HTMLElement;
  root: Root;
  name: string;
  update: (patch: ReactMountProps) => void;
  destroy: () => void;
  focus: () => void;
}

function nextFrame(): Promise<void> {
  return new Promise<void>((resolve) => {
    if (typeof requestAnimationFrame === "function") {
      requestAnimationFrame(() => resolve());
    } else {
      setTimeout(resolve, 0);
    }
  });
}

export async function mountReact(
  container: HTMLElement,
  name: string,
  props: ReactMountProps,
): Promise<ReactMountHandle> {
  const component = (ui as { [key: string]: unknown })[name];
  if (typeof component !== "function") {
    throw new Error(
      '[quirk-fixture] React component "' +
        name +
        '" is not exported from ui/index',
    );
  }
  const Component = component as ComponentType<ReactMountProps>;
  let currentProps: ReactMountProps = { ...props };
  let destroyed = false;
  const root = createRoot(container);
  const render = () => {
    root.render(createElement(Component, currentProps));
  };
  render();
  await nextFrame();
  await nextFrame();

  const handle: ReactMountHandle = {
    root,
    name,
    get element() {
      return (container.firstElementChild as HTMLElement | null) ?? container;
    },
    update(patch: ReactMountProps) {
      if (destroyed) return;
      currentProps = { ...currentProps, ...patch };
      render();
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      root.unmount();
    },
    focus() {
      const el = container.querySelector<HTMLElement>(
        "button, a[href], input, select, textarea, [tabindex]:not([tabindex='-1'])",
      );
      if (el) el.focus();
    },
  };
  return handle;
}

export default mountReact;
