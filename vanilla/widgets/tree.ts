import { VanillaMachine, normalizeProps, spreadProps } from "@zag-js/vanilla";
import type { Attrs } from "@zag-js/vanilla";
import {
  applyTreeChildren,
  excludeDisabledTreeIds,
  isTreeDisabledActivationKey,
  normalizeTreeNodes,
  runTreeViewHandle,
  toTreeViewProps,
  treeViewConnect,
  treeViewMachine,
} from "@zpyoung/quirk-core";
import type {
  TreeViewApi,
  TreeViewHandleApi,
  TreeViewNode,
  TreeViewOptions,
  TreeViewService,
  TreeViewZagNode,
} from "@zpyoung/quirk-core";
import { mount, uniqueId } from "../runtime";
import type { Handle } from "../runtime";

export type { TreeViewOptions } from "@zpyoung/quirk-core";

/** Vanilla tree options: the shared core options. */
export interface TreeViewVanillaOptions extends TreeViewOptions {}

/** Vanilla tree handle: the runtime handle plus imperative tree operations. */
export interface TreeViewHandle
  extends Handle<TreeViewVanillaOptions, HTMLElement>, TreeViewHandleApi {}

interface TreeViewMachineAdapter {
  updateProps(props: ReturnType<typeof toTreeViewProps>): void;
  subscribe(fn: (service: TreeViewService) => void): () => void;
  start(): void;
  stop(): void;
  service: TreeViewService;
}

interface RowElements {
  root: HTMLElement;
  control?: HTMLElement;
  trigger?: HTMLElement;
  indicator?: HTMLElement;
  text?: HTMLElement;
  content?: HTMLElement;
  guide?: HTMLElement;
  itemIndicator?: HTMLElement;
  itemText?: HTMLElement;
}

/**
 * Zag's vanilla `normalizeProps` lowercases connect prop names
 * (`onKeyDown` -> `onkeydown`, `onFocus` -> `onfocusin`,
 * `onClick` -> `onclick`), and `spreadProps` registers one listener
 * per distinct `on*` key. Spreading a camelCase override therefore
 * adds a second listener instead of replacing Zag's — and the
 * camelCase name is not even present on the runtime props object.
 * These helpers read the handler under whichever casing is present
 * and strip every casing variant so a single normalized listener
 * (registered first, guarding before Zag) is what actually runs.
 */
type ZagDomHandler = (event: Event) => void;

function zagEventHandler(
  props: object,
  names: readonly string[],
): ZagDomHandler | undefined {
  const record = props as unknown as { [key: string]: unknown };
  for (const name of names) {
    const handler = record[name];
    if (typeof handler === "function") return handler as ZagDomHandler;
  }
  return undefined;
}

function withoutZagHandlers(
  props: object,
  names: readonly string[],
): { [key: string]: unknown } {
  const record = props as unknown as { [key: string]: unknown };
  const out: { [key: string]: unknown } = {};
  for (const key of Object.keys(record)) {
    if (!names.includes(key)) out[key] = record[key];
  }
  return out;
}

