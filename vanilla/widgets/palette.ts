import { VanillaMachine, normalizeProps, spreadProps } from "@zag-js/vanilla";
import {
  commandPaletteDialogConnect,
  commandPaletteDialogMachine,
  filterPaletteCommands,
  firstEnabledPaletteCommand,
  groupPaletteCommands,
  isPaletteEditableTarget,
  lastEnabledPaletteCommand,
  nextPaletteCommandId,
  paletteOptionId,
  registerPaletteShortcut,
  resolvePaletteCommands,
  toCommandPaletteDialogProps,
} from "@zpyoung/quirk-core";
import type {
  CommandPaletteOptions,
  NormalizedPaletteCommand,
  PaletteShortcutScope,
} from "@zpyoung/quirk-core";
import { attrs, content, mount, uniqueId } from "../runtime";
import type { Handle } from "../runtime";

function paletteShortcutScope(target: Document): PaletteShortcutScope {
  return {
    addEventListener: (type, listener) =>
      target.addEventListener(type, listener as EventListener),
    removeEventListener: (type, listener) =>
      target.removeEventListener(type, listener as EventListener),
  };
}

export type { CommandPaletteOptions } from "@zpyoung/quirk-core";

export interface CommandPaletteVanillaOptions extends CommandPaletteOptions {
  children?: string | Node;
  className?: string;
}

export interface CommandPaletteHandle extends Handle<
  CommandPaletteVanillaOptions,
  HTMLElement
> {
  open(): CommandPaletteHandle;
  close(): CommandPaletteHandle;
  toggle(): CommandPaletteHandle;
  registerShortcut(
    shortcut: string,
    handler: (event: { key: string; target: unknown }) => void,
  ): () => void;
}

