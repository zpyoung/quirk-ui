import * as treeView from "@zag-js/tree-view";
import { spec } from "../contract";

/** The Zag tree-view machine, shared by the React and vanilla adapters. */
export const treeViewMachine: typeof treeView.machine = treeView.machine;
/** Connect fn producing root/tree/branch/item props for a tree service. */
export const treeViewConnect = treeView.connect;
export type TreeViewMachineProps = treeView.Props;
export type TreeViewService = treeView.Service;
export type TreeViewApi = treeView.Api;

/** One normalized tree node: stable id, label, child refs and disabled state. */
export interface TreeViewNode {
  id: string;
  label: string;
  disabled?: boolean;
  /** Branch whose children are loaded externally (see loadChildren). */
  lazy?: boolean;
  /** Declared child count for a lazy branch (defaults to 1 when lazy). */
  childrenCount?: number;
  children?: TreeViewNode[];
}

/** Node input accepted from consumers; value is an alias for id. */
export interface TreeViewNodeInput {
  id?: string;
  value?: string;
  label?: string;
  disabled?: boolean;
  lazy?: boolean;
  childrenCount?: number;
  children?: readonly TreeViewNodeInput[];
}

export type TreeViewSelectionMode = "single" | "multiple";

export interface TreeViewSelectionChangeDetails {
  selectedValue: string[];
  focusedValue: string | null;
}
export interface TreeViewExpandedChangeDetails {
  expandedValue: string[];
  focusedValue: string | null;
}
export interface TreeViewFocusChangeDetails {
  focusedValue: string | null;
}

/** Load children for a lazy branch; resolves to the branch's new children. */
export type TreeViewLoadChildren = (
  node: TreeViewNode,
  signal: AbortSignal,
) => Promise<readonly TreeViewNodeInput[]>;

/**
 * Shared tree options for both adapters. Selection is distinct from
 * roving focus: selectedValue/defaultSelectedValue name the selected
 * nodes, focusedValue/defaultFocusedValue name the keyboard focus.
 */
export interface TreeViewOptions {
  id?: string;
  label?: string;
  dir?: "ltr" | "rtl";
  nodes?: readonly TreeViewNodeInput[];
  /** Alias for nodes. */
  items?: readonly TreeViewNodeInput[];
  selectedValue?: string[];
  defaultSelectedValue?: string[];
  expandedValue?: string[];
  defaultExpandedValue?: string[];
  focusedValue?: string | null;
  defaultFocusedValue?: string | null;
  selectionMode?: TreeViewSelectionMode;
  expandOnClick?: boolean;
  typeahead?: boolean;
  disabled?: boolean;
  loadChildren?: TreeViewLoadChildren;
  onSelectionChange?: (details: TreeViewSelectionChangeDetails) => void;
  onExpandedChange?: (details: TreeViewExpandedChangeDetails) => void;
  onFocusChange?: (details: TreeViewFocusChangeDetails) => void;
  className?: string;
}

/** Node shape consumed by the Zag collection (value/label/children). */
export interface TreeViewZagNode {
  value: string;
  label: string;
  disabled?: boolean;
  children?: TreeViewZagNode[];
  childrenCount?: number;
}

/** One flattened node with its depth and paths. */
export interface FlatTreeNodeEntry {
  node: TreeViewNode;
  depth: number;
  indexPath: number[];
  valuePath: string[];
}

function fail(message: string): never {
  throw new Error(`[quirk-tree] ${message}`);
}

function nodeId(input: TreeViewNodeInput): string {
  const id = input.id ?? input.value;
  if (typeof id !== "string" || id.trim() === "") {
    fail("every tree node needs a non-empty string id");
  }
  return id;
}

