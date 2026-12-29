import {
  WORKFLOW_KIND_LABELS,
  WORKFLOW_PORTS,
  createWorkflowMarkerId,
  layoutWorkflow,
  type WorkflowStep,
  type WorkflowStepKind,
} from "@zpyoung/quirk-core";
import { mount, uniqueId } from "../runtime";
import type { Handle } from "../runtime";

export type {
  WorkflowOptions,
  WorkflowStep,
  WorkflowStepKind,
} from "@zpyoung/quirk-core";

/** Vanilla workflow options, identical to the shared core/React props. */
export interface WorkflowVanillaOptions {
  label?: string;
  steps?: readonly WorkflowStep[];
  className?: string;
}

export interface WorkflowHandle extends Handle<
  WorkflowVanillaOptions,
  HTMLElement
> {}

/* Lucide icon paths (stroke icons), replicated so vanilla renders the same
   svg.lucide markup as React without importing lucide-react. */
type IconNode = [string, { [name: string]: string | number }];
const ICON_NODES: {
  [K in WorkflowStepKind]: { name: string; nodes: IconNode[] };
} = {
  start: {
    name: "play",
    nodes: [
      [
        "path",
        {
          d: "M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z",
        },
      ],
    ],
  },
  action: {
    name: "box",
    nodes: [
      [
        "path",
        {
          d: "M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z",
        },
      ],
      ["path", { d: "m3.3 7 8.7 5 8.7-5" }],
      ["path", { d: "M12 22V12" }],
    ],
  },
  decision: {
    name: "git-fork",
    nodes: [
      ["circle", { cx: "12", cy: "18", r: "3" }],
      ["circle", { cx: "6", cy: "6", r: "3" }],
      ["circle", { cx: "18", cy: "6", r: "3" }],
      ["path", { d: "M18 9v2c0 .6-.4 1-1 1H7c-.6 0-1-.4-1-1V9" }],
      ["path", { d: "M12 12v3" }],
    ],
  },
  end: {
    name: "flag",
    nodes: [
      [
        "path",
        {
          d: "M4 22V4a1 1 0 0 1 .4-.8A6 6 0 0 1 8 2c3 0 5 2 7.333 2q2 0 3.067-.8A1 1 0 0 1 20 4v10a1 1 0 0 1-.4.8A6 6 0 0 1 16 16c-3 0-5-2-8-2a6 6 0 0 0-4 1.528",
        },
      ],
    ],
  },
};

const SVG_NS = "http://www.w3.org/2000/svg";

function svgEl(doc: Document, tag: string): SVGElement {
  return doc.createElementNS(SVG_NS, tag);
}

function createIcon(doc: Document, kind: WorkflowStepKind): SVGElement {
  const icon = ICON_NODES[kind];
  const svg = svgEl(doc, "svg");
  svg.setAttribute("xmlns", SVG_NS);
  svg.setAttribute("width", "24");
  svg.setAttribute("height", "24");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("class", `lucide lucide-${icon.name}`);
  svg.setAttribute("aria-hidden", "true");
  for (const [tag, nodeAttrs] of icon.nodes) {
    const node = svgEl(doc, tag);
    for (const [name, value] of Object.entries(nodeAttrs)) {
      node.setAttribute(name, String(value));
    }
    svg.appendChild(node);
  }
  return svg;
}

