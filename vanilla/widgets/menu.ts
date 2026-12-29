import { VanillaMachine, normalizeProps, spreadProps } from "@zag-js/vanilla";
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
  MenuNode,
  MenuOptions,
  MenuService,
  MenuSubmenuItem,
  ResolvedMenuItem,
} from "@zpyoung/quirk-core";
import { attrs, content, mount, uniqueId } from "../runtime";
import type { Handle } from "../runtime";

export type { MenuCheckedChange, MenuNode } from "@zpyoung/quirk-core";

/** Vanilla menu options: the shared core options (trigger/items/callbacks). */
export type MenuVanillaOptions = MenuOptions;

export interface MenuHandle extends Handle<MenuVanillaOptions, HTMLElement> {
  open: () => MenuHandle;
  close: () => MenuHandle;
  setOpen: (open: boolean) => MenuHandle;
  getOpen: () => boolean;
}

interface Rec {
  el: HTMLElement;
  machineId: string;
  apply: (api: MenuApi) => Record<string, unknown>;
  cleanup?: () => void;
}

interface Level {
  machineId: string;
  machine: {
    service: MenuService;
    start: () => void;
    stop: () => void;
    subscribe: (fn: (service: MenuService) => void) => () => void;
    updateProps: (patch: Record<string, unknown>) => void;
  };
  service: MenuService | undefined;
  records: Rec[];
  unsubscribe: () => void;
  isRoot: boolean;
  parentLevel?: Level;
  contentEl: HTMLElement;
}

