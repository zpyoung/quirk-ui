import {
  useCallback,
  useEffect,
  useId,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";
import type { ComponentPropsWithRef, FocusEvent, ReactNode, Ref } from "react";
import { mergeProps, normalizeProps, useMachine } from "@zag-js/react";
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
  TreeViewZagNode,
} from "@zpyoung/quirk-core";
import { cx } from "../cx";

type TreeDivProps = Omit<
  ComponentPropsWithRef<"div">,
  "dir" | "ref" | "children"
>;

/** React tree props: shared tree options plus native div props. */
export interface TreeViewProps
  extends
    Omit<TreeViewOptions, "className" | "id" | "label" | "dir">,
    TreeDivProps {
  id?: string;
  label?: string;
  dir?: "ltr" | "rtl";
  className?: string;
  ref?: Ref<TreeViewHandle>;
  children?: undefined;
}

/** Imperative handle exposed through the React ref (also an element). */
export type TreeViewHandle = HTMLDivElement & TreeViewHandleApi;

export function TreeView({
  label,
  dir: dirProp,
  nodes,
  items,
  selectedValue,
  defaultSelectedValue,
  expandedValue,
  defaultExpandedValue,
  focusedValue,
  defaultFocusedValue,
  selectionMode,
  expandOnClick,
  typeahead,
  disabled,
  loadChildren,
  onSelectionChange,
  onExpandedChange,
  onFocusChange,
  id,
  className,
  ref,
  onFocusCapture,
  ...rest
}: TreeViewProps) {
  const generatedId = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const machineId = id ?? `q-tree-view-${generatedId}`;
  const callbacksRef = useRef({
    loadChildren,
    onSelectionChange,
    onExpandedChange,
    onFocusChange,
  });
  callbacksRef.current = {
    loadChildren,
    onSelectionChange,
    onExpandedChange,
    onFocusChange,
  };
  const [loaded, setLoaded] = useState<{
    [nodeId: string]: TreeViewNode[];
  }>({});
  const normalized = useMemo(
    () => normalizeTreeNodes(nodes ?? items ?? []),
    [nodes, items],
  );
  const effective = useMemo(
    () =>
      Object.keys(loaded).length > 0
        ? applyTreeChildren(normalized, loaded)
        : normalized,
    [normalized, loaded],
  );
  const handleChildrenLoaded = useCallback(
    (nodeId: string, children: TreeViewNode[]) => {
      setLoaded((prev) => ({ ...prev, [nodeId]: children }));
    },
    [],
  );
  const hasLoader = Boolean(loadChildren);
  const stableLoadChildren = useCallback(
    (node: TreeViewNode, signal: AbortSignal) => {
      const loader = callbacksRef.current.loadChildren;
      return loader ? loader(node, signal) : Promise.resolve([]);
    },
    [],
  );
  const machineProps = useMemo(
    () =>
      toTreeViewProps(
        {
          dir: dirProp,
          nodes: effective,
          selectedValue,
          defaultSelectedValue,
          expandedValue,
          defaultExpandedValue,
          focusedValue,
          defaultFocusedValue,
          selectionMode,
          expandOnClick,
          typeahead,
          disabled,
          loadChildren: hasLoader ? stableLoadChildren : undefined,
          onSelectionChange: (details) =>
            callbacksRef.current.onSelectionChange?.(details),
          onExpandedChange: (details) =>
            callbacksRef.current.onExpandedChange?.(details),
          onFocusChange: (details) =>
            callbacksRef.current.onFocusChange?.(details),
        },
        machineId,
        { onChildrenLoaded: handleChildrenLoaded },
      ),
    [
      effective,
      selectedValue,
      defaultSelectedValue,
      expandedValue,
      defaultExpandedValue,
      focusedValue,
      defaultFocusedValue,
      selectionMode,
      expandOnClick,
      typeahead,
      disabled,
      dirProp,
      machineId,
      hasLoader,
      stableLoadChildren,
      handleChildrenLoaded,
    ],
  );
  const service = useMachine(treeViewMachine, machineProps);
  const api = treeViewConnect(service, normalizeProps);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const apiRef = useRef<TreeViewApi | null>(null);
  apiRef.current = api;
  const serviceRef = useRef(service);
  serviceRef.current = service;
  const normalizedRef = useRef<TreeViewNode[]>(normalized);
  normalizedRef.current = normalized;
  const effectiveRef = useRef(effective);
  effectiveRef.current = effective;
  const lastFocusedRef = useRef<HTMLElement | null>(null);

  const setNodeChildren = useCallback(
    (nodeId: string, children: readonly TreeViewNode[]) => {
      // Validate the merged tree (duplicate ids are rejected) first.
      applyTreeChildren(normalizedRef.current, { [nodeId]: children });
      setLoaded((prev) => ({ ...prev, [nodeId]: [...children] }));
    },
    [],
  );

  useImperativeHandle(ref, () => {
    const el = (rootRef.current ??
      document.createElement("div")) as TreeViewHandle;
    const run = (method: keyof TreeViewHandleApi, args: unknown[]): void => {
      const current = apiRef.current;
      if (current) {
        runTreeViewHandle(
          current,
          effectiveRef.current,
          method,
          args,
          setNodeChildren,
          Boolean(disabled),
        );
      }
    };
    Object.assign(el, {
      focusNode: (nodeId: string) => run("focusNode", [nodeId]),
      expand: (value?: string | string[]) => run("expand", [value]),
      collapse: (value?: string | string[]) => run("collapse", [value]),
      select: (value?: string | string[]) => run("select", [value]),
      deselect: (value?: string | string[]) => run("deselect", [value]),
      setSelectedValue: (value: string[]) => run("setSelectedValue", [value]),
      setExpandedValue: (value: string[]) => run("setExpandedValue", [value]),
      getSelectedValue: (): string[] =>
        apiRef.current
          ? excludeDisabledTreeIds(
              [...apiRef.current.selectedValue],
              effectiveRef.current,
              Boolean(disabled),
            )
          : [],
      getExpandedValue: (): string[] =>
        apiRef.current ? [...apiRef.current.expandedValue] : [],
      getFocusedValue: (): string | null => {
        const focused = serviceRef.current.context.get("focusedValue") ?? null;
        return focused !== null &&
          excludeDisabledTreeIds(
            [focused],
            effectiveRef.current,
            Boolean(disabled),
          ).length > 0
          ? focused
          : null;
      },
      setNodeChildren: (nodeId: string, children: readonly TreeViewNode[]) =>
        setNodeChildren(nodeId, children),
    } satisfies TreeViewHandleApi);
    return el;
  });

  // Keep focus usable when collapse or deletion hides the focused node:
  // move focus to the nearest visible ancestor branch, else the first
  // remaining treeitem. Intentional focus outside the tree is untouched.
  useEffect(() => {
    const rootEl = rootRef.current;
    const tracked = lastFocusedRef.current;
    if (!rootEl || !tracked) return;
    const active = rootEl.ownerDocument.activeElement;
    if (active === tracked) return;
    if (
      tracked.isConnected &&
      rootEl.contains(tracked) &&
      tracked.offsetParent !== null
    ) {
      return;
    }
    if (active && rootEl.contains(active)) return;
    let scope: Element | null = tracked.closest(
      '[data-q-part="branchContent"]',
    );
    while (scope) {
      const control = scope.parentElement?.querySelector(
        ':scope > [data-q-part="branchControl"]',
      ) as HTMLElement | null;
      if (control && control.offsetParent !== null) {
        control.focus({ preventScroll: true });
        return;
      }
      scope =
        scope.parentElement?.closest('[data-q-part="branchContent"]') ?? null;
    }
    const first = rootEl.querySelector(
      '[data-q-part="tree"] [tabindex="0"], [data-q-part="branchControl"], [data-q-part="item"]',
    ) as HTMLElement | null;
    if (first) first.focus({ preventScroll: true });
  });

  const handleFocusCapture = (event: FocusEvent<HTMLDivElement>): void => {
    lastFocusedRef.current = event.target as HTMLElement;
    onFocusCapture?.(event);
  };

  const renderNode = (
    zagNode: TreeViewZagNode,
    indexPath: number[],
  ): ReactNode => {
    const state = api.getNodeState({ node: zagNode, indexPath });
    const branchProps = api.getBranchProps({ node: zagNode, indexPath });
    const branchControlProps = api.getBranchControlProps({
      node: zagNode,
      indexPath,
    });
    const branchTriggerProps = api.getBranchTriggerProps({
      node: zagNode,
      indexPath,
    });
    const itemProps = api.getItemProps({ node: zagNode, indexPath });
    const itemIndicatorProps = api.getItemIndicatorProps({
      node: zagNode,
      indexPath,
    });
    const itemTextProps = api.getItemTextProps({ node: zagNode, indexPath });
    if (state.isBranch) {
      return (
        <div
          key={state.value}
          {...branchProps}
          aria-selected={state.disabled ? false : state.selected}
          data-selected={state.disabled || !state.selected ? undefined : ""}
          data-q-part="branch"
          className="q-tree-view__branch"
        >
          <div
            {...branchControlProps}
            onFocus={(event) => {
              if (!state.disabled) branchControlProps.onFocus?.(event);
            }}
            onClick={(event) => {
              if (!state.disabled) branchControlProps.onClick?.(event);
            }}
            data-selected={state.disabled || !state.selected ? undefined : ""}
            data-q-part="branchControl"
            className="q-tree-view__branch-control"
          >
            <span
              {...branchTriggerProps}
              onClick={(event) => {
                if (!state.disabled) branchTriggerProps.onClick?.(event);
              }}
              aria-label={
                state.expanded
                  ? `Collapse ${zagNode.label}`
                  : `Expand ${zagNode.label}`
              }
              data-q-part="branchTrigger"
              className="q-tree-view__branch-trigger"
            >
              <span
                {...api.getBranchIndicatorProps({ node: zagNode, indexPath })}
                data-q-part="branchIndicator"
                className="q-tree-view__branch-indicator"
                aria-hidden="true"
              >
                {"›"}
              </span>
            </span>
            <span
              {...api.getBranchTextProps({ node: zagNode, indexPath })}
              data-q-part="branchText"
              className="q-tree-view__branch-text"
            >
              {zagNode.label}
            </span>
          </div>
          <div
            {...api.getBranchContentProps({ node: zagNode, indexPath })}
            data-q-part="branchContent"
            className="q-tree-view__branch-content"
          >
            <span
              {...api.getBranchIndentGuideProps({
                node: zagNode,
                indexPath,
              })}
              data-q-part="branchIndentGuide"
              className="q-tree-view__branch-guide"
              aria-hidden="true"
            />
            {(zagNode.children ?? []).map((child, index) =>
              renderNode(child, [...indexPath, index]),
            )}
          </div>
        </div>
      );
    }
    return (
      <div
        key={state.value}
        {...itemProps}
        onFocus={(event) => {
          if (!state.disabled) itemProps.onFocus?.(event);
        }}
        onClick={(event) => {
          if (!state.disabled) itemProps.onClick?.(event);
        }}
        aria-selected={state.disabled ? false : state.selected}
        aria-current={state.disabled || !state.selected ? undefined : "true"}
        data-selected={state.disabled || !state.selected ? undefined : ""}
        data-q-part="item"
        className="q-tree-view__item"
      >
        <span
          {...itemIndicatorProps}
          hidden={state.disabled ? true : !state.selected}
          data-selected={state.disabled || !state.selected ? undefined : ""}
          data-q-part="itemIndicator"
          className="q-tree-view__item-indicator"
        />
        <span
          {...itemTextProps}
          data-selected={state.disabled || !state.selected ? undefined : ""}
          data-q-part="itemText"
          className="q-tree-view__item-text"
        >
          {zagNode.label}
        </span>
      </div>
    );
  };

  const zagRoots = (api.collection.rootNode as TreeViewZagNode).children ?? [];
  const labelText = label && label.trim() !== "" ? label : "Tree View";
  const treeProps = api.getTreeProps();

  return (
    <div
      {...mergeProps(api.getRootProps(), rest)}
      ref={rootRef}
      id={machineId}
      className={cx("q-tree-view", className)}
      data-q-component="TreeView"
      data-q-part="root"
      data-disabled={disabled ? "" : undefined}
      onFocusCapture={handleFocusCapture}
    >
      <div
        {...api.getLabelProps()}
        data-q-part="label"
        className="q-tree-view__label"
      >
        {labelText}
      </div>
      <div
        {...treeProps}
        onKeyDown={(event) => {
          const target = event.target as Element | null;
          const nodeEl = target?.closest?.(
            '[data-part="item"], [data-part="branch-control"]',
          );
          if (
            nodeEl?.hasAttribute("data-disabled") &&
            isTreeDisabledActivationKey(event.key, event.ctrlKey, event.metaKey)
          ) {
            event.preventDefault();
            return;
          }
          treeProps.onKeyDown?.(event);
        }}
        data-q-part="tree"
        className="q-tree-view__tree"
        aria-disabled={disabled ? true : undefined}
      >
        {zagRoots.map((node, index) => renderNode(node, [index]))}
      </div>
    </div>
  );
}