function el(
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

/**
 * Create (or enhance) a Workflow diagram. Layout and validation come from
 * the shared core `layoutWorkflow`; an invalid update throws before the
 * DOM is touched, leaving the previous graph rendered. Static display:
 * no events are emitted.
 */
export function createWorkflow(
  options: WorkflowVanillaOptions = {},
  element?: HTMLElement,
): WorkflowHandle {
  const host = element ?? document.createElement("figure");
  const handle = mount(host, options, !element, (ctx) => {
    // The root is a figure: enhance a supplied figure in place, otherwise
    // create one inside the supplied host (and take the component marker
    // off the host so only the figure carries data-q-component).
    const rootEl =
      host.tagName === "FIGURE"
        ? host
        : host.ownerDocument.createElement("figure");
    if (rootEl !== host) {
      host.appendChild(rootEl);
      host.removeAttribute("data-q-component");
      host.removeAttribute("data-q-options");
      ctx.onDestroy(() => rootEl.remove());
    }
    const markerId = createWorkflowMarkerId(uniqueId(rootEl, "q-workflow"));

    const render = () => {
      const label = ctx.options.label ?? "";
      const steps = ctx.options.steps ?? [];
      // Validate and lay out first: invalid graphs never replace the DOM.
      const layout = steps.length ? layoutWorkflow(steps) : null;
      const doc = rootEl.ownerDocument;
      rootEl.className = ["q-workflow", ctx.options.className]
        .filter(Boolean)
        .join(" ");
      rootEl.setAttribute("data-q-component", "Workflow");
      rootEl.setAttribute("data-q-part", "root");
      rootEl.setAttribute("data-state", layout ? "ready" : "empty");
      if (label.trim()) rootEl.setAttribute("aria-label", label);
      else rootEl.removeAttribute("aria-label");
      while (rootEl.firstChild) rootEl.removeChild(rootEl.firstChild);

      if (label.trim()) {
        const caption = el(doc, "figcaption", "q-workflow__label", "label");
        caption.textContent = label;
        rootEl.appendChild(caption);
      }
      const canvas = el(doc, "div", "q-workflow__canvas", "canvas");
      rootEl.appendChild(canvas);
      if (!layout) {
        const empty = el(doc, "p", "q-workflow__empty");
        empty.textContent = "No workflow steps yet.";
        canvas.appendChild(empty);
        return;
      }
      const scroll = el(doc, "div", "q-workflow__scroll", "scroll");
      scroll.setAttribute("aria-hidden", "true");
      canvas.appendChild(scroll);
      const stage = el(doc, "div", "q-workflow__stage", "stage");
      stage.style.width = `${layout.width}px`;
      stage.style.height = `${layout.height}px`;
      scroll.appendChild(stage);

      const svg = svgEl(doc, "svg");
      svg.setAttribute("class", "q-workflow__edges");
      svg.setAttribute("data-q-part", "edges");
      svg.setAttribute("width", String(layout.width));
      svg.setAttribute("height", String(layout.height));
      svg.setAttribute("viewBox", `0 0 ${layout.width} ${layout.height}`);
      svg.setAttribute("focusable", "false");
      const defs = svgEl(doc, "defs");
      const marker = svgEl(doc, "marker");
      marker.setAttribute("id", markerId);
      marker.setAttribute("viewBox", "0 0 8 8");
      marker.setAttribute("refX", "7");
      marker.setAttribute("refY", "4");
      marker.setAttribute("markerWidth", "6");
      marker.setAttribute("markerHeight", "6");
      marker.setAttribute("orient", "auto");
      const markerPath = svgEl(doc, "path");
      markerPath.setAttribute("d", "M0 0L8 4L0 8Z");
      markerPath.setAttribute("fill", "var(--muted)");
      marker.appendChild(markerPath);
      defs.appendChild(marker);
      svg.appendChild(defs);
      for (const edge of layout.edges) {
        const path = svgEl(doc, "path");
        path.setAttribute("d", edge.path);
        path.setAttribute("marker-end", `url(#${markerId})`);
        svg.appendChild(path);
      }
      stage.appendChild(svg);

      for (const node of layout.placed) {
        const card = el(
          doc,
          "div",
          `q-workflow__card q-workflow__card--${node.step.kind}`,
          "card",
        );
        card.style.left = `${node.x}px`;
        card.style.top = `${node.y}px`;
        const iconWrap = el(doc, "span", "q-workflow__icon");
        iconWrap.appendChild(createIcon(doc, node.step.kind));
        card.appendChild(iconWrap);
        const text = el(doc, "span", "q-workflow__text");
        const kind = el(doc, "span", "q-workflow__kind");
        kind.textContent = WORKFLOW_KIND_LABELS[node.step.kind];
        const name = el(doc, "span", "q-workflow__name");
        name.textContent = String(node.step.label ?? "");
        text.appendChild(kind);
        text.appendChild(name);
        card.appendChild(text);
        for (const port of WORKFLOW_PORTS) {
          card.appendChild(
            el(doc, "span", `q-workflow__port q-workflow__port--${port}`),
          );
        }
        stage.appendChild(card);
      }

      const description = el(doc, "div", "q-workflow__sr-only", "description");
      const summary = el(doc, "p", "");
      summary.textContent = `${layout.placed.length} steps, ${layout.edges.length} transitions.`;
      description.appendChild(summary);
      const ordered = el(doc, "ol", "");
      ordered.setAttribute("aria-label", "Steps in order");
      for (const node of layout.placed) {
        const item = el(doc, "li", "");
        item.textContent = `${node.step.label ?? ""} (${WORKFLOW_KIND_LABELS[node.step.kind]})`;
        ordered.appendChild(item);
      }
      description.appendChild(ordered);
      const transitions = el(doc, "ul", "");
      transitions.setAttribute("aria-label", "Transitions");
      for (const edge of layout.edges) {
        const item = el(doc, "li", "");
        item.textContent = `${edge.from.step.label ?? ""} leads to ${edge.to.step.label ?? ""}.`;
        transitions.appendChild(item);
      }
      description.appendChild(transitions);
      rootEl.appendChild(description);
    };

    ctx.onUpdate(render);
    render();
  });
  return handle as WorkflowHandle;
}