function normalizeNode(
  input: TreeViewNodeInput,
  seen: { [id: string]: boolean },
): TreeViewNode {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    fail("every tree node must be an object with an id");
  }
  const id = nodeId(input);
  if (seen[id]) fail(`duplicate node id "${id}"`);
  seen[id] = true;
  const node: TreeViewNode = {
    id,
    label:
      typeof input.label === "string" && input.label !== "" ? input.label : id,
  };
  if (input.disabled) node.disabled = true;
  if (input.lazy) node.lazy = true;
  if (input.childrenCount !== undefined) {
    const count = input.childrenCount;
    if (
      typeof count !== "number" ||
      !Number.isFinite(count) ||
      count < 0 ||
      Math.floor(count) !== count
    ) {
      fail(`node "${id}" has an invalid childrenCount`);
    }
    node.childrenCount = count;
  }
  if (input.children !== undefined) {
    if (!Array.isArray(input.children)) {
      fail(`node "${id}" children must be an array`);
    }
    node.children = input.children.map((child) => normalizeNode(child, seen));
  }
  return node;
}

/**
 * Validate and deep-copy a node collection. Labels default to the id,
 * disabled/lazy flags are preserved, and duplicate ids anywhere in the
 * tree (including nested) are rejected.
 */
export function normalizeTreeNodes(
  input: readonly TreeViewNodeInput[] | null | undefined,
): TreeViewNode[] {
  if (input === undefined || input === null) return [];
  if (!Array.isArray(input)) fail("nodes must be an array");
  const seen: { [id: string]: boolean } = {};
  return input.map((node) => normalizeNode(node, seen));
}

/** Flatten normalized nodes in document order with depth and paths. */
export function flattenTreeNodes(
  input: readonly TreeViewNodeInput[],
): FlatTreeNodeEntry[] {
  const out: FlatTreeNodeEntry[] = [];
  const walk = (
    nodes: TreeViewNode[],
    indexPrefix: number[],
    valuePrefix: string[],
  ): void => {
    nodes.forEach((node, index) => {
      const indexPath = [...indexPrefix, index];
      const valuePath = [...valuePrefix, node.id];
      out.push({ node, depth: indexPath.length, indexPath, valuePath });
      if (node.children) walk(node.children, indexPath, valuePath);
    });
  };
  walk(normalizeTreeNodes(input), [], []);
  return out;
}

/** All node ids in document order. */
export function treeNodeIds(input: readonly TreeViewNodeInput[]): string[] {
  return flattenTreeNodes(input).map((entry) => entry.node.id);
}

/** Find a normalized node by id, or undefined when absent. */
export function findTreeNode(
  input: readonly TreeViewNodeInput[],
  id: string,
): TreeViewNode | undefined {
  return flattenTreeNodes(input).find((entry) => entry.node.id === id)?.node;
}

/** Ancestor ids of a node (excluding the node itself), root first. */
export function treeAncestorIds(
  input: readonly TreeViewNodeInput[],
  id: string,
): string[] {
  const entry = flattenTreeNodes(input).find((e) => e.node.id === id);
  return entry ? entry.valuePath.slice(0, -1) : [];
}

/**
 * Replace the children of lazy (or still childless) branches with
 * externally loaded children. Consumer-supplied children always win.
 * The merged tree is revalidated, so loaded ids that collide with
 * existing nodes are rejected.
 */
export function applyTreeChildren(
  input: readonly TreeViewNodeInput[],
  loaded: { [id: string]: readonly TreeViewNodeInput[] },
): TreeViewNode[] {
  const normalized = normalizeTreeNodes(input);
  const replaced: TreeViewNode[] = normalized.map((node) => {
    const children = loaded[node.id];
    if (children !== undefined && (node.lazy || !node.children?.length)) {
      return {
        ...node,
        lazy: undefined,
        children: normalizeTreeNodes(children),
      };
    }
    if (node.children) {
      return { ...node, children: applyTreeChildren(node.children, loaded) };
    }
    return node;
  });
  return normalizeTreeNodes(replaced);
}

/** Map a normalized node to the shape the Zag collection consumes. */
export function toZagTreeNode(
  node: TreeViewNode,
  forceDisabled = false,
): TreeViewZagNode {
  const zag: TreeViewZagNode = { value: node.id, label: node.label };
  if (forceDisabled || node.disabled) zag.disabled = true;
  if (node.children) {
    zag.children = node.children.map((child) =>
      toZagTreeNode(child, forceDisabled),
    );
  }
  if (node.lazy && !node.children?.length) {
    zag.childrenCount = node.childrenCount ?? 1;
  } else if (node.childrenCount !== undefined) {
    zag.childrenCount = node.childrenCount;
  }
  return zag;
}

