import * as menu from "@zag-js/menu";
import { spec } from "../contract";

/** The Zag menu machine, shared by the React and vanilla adapters. */
export const menuMachine: typeof menu.machine = menu.machine;
/** Connect fn producing trigger/positioner/content/item/group props. */
export const menuConnect = menu.connect;
export type MenuMachineProps = menu.Props;
export type MenuService = menu.Service;
export type MenuApi = menu.Api;
export type MenuMachine = menu.Machine;

export interface MenuActionItem {
  id: string;
  label: string;
  type?: "item";
  disabled?: boolean;
  closeOnSelect?: boolean;
  valueText?: string;
}
export interface MenuCheckboxItem {
  id: string;
  label: string;
  type: "checkbox";
  checked?: boolean;
  defaultChecked?: boolean;
  disabled?: boolean;
  closeOnSelect?: boolean;
  valueText?: string;
}
export interface MenuRadioItem {
  id: string;
  label: string;
  type: "radio";
  group?: string;
  checked?: boolean;
  defaultChecked?: boolean;
  disabled?: boolean;
  closeOnSelect?: boolean;
  valueText?: string;
}
export interface MenuSubmenuItem {
  id: string;
  label: string;
  type: "submenu";
  disabled?: boolean;
  items: readonly MenuNode[];
}
export interface MenuSeparatorItem {
  type: "separator";
  id?: string;
}
export interface MenuGroupItem {
  type: "group";
  id?: string;
  label?: string;
  items: readonly MenuNode[];
}
export type MenuNode =
  | MenuActionItem
  | MenuCheckboxItem
  | MenuRadioItem
  | MenuSubmenuItem
  | MenuSeparatorItem
  | MenuGroupItem;
export type MenuItem = MenuNode;

export interface MenuCheckedChange {
  id: string;
  checked: boolean;
  checkedItems: string[];
}

export interface ResolvedMenuItem {
  id: string;
  label: string;
  kind: "item" | "checkbox" | "radio" | "submenu";
  disabled: boolean;
  closeOnSelect: boolean;
  groupKey?: string;
}

export interface MenuIndex {
  byId: Map<string, ResolvedMenuItem>;
}

export function createMenuIndex(
  items: readonly MenuNode[],
  rootCloseOnSelect?: boolean,
): MenuIndex {
  const byId = new Map<string, ResolvedMenuItem>();
  let groupSeq = 0;
  const walk = (
    nodes: readonly MenuNode[],
    groupKey: string | undefined,
  ): void => {
    if (!Array.isArray(nodes)) throw new Error("Menu: items must be an array.");
    for (const node of nodes) {
      const kind = nodeKind(node);
      if (kind === "separator") continue;
      if (kind === "group") {
        const group = node as MenuGroupItem;
        groupSeq += 1;
        walk(group.items ?? [], group.id ?? `group-${groupSeq}`);
        continue;
      }
      const item = node as
        MenuActionItem | MenuCheckboxItem | MenuRadioItem | MenuSubmenuItem;
      if (!item.id || !item.label)
        throw new Error("Menu: every item needs a non-empty id and label.");
      if (byId.has(item.id))
        throw new Error(`Menu: duplicate item id "${item.id}".`);
      if (kind === "submenu" && !Array.isArray((item as MenuSubmenuItem).items))
        throw new Error(`Menu: submenu "${item.id}" needs an items array.`);
      const itemCloseOnSelect =
        kind === "submenu"
          ? undefined
          : (item as MenuActionItem | MenuCheckboxItem | MenuRadioItem)
              .closeOnSelect;
      const resolvedClose =
        itemCloseOnSelect ??
        (kind === "item"
          ? (rootCloseOnSelect ?? true)
          : kind === "submenu"
            ? false
            : (rootCloseOnSelect ?? false));
      const resolved: ResolvedMenuItem = {
        id: item.id,
        label: item.label,
        kind,
        disabled: Boolean(item.disabled),
        closeOnSelect: resolvedClose,
        ...(kind === "radio"
          ? {
              groupKey:
                (item as MenuRadioItem).group ?? groupKey ?? ROOT_RADIO_GROUP,
            }
          : {}),
      };
      byId.set(item.id, resolved);
      if (kind === "submenu") walk((item as MenuSubmenuItem).items, undefined);
    }
  };
  walk(items ?? [], undefined);
  return { byId };
}

