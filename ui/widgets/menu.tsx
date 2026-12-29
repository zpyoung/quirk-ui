import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import type * as React from "react";
import { normalizeProps, useMachine } from "@zag-js/react";
import {
  createMenuIndex,
  hasControlledMenuChecked,
  initialMenuCheckedItems,
  menuCloseArrowKey,
  menuConnect,
  menuGroupId,
  menuMachine,
  menuSubmenuPlacement,
  nextMenuCheckedFor,
  resolveMenuCheckedItems,
  toMenuMachineProps,
} from "@zpyoung/quirk-core";
import type {
  MenuApi,
  MenuCheckedChange,
  MenuGroupItem,
  MenuItem,
  MenuNode,
  MenuService,
  MenuSubmenuItem,
  ResolvedMenuItem,
} from "@zpyoung/quirk-core";
import { cx } from "../cx";

export type { MenuCheckedChange, MenuItem, MenuNode, MenuSubmenuItem };

export interface MenuProps {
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
  id?: string;
  className?: string;
  ref?: React.Ref<HTMLDivElement>;
}

interface SubLevelReg {
  service: MenuService;
  parentService: MenuService;
  contentEl: HTMLElement | null;
}

interface SubLevelStore {
  regs: SubLevelReg[];
}

interface MenuShared {
  registerSubLevel: (reg: SubLevelReg) => void;
  unregisterSubLevel: (reg: SubLevelReg) => void;
  machineId: string;
  dir?: "ltr" | "rtl";
  closeOnSelect?: boolean;
  loopFocus?: boolean;
  typeahead?: boolean;
  index: ReturnType<typeof createMenuIndex>;
  checkedItems: readonly string[];
  handlers: {
    onSelect: (id: string) => void;
    onCheckedChange: (detail: MenuCheckedChange) => void;
    onOpenChange: (open: boolean) => void;
  };
  onOption: (item: ResolvedMenuItem) => void;
}

function MenuItems(props: {
  items: readonly MenuNode[];
  api: MenuApi;
  shared: MenuShared;
  parentService: MenuService;
}) {
  const { api, shared } = props;
  let groupSeq = 0;
  const renderNode = (node: MenuNode, key: string) => {
    if (node.type === "separator") {
      return (
        <div
          key={key}
          {...api.getSeparatorProps()}
          className="q-menu__separator"
          data-q-part="separator"
        />
      );
    }
    if (node.type === "group") {
      groupSeq += 1;
      const group = node as MenuGroupItem;
      const gid = menuGroupId(group, groupSeq);
      return (
        <div
          key={key}
          {...api.getItemGroupProps({ id: gid })}
          className="q-menu__group"
          data-q-part="group"
        >
          {group.label ? (
            <div
              {...api.getItemGroupLabelProps({ htmlFor: gid })}
              className="q-menu__group-label"
              data-q-part="group-label"
            >
              {group.label}
            </div>
          ) : null}
          {group.items.map((child, i) => renderNode(child, `${key}-${i}`))}
        </div>
      );
    }
    if (node.type === "submenu") {
      return (
        <SubMenu
          key={key}
          node={node as MenuSubmenuItem}
          parentApi={api}
          parentService={props.parentService}
          shared={shared}
        />
      );
    }
    const resolved = shared.index.byId.get(node.id) as ResolvedMenuItem;
    const label = resolved.label;
    if (node.type === "checkbox" || node.type === "radio") {
      const checked = shared.checkedItems.includes(node.id);
      const optionProps = api.getOptionItemProps({
        value: node.id,
        type: node.type,
        checked,
        disabled: resolved.disabled,
        closeOnSelect: resolved.closeOnSelect,
        valueText: node.valueText ?? label,
        onCheckedChange: () => shared.onOption(resolved),
      });
      return (
        <div
          key={key}
          {...optionProps}
          className="q-menu__item"
          data-q-part="item"
        >
          <span
            {...api.getItemIndicatorProps({
              value: node.id,
              checked,
              disabled: resolved.disabled,
            })}
            className="q-menu__item-indicator"
            data-q-part="item-indicator"
            aria-hidden="true"
          >
            {node.type === "checkbox" ? "✓" : "●"}
          </span>
          <span
            {...api.getItemTextProps({
              value: node.id,
              checked,
              disabled: resolved.disabled,
            })}
            className="q-menu__item-text"
            data-q-part="item-text"
          >
            {label}
          </span>
        </div>
      );
    }
    const itemProps = api.getItemProps({
      value: node.id,
      disabled: resolved.disabled,
      closeOnSelect: resolved.closeOnSelect,
      valueText: node.valueText ?? label,
    });
    return (
      <div key={key} {...itemProps} className="q-menu__item" data-q-part="item">
        <span
          className="q-menu__item-indicator"
          data-q-part="item-indicator"
          aria-hidden="true"
        />
        <span className="q-menu__item-text" data-q-part="item-text">
          {label}
        </span>
      </div>
    );
  };
  return (
    <>
      {props.items.map((node, i) =>
        renderNode(node, "id" in node && node.id ? node.id : `n-${i}`),
      )}
    </>
  );
}