/** Map normalized nodes to Zag collection nodes. */
export function toZagTreeNodes(
  nodes: readonly TreeViewNode[],
  forceDisabled = false,
): TreeViewZagNode[] {
  return nodes.map((node) => toZagTreeNode(node, forceDisabled));
}

/** Back-convert a Zag collection node to the public normalized shape. */
export function zagTreeNodeToTreeNode(zag: TreeViewZagNode): TreeViewNode {
  const node: TreeViewNode = { id: zag.value, label: zag.label || zag.value };
  if (zag.disabled) node.disabled = true;
  if (zag.children) {
    node.children = zag.children.map(zagTreeNodeToTreeNode);
  } else if (zag.childrenCount !== undefined) {
    node.lazy = true;
    node.childrenCount = zag.childrenCount;
  }
  return node;
}

/** Public nodes currently held by a Zag tree collection. */
export function treeNodesFromCollection(collection: {
  rootNode: TreeViewZagNode;
}): TreeViewNode[] {
  return (collection.rootNode.children ?? []).map(zagTreeNodeToTreeNode);
}

/** Zag collection type returned by {@link treeCollection} (portable alias). */
export type TreeViewCollection = NonNullable<
  treeView.Props<TreeViewZagNode>["collection"]
>;

/** Build the Zag collection for a normalized node list. */
export function treeCollection(
  input: readonly TreeViewNodeInput[],
  forceDisabled = false,
): TreeViewCollection {
  const nodes = normalizeTreeNodes(input);
  return treeView.collection({
    rootNode: {
      value: "__root",
      label: "",
      children: toZagTreeNodes(nodes, forceDisabled),
    } as TreeViewZagNode,
  });
}

export interface TreeViewMachineHandlers {
  /** Internal: adapters store asynchronously loaded children here. */
  onChildrenLoaded?: (id: string, children: TreeViewNode[]) => void;
}

function hasLazyBranch(nodes: TreeViewNode[]): boolean {
  return nodes.some(
    (node) =>
      node.lazy || (node.children ? hasLazyBranch(node.children) : false),
  );
}

function pruneIds(
  ids: string[] | undefined,
  known: { [id: string]: boolean },
  keepUnknown: boolean,
  disabled?: { [id: string]: boolean },
): string[] | undefined {
  if (ids === undefined) return undefined;
  const out: string[] = [];
  for (const id of ids) {
    if (
      typeof id === "string" &&
      (keepUnknown || known[id]) &&
      !(disabled && disabled[id]) &&
      !out.includes(id)
    ) {
      out.push(id);
    }
  }
  return out;
}

function disabledTreeIds(
  nodes: readonly TreeViewNode[],
  forceDisabled = false,
): { [id: string]: boolean } {
  const out: { [id: string]: boolean } = {};
  const walk = (list: readonly TreeViewNode[]): void => {
    for (const node of list) {
      if (forceDisabled || node.disabled) out[node.id] = true;
      if (node.children) walk(node.children);
    }
  };
  walk(nodes);
  return out;
}

/**
 * The given ids with every disabled node removed. A disabled node must
 * never be reported as selected or focused, however the value arrived
 * (props, an update, or an imperative call).
 */
export function excludeDisabledTreeIds(
  ids: readonly string[],
  nodes: readonly TreeViewNodeInput[],
  forceDisabled = false,
): string[] {
  const disabled = disabledTreeIds(normalizeTreeNodes(nodes), forceDisabled);
  return ids.filter((id) => !disabled[id]);
}

/**
 * Keys that activate a tree node (select, expand/collapse, rename, or
 * select-all) and so must be refused on a disabled node. The Zag tree
 * keydown handler guards on `dataset.disabled`, which is the empty
 * string for a disabled node and therefore never fires; adapters use
 * this check (on the attribute's presence) before delegating to it.
 * Navigation keys (arrows up/down, Home, End, typeahead) are allowed so
 * focus can always move away from a disabled node.
 */