export interface MenuOptions {
  id?: string;
  trigger: string;
  label?: string;
  items: readonly MenuNode[];
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  onSelect?: (id: string) => void;
  checkedItems?: readonly string[];
  defaultCheckedItems?: readonly string[];
  onCheckedChange?: (detail: MenuCheckedChange) => void;
  closeOnSelect?: boolean;
  loopFocus?: boolean;
  typeahead?: boolean;
  disabled?: boolean;
  dir?: "ltr" | "rtl";
  className?: string;
}

const ROOT_RADIO_GROUP = "root-radio";

function nodeKind(
  node: MenuNode,
): ResolvedMenuItem["kind"] | "separator" | "group" {
  if (node.type === "separator") return "separator";
  if (node.type === "group") return "group";
  if (
    node.type === "submenu" ||
    node.type === "checkbox" ||
    node.type === "radio"
  )
    return node.type;
  return "item";
}

/** Stable Zag group id for a group node: explicit id, else `group-N` by render order. */
export function menuGroupId(node: MenuGroupItem, seq: number): string {
  return node.id ?? `group-${seq}`;
}

function walkOptions(
  nodes: readonly MenuNode[],
  groupKey: string | undefined,
  seq: { n: number },
  visit: (
    node: MenuCheckboxItem | MenuRadioItem,
    groupKey: string | undefined,
  ) => void,
): void {
  for (const node of nodes ?? []) {
    const kind = nodeKind(node);
    if (kind === "group") {
      seq.n += 1;
      walkOptions(
        (node as MenuGroupItem).items ?? [],
        (node as MenuGroupItem).id ?? `group-${seq.n}`,
        seq,
        visit,
      );
    } else if (kind === "submenu") {
      walkOptions((node as MenuSubmenuItem).items ?? [], undefined, seq, visit);
    } else if (kind === "checkbox" || kind === "radio") {
      visit(node as MenuCheckboxItem | MenuRadioItem, groupKey);
    }
  }
}

/** Checked ids from per-item `defaultChecked` (radio groups keep the last). */
export function initialMenuCheckedItems(items: readonly MenuNode[]): string[] {
  const picked: string[] = [];
  walkOptions(items, undefined, { n: 0 }, (node, groupKey) => {
    if (node.defaultChecked !== true) return;
    if (node.type === "radio") {
      const key = node.group ?? groupKey ?? ROOT_RADIO_GROUP;
      for (let i = picked.length - 1; i >= 0; i -= 1) {
        const other = picked[i];
        if (menuRadioGroupOf(items, other) === key) picked.splice(i, 1);
      }
    }
    picked.push(node.id);
  });
  return picked;
}

function menuRadioGroupOf(
  items: readonly MenuNode[],
  id: string,
): string | undefined {
  let found: string | undefined;
  walkOptions(items, undefined, { n: 0 }, (node, groupKey) => {
    if (node.id === id)
      found =
        node.type === "radio"
          ? (node.group ?? groupKey ?? ROOT_RADIO_GROUP)
          : (groupKey ?? ROOT_RADIO_GROUP);
  });
  return found;
}

/** True when any option item carries an explicit `checked` (per-item controlled). */
export function hasControlledMenuChecked(items: readonly MenuNode[]): boolean {
  let found = false;
  walkOptions(items, undefined, { n: 0 }, (node) => {
    if (node.checked !== undefined) found = true;
  });
  return found;
}

/** Checked ids derived from per-item `checked` values. */
export function derivedMenuCheckedItems(items: readonly MenuNode[]): string[] {
  const ids: string[] = [];
  walkOptions(items, undefined, { n: 0 }, (node) => {
    if (node.checked === true) ids.push(node.id);
  });
  return ids;
}

/**
 * Effective checked ids: controlled `checkedItems` wins, then per-item
 * `checked` fields, then the adapter's uncontrolled internal state.
 */