function SubMenu(props: {
  node: MenuSubmenuItem;
  parentApi: MenuApi;
  parentService: MenuService;
  shared: MenuShared;
}) {
  const { node, parentApi, parentService, shared } = props;
  const subId = `${shared.machineId}-sub-${node.id.replace(/[^a-zA-Z0-9_-]+/g, "-").replace(/^-+|-+$/g, "") || "item"}`;
  const machineProps = toMenuMachineProps({
    id: subId,
    ariaLabel: node.label,
    dir: shared.dir,
    closeOnSelect: shared.closeOnSelect,
    loopFocus: shared.loopFocus,
    typeahead: shared.typeahead,
    placement: menuSubmenuPlacement(shared.dir),
    index: shared.index,
    checkedItems: shared.checkedItems,
    handlers: { ...shared.handlers, onOpenChange: () => undefined },
  });
  const service = useMachine(menuMachine, machineProps);
  const api = menuConnect(service, normalizeProps);
  const serviceRef = useRef(service);
  serviceRef.current = service;
  const parentServiceRef = useRef(parentService);
  parentServiceRef.current = parentService;
  const parentApiRef = useRef(parentApi);
  parentApiRef.current = parentApi;
  const subRegRef: { current: SubLevelReg } = useRef({
    service,
    parentService,
    contentEl: null,
  });
  subRegRef.current.service = service;
  subRegRef.current.parentService = parentService;
  useEffect(() => {
    const childApi = menuConnect(serviceRef.current, normalizeProps);
    childApi.setParent(parentServiceRef.current);
    parentApiRef.current.setChild(serviceRef.current);
  }, [service, parentService]);
  const registerSubLevel = shared.registerSubLevel;
  const unregisterSubLevel = shared.unregisterSubLevel;
  useEffect(() => {
    const reg = subRegRef.current;
    registerSubLevel(reg);
    return () => unregisterSubLevel(reg);
  }, [registerSubLevel, unregisterSubLevel]);
  const triggerProps = parentApi.getTriggerItemProps(api);
  return (
    <>
      <div
        {...triggerProps}
        className="q-menu__item q-menu__item--submenu"
        data-q-part="item"
        data-disabled={node.disabled ? "" : undefined}
        aria-disabled={node.disabled || undefined}
      >
        <span
          className="q-menu__item-indicator"
          data-q-part="item-indicator"
          aria-hidden="true"
        />
        <span className="q-menu__item-text" data-q-part="item-text">
          {node.label}
        </span>
        <span className="q-menu__item-chevron" aria-hidden="true">
          {shared.dir === "rtl" ? "‹" : "›"}
        </span>
      </div>
      <div
        {...api.getPositionerProps()}
        hidden={!api.open}
        className="q-menu__positioner"
        data-q-part="positioner"
      >
        <div
          {...api.getContentProps()}
          ref={(el) => {
            subRegRef.current.contentEl = el;
          }}
          className="q-menu__content"
          data-q-part="content"
        >
          <MenuItems
            items={node.items}
            api={api}
            shared={shared}
            parentService={service}
          />
        </div>
      </div>
    </>
  );
}

