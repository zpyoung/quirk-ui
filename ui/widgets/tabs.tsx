import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { ComponentPropsWithRef, ReactNode } from "react";
import { mergeProps, normalizeProps, useMachine } from "@zag-js/react";
import {
  fallbackTabAfterRemoval,
  resolveTabsValue,
  tabsConnect,
  tabsMachine,
  tabsPanelId,
  toTabsProps,
} from "@zpyoung/quirk-core";
import type {
  TabItem,
  TabsActivationMode,
  TabsAppearance,
  TabsDirection,
  TabsMachineProps,
  TabsOrientation,
} from "@zpyoung/quirk-core";
import { mergeRefs } from "../adapter";
import { cx } from "../cx";

export interface ReactTabItem {
  value: string;
  label?: ReactNode;
  content?: ReactNode;
  disabled?: boolean;
}

export interface TabsProps extends Omit<
  ComponentPropsWithRef<"div">,
  "defaultValue" | "dir"
> {
  label?: string;
  items?: readonly ReactTabItem[];
  value?: string | null;
  defaultValue?: string | null;
  orientation?: TabsOrientation;
  activationMode?: TabsActivationMode;
  appearance?: TabsAppearance;
  lazy?: boolean;
  loopFocus?: boolean;
  composite?: boolean;
  deselectable?: boolean;
  disabled?: boolean;
  dir?: TabsDirection;
  onValueChange?: (value: string | null) => void;
  onFocusChange?: (focusedValue: string | null) => void;
}

function readDir(el: HTMLElement | null): TabsDirection {
  if (typeof document === "undefined") return "ltr";
  let node: HTMLElement | null = el ? el.parentElement : null;
  while (node) {
    const dir = node.getAttribute("dir");
    if (dir) return dir === "rtl" ? "rtl" : "ltr";
    node = node.parentElement;
  }
  return document.documentElement.getAttribute("dir") === "rtl" ? "rtl" : "ltr";
}