export function resolveMenuCheckedItems(
  items: readonly MenuNode[],
  checkedItems: readonly string[] | undefined,
  internal: readonly string[],
): string[] {
  if (checkedItems !== undefined) return [...checkedItems];
  if (hasControlledMenuChecked(items)) return derivedMenuCheckedItems(items);
  return [...internal];
}

/** Next checked state after activating an option item. */
export function nextMenuChecked(
  current: readonly string[],
  item: ResolvedMenuItem,
): MenuCheckedChange {
  let next: string[];
  if (item.kind === "radio") {
    next = current.filter((id) => id !== item.id);
    next.push(item.id);
  } else if (current.includes(item.id)) {
    next = current.filter((id) => id !== item.id);
  } else {
    next = [...current, item.id];
  }
  return { id: item.id, checked: next.includes(item.id), checkedItems: next };
}

/** Radio exclusivity needs the groupmates; adapters pre-filter via the index. */
export function nextMenuCheckedFor(
  current: readonly string[],
  item: ResolvedMenuItem,
  index: MenuIndex,
): MenuCheckedChange {
  if (item.kind !== "radio") return nextMenuChecked(current, item);
  const groupmates = new Set(
    [...index.byId.values()]
      .filter((o) => o.kind === "radio" && o.groupKey === item.groupKey)
      .map((o) => o.id),
  );
  const kept = current.filter((id) => !groupmates.has(id));
  return nextMenuChecked(kept, item);
}

/** Submenu placement: opens toward the reading direction. */
export function menuSubmenuPlacement(dir: string | undefined): string {
  return dir === "rtl" ? "left-start" : "right-start";
}

/** Physical arrow key that closes an open submenu (reading-direction aware). */
export function menuCloseArrowKey(dir: string | undefined): string {
  return dir === "rtl" ? "ArrowRight" : "ArrowLeft";
}

const menuItemProps = {
  type: "'item'|'checkbox'|'radio'|'submenu'; item kind (default 'item')",
} as const;

export const menuSpecs = [
  spec({
    name: "Menu",
    description:
      "Dropdown menu built on the Zag menu machine: trigger button, positioned menu content, action items, checkbox and radio option items, groups, separators and nested submenus with full keyboard navigation (arrows, Home, End, typeahead, Enter/Space, Escape) and RTL submenu placement. Action activation and checkbox/radio form selection are separate events.",
    parts: [
      "root",
      "trigger",
      "trigger-indicator",
      "positioner",
      "content",
      "item",
      "item-text",
      "item-indicator",
      "separator",
      "group",
      "group-label",
    ],
    props: {
      trigger: "string; trigger button text and accessible name",
      label:
        "string; aria-label for the menu content (defaults to the trigger text); an item's label is its visible item text and typeahead text",
      items:
        "array of item nodes: {id,label,type?,disabled?,closeOnSelect?} actions, {type:'checkbox'|'radio',checked?,defaultChecked?,group?} options, {type:'submenu',items} nested items, {type:'group',id?,label?,items} groups and {type:'separator'} separators",
      open: "boolean; controlled open state",
      defaultOpen: "boolean; initial open state when uncontrolled",
      closeOnSelect:
        "boolean; default close behaviour for action items (default true); a per-item closeOnSelect overrides this (actions default true, options default false)",
      loopFocus: "boolean; wrap arrow navigation at the ends (default false)",
      typeahead: "boolean; printable-key typeahead navigation (default true)",
      dir: "'ltr'|'rtl'; text direction, flips submenu placement and arrow keys",
      disabled:
        "boolean; disables the trigger; a disabled item cannot be highlighted, activated or typeahead-matched",
      checkedItems:
        "string[]; controlled ids of currently checked checkbox/radio items",
      defaultCheckedItems:
        "string[]; initial checked ids when neither checkedItems nor per-item checked is used",
      id: "string; machine id scoping every element id; generated when omitted; an item's id is its stable item id, also the value reported by select/checkedChange",
      className: "string; extra classes on the root",
      ...menuItemProps,
    },
    defaults: {
      closeOnSelect: true,
      loopFocus: false,
      typeahead: true,
      dir: "ltr",
      disabled: false,
    },
    slots: ["trigger", "items", "submenu"],
    states: [
      "open",
      "closed",
      "highlighted",
      "disabled",
      "checked",
      "unchecked",
    ],
    events: {
      select:
        "string; id of the activated action item, exactly once per activation",
      openChange: "boolean; menu open state after opening or closing",
      checkedChange:
        "{id:string,checked:boolean,checkedItems:string[]}; checkbox toggled or radio selected (never fired together with select)",
    },
    methods: ["open", "close", "setOpen", "getOpen"],
    accessibility:
      "Trigger is a button with aria-haspopup=menu, aria-expanded and aria-controls. Content has role=menu, aria-activedescendant tracking the highlighted item and is labelled by the trigger (or label). Items are menuitem/menuitemcheckbox/menuitemradio with aria-checked on options; disabled items carry aria-disabled and are skipped by arrows and typeahead. Groups use role=group labelled by their group label. Escape closes the innermost submenu first, then the root, returning focus to the trigger. In RTL, ArrowLeft opens submenus and ArrowRight closes them.",
    form: "none (menu action); checkbox/radio checked state is reported through checkedChange/checkedItems, not a native form control",
    tokens: [
      "--accent",
      "--gap",
      "--ink",
      "--line",
      "--muted",
      "--on-accent",
      "--radius",
      "--shadow",
      "--subtle",
      "--surface",
    ],
    preferences: ["density", "radius", "depth"],
    example: {
      trigger: "File actions",
      label: "File actions",
      items: [
        { id: "new", label: "New document" },
        { id: "rename", label: "Rename", disabled: true },
        { type: "separator" },
        {
          type: "group",
          id: "view",
          label: "View",
          items: [
            {
              id: "wrap",
              label: "Wrap text",
              type: "checkbox",
              defaultChecked: true,
            },
            {
              id: "compact",
              label: "Compact density",
              type: "radio",
              group: "density",
            },
            {
              id: "comfortable",
              label: "Comfortable density",
              type: "radio",
              group: "density",
              defaultChecked: true,
            },
          ],
        },
        {
          id: "export",
          label: "Export",
          type: "submenu",
          items: [
            { id: "export-pdf", label: "Export as PDF" },
            { id: "export-png", label: "Export as PNG", disabled: true },
          ],
        },
        { id: "share", label: "Share" },
      ],
    },
  }),
];

