import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import type { CSSProperties, ReactNode } from "react";
import { normalizeProps, useMachine } from "@zag-js/react";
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
  PaletteCommandInput,
  PaletteInvokeHandler,
  PaletteShortcutScope,
} from "@zpyoung/quirk-core";
import { cx } from "../cx";

function paletteShortcutScope(target: Document): PaletteShortcutScope {
  return {
    addEventListener: (type, listener) =>
      target.addEventListener(type, listener as EventListener),
    removeEventListener: (type, listener) =>
      target.removeEventListener(type, listener as EventListener),
  };
}

export type {
  PaletteCommand,
  PaletteCommandInput,
  NormalizedPaletteCommand,
} from "@zpyoung/quirk-core";

export interface CommandPaletteProps {
  id?: string;
  label?: string;
  description?: string;
  trigger?: ReactNode;
  children?: ReactNode;
  commands?: readonly PaletteCommandInput[];
  items?: readonly PaletteCommandInput[];
  options?: readonly PaletteCommandInput[];
  shortcut?: string;
  open?: boolean;
  defaultOpen?: boolean;
  disabled?: boolean;
  placeholder?: string;
  emptyText?: string;
  className?: string;
  style?: CSSProperties;
  onOpenChange?: (open: boolean) => void;
  onInvoke?: PaletteInvokeHandler;
  onSelect?: PaletteInvokeHandler;
  ref?:
    | { current: HTMLDivElement | null }
    | ((instance: HTMLDivElement | null) => void);
}