export function isTreeDisabledActivationKey(
  key: string,
  ctrlKey = false,
  metaKey = false,
): boolean {
  if ((ctrlKey || metaKey) && (key === "a" || key === "A")) return true;
  return (
    key === "Enter" ||
    key === " " ||
    key === "Spacebar" ||
    key === "ArrowLeft" ||
    key === "ArrowRight" ||
    key === "*" ||
    key === "F2"
  );
}

/**
 * Map shared tree options to Zag machine props (assumes a machine id is
 * supplied by the adapter). Controlled and default values are pruned to
 * ids present in the current nodes, unless a lazy branch may still load
 * them. Selection, expansion and focus changes are reported as plain
 * JSON-safe details; focused and selected values stay independent.
 */
export function toTreeViewProps(
  options: TreeViewOptions,
  id?: string,
  handlers?: TreeViewMachineHandlers,
): TreeViewMachineProps & { id?: string } {
  const normalized = normalizeTreeNodes(options.nodes ?? options.items ?? []);
  const forceDisabled = Boolean(options.disabled);
  const collection = treeView.collection({
    rootNode: {
      value: "__root",
      label: "",
      children: toZagTreeNodes(normalized, forceDisabled),
    } as TreeViewZagNode,
  });
  const known: { [id: string]: boolean } = {};
  for (const nodeIdValue of flattenTreeNodes(normalized)) {
    known[nodeIdValue.node.id] = true;
  }
  const keepUnknown = hasLazyBranch(normalized);
  const disabledIds = disabledTreeIds(normalized, forceDisabled);
  const focusedValue =
    options.focusedValue === undefined
      ? undefined
      : options.focusedValue !== null &&
          (disabledIds[options.focusedValue] ||
            (!keepUnknown && !known[options.focusedValue]))
        ? null
        : options.focusedValue;
  const defaultFocusedValue =
    options.defaultFocusedValue === undefined
      ? undefined
      : options.defaultFocusedValue !== null &&
          (disabledIds[options.defaultFocusedValue] ||
            (!keepUnknown && !known[options.defaultFocusedValue]))
        ? null
        : options.defaultFocusedValue;
  const loadChildren = options.loadChildren
    ? async (details: {
        node: TreeViewZagNode;
        signal: AbortSignal;
      }): Promise<TreeViewZagNode[]> => {
        const branch = zagTreeNodeToTreeNode(details.node);
        const raw = await options.loadChildren!(branch, details.signal);
        const children = normalizeTreeNodes(raw ?? []);
        // Reject ids that collide with nodes outside the loaded branch.
        applyTreeChildren(treeNodesFromCollection(collection), {
          [branch.id]: children,
        });
        handlers?.onChildrenLoaded?.(branch.id, children);
        return toZagTreeNodes(children, forceDisabled);
      }
    : undefined;
  return {
    id,
    dir: options.dir,
    collection,
    selectionMode: options.selectionMode ?? "single",
    expandOnClick: options.expandOnClick ?? true,
    typeahead: options.typeahead ?? true,
    expandedValue: pruneIds(options.expandedValue, known, keepUnknown),
    defaultExpandedValue: pruneIds(
      options.defaultExpandedValue,
      known,
      keepUnknown,
    ),
    selectedValue: pruneIds(
      options.selectedValue,
      known,
      keepUnknown,
      disabledIds,
    ),
    defaultSelectedValue: pruneIds(
      options.defaultSelectedValue,
      known,
      keepUnknown,
      disabledIds,
    ),
    focusedValue,
    defaultFocusedValue,
    loadChildren,
    onExpandedChange: (details) => {
      options.onExpandedChange?.({
        expandedValue: [...details.expandedValue],
        focusedValue: details.focusedValue ?? null,
      });
    },
    onSelectionChange: (details) => {
      options.onSelectionChange?.({
        selectedValue: details.selectedValue.filter((id) => !disabledIds[id]),
        focusedValue:
          details.focusedValue != null && disabledIds[details.focusedValue]
            ? null
            : (details.focusedValue ?? null),
      });
    },
    onFocusChange: (details) => {
      options.onFocusChange?.({
        focusedValue:
          details.focusedValue != null && disabledIds[details.focusedValue]
            ? null
            : (details.focusedValue ?? null),
      });
    },
  } as TreeViewMachineProps & { id?: string };
}