/** Adapter callbacks the shared machine-props builder reports through. */
export interface MenuMachineHandlers {
  onSelect: (id: string) => void;
  onCheckedChange: (detail: MenuCheckedChange) => void;
  onOpenChange: (open: boolean) => void;
}

/**
 * Build Zag machine props for one menu level. Option items never reach the
 * caller's `onSelect`: Zag reports them through `onCheckedChange` instead,
 * keeping action execution separate from form selection. Every level (root
 * and each submenu) shares the same close/typeahead/loop settings.
 */
export function toMenuMachineProps(input: {
  id: string;
  ariaLabel?: string;
  dir?: "ltr" | "rtl";
  open?: boolean;
  defaultOpen?: boolean;
  closeOnSelect?: boolean;
  loopFocus?: boolean;
  typeahead?: boolean;
  placement: string;
  index: MenuIndex;
  checkedItems: readonly string[];
  handlers: MenuMachineHandlers;
}): MenuMachineProps {
  const o = input;
  return {
    id: o.id,
    ...(o.ariaLabel ? { "aria-label": o.ariaLabel } : {}),
    ...(o.dir ? { dir: o.dir } : {}),
    ...(o.open !== undefined ? { open: o.open } : {}),
    ...(o.defaultOpen !== undefined ? { defaultOpen: o.defaultOpen } : {}),
    closeOnSelect: o.closeOnSelect ?? true,
    loopFocus: o.loopFocus ?? false,
    typeahead: o.typeahead ?? true,
    positioning: {
      placement: o.placement,
      gutter: 6,
      overflowPadding: 8,
    } as MenuMachineProps["positioning"],
    onOpenChange: (details) => o.handlers.onOpenChange(details.open),
    onSelect: (details) => {
      const resolved = o.index.byId.get(details.value);
      if (!resolved || resolved.kind !== "item") return;
      o.handlers.onSelect(details.value);
    },
  };
}