export function Tabs({
  label,
  items: itemsProp,
  value: valueProp,
  defaultValue: defaultValueProp,
  orientation: orientationProp,
  activationMode: activationModeProp,
  appearance: appearanceProp,
  lazy = false,
  loopFocus,
  composite,
  deselectable,
  disabled = false,
  dir: dirProp,
  onValueChange,
  onFocusChange,
  id,
  className,
  ref,
  ...rest
}: TabsProps) {
  const generatedId = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const machineId = id ?? `q-tabs-${generatedId}`;
  const rootRef = useRef<HTMLDivElement | null>(null);
  const onValueChangeRef = useRef(onValueChange);
  onValueChangeRef.current = onValueChange;
  const onFocusChangeRef = useRef(onFocusChange);
  onFocusChangeRef.current = onFocusChange;

  const items: ReactTabItem[] = [];
  const seenValues = new Set<string>();
  for (const raw of itemsProp ?? []) {
    if (!raw || !raw.value || seenValues.has(raw.value)) continue;
    seenValues.add(raw.value);
    items.push({
      value: raw.value,
      label: raw.label ?? raw.value,
      content: raw.content,
      disabled: Boolean(disabled || raw.disabled),
    });
  }
  const coreItems: TabItem[] = items.map((item) => ({
    value: item.value,
    label: item.value,
    disabled: item.disabled,
  }));
  const enabledValues = coreItems
    .filter((item) => !item.disabled)
    .map((item) => item.value);

  const orientation: TabsOrientation =
    orientationProp === "vertical" ? "vertical" : "horizontal";
  const activationMode: TabsActivationMode =
    activationModeProp === "manual" ? "manual" : "automatic";
  const appearance: TabsAppearance =
    appearanceProp === "line" || appearanceProp === "pill"
      ? appearanceProp
      : "segment";

  const prevItemsRef = useRef<TabItem[] | null>(null);
  const focusedValueRef = useRef<string | null>(null);
  const focusInsideRef = useRef(false);
  const notifiedMissingRef = useRef("");
  const missingCacheRef = useRef({ key: "", value: null as string | null });
  const triggerKeyRef = useRef("");
  const mountedRef = useRef(false);

  const controlled = valueProp !== undefined;
  let effectiveValue: string | null | undefined;
  if (controlled) {
    if (valueProp === null) {
      effectiveValue = null;
    } else if (enabledValues.includes(valueProp)) {
      effectiveValue = valueProp;
    } else {
      const missingKey = `${valueProp}|${coreItems
        .map((item) => `${item.value}:${item.disabled ? 1 : 0}`)
        .join(",")}`;
      if (missingCacheRef.current.key === missingKey) {
        effectiveValue = missingCacheRef.current.value;
      } else {
        effectiveValue = fallbackTabAfterRemoval(
          prevItemsRef.current ?? coreItems,
          valueProp,
          coreItems,
        );
        missingCacheRef.current = { key: missingKey, value: effectiveValue };
      }
    }
  }
  const resolvedDefault = resolveTabsValue(coreItems, defaultValueProp);

  const [autoDir, setAutoDir] = useState<TabsDirection>("ltr");
  const effectiveDir: TabsDirection = dirProp ?? autoDir;

  const [visited, setVisited] = useState<ReadonlySet<string>>(() => new Set());
  const markVisited = (value: string) =>
    setVisited((prev) => {
      if (prev.has(value)) return prev;
      const next = new Set(prev);
      next.add(value);
      return next;
    });

  const machineProps = useMemo<TabsMachineProps & { id: string }>(
    () =>
      toTabsProps(
        {
          label,
          items: coreItems,
          value: effectiveValue,
          defaultValue: resolvedDefault,
          orientation,
          activationMode,
          loopFocus,
          composite,
          deselectable,
          disabled,
          dir: effectiveDir,
          onValueChange: (value) => {
            if (value) markVisited(value);
            if (mountedRef.current) onValueChangeRef.current?.(value);
          },
          onFocusChange: (value) => {
            if (mountedRef.current) onFocusChangeRef.current?.(value);
          },
        },
        machineId,
      ) as TabsMachineProps & { id: string },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      machineId,
      effectiveValue,
      resolvedDefault,
      orientation,
      activationMode,
      effectiveDir,
      loopFocus,
      composite,
      deselectable,
      disabled,
      label,
      itemsProp,
    ],
  );
  const service = useMachine(tabsMachine, machineProps);
  const api = tabsConnect(service, normalizeProps);

  // Enable change callbacks only after the machine has started: Zag queues
  // its start (and any resulting transitions) in a microtask from a layout
  // effect, so deferring past one microtask here guarantees initial
  // machine emissions are suppressed in every scheduling order, matching
  // the vanilla adapter's post-start `machineLive` guard.
  useEffect(() => {
    let live = true;
    queueMicrotask(() => {
      if (live) mountedRef.current = true;
    });
    return () => {
      live = false;
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (dirProp) return;
    const sync = () => {
      const next = readDir(rootRef.current);
      setAutoDir((prev) => (prev === next ? prev : next));
    };
    sync();
    if (
      typeof MutationObserver === "undefined" ||
      typeof document === "undefined"
    )
      return;
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, {
      attributes: true,
      subtree: true,
      attributeFilter: ["dir"],
    });
    return () => observer.disconnect();
  }, [dirProp]);

  useEffect(() => {
    const prevItems = prevItemsRef.current;
    const currentValue = api.value;
    const wasFocusedValue = focusInsideRef.current
      ? focusedValueRef.current
      : null;
    let focusFallback: string | null = null;

    if (controlled) {
      if (valueProp && !enabledValues.includes(valueProp)) {
        const key = `${valueProp}->${effectiveValue ?? ""}`;
        if (notifiedMissingRef.current !== key) {
          notifiedMissingRef.current = key;
          if (effectiveValue) markVisited(effectiveValue);
          onValueChangeRef.current?.(effectiveValue ?? null);
        }
        if (
          effectiveValue &&
          wasFocusedValue &&
          !enabledValues.includes(wasFocusedValue)
        ) {
          focusFallback = effectiveValue;
        }
      } else {
        notifiedMissingRef.current = "";
      }
    } else if (currentValue && !enabledValues.includes(currentValue)) {
      const fallback = fallbackTabAfterRemoval(
        prevItems ?? [],
        currentValue,
        coreItems,
      );
      if (fallback) {
        markVisited(fallback);
        api.setValue(fallback);
      } else {
        api.clearValue();
      }
      if (
        fallback &&
        wasFocusedValue &&
        !enabledValues.includes(wasFocusedValue)
      ) {
        focusFallback = fallback;
      }
    } else if (!currentValue && prevItems) {
      const hadEnabled = prevItems.some((item) => !item.disabled);
      if (!hadEnabled && enabledValues.length > 0) {
        const fallback = enabledValues[0];
        markVisited(fallback);
        api.setValue(fallback);
      }
    }

    prevItemsRef.current = coreItems;
    const triggerKey = coreItems.map((item) => item.value).join("|");
    if (triggerKey !== triggerKeyRef.current) {
      triggerKeyRef.current = triggerKey;
      const valueNow = api.value;
      if (valueNow) api.setIndicatorRect(valueNow);
    }
    if (focusFallback) {
      focusedValueRef.current = focusFallback;
      const rootEl = rootRef.current;
      if (rootEl) {
        for (const el of Array.from(
          rootEl.querySelectorAll<HTMLElement>('[role="tab"]'),
        )) {
          if (el.dataset.value === focusFallback) {
            el.focus();
            break;
          }
        }
      }
    }
  });

  const onFocusCapture = (event: { target: EventTarget | null }) => {
    const target = event.target as HTMLElement | null;
    const trigger = target?.closest?.('[role="tab"]') as HTMLElement | null;
    if (trigger && rootRef.current?.contains(trigger)) {
      focusInsideRef.current = true;
      focusedValueRef.current = trigger.dataset.value ?? null;
    }
  };
  const onBlurCapture = (event: { relatedTarget: EventTarget | null }) => {
    const related = event.relatedTarget as HTMLElement | null;
    if (!related || !rootRef.current?.contains(related)) {
      focusInsideRef.current = false;
      focusedValueRef.current = null;
    }
  };

  const mergedRoot = mergeProps(api.getRootProps(), rest, {
    onFocusCapture,
    onBlurCapture,
  });
  const listProps = api.getListProps();
  const indicatorProps = api.getIndicatorProps();
  const mountedItems = items.filter(
    (item) => !lazy || visited.has(item.value) || api.value === item.value,
  );

  return (
    <div
      {...mergedRoot}
      ref={mergeRefs(ref, rootRef)}
      className={cx(
        mergedRoot.className as string | undefined,
        "q-tabs",
        `q-tabs--${appearance}`,
        orientation === "vertical" ? "q-tabs--vertical" : undefined,
        className,
      )}
      data-q-component="Tabs"
      data-q-part="root"
      data-appearance={appearance}
      data-orientation={orientation}
      data-value={api.value ?? undefined}
      dir={effectiveDir}
    >
      <div
        {...listProps}
        className={cx(
          listProps.className as string | undefined,
          "q-tabs__list",
        )}
        data-q-part="list"
      >
        {items.map((item) => {
          const triggerProps = api.getTriggerProps({
            value: item.value,
            disabled: item.disabled,
          });
          return (
            <button
              key={item.value}
              {...triggerProps}
              className={cx(
                triggerProps.className as string | undefined,
                "q-tabs__trigger",
              )}
              data-q-part="trigger"
              aria-controls={tabsPanelId(machineId, item.value)}
            >
              {item.label}
            </button>
          );
        })}
        <span
          {...indicatorProps}
          className={cx(
            indicatorProps.className as string | undefined,
            "q-tabs__indicator",
          )}
          data-q-part="indicator"
          aria-hidden="true"
        />
      </div>
      {mountedItems.map((item) => {
        const contentProps = api.getContentProps({ value: item.value });
        return (
          <div
            key={item.value}
            {...contentProps}
            className={cx(
              contentProps.className as string | undefined,
              "q-tabs__content",
            )}
            data-q-part="content"
            data-value={item.value}
          >
            {item.content}
          </div>
        );
      })}
    </div>
  );
}