export function Menu(props: MenuProps) {
  const {
    trigger,
    label,
    items,
    open,
    defaultOpen,
    onOpenChange,
    onSelect,
    checkedItems,
    defaultCheckedItems,
    onCheckedChange,
    closeOnSelect,
    loopFocus,
    typeahead,
    disabled,
    dir,
    id,
    className,
    ref,
  } = props;
  const generatedId = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const machineId = id ?? `q-menu-${generatedId}`;
  const selectRef = useRef(onSelect);
  selectRef.current = onSelect;
  const openChangeRef = useRef(onOpenChange);
  openChangeRef.current = onOpenChange;
  const checkedChangeRef = useRef(onCheckedChange);
  checkedChangeRef.current = onCheckedChange;

  const [internalChecked, setInternalChecked] = useState<string[]>(() =>
    defaultCheckedItems
      ? [...defaultCheckedItems]
      : initialMenuCheckedItems(items),
  );
  const effectiveChecked = resolveMenuCheckedItems(
    items,
    checkedItems,
    internalChecked,
  );
  const effectiveRef = useRef(effectiveChecked);
  effectiveRef.current = effectiveChecked;
  const index = useMemo(
    () => createMenuIndex(items, closeOnSelect),
    [items, closeOnSelect],
  );
  const indexRef = useRef(index);
  indexRef.current = index;
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const controlledRef = useRef(checkedItems);
  controlledRef.current = checkedItems;

  const handlersRef = useRef({
    onSelect: (value: string) => selectRef.current?.(value),
    onOpenChange: (value: boolean) => openChangeRef.current?.(value),
    onCheckedChange: (detail: MenuCheckedChange) =>
      checkedChangeRef.current?.(detail),
  });
  const onOption = (item: ResolvedMenuItem) => {
    const current = effectiveRef.current;
    if (item.kind === "radio" && current.includes(item.id)) return;
    const detail = nextMenuCheckedFor(current, item, indexRef.current);
    if (
      controlledRef.current === undefined &&
      !hasControlledMenuChecked(itemsRef.current)
    ) {
      setInternalChecked(detail.checkedItems);
    }
    handlersRef.current.onCheckedChange(detail);
  };
  const onOptionRef = useRef(onOption);
  onOptionRef.current = onOption;
  const subLevelsRef: { current: SubLevelStore } = useRef({ regs: [] });
  const registerSubLevel = useCallback((reg: SubLevelReg) => {
    const regs = subLevelsRef.current.regs;
    if (regs.indexOf(reg) === -1) regs.push(reg);
  }, []);
  const unregisterSubLevel = useCallback((reg: SubLevelReg) => {
    const regs = subLevelsRef.current.regs;
    const at = regs.indexOf(reg);
    if (at !== -1) regs.splice(at, 1);
  }, []);

  const shared: MenuShared = {
    registerSubLevel,
    unregisterSubLevel,
    machineId,
    dir,
    closeOnSelect,
    loopFocus,
    typeahead,
    index,
    checkedItems: effectiveChecked,
    handlers: handlersRef.current,
    onOption: (item) => onOptionRef.current(item),
  };

  const machineProps = useMemo(
    () =>
      toMenuMachineProps({
        id: machineId,
        ariaLabel: label ?? trigger,
        dir,
        open,
        defaultOpen,
        closeOnSelect,
        loopFocus,
        typeahead,
        placement: "bottom-start",
        index,
        checkedItems: effectiveChecked,
        handlers: handlersRef.current,
      }),
    [
      machineId,
      label,
      trigger,
      dir,
      open,
      defaultOpen,
      closeOnSelect,
      loopFocus,
      typeahead,
      index,
      effectiveChecked,
    ],
  );
  const service = useMachine(menuMachine, machineProps);
  const api = menuConnect(service, normalizeProps);
  const serviceRef = useRef(service);
  serviceRef.current = service;
  const openRef = useRef(open);
  openRef.current = open;
  const dirRef = useRef(dir);
  dirRef.current = dir;
  // Layered Escape and the submenu close-arrow run in the window capture
  // phase, before Zag's document-level dismissable handler closes the
  // root menu directly.
  useEffect(() => {
    const view = document.defaultView;
    if (!view) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const isEscape = event.key === "Escape" || event.key === "Esc";
      const isCloseArrow = event.key === menuCloseArrowKey(dirRef.current);
      if (!isEscape && !isCloseArrow) return;
      if (!isEscape && (event.ctrlKey || event.metaKey || event.altKey)) return;
      const rootEl = document.getElementById(machineId);
      if (!rootEl) return;
      const target = event.target;
      if (!(target instanceof Node) || !rootEl.contains(target)) return;
      const regs = subLevelsRef.current.regs;
      const openSubs = regs.filter(
        (reg) => menuConnect(reg.service, normalizeProps).open,
      );
      let pick: SubLevelReg | undefined;
      for (let i = openSubs.length - 1; i >= 0; i -= 1) {
        const reg = openSubs[i];
        if (reg.contentEl && reg.contentEl.contains(target)) {
          pick = reg;
          break;
        }
      }
      if (!pick) pick = openSubs[openSubs.length - 1];
      if (!isEscape && !pick) return;
      if (isEscape && !pick && openRef.current !== undefined) return;
      if (!pick && !menuConnect(serviceRef.current, normalizeProps).open)
        return;
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      if (pick) {
        menuConnect(pick.service, normalizeProps).setOpen(false);
        pick.parentService.send({ type: "FOCUS_MENU" });
        return;
      }
      menuConnect(serviceRef.current, normalizeProps).setOpen(false);
      const trig = rootEl.querySelector(
        '[data-q-part="trigger"]',
      ) as HTMLElement | null;
      if (trig) trig.focus({ preventScroll: true });
    };
    view.addEventListener("keydown", onKeyDown, { capture: true });
    return () =>
      view.removeEventListener("keydown", onKeyDown, { capture: true });
  }, [machineId]);

  return (
    <div
      ref={ref}
      id={machineId}
      className={cx("q-menu", className)}
      data-q-component="Menu"
      data-q-part="root"
      data-state={api.open ? "open" : "closed"}
      dir={dir}
    >
      <button
        {...api.getTriggerProps()}
        type="button"
        disabled={disabled}
        className="q-menu__trigger"
        data-q-part="trigger"
        data-state={api.open ? "open" : "closed"}
      >
        <span className="q-menu__trigger-text">{trigger}</span>
        <span
          {...api.getIndicatorProps()}
          className="q-menu__trigger-indicator"
          data-q-part="trigger-indicator"
          aria-hidden="true"
        >
          ▾
        </span>
      </button>
      <div
        {...api.getPositionerProps()}
        hidden={!api.open}
        className="q-menu__positioner"
        data-q-part="positioner"
      >
        <div
          {...api.getContentProps()}
          className="q-menu__content"
          data-q-part="content"
        >
          <MenuItems
            items={items}
            api={api}
            shared={shared}
            parentService={service}
          />
        </div>
      </div>
    </div>
  );
}