/** Imperative operations shared by the React ref and the vanilla handle. */
export interface TreeViewHandleApi {
  focusNode(id: string): void;
  expand(value?: string | string[]): void;
  collapse(value?: string | string[]): void;
  select(value?: string | string[]): void;
  deselect(value?: string | string[]): void;
  setSelectedValue(value: string[]): void;
  setExpandedValue(value: string[]): void;
  getSelectedValue(): string[];
  getExpandedValue(): string[];
  getFocusedValue(): string | null;
  setNodeChildren(id: string, children: readonly TreeViewNodeInput[]): void;
}

function toValueArray(value?: string | string[]): string[] | undefined {
  if (value === undefined) return undefined;
  return Array.isArray(value) ? [...value] : [value];
}

/** Run an imperative operation on a Zag tree api (shared helper). */
export function runTreeViewHandle(
  api: TreeViewApi,
  normalized: readonly TreeViewNodeInput[],
  method: keyof TreeViewHandleApi,
  args: unknown[],
  setNodeChildren: (id: string, children: TreeViewNode[]) => void,
  forceDisabled = false,
): void {
  const disabledIds = disabledTreeIds(
    normalizeTreeNodes(normalized),
    forceDisabled,
  );
  switch (method) {
    case "expand":
      api.expand(toValueArray(args[0] as string | string[] | undefined));
      return;
    case "collapse":
      api.collapse(toValueArray(args[0] as string | string[] | undefined));
      return;
    case "select": {
      const values = toValueArray(args[0] as string | string[] | undefined);
      api.select(values?.filter((id) => !disabledIds[id]));
      return;
    }
    case "deselect":
      api.deselect(toValueArray(args[0] as string | string[] | undefined));
      return;
    case "setSelectedValue":
      api.setSelectedValue(
        [...(args[0] as string[])].filter((id) => !disabledIds[id]),
      );
      return;
    case "setExpandedValue":
      api.setExpandedValue([...(args[0] as string[])]);
      return;
    case "focusNode": {
      const id = args[0] as string;
      if (forceDisabled || findTreeNode(normalized, id)?.disabled) return;
      const ancestors = treeAncestorIds(normalized, id);
      if (!findTreeNode(normalized, id)) return;
      if (ancestors.length > 0) {
        api.setExpandedValue([
          ...new Set([...api.expandedValue, ...ancestors]),
        ]);
        // The expanded branches render on the next frame; focus after.
        if (typeof requestAnimationFrame === "function") {
          requestAnimationFrame(() => api.focus(id));
        } else {
          api.focus(id);
        }
        return;
      }
      api.focus(id);
      return;
    }
    case "setNodeChildren":
      setNodeChildren(
        args[0] as string,
        normalizeTreeNodes(args[1] as readonly TreeViewNodeInput[]),
      );
      return;
    default:
      return;
  }
}

const treeTokens = [
  "--accent",
  "--ink",
  "--muted",
  "--line",
  "--surface",
  "--subtle",
  "--radius",
  "--focus-ring",
  "--tree-view-indent",
] as const;