export function createCommandPalette(
  options: CommandPaletteVanillaOptions,
  element?: HTMLElement,
): CommandPaletteHandle {
  const host = element ?? document.createElement("div");
  const doc = host.ownerDocument ?? document;
  let highlightedId = "";
  let query = "";
  let currentOpen = false;
  let invoking = false;
  let composing = false;
  let apiRef: { setOpen: (open: boolean) => void } | null = null;
  let unregisters: (() => void)[] = [];
  let extraUnregisters: (() => void)[] = [];
  let inputElOuter: HTMLInputElement | null = null;
  let triggerElOuter: HTMLButtonElement | null = null;
  const handle = mount(host, options, !element, (ctx) => {
    const baseClasses = host.className;
    const make = (tag: string, className: string, part: string) => {
      const el = doc.createElement(tag);
      el.className = className;
      el.setAttribute("data-q-part", part);
      return el;
    };
    const triggerEl = make(
      "button",
      "q-command-palette__trigger",
      "trigger",
    ) as HTMLButtonElement;
    const backdropEl = make("div", "q-command-palette__backdrop", "backdrop");
    const positionerEl = make(
      "div",
      "q-command-palette__positioner",
      "positioner",
    );
    const contentEl = make("div", "q-command-palette__dialog", "dialog");
    const titleEl = make("h2", "q-command-palette__title", "title");
    const descriptionEl = make(
      "p",
      "q-command-palette__description",
      "description",
    );
    const inputEl = make(
      "input",
      "q-command-palette__input",
      "input",
    ) as HTMLInputElement;
    const closeEl = make(
      "button",
      "q-command-palette__close",
      "close",
    ) as HTMLButtonElement;
    const listboxEl = make("div", "q-command-palette__listbox", "listbox");
    const emptyEl = make("div", "q-command-palette__empty", "empty");
    const footerEl = make("div", "q-command-palette__footer", "footer");
    footerEl.setAttribute("aria-hidden", "true");
    footerEl.textContent = "↑ ↓ Navigate · Enter Select · Esc Close";
    closeEl.setAttribute("aria-label", "Close command palette");
    closeEl.textContent = "×";
    inputEl.type = "text";
    inputEl.autocomplete = "off";
    contentEl.append(
      titleEl,
      descriptionEl,
      inputEl,
      closeEl,
      listboxEl,
      emptyEl,
      footerEl,
    );
    positionerEl.appendChild(contentEl);
    host.append(triggerEl, backdropEl, positionerEl);
    inputElOuter = inputEl;
    triggerElOuter = triggerEl;
    const machineId = ctx.options.id ?? uniqueId(host, "q-command-palette");
    const inputId = machineId + "-input";
    const listboxId = machineId + "-listbox";
    const ids = {
      trigger: machineId + "-trigger",
      backdrop: machineId + "-backdrop",
      positioner: machineId + "-positioner",
      content: machineId + "-content",
      title: machineId + "-title",
      description: machineId + "-description",
      closeTrigger: machineId + "-close",
    };
    const dialogProps = () =>
      toCommandPaletteDialogProps(
        {
          id: machineId,
          label: ctx.options.label,
          open: ctx.options.open,
          defaultOpen: ctx.options.defaultOpen,
          onOpenChange: (nextOpen) => {
            if (nextOpen) invoking = false;
            ctx.options.onOpenChange?.(nextOpen);
            ctx.emit("openChange", nextOpen);
          },
        },
        ids,
        () => inputEl,
      );
    const machine = new VanillaMachine(
      commandPaletteDialogMachine,
      dialogProps(),
    );
    let spreads: (() => void)[] = [];
    const commandsNow = () => resolvePaletteCommands(ctx.options);
    const filteredNow = () => filterPaletteCommands(commandsNow(), query);
    const invoke = (commandId: string) => {
      if (ctx.options.disabled || invoking || !currentOpen) return;
      const command = commandsNow().find((entry) => entry.id === commandId);
      if (!command || command.disabled) return;
      invoking = true;
      ctx.options.onInvoke?.(command.id, command);
      ctx.options.onSelect?.(command.id, command);
      ctx.emit("invoke", command.id);
      apiRef?.setOpen(false);
    };
    const labelText = () =>
      ctx.options.label?.trim() ? String(ctx.options.label) : "Command palette";
    const render = (service: typeof machine.service) => {
      const api = commandPaletteDialogConnect(service, normalizeProps);
      apiRef = api;
      if (api.open && !currentOpen) {
        query = "";
        highlightedId = "";
        invoking = false;
      }
      currentOpen = api.open;
      const o = ctx.options;
      const filtered = filteredNow();
      const resolvedHighlight =
        filtered.find(
          (command) => command.id === highlightedId && !command.disabled,
        )?.id ??
        firstEnabledPaletteCommand(filtered)?.id ??
        "";
      highlightedId = resolvedHighlight;
      const groups = groupPaletteCommands(filtered);
      for (const cleanup of spreads) cleanup();
      spreads = [];
      spreads.push(
        spreadProps(
          triggerEl,
          {
            ...api.getTriggerProps(),
            class: "q-command-palette__trigger",
            "data-q-part": "trigger",
          },
          machineId,
        ),
      );
      triggerEl.disabled = Boolean(o.disabled);
      content(triggerEl, o.children ?? o.trigger ?? "Open command palette");
      spreads.push(
        spreadProps(
          backdropEl,
          {
            ...api.getBackdropProps(),
            class: "q-command-palette__backdrop",
            "data-q-part": "backdrop",
          },
          machineId,
        ),
      );
      spreads.push(
        spreadProps(
          positionerEl,
          {
            ...api.getPositionerProps(),
            class: "q-command-palette__positioner",
            "data-q-part": "positioner",
            hidden: !api.open,
          },
          machineId,
        ),
      );
      spreads.push(
        spreadProps(
          contentEl,
          {
            ...api.getContentProps(),
            class: "q-command-palette__dialog",
            "data-q-part": "dialog",
          },
          machineId,
        ),
      );
      spreads.push(
        spreadProps(
          titleEl,
          {
            ...api.getTitleProps(),
            class: "q-command-palette__title",
            "data-q-part": "title",
          },
          machineId,
        ),
      );
      titleEl.textContent = labelText();
      spreads.push(
        spreadProps(
          descriptionEl,
          {
            ...api.getDescriptionProps(),
            class: "q-command-palette__description",
            "data-q-part": "description",
          },
          machineId,
        ),
      );
      descriptionEl.textContent = ctx.options.description?.trim()
        ? String(ctx.options.description)
        : "Find and run a command.";
      spreads.push(
        spreadProps(
          closeEl,
          {
            ...api.getCloseTriggerProps(),
            class: "q-command-palette__close",
            "data-q-part": "close",
            "aria-label": "Close command palette",
          },
          machineId,
        ),
      );
      closeEl.textContent = "×";
      attrs(inputEl, {
        id: inputId,
        class: "q-command-palette__input",
        "data-q-part": "input",
        role: "combobox",
        "aria-expanded": String(api.open),
        "aria-haspopup": "listbox",
        "aria-controls": listboxId,
        "aria-label": labelText(),
        placeholder: o.placeholder ?? labelText(),
      });
      if (resolvedHighlight) {
        inputEl.setAttribute(
          "aria-activedescendant",
          paletteOptionId(machineId, resolvedHighlight),
        );
      } else {
        inputEl.removeAttribute("aria-activedescendant");
      }
      inputEl.disabled = Boolean(o.disabled);
      if (inputEl.value !== query) inputEl.value = query;
      attrs(listboxEl, {
        id: listboxId,
        class: "q-command-palette__listbox",
        "data-q-part": "listbox",
        role: "listbox",
        "aria-label": labelText(),
      });
      while (listboxEl.firstChild) listboxEl.removeChild(listboxEl.firstChild);
      groups.forEach((group, groupIndex) => {
        const groupEl = doc.createElement("div");
        groupEl.className = "q-command-palette__group";
        groupEl.setAttribute("data-q-part", "group");
        groupEl.setAttribute("role", "group");
        const groupLabelId = machineId + "-group-" + groupIndex;
        if (group.label) {
          groupEl.setAttribute("aria-labelledby", groupLabelId);
          const labelEl = doc.createElement("div");
          labelEl.id = groupLabelId;
          labelEl.className = "q-command-palette__group-label";
          labelEl.setAttribute("data-q-part", "group-label");
          labelEl.textContent = group.label;
          groupEl.appendChild(labelEl);
        }
        for (const command of group.commands) {
          const optionEl = doc.createElement("div");
          attrs(optionEl, {
            id: paletteOptionId(machineId, command.id),
            class: "q-command-palette__option",
            "data-q-part": "option",
            "data-command-id": command.id,
            "data-state": command.disabled
              ? "disabled"
              : resolvedHighlight === command.id
                ? "highlighted"
                : "enabled",
            role: "option",
            "aria-selected": String(resolvedHighlight === command.id),
          });
          if (command.disabled) optionEl.setAttribute("aria-disabled", "true");
          const labelSpan = doc.createElement("span");
          labelSpan.className = "q-command-palette__option-label";
          labelSpan.textContent = command.label;
          optionEl.appendChild(labelSpan);
          if (command.shortcut) {
            const shortcutEl = doc.createElement("kbd");
            shortcutEl.className = "q-command-palette__shortcut";
            shortcutEl.setAttribute("data-q-part", "shortcut");
            shortcutEl.textContent = command.shortcut;
            optionEl.appendChild(shortcutEl);
          }
          groupEl.appendChild(optionEl);
        }
        listboxEl.appendChild(groupEl);
      });
      emptyEl.hidden = filtered.length > 0;
      emptyEl.textContent = o.emptyText ?? "No commands match your search.";
      host.id = machineId;
      host.className = [
        baseClasses,
        "q-command-palette",
        o.disabled ? "q-command-palette--disabled" : "",
        o.className ?? "",
      ]
        .filter(Boolean)
        .join(" ");
      host.setAttribute("data-q-component", "CommandPalette");
      host.setAttribute("data-q-part", "root");
      host.setAttribute("data-state", api.open ? "open" : "closed");
      if (api.open && resolvedHighlight) {
        doc
          .getElementById(paletteOptionId(machineId, resolvedHighlight))
          ?.scrollIntoView({ block: "nearest" });
      }
    };
    const unsubscribe = machine.subscribe(render);
    machine.start();
    render(machine.service);
    ctx.listen(inputEl, "input", () => {
      query = inputEl.value;
      highlightedId = firstEnabledPaletteCommand(filteredNow())?.id ?? "";
      render(machine.service);
    });
    ctx.listen(inputEl, "compositionstart", () => {
      composing = true;
    });
    ctx.listen(inputEl, "compositionend", () => {
      composing = false;
    });
    ctx.listen(inputEl, "keydown", (event: KeyboardEvent) => {
      if (composing || event.isComposing) return;
      const filtered = filteredNow();
      if (event.key === "ArrowDown") {
        event.preventDefault();
        highlightedId =
          nextPaletteCommandId(filtered, highlightedId || null, 1) ?? "";
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        highlightedId =
          nextPaletteCommandId(filtered, highlightedId || null, -1) ?? "";
      } else if (event.key === "Home") {
        event.preventDefault();
        highlightedId = firstEnabledPaletteCommand(filtered)?.id ?? "";
      } else if (event.key === "End") {
        event.preventDefault();
        highlightedId = lastEnabledPaletteCommand(filtered)?.id ?? "";
      } else if (event.key === "Enter") {
        event.preventDefault();
        if (highlightedId) invoke(highlightedId);
      } else {
        return;
      }
      render(machine.service);
    });
    const optionFromEvent = (event: Event) => {
      const target = event.target as Element | null;
      const option = target?.closest?.(
        "[data-command-id]",
      ) as HTMLElement | null;
      return option?.getAttribute("data-command-id") ?? "";
    };
    ctx.listen(listboxEl, "click", (event: Event) => {
      const commandId = optionFromEvent(event);
      if (commandId) invoke(commandId);
    });
    ctx.listen(listboxEl, "mouseover", (event: Event) => {
      const commandId = optionFromEvent(event);
      if (!commandId || commandId === highlightedId) return;
      const command = commandsNow().find((entry) => entry.id === commandId);
      if (command && !command.disabled) {
        highlightedId = commandId;
        render(machine.service);
      }
    });
    const syncShortcuts = () => {
      for (const unregister of unregisters) unregister();
      unregisters = [];
      if (ctx.options.disabled) return;
      if (ctx.options.shortcut) {
        unregisters.push(
          registerPaletteShortcut(
            paletteShortcutScope(doc),
            ctx.options.shortcut,
            (event) => {
              if (
                isPaletteEditableTarget(event.target) &&
                event.target !== inputEl
              )
                return;
              if (currentOpen) apiRef?.setOpen(false);
              else apiRef?.setOpen(true);
            },
            { allowEditable: true },
          ),
        );
      }
      for (const command of commandsNow()) {
        if (!command.shortcut || command.disabled) continue;
        unregisters.push(
          registerPaletteShortcut(
            paletteShortcutScope(doc),
            command.shortcut,
            (event) => {
              if (
                isPaletteEditableTarget(event.target) &&
                event.target !== inputEl
              )
                return;
              if (currentOpen) invoke(command.id);
            },
            { allowEditable: true },
          ),
        );
      }
    };
    syncShortcuts();
    ctx.onUpdate(() => {
      machine.updateProps(dialogProps());
      syncShortcuts();
      render(machine.service);
    });
    ctx.onDestroy(() => {
      unsubscribe();
      for (const cleanup of spreads) cleanup();
      spreads = [];
      for (const unregister of unregisters) unregister();
      unregisters = [];
      for (const unregister of extraUnregisters) unregister();
      extraUnregisters = [];
      machine.stop();
    });
  });
  const enriched = Object.assign(handle, {
    open(): CommandPaletteHandle {
      if (!options.disabled) apiRef?.setOpen(true);
      return enriched;
    },
    close(): CommandPaletteHandle {
      apiRef?.setOpen(false);
      return enriched;
    },
    toggle(): CommandPaletteHandle {
      if (options.disabled) return enriched;
      apiRef?.setOpen(!currentOpen);
      return enriched;
    },
    registerShortcut(
      shortcut: string,
      handler: (event: { key: string; target: unknown }) => void,
    ): () => void {
      const unregister = registerPaletteShortcut(
        paletteShortcutScope(doc),
        shortcut,
        (event) => {
          handler({ key: event.key, target: event.target });
        },
      );
      extraUnregisters.push(unregister);
      return unregister;
    },
    focus(): CommandPaletteHandle {
      if (currentOpen && inputElOuter) inputElOuter.focus();
      else if (triggerElOuter) triggerElOuter.focus();
      return enriched;
    },
  }) as CommandPaletteHandle;
  return enriched;
}