export function CommandPalette(props: CommandPaletteProps) {
  const {
    id,
    label = "Command palette",
    description,
    trigger,
    children,
    commands: commandsProp,
    items,
    options: optionsProp,
    shortcut,
    open,
    defaultOpen,
    disabled = false,
    placeholder,
    emptyText = "No commands match your search.",
    className,
    style,
    onOpenChange,
    onInvoke,
    onSelect,
    ref,
  } = props;
  const generatedId = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const baseId = id ?? "q-command-palette-" + generatedId;
  const inputId = baseId + "-input";
  const listboxId = baseId + "-listbox";
  const triggerId = baseId + "-trigger";
  const contentId = baseId + "-content";
  const [query, setQuery] = useState("");
  const [highlightedId, setHighlightedId] = useState("");
  const composingRef = useRef(false);
  const invokingRef = useRef(false);
  const wasOpenRef = useRef(false);
  const inputRef = useRef(null) as { current: HTMLInputElement | null };
  const openChangeRef = useRef(onOpenChange);
  openChangeRef.current = onOpenChange;
  const invokeRef = useRef(onInvoke);
  invokeRef.current = onInvoke;
  const selectRef = useRef(onSelect);
  selectRef.current = onSelect;
  const commands = useMemo(
    () =>
      resolvePaletteCommands({
        commands: commandsProp,
        items,
        options: optionsProp,
      }),
    [commandsProp, items, optionsProp],
  );
  const filtered = useMemo(
    () => filterPaletteCommands(commands, query),
    [commands, query],
  );
  const groups = useMemo(() => groupPaletteCommands(filtered), [filtered]);
  const highlighted =
    filtered.find(
      (command) => command.id === highlightedId && !command.disabled,
    )?.id ??
    firstEnabledPaletteCommand(filtered)?.id ??
    "";
  const machineProps = useMemo(
    () =>
      toCommandPaletteDialogProps(
        {
          id: baseId,
          label,
          open,
          defaultOpen,
          onOpenChange: (nextOpen) => {
            if (nextOpen) invokingRef.current = false;
            openChangeRef.current?.(nextOpen);
          },
        },
        {
          trigger: triggerId,
          backdrop: baseId + "-backdrop",
          positioner: baseId + "-positioner",
          content: contentId,
          title: baseId + "-title",
          description: baseId + "-description",
          closeTrigger: baseId + "-close",
        },
        () => inputRef.current,
      ),
    [baseId, label, open, defaultOpen, triggerId, contentId, inputId],
  );
  const service = useMachine(commandPaletteDialogMachine, machineProps);
  const api = commandPaletteDialogConnect(service, normalizeProps);
  const apiRef = useRef(api);
  apiRef.current = api;
  const openRef = useRef(api.open);
  openRef.current = api.open;
  useEffect(() => {
    if (api.open && !wasOpenRef.current) {
      setQuery("");
      setHighlightedId("");
      invokingRef.current = false;
    }
    wasOpenRef.current = api.open;
  }, [api.open]);
  useEffect(() => {
    if (!api.open || !highlighted) return;
    const el = document.getElementById(paletteOptionId(baseId, highlighted));
    el?.scrollIntoView({ block: "nearest" });
  }, [api.open, highlighted, baseId]);
  useEffect(() => {
    if (!shortcut || disabled) return;
    return registerPaletteShortcut(
      paletteShortcutScope(document),
      shortcut,
      (event) => {
        const target = event.target;
        if (isPaletteEditableTarget(target) && target !== inputRef.current)
          return;
        if (openRef.current) apiRef.current.setOpen(false);
        else apiRef.current.setOpen(true);
      },
      { allowEditable: true },
    );
  }, [shortcut, disabled]);
  const invoke = (commandId: string) => {
    if (disabled || invokingRef.current || !openRef.current) return;
    const command = commands.find((entry) => entry.id === commandId);
    if (!command || command.disabled) return;
    invokingRef.current = true;
    invokeRef.current?.(command.id, command);
    selectRef.current?.(command.id, command);
    api.setOpen(false);
  };
  const invokeLatestRef = useRef(invoke);
  invokeLatestRef.current = invoke;
  useEffect(() => {
    if (disabled) return;
    const unregisters = commands
      .filter((command) => command.shortcut && !command.disabled)
      .map((command) =>
        registerPaletteShortcut(
          paletteShortcutScope(document),
          String(command.shortcut),
          (event) => {
            if (
              isPaletteEditableTarget(event.target) &&
              event.target !== inputRef.current
            )
              return;
            if (openRef.current) invokeLatestRef.current(command.id);
          },
          { allowEditable: true },
        ),
      );
    return () => {
      for (const unregister of unregisters) unregister();
    };
  }, [commands, disabled]);
  const triggerContent = children ?? trigger ?? "Open command palette";
  const descriptionText = description?.trim()
    ? description
    : "Find and run a command.";
  const setRootRef = useCallback(
    (instance: HTMLDivElement | null) => {
      if (typeof ref === "function") {
        ref(instance);
      } else if (ref) {
        ref.current = instance;
      }
    },
    [ref],
  );
  return (
    <div
      ref={setRootRef}
      id={baseId}
      className={cx(
        "q-command-palette",
        disabled && "q-command-palette--disabled",
        className,
      )}
      style={style}
      data-q-component="CommandPalette"
      data-q-part="root"
      data-state={api.open ? "open" : "closed"}
    >
      <button
        {...api.getTriggerProps()}
        disabled={disabled}
        className="q-command-palette__trigger"
        data-q-part="trigger"
      >
        {triggerContent}
      </button>
      <div
        {...api.getBackdropProps()}
        className="q-command-palette__backdrop"
        data-q-part="backdrop"
      />
      <div
        {...api.getPositionerProps()}
        className="q-command-palette__positioner"
        data-q-part="positioner"
        hidden={!api.open}
      >
        <div
          {...api.getContentProps()}
          className="q-command-palette__dialog"
          data-q-part="dialog"
        >
          <h2
            {...api.getTitleProps()}
            className="q-command-palette__title"
            data-q-part="title"
          >
            {label}
          </h2>
          <p
            {...api.getDescriptionProps()}
            className="q-command-palette__description"
            data-q-part="description"
          >
            {descriptionText}
          </p>
          <input
            ref={inputRef}
            id={inputId}
            className="q-command-palette__input"
            data-q-part="input"
            type="text"
            role="combobox"
            aria-expanded={api.open}
            aria-haspopup="listbox"
            aria-controls={listboxId}
            aria-activedescendant={
              highlighted ? paletteOptionId(baseId, highlighted) : undefined
            }
            aria-label={label}
            placeholder={placeholder ?? label}
            autoComplete="off"
            value={query}
            disabled={disabled}
            onChange={(event) => {
              const nextQuery = event.currentTarget.value;
              setQuery(nextQuery);
              setHighlightedId(
                firstEnabledPaletteCommand(
                  filterPaletteCommands(commands, nextQuery),
                )?.id ?? "",
              );
            }}
            onCompositionStart={() => {
              composingRef.current = true;
            }}
            onCompositionEnd={() => {
              composingRef.current = false;
            }}
            onKeyDown={(event) => {
              if (composingRef.current || event.nativeEvent.isComposing) return;
              if (event.key === "ArrowDown") {
                event.preventDefault();
                setHighlightedId(
                  nextPaletteCommandId(filtered, highlighted || null, 1) ?? "",
                );
              } else if (event.key === "ArrowUp") {
                event.preventDefault();
                setHighlightedId(
                  nextPaletteCommandId(filtered, highlighted || null, -1) ?? "",
                );
              } else if (event.key === "Home") {
                event.preventDefault();
                setHighlightedId(
                  firstEnabledPaletteCommand(filtered)?.id ?? "",
                );
              } else if (event.key === "End") {
                event.preventDefault();
                setHighlightedId(lastEnabledPaletteCommand(filtered)?.id ?? "");
              } else if (event.key === "Enter") {
                event.preventDefault();
                if (highlighted) invoke(highlighted);
              }
            }}
          />
          <button
            {...api.getCloseTriggerProps()}
            className="q-command-palette__close"
            data-q-part="close"
            aria-label="Close command palette"
          >
            {"×"}
          </button>
          <div
            id={listboxId}
            className="q-command-palette__listbox"
            data-q-part="listbox"
            role="listbox"
            aria-label={label}
          >
            {groups.map((group, groupIndex) => {
              const labelId = baseId + "-group-" + groupIndex;
              return (
                <div
                  key={groupIndex}
                  className="q-command-palette__group"
                  data-q-part="group"
                  role="group"
                  aria-labelledby={group.label ? labelId : undefined}
                >
                  {group.label ? (
                    <div
                      id={labelId}
                      className="q-command-palette__group-label"
                      data-q-part="group-label"
                    >
                      {group.label}
                    </div>
                  ) : null}
                  {group.commands.map((command) => (
                    <div
                      key={command.id}
                      id={paletteOptionId(baseId, command.id)}
                      className="q-command-palette__option"
                      data-q-part="option"
                      data-command-id={command.id}
                      data-state={
                        command.disabled
                          ? "disabled"
                          : highlighted === command.id
                            ? "highlighted"
                            : "enabled"
                      }
                      role="option"
                      aria-selected={highlighted === command.id}
                      aria-disabled={command.disabled || undefined}
                      onMouseEnter={() => {
                        if (!command.disabled) setHighlightedId(command.id);
                      }}
                      onClick={() => invoke(command.id)}
                    >
                      <span className="q-command-palette__option-label">
                        {command.label}
                      </span>
                      {command.shortcut ? (
                        <kbd
                          className="q-command-palette__shortcut"
                          data-q-part="shortcut"
                        >
                          {command.shortcut}
                        </kbd>
                      ) : null}
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
          <div
            className="q-command-palette__empty"
            data-q-part="empty"
            hidden={filtered.length > 0}
          >
            {emptyText}
          </div>
          <div
            className="q-command-palette__footer"
            data-q-part="footer"
            aria-hidden="true"
          >
            {"↑ ↓ Navigate · Enter Select · Esc Close"}
          </div>
        </div>
      </div>
    </div>
  );
}