export const treeSpecs = [
  spec({
    name: "TreeView",
    description:
      "Normalized dynamic tree view (div.q-tree-view) built on the Zag tree-view machine: roving focus, expansion, typeahead, single or multiple selection, controlled expansion and externally or asynchronously loaded children. Selected and focused nodes are tracked separately.",
    parts: [
      "root",
      "label",
      "tree",
      "branch",
      "branchControl",
      "branchTrigger",
      "branchIndicator",
      "branchText",
      "branchContent",
      "branchIndentGuide",
      "item",
      "itemIndicator",
      "itemText",
    ],
    props: {
      id: "string; root/tree machine scope id; generated when omitted",
      label:
        "string; accessible tree label rendered above the tree (default 'Tree View')",
      dir: "'ltr'|'rtl'; text direction, flips horizontal arrow keys",
      nodes:
        "TreeViewNode[]; normalized nodes {id,label,disabled?,lazy?,childrenCount?,children?}. Duplicate or empty ids are rejected. JSON examples use this shape verbatim.",
      items: "TreeViewNode[]; alias for nodes",
      selectedValue: "string[]; controlled selected node ids",
      defaultSelectedValue: "string[]; initial selected ids when uncontrolled",
      expandedValue: "string[]; controlled expanded branch ids",
      defaultExpandedValue: "string[]; initial expanded ids when uncontrolled",
      focusedValue:
        "string|null; controlled focused node id (independent of selection)",
      defaultFocusedValue: "string|null; initial focused id when uncontrolled",
      selectionMode:
        "'single'|'multiple'; selection cardinality (default 'single')",
      expandOnClick: "boolean; clicking a branch toggles it (default true)",
      typeahead: "boolean; printable-key typeahead navigation (default true)",
      disabled: "boolean; disables every node and marks the root data-disabled",
      loadChildren:
        "function(node,signal) returning a promise of TreeViewNode[]; loads children for lazy branches",
      onSelectionChange:
        "function({selectedValue,focusedValue}); called on user selection changes only",
      onExpandedChange:
        "function({expandedValue,focusedValue}); called on user expansion changes only",
      onFocusChange:
        "function({focusedValue}); called when keyboard focus moves between nodes",
      className: "string; extra classes on the root",
    },
    defaults: {
      label: "Tree View",
      selectionMode: "single",
      expandOnClick: true,
      typeahead: true,
      disabled: false,
    },
    states: ["open", "closed", "selected", "focused", "disabled", "loading"],
    events: {
      selectionChange:
        "Detail {selectedValue:string[],focusedValue:string|null}; React onSelectionChange, vanilla q:selectionChange. External updates emit nothing.",
      expandedChange:
        "Detail {expandedValue:string[],focusedValue:string|null}; React onExpandedChange, vanilla q:expandedChange.",
      focusChange:
        "Detail {focusedValue:string|null}; React onFocusChange, vanilla q:focusChange.",
    },
    methods: [
      "focusNode",
      "expand",
      "collapse",
      "select",
      "deselect",
      "setSelectedValue",
      "setExpandedValue",
      "getSelectedValue",
      "getExpandedValue",
      "getFocusedValue",
      "setNodeChildren",
    ],
    accessibility:
      "role=tree labelled by the rendered label; the branch and item parts are the treeitems and expose aria-level, aria-selected (always present, including on disabled treeitems), aria-expanded on branches and aria-disabled, while branchControl inside a branch is the roving-focus button. Roving tabindex: ArrowUp/Down move, ArrowRight expands or enters a branch, ArrowLeft collapses or exits, Home/End jump, printable keys typeahead, Enter/Space select. Focus is tracked separately from selection (aria-current on selected items).",
    form: "none; the tree is not a native form control and submits nothing. Selection is exposed through callbacks and events.",
    tokens: [...treeTokens],
    preferences: ["density", "connectors"],
    example: {
      label: "Files",
      selectionMode: "single",
      defaultExpandedValue: ["documents", "reports"],
      defaultSelectedValue: ["q1"],
      nodes: [
        {
          id: "documents",
          label: "Documents",
          children: [
            {
              id: "reports",
              label: "Reports",
              children: [
                { id: "q1", label: "Quarter one report" },
                { id: "archive", label: "Archive", disabled: true },
              ],
            },
            { id: "budget", label: "Budget 2026" },
          ],
        },
        {
          id: "photos",
          label: "Photos",
          children: [{ id: "launch", label: "Launch day" }],
        },
        { id: "readme", label: "Read me" },
      ],
    },
  }),
];