export function createMenu(
  options: MenuVanillaOptions,
  element?: HTMLElement,
): MenuHandle {
  const host = element ?? document.createElement("div");
  let rootLevel: Level | undefined;
  let allLevels: Level[] = [];
  let rootService: MenuService | undefined;
  let internalChecked: string[] = options.defaultCheckedItems
    ? [...options.defaultCheckedItems]
    : initialMenuCheckedItems(options.items ?? []);
  let structureKey = "";

  const handle = mount(host, options, !element, (ctx) => {
    const machineId = ctx.options.id ?? uniqueId(host, "q-menu");
    let index = createMenuIndex(
      ctx.options.items ?? [],
      ctx.options.closeOnSelect,
    );

    const effectiveChecked = (): string[] =>
      resolveMenuCheckedItems(
        ctx.options.items ?? [],
        ctx.options.checkedItems,
        internalChecked,
      );

    const handlers = {
      onSelect: (value: string) => {
        ctx.options.onSelect?.(value);
        ctx.emit("select", value);
      },
      onOpenChange: (value: boolean) => {
        ctx.options.onOpenChange?.(value);
        ctx.emit("openChange", value);
      },
      onCheckedChange: (detail: MenuCheckedChange) => {
        ctx.options.onCheckedChange?.(detail);
        ctx.emit("checkedChange", detail);
      },
    };

    const handleOption = (item: ResolvedMenuItem): void => {
      const current = effectiveChecked();
      if (item.kind === "radio" && current.includes(item.id)) return;
      const detail = nextMenuCheckedFor(current, item, index);
      if (
        ctx.options.checkedItems === undefined &&
        !hasControlledMenuChecked(ctx.options.items ?? [])
      ) {
        internalChecked = detail.checkedItems;
      }
      renderAll();
      handlers.onCheckedChange(detail);
    };
    // Layered Escape and the submenu close-arrow run in the window
    // capture phase, before Zag's document-level dismissable handler
    // closes the root menu directly from a submenu.
    const onWindowKeyDown = (event: KeyboardEvent) => {
      const isEscape = event.key === "Escape" || event.key === "Esc";
      const isCloseArrow = event.key === menuCloseArrowKey(ctx.options.dir);
      if (!isEscape && !isCloseArrow) return;
      if (!isEscape && (event.ctrlKey || event.metaKey || event.altKey)) return;
      const target = event.target;
      if (!(target instanceof Node) || !host.contains(target)) return;
      const openSubs = allLevels.filter((level) => {
        const svc = level.service;
        return (
          !level.isRoot &&
          svc !== undefined &&
          menuConnect(svc, normalizeProps).open
        );
      });
      let pick: Level | undefined;
      for (let i = openSubs.length - 1; i >= 0; i -= 1) {
        const level = openSubs[i];
        if (level.contentEl.contains(target)) {
          pick = level;
          break;
        }
      }
      if (!pick) pick = openSubs[openSubs.length - 1];
      if (!isEscape && !pick) return;
      if (isEscape && !pick && ctx.options.open !== undefined) return;
      if (
        !pick &&
        !(rootService && menuConnect(rootService, normalizeProps).open)
      )
        return;
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      if (pick && pick.service) {
        menuConnect(pick.service, normalizeProps).setOpen(false);
        pick.parentLevel?.service?.send({ type: "FOCUS_MENU" });
        return;
      }
      if (rootService) menuConnect(rootService, normalizeProps).setOpen(false);
      const trig = host.querySelector(
        '[data-q-part="trigger"]',
      ) as HTMLElement | null;
      if (trig) trig.focus({ preventScroll: true });
    };
    const view = host.ownerDocument.defaultView;
    if (view) ctx.listen(view, "keydown", onWindowKeyDown, { capture: true });

    const renderLevel = (level: Level): void => {
      if (!level.service) return;
      const api = menuConnect(level.service, normalizeProps);
      for (const rec of level.records) {
        // Do not call the previous cleanup before re-spreading: it forgets
        // the prior attrs, so spreadProps cannot remove stale attributes
        // (e.g. data-highlighted) that disappear from the new props.
        rec.cleanup = spreadProps(rec.el, rec.apply(api), rec.machineId);
      }
      if (level.isRoot) {
        attrs(host, {
          id: machineId,
          class: ["q-menu", ctx.options.className].filter(Boolean).join(" "),
          "data-q-component": "Menu",
          "data-q-part": "root",
          "data-state": api.open ? "open" : "closed",
          dir: ctx.options.dir || undefined,
        });
      }
    };

    const renderAll = (): void => {
      for (let i = allLevels.length - 1; i >= 0; i -= 1)
        renderLevel(allLevels[i]);
    };

    const addRec = (
      level: Level,
      el: HTMLElement,
      apply: (api: MenuApi) => Record<string, unknown>,
    ): void => {
      level.records.push({ el, machineId: level.machineId, apply });
    };

    function buildNodes(
      nodes: readonly MenuNode[],
      container: HTMLElement,
      level: Level,
    ): void {
      let groupSeq = 0;
      const buildNode = (node: MenuNode, target: HTMLElement): void => {
        if (node.type === "separator") {
          const sep = document.createElement("div");
          target.appendChild(sep);
          addRec(level, sep, (api) => ({
            ...api.getSeparatorProps(),
            class: "q-menu__separator",
            "data-q-part": "separator",
          }));
          return;
        }
        if (node.type === "group") {
          groupSeq += 1;
          const group = node as MenuGroupItem;
          const gid = menuGroupId(group, groupSeq);
          const wrap = document.createElement("div");
          target.appendChild(wrap);
          addRec(level, wrap, (api) => ({
            ...api.getItemGroupProps({ id: gid }),
            class: "q-menu__group",
            "data-q-part": "group",
          }));
          if (group.label) {
            const lab = document.createElement("div");
            content(lab, group.label);
            wrap.appendChild(lab);
            addRec(level, lab, (api) => ({
              ...api.getItemGroupLabelProps({ htmlFor: gid }),
              class: "q-menu__group-label",
              "data-q-part": "group-label",
            }));
          }
          for (const child of group.items ?? []) buildNode(child, wrap);
          return;
        }
        if (node.type === "submenu") {
          const sub = node as MenuSubmenuItem;
          const trig = document.createElement("div");
          target.appendChild(trig);
          const ind = document.createElement("span");
          attrs(ind, {
            class: "q-menu__item-indicator",
            "data-q-part": "item-indicator",
            "aria-hidden": "true",
          });
          trig.appendChild(ind);
          const txt = document.createElement("span");
          attrs(txt, {
            class: "q-menu__item-text",
            "data-q-part": "item-text",
          });
          content(txt, sub.label);
          trig.appendChild(txt);
          const chev = document.createElement("span");
          attrs(chev, { class: "q-menu__item-chevron", "aria-hidden": "true" });
          content(chev, ctx.options.dir === "rtl" ? "‹" : "›");
          trig.appendChild(chev);
          let childLevel: Level | undefined;
          addRec(level, trig, (api) => {
            const base = childLevel
              ? api.getTriggerItemProps(
                  menuConnect(
                    childLevel.service as MenuService,
                    normalizeProps,
                  ),
                )
              : api.getItemProps({ value: sub.id, disabled: sub.disabled });
            return {
              ...base,
              class: "q-menu__item q-menu__item--submenu",
              "data-q-part": "item",
              "data-disabled": sub.disabled ? "" : undefined,
              "aria-disabled": sub.disabled ? "true" : undefined,
            };
          });
          childLevel = buildLevel({
            parent: target,
            items: sub.items ?? [],
            machineId: `${machineId}-sub-${sub.id.replace(/[^a-zA-Z0-9_-]+/g, "-").replace(/^-+|-+$/g, "") || "item"}`,
            ariaLabel: sub.label,
            placement: menuSubmenuPlacement(ctx.options.dir),
            parentLevel: level,
          });
          return;
        }
        const resolved = index.byId.get(node.id);
        if (!resolved) return;
        const itemEl = document.createElement("div");
        target.appendChild(itemEl);
        const ind = document.createElement("span");
        itemEl.appendChild(ind);
        const txt = document.createElement("span");
        attrs(txt, { class: "q-menu__item-text", "data-q-part": "item-text" });
        content(txt, resolved.label);
        itemEl.appendChild(txt);
        if (node.type === "checkbox" || node.type === "radio") {
          const type = node.type;
          addRec(level, ind, (api) => ({
            ...api.getItemIndicatorProps({
              value: node.id,
              checked: effectiveChecked().includes(node.id),
              disabled: resolved.disabled,
            }),
            class: "q-menu__item-indicator",
            "data-q-part": "item-indicator",
            "aria-hidden": "true",
          }));
          content(ind, type === "checkbox" ? "✓" : "●");
          addRec(level, itemEl, (api) => ({
            ...api.getOptionItemProps({
              value: node.id,
              type,
              checked: effectiveChecked().includes(node.id),
              disabled: resolved.disabled,
              closeOnSelect: resolved.closeOnSelect,
              valueText: node.valueText ?? resolved.label,
              onCheckedChange: () => handleOption(resolved),
            }),
            class: "q-menu__item",
            "data-q-part": "item",
          }));
          addRec(level, txt, (api) => ({
            ...api.getItemTextProps({
              value: node.id,
              checked: effectiveChecked().includes(node.id),
              disabled: resolved.disabled,
            }),
            class: "q-menu__item-text",
            "data-q-part": "item-text",
          }));
        } else {
          attrs(ind, {
            class: "q-menu__item-indicator",
            "data-q-part": "item-indicator",
            "aria-hidden": "true",
          });
          addRec(level, itemEl, (api) => ({
            ...api.getItemProps({
              value: node.id,
              disabled: resolved.disabled,
              closeOnSelect: resolved.closeOnSelect,
              valueText: node.valueText ?? resolved.label,
            }),
            class: "q-menu__item",
            "data-q-part": "item",
          }));
        }
      };
      for (const node of nodes ?? []) buildNode(node, container);
    }

    function buildLevel(args: {
      parent: HTMLElement;
      items: readonly MenuNode[];
      machineId: string;
      ariaLabel?: string;
      placement: string;
      parentLevel?: Level;
    }): Level {
      const positioner = document.createElement("div");
      args.parent.appendChild(positioner);
      const contentEl = document.createElement("div");
      positioner.appendChild(contentEl);
      const o = ctx.options;
      const machine = new VanillaMachine(menuMachine, () =>
        toMenuMachineProps({
          id: args.machineId,
          ariaLabel: args.ariaLabel ?? o.label ?? o.trigger,
          dir: o.dir,
          open: args.parentLevel ? undefined : o.open,
          defaultOpen: args.parentLevel ? undefined : o.defaultOpen,
          closeOnSelect: o.closeOnSelect,
          loopFocus: o.loopFocus,
          typeahead: o.typeahead,
          placement: args.placement,
          index,
          checkedItems: effectiveChecked(),
          handlers: args.parentLevel
            ? { ...handlers, onOpenChange: () => undefined }
            : handlers,
        }),
      );
      const level: Level = {
        machineId: args.machineId,
        machine: machine as unknown as Level["machine"],
        service: undefined,
        records: [],
        unsubscribe: () => undefined,
        isRoot: !args.parentLevel,
        parentLevel: args.parentLevel,
        contentEl,
      };
      allLevels.push(level);
      if (level.isRoot) rootLevel = level;
      level.unsubscribe = machine.subscribe((service) => {
        level.service = service;
        if (level.isRoot) rootService = service;
        renderLevel(level);
      });
      machine.start();
      level.service = machine.service;
      if (level.isRoot) rootService = machine.service;
      addRec(level, positioner, (api) => ({
        ...api.getPositionerProps(),
        hidden: !api.open,
        class: "q-menu__positioner",
        "data-q-part": "positioner",
      }));
      addRec(level, contentEl, (api) => ({
        ...api.getContentProps(),
        class: "q-menu__content",
        "data-q-part": "content",
      }));
      if (args.parentLevel && args.parentLevel.service) {
        menuConnect(machine.service, normalizeProps).setParent(
          args.parentLevel.service,
        );
        menuConnect(args.parentLevel.service, normalizeProps).setChild(
          machine.service,
        );
      }
      buildNodes(args.items, contentEl, level);
      renderLevel(level);
      return level;
    }

    const buildAll = (): void => {
      teardownLevels();
      index = createMenuIndex(
        ctx.options.items ?? [],
        ctx.options.closeOnSelect,
      );
      host.replaceChildren();
      const o = ctx.options;
      const triggerBtn = document.createElement("button");
      host.appendChild(triggerBtn);
      const triggerText = document.createElement("span");
      attrs(triggerText, { class: "q-menu__trigger-text" });
      content(triggerText, o.trigger ?? "");
      triggerBtn.appendChild(triggerText);
      const triggerInd = document.createElement("span");
      content(triggerInd, "▾");
      triggerBtn.appendChild(triggerInd);
      buildLevel({
        parent: host,
        items: o.items ?? [],
        machineId,
        placement: "bottom-start",
      });
      const root = rootLevel as Level;
      addRec(root, triggerBtn, (api) => ({
        ...api.getTriggerProps(),
        type: "button",
        disabled: ctx.options.disabled || undefined,
        class: "q-menu__trigger",
        "data-q-part": "trigger",
        "data-state": api.open ? "open" : "closed",
      }));
      addRec(root, triggerInd, (api) => ({
        ...api.getIndicatorProps(),
        class: "q-menu__trigger-indicator",
        "data-q-part": "trigger-indicator",
        "aria-hidden": "true",
      }));
      renderLevel(root);
      structureKey = JSON.stringify({
        trigger: o.trigger,
        label: o.label,
        items: o.items ?? [],
        dir: o.dir,
        closeOnSelect: o.closeOnSelect,
        loopFocus: o.loopFocus,
        typeahead: o.typeahead,
        disabled: o.disabled,
      });
    };

    function teardownLevels(): void {
      for (let i = allLevels.length - 1; i >= 0; i -= 1) {
        const level = allLevels[i];
        try {
          level.unsubscribe();
        } catch {
          /* stopped below */
        }
        for (const rec of level.records) {
          try {
            rec.cleanup?.();
          } catch {
            /* detached */
          }
        }
        try {
          level.machine.stop();
        } catch {
          /* already stopped */
        }
      }
      allLevels = [];
      rootLevel = undefined;
      rootService = undefined;
    }

    buildAll();

    ctx.onUpdate(() => {
      const o = ctx.options;
      const nextKey = JSON.stringify({
        trigger: o.trigger,
        label: o.label,
        items: o.items ?? [],
        dir: o.dir,
        closeOnSelect: o.closeOnSelect,
        loopFocus: o.loopFocus,
        typeahead: o.typeahead,
        disabled: o.disabled,
      });
      if (nextKey !== structureKey) {
        buildAll();
        return;
      }
      if (rootLevel && o.open !== undefined) {
        rootLevel.machine.updateProps({ open: o.open } as Record<
          string,
          unknown
        >);
      }
      renderAll();
    });

    ctx.onDestroy(() => {
      teardownLevels();
    });
  });

  const enriched = Object.assign(handle, {
    open(): MenuHandle {
      if (rootService) menuConnect(rootService, normalizeProps).setOpen(true);
      return enriched;
    },
    close(): MenuHandle {
      if (rootService) menuConnect(rootService, normalizeProps).setOpen(false);
      return enriched;
    },
    setOpen(next: boolean): MenuHandle {
      if (rootService) menuConnect(rootService, normalizeProps).setOpen(next);
      return enriched;
    },
    getOpen(): boolean {
      return rootService
        ? menuConnect(rootService, normalizeProps).open
        : false;
    },
  }) as MenuHandle;

  return enriched;
}