export function createTreeView(
  options: TreeViewVanillaOptions,
  element?: HTMLElement,
): TreeViewHandle {
  const host = element ?? document.createElement("div");
  let serviceRef: TreeViewService | undefined;
  let apiRef: TreeViewApi | undefined;
  let loaded: { [id: string]: TreeViewNode[] } = {};
  let normalizedCurrent: TreeViewNode[] = [];
  let effectiveCurrent: TreeViewNode[] = [];
  let currentDisabled = Boolean(options.disabled);
  let machine: TreeViewMachineAdapter | undefined;
  let buildPropsRef: (() => ReturnType<typeof toTreeViewProps>) | undefined;
  const cleanups: Array<() => void> = [];

  const setNodeChildren = (id: string, children: TreeViewNode[]): void => {
    const merged = { ...loaded, [id]: children };
    // Validate the merged tree (duplicate ids are rejected) first.
    applyTreeChildren(normalizedCurrent, merged);
    loaded = merged;
    if (machine && buildPropsRef) {
      machine.updateProps(buildPropsRef());
    }
  };

  const handle = mount(host, options, !element, (ctx) => {
    const doc = host.ownerDocument;
    const machineId = uniqueId(host, "q-tree-view");
    const baseClasses = host.className;
    const rows = new Map<string, RowElements>();
    let labelEl: HTMLElement | null = null;
    let treeEl: HTMLElement | null = null;

    const apply = (
      el: HTMLElement,
      props: { [key: string]: unknown },
    ): HTMLElement => {
      cleanups.push(spreadProps(el, props as Attrs, machineId));
      return el;
    };

    const buildProps = (): ReturnType<typeof toTreeViewProps> => {
      const o = ctx.options;
      const normalized = normalizeTreeNodes(o.nodes ?? o.items ?? []);
      normalizedCurrent = normalized;
      const effective =
        Object.keys(loaded).length > 0
          ? applyTreeChildren(normalized, loaded)
          : normalized;
      effectiveCurrent = effective;
      currentDisabled = Boolean(o.disabled);
      return toTreeViewProps(
        {
          ...o,
          nodes: effective,
          onSelectionChange: (details) => {
            o.onSelectionChange?.(details);
            ctx.emit("selectionChange", details);
          },
          onExpandedChange: (details) => {
            o.onExpandedChange?.(details);
            ctx.emit("expandedChange", details);
          },
          onFocusChange: (details) => {
            o.onFocusChange?.(details);
            ctx.emit("focusChange", details);
          },
        },
        machineId,
        {
          onChildrenLoaded: (id, children) => {
            loaded = { ...loaded, [id]: children };
            if (machine) machine.updateProps(buildProps());
          },
        },
      );
    };
    buildPropsRef = buildProps;

    const reconcile = (parent: HTMLElement, desired: HTMLElement[]): void => {
      const desiredSet = new Set(desired);
      for (const child of Array.from(parent.childNodes)) {
        if (child.nodeType === 1 && !desiredSet.has(child as HTMLElement)) {
          (child as HTMLElement).remove();
        }
      }
      desired.forEach((el, index) => {
        const current = parent.children[index];
        if (current !== el) {
          parent.insertBefore(el, current ?? null);
        }
      });
    };

    const restoreFocus = (captured: HTMLElement | null): void => {
      if (!captured) return;
      const active = doc.activeElement;
      if (active === captured && captured.isConnected) return;
      if (active && host.contains(active as Node)) return;
      if (
        captured.isConnected &&
        host.contains(captured) &&
        captured.offsetParent !== null
      ) {
        captured.focus({ preventScroll: true });
        return;
      }
      let scope = captured.closest(
        '[data-q-part="branchContent"]',
      ) as HTMLElement | null;
      while (scope) {
        const control = scope.parentElement?.querySelector(
          ':scope > [data-q-part="branchControl"]',
        ) as HTMLElement | null;
        if (control && control.offsetParent !== null) {
          control.focus({ preventScroll: true });
          return;
        }
        scope =
          (scope.parentElement?.closest(
            '[data-q-part="branchContent"]',
          ) as HTMLElement | null) ?? null;
      }
      const first = host.querySelector(
        '[data-q-part="tree"] [tabindex="0"], [data-q-part="branchControl"], [data-q-part="item"]',
      ) as HTMLElement | null;
      if (first) first.focus({ preventScroll: true });
    };

    const buildRow = (
      api: TreeViewApi,
      zagNode: TreeViewZagNode,
      indexPath: number[],
      seen: Set<string>,
    ): HTMLElement => {
      seen.add(zagNode.value);
      const state = api.getNodeState({ node: zagNode, indexPath });
      let row = rows.get(zagNode.value);
      if (!row) {
        row = { root: doc.createElement("div") };
        rows.set(zagNode.value, row);
      }
      if (state.isBranch) {
        if (row.itemText) {
          row.itemIndicator?.remove();
          row.itemText.remove();
          row.itemIndicator = undefined;
          row.itemText = undefined;
        }
        if (!row.control) {
          row.control = doc.createElement("div");
          row.root.appendChild(row.control);
        }
        if (!row.trigger) {
          row.trigger = doc.createElement("span");
          row.control.appendChild(row.trigger);
        }
        if (!row.indicator) {
          row.indicator = doc.createElement("span");
          row.trigger.appendChild(row.indicator);
        }
        if (!row.text) {
          row.text = doc.createElement("span");
          row.control.appendChild(row.text);
        }
        if (!row.content) {
          row.content = doc.createElement("div");
          row.root.appendChild(row.content);
        }
        if (!row.guide) {
          row.guide = doc.createElement("span");
          row.content.appendChild(row.guide);
        }
        const branchProps = api.getBranchProps({ node: zagNode, indexPath });
        const branchControlProps = api.getBranchControlProps({
          node: zagNode,
          indexPath,
        });
        const branchTriggerProps = api.getBranchTriggerProps({
          node: zagNode,
          indexPath,
        });
        apply(row.root, {
          ...branchProps,
          "aria-selected": state.disabled ? false : state.selected,
          "data-selected": state.disabled || !state.selected ? undefined : "",
          class: "q-tree-view__branch",
          "data-q-part": "branch",
        });
        const zagBranchControlFocus = zagEventHandler(branchControlProps, [
          "onfocusin",
          "onFocus",
          "onFocusin",
        ]);
        const zagBranchControlClick = zagEventHandler(branchControlProps, [
          "onclick",
          "onClick",
        ]);
        apply(row.control, {
          ...withoutZagHandlers(branchControlProps, [
            "onfocusin",
            "onFocus",
            "onFocusin",
            "onclick",
            "onClick",
          ]),
          onfocusin: (event: FocusEvent) => {
            if (!state.disabled) zagBranchControlFocus?.(event);
          },
          onclick: (event: MouseEvent) => {
            if (!state.disabled) zagBranchControlClick?.(event);
          },
          "data-selected": state.disabled || !state.selected ? undefined : "",
          class: "q-tree-view__branch-control",
          "data-q-part": "branchControl",
        });
        const zagBranchTriggerClick = zagEventHandler(branchTriggerProps, [
          "onclick",
          "onClick",
        ]);
        apply(row.trigger, {
          ...withoutZagHandlers(branchTriggerProps, ["onclick", "onClick"]),
          onclick: (event: MouseEvent) => {
            if (!state.disabled) zagBranchTriggerClick?.(event);
          },
          "aria-label": state.expanded
            ? `Collapse ${zagNode.label}`
            : `Expand ${zagNode.label}`,
          class: "q-tree-view__branch-trigger",
          "data-q-part": "branchTrigger",
        });
        apply(row.indicator, {
          ...api.getBranchIndicatorProps({ node: zagNode, indexPath }),
          class: "q-tree-view__branch-indicator",
          "data-q-part": "branchIndicator",
          "aria-hidden": true,
        });
        if (row.indicator.textContent !== "›") {
          row.indicator.textContent = "›";
        }
        apply(row.text, {
          ...api.getBranchTextProps({ node: zagNode, indexPath }),
          class: "q-tree-view__branch-text",
          "data-q-part": "branchText",
        });
        if (row.text.textContent !== zagNode.label) {
          row.text.textContent = zagNode.label;
        }
        apply(row.content, {
          ...api.getBranchContentProps({ node: zagNode, indexPath }),
          class: "q-tree-view__branch-content",
          "data-q-part": "branchContent",
        });
        apply(row.guide, {
          ...api.getBranchIndentGuideProps({ node: zagNode, indexPath }),
          class: "q-tree-view__branch-guide",
          "data-q-part": "branchIndentGuide",
          "aria-hidden": true,
        });
        const childEls = (zagNode.children ?? []).map((child, index) =>
          buildRow(api, child, [...indexPath, index], seen),
        );
        reconcile(row.content, [row.guide, ...childEls]);
        return row.root;
      }
      if (row.control) {
        row.control.remove();
        row.content?.remove();
        row.control = undefined;
        row.trigger = undefined;
        row.indicator = undefined;
        row.text = undefined;
        row.content = undefined;
        row.guide = undefined;
      }
      if (!row.itemIndicator) {
        row.itemIndicator = doc.createElement("span");
        row.root.appendChild(row.itemIndicator);
      }
      if (!row.itemText) {
        row.itemText = doc.createElement("span");
        row.root.appendChild(row.itemText);
      }
      const itemProps = api.getItemProps({ node: zagNode, indexPath });
      const itemIndicatorProps = api.getItemIndicatorProps({
        node: zagNode,
        indexPath,
      });
      const itemTextProps = api.getItemTextProps({ node: zagNode, indexPath });
      const zagItemFocus = zagEventHandler(itemProps, [
        "onfocusin",
        "onFocus",
        "onFocusin",
      ]);
      const zagItemClick = zagEventHandler(itemProps, ["onclick", "onClick"]);
      apply(row.root, {
        ...withoutZagHandlers(itemProps, [
          "onfocusin",
          "onFocus",
          "onFocusin",
          "onclick",
          "onClick",
        ]),
        onfocusin: (event: FocusEvent) => {
          if (!state.disabled) zagItemFocus?.(event);
        },
        onclick: (event: MouseEvent) => {
          if (!state.disabled) zagItemClick?.(event);
        },
        "aria-selected": state.disabled ? false : state.selected,
        "aria-current": state.disabled || !state.selected ? undefined : "true",
        "data-selected": state.disabled || !state.selected ? undefined : "",
        class: "q-tree-view__item",
        "data-q-part": "item",
      });
      apply(row.itemIndicator, {
        ...itemIndicatorProps,
        hidden: state.disabled ? true : !state.selected,
        "data-selected": state.disabled || !state.selected ? undefined : "",
        class: "q-tree-view__item-indicator",
        "data-q-part": "itemIndicator",
      });
      apply(row.itemText, {
        ...itemTextProps,
        "data-selected": state.disabled || !state.selected ? undefined : "",
        class: "q-tree-view__item-text",
        "data-q-part": "itemText",
      });
      if (row.itemText.textContent !== zagNode.label) {
        row.itemText.textContent = zagNode.label;
      }
      return row.root;
    };

    const render = (service: TreeViewService): void => {
      serviceRef = service;
      const api = treeViewConnect(service, normalizeProps);
      apiRef = api;
      const activeBefore = doc.activeElement as HTMLElement | null;
      const captured =
        activeBefore && host.contains(activeBefore) ? activeBefore : null;
      const labelText =
        ctx.options.label && ctx.options.label.trim() !== ""
          ? ctx.options.label
          : "Tree View";
      apply(host, {
        ...api.getRootProps(),
        id: machineId,
        class: [baseClasses, "q-tree-view", ctx.options.className]
          .filter(Boolean)
          .join(" "),
        "data-q-component": "TreeView",
        "data-q-part": "root",
        "data-disabled": ctx.options.disabled ? "" : undefined,
      });
      if (!labelEl) {
        labelEl = doc.createElement("div");
      }
      if (!treeEl) {
        treeEl = doc.createElement("div");
      }
      apply(labelEl, {
        ...api.getLabelProps(),
        class: "q-tree-view__label",
        "data-q-part": "label",
      });
      if (labelEl.textContent !== labelText) {
        labelEl.textContent = labelText;
      }
      const treeProps = api.getTreeProps();
      const zagTreeKeyDown = zagEventHandler(treeProps, [
        "onkeydown",
        "onKeyDown",
      ]);
      apply(treeEl, {
        ...withoutZagHandlers(treeProps, ["onkeydown", "onKeyDown"]),
        onkeydown: (event: KeyboardEvent) => {
          const target = event.target as Element | null;
          const nodeEl = target?.closest?.(
            '[data-part="item"], [data-part="branch-control"]',
          );
          // Zag guards on `dataset.disabled`, which is "" (falsy) for a
          // disabled node, so check attribute presence / aria-disabled
          // here and refuse activation before delegating to Zag. This
          // single normalized listener replaces Zag's, so a disabled
          // Enter/Space can never clear the existing selection.
          const isDisabled =
            nodeEl?.hasAttribute("data-disabled") ||
            nodeEl?.getAttribute("aria-disabled") === "true";
          if (
            isDisabled &&
            isTreeDisabledActivationKey(event.key, event.ctrlKey, event.metaKey)
          ) {
            event.preventDefault();
            event.stopPropagation();
            return;
          }
          zagTreeKeyDown?.(event);
        },
        class: "q-tree-view__tree",
        "data-q-part": "tree",
        "aria-disabled": ctx.options.disabled ? true : undefined,
      });
      reconcile(host, [labelEl, treeEl]);
      const seen = new Set<string>();
      const zagRoots =
        (api.collection.rootNode as TreeViewZagNode).children ?? [];
      const rowEls = zagRoots.map((node, index) =>
        buildRow(api, node, [index], seen),
      );
      reconcile(treeEl, rowEls);
      for (const [id, row] of Array.from(rows.entries())) {
        if (!seen.has(id)) {
          row.root.remove();
          rows.delete(id);
        }
      }
      restoreFocus(captured);
    };

    machine = new VanillaMachine(treeViewMachine, buildProps());
    const unsubscribe = machine.subscribe(render);
    machine.start();
    render(machine.service);

    ctx.onUpdate(() => {
      machine?.updateProps(buildProps());
    });
    ctx.onDestroy(() => {
      unsubscribe();
      for (const cleanup of cleanups) {
        try {
          cleanup();
        } catch {
          // Detached nodes may already be cleaned up.
        }
      }
      cleanups.length = 0;
      rows.clear();
      machine?.stop();
    });
  });

  const run = (method: keyof TreeViewHandleApi, args: unknown[]): void => {
    if (apiRef) {
      runTreeViewHandle(
        apiRef,
        effectiveCurrent.length > 0 ? effectiveCurrent : normalizedCurrent,
        method,
        args,
        setNodeChildren,
        currentDisabled,
      );
    }
  };

  const enriched = Object.assign(handle, {
    focusNode: (id: string): void => {
      run("focusNode", [id]);
    },
    expand: (value?: string | string[]): void => {
      run("expand", [value]);
    },
    collapse: (value?: string | string[]): void => {
      run("collapse", [value]);
    },
    select: (value?: string | string[]): void => {
      run("select", [value]);
    },
    deselect: (value?: string | string[]): void => {
      run("deselect", [value]);
    },
    setSelectedValue: (value: string[]): void => {
      run("setSelectedValue", [value]);
    },
    setExpandedValue: (value: string[]): void => {
      run("setExpandedValue", [value]);
    },
    getSelectedValue: (): string[] =>
      apiRef
        ? excludeDisabledTreeIds(
            [...apiRef.selectedValue],
            effectiveCurrent,
            currentDisabled,
          )
        : [],
    getExpandedValue: (): string[] => (apiRef ? [...apiRef.expandedValue] : []),
    getFocusedValue: (): string | null => {
      if (!serviceRef) return null;
      const focused = serviceRef.context.get("focusedValue") ?? null;
      return focused !== null &&
        excludeDisabledTreeIds([focused], effectiveCurrent, currentDisabled)
          .length > 0
        ? focused
        : null;
    },
    setNodeChildren: (id: string, children: readonly TreeViewNode[]): void => {
      setNodeChildren(id, normalizeTreeNodes(children));
    },
  }) as unknown as TreeViewHandle;

  return enriched;
}
