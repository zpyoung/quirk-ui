import { useEffect, useId, useMemo, useRef, useState } from "react";
import type {
  ComponentPropsWithoutRef,
  HTMLAttributes,
  ReactNode,
  Ref,
} from "react";
import { mergeProps, normalizeProps, useMachine } from "@zag-js/react";
import {
  accordionConnect,
  accordionMachine,
  COLLAPSIBLE_PANEL_VALUE,
  normalizeDisclosureItems,
  toAccordionProps,
  toCollapsibleProps,
} from "@zpyoung/quirk-core";
import type {
  AccordionMachineProps,
  AccordionValueChange,
  CollapsibleOpenChange,
  DisclosureItemInput,
} from "@zpyoung/quirk-core";
import { cx } from "../cx";

/** One accordion section; `content`/`children` may be any React node. */
export interface AccordionItem {
  value?: string;
  title?: string;
  label?: string;
  content?: ReactNode;
  children?: ReactNode;
  disabled?: boolean;
  lazy?: boolean;
}

export interface AccordionProps extends Omit<
  HTMLAttributes<HTMLDivElement>,
  "id" | "className" | "defaultValue" | "onChange"
> {
  id?: string;
  items?: readonly AccordionItem[];
  value?: readonly string[];
  defaultValue?: readonly string[];
  multiple?: boolean;
  collapsible?: boolean;
  disabled?: boolean;
  lazy?: boolean;
  onValueChange?: AccordionValueChange;
  onChange?: AccordionValueChange;
  className?: string;
  ref?: Ref<HTMLDivElement>;
}

export interface CollapsibleProps extends Omit<
  HTMLAttributes<HTMLDivElement>,
  "id" | "className"
> {
  id?: string;
  label?: string;
  open?: boolean;
  defaultOpen?: boolean;
  disabled?: boolean;
  lazy?: boolean;
  children?: ReactNode;
  onOpenChange?: CollapsibleOpenChange;
  className?: string;
  ref?: Ref<HTMLDivElement>;
}

function ChevronIndicator(props: ComponentPropsWithoutRef<"span">) {
  return (
    <span {...props}>
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="m6 9 6 6 6-6" />
      </svg>
    </span>
  );
}

export function Accordion({
  id,
  items,
  value,
  defaultValue,
  multiple,
  collapsible,
  disabled,
  lazy,
  onValueChange,
  onChange,
  className,
  ref,
  ...rest
}: AccordionProps) {
  const generatedId = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const machineId = id ?? `q-accordion-${generatedId}`;
  const changeRef = useRef({ onValueChange, onChange });
  changeRef.current = { onValueChange, onChange };
  const lastEmittedRef = useRef<string | null>(null);
  const prevValueRef = useRef<string | null>(null);
  const machineProps = useMemo<AccordionMachineProps & { id: string }>(
    () =>
      toAccordionProps(
        {
          value,
          defaultValue,
          multiple,
          collapsible,
          disabled,
          onValueChange: (next) => {
            const key = JSON.stringify(next);
            if (key === lastEmittedRef.current) return;
            lastEmittedRef.current = key;
            changeRef.current.onValueChange?.(next);
            changeRef.current.onChange?.(next);
          },
        },
        machineId,
      ) as AccordionMachineProps & { id: string },
    [value, defaultValue, multiple, collapsible, disabled, machineId],
  );
  const service = useMachine(accordionMachine, machineProps);
  const api = accordionConnect(service, normalizeProps);
  const normalized = useMemo(
    () =>
      normalizeDisclosureItems(
        items?.map((item): DisclosureItemInput => ({
          value: item.value,
          title: item.title,
          label: item.label,
          disabled: item.disabled,
          lazy: item.lazy,
        })),
        lazy ?? false,
      ),
    [items, lazy],
  );
  const [seen, setSeen] = useState<ReadonlySet<string>>(
    () => new Set(value ?? defaultValue ?? []),
  );
  let nextSeen: Set<string> | null = null;
  for (const v of api.value) {
    if (!seen.has(v)) {
      nextSeen ??= new Set(seen);
      nextSeen.add(v);
    }
  }
  if (nextSeen) setSeen(nextSeen);
  const triggerRefs = useRef(new Map<string, HTMLButtonElement>());
  const focusedInsideRef = useRef<string | null>(null);
  const valueKey = api.value.join("\u0001");
  useEffect(() => {
    const key = JSON.stringify(api.value);
    if (prevValueRef.current !== null && prevValueRef.current !== key) {
      lastEmittedRef.current = key;
    }
    prevValueRef.current = key;
  }, [valueKey, api.value]);
  const prevExpandedRef = useRef<readonly string[] | null>(null);
  useEffect(() => {
    const prev = prevExpandedRef.current;
    if (prev) {
      for (const v of prev) {
        if (api.value.includes(v)) continue;
        if (focusedInsideRef.current !== v) continue;
        const active = document.activeElement;
        const contentEl =
          active instanceof Element
            ? active.closest?.("[data-q-part='content']")
            : null;
        if (!active || active === document.body || contentEl) {
          triggerRefs.current.get(v)?.focus();
        }
        focusedInsideRef.current = null;
      }
    }
    prevExpandedRef.current = [...api.value];
  }, [valueKey, api.value]);
  return (
    <div
      {...mergeProps(api.getRootProps(), rest)}
      ref={ref}
      className={cx("q-accordion", className)}
      data-q-component="Accordion"
      data-q-part="root"
      {...(disabled ? { "data-disabled": true } : {})}
      onFocusCapture={(event) => {
        const target = event.target as HTMLElement;
        const contentEl = target.closest?.("[data-q-part='content']");
        focusedInsideRef.current =
          contentEl?.getAttribute("data-q-value") ?? null;
      }}
    >
      {normalized.map((item, index) => {
        const body = items?.[index]?.content ?? items?.[index]?.children;
        const mountContent = !item.lazy || seen.has(item.value);
        return (
          <div
            key={item.value}
            {...api.getItemProps(item)}
            className="q-accordion__item"
            data-q-part="item"
            data-q-value={item.value}
          >
            <h3 className="q-accordion__heading" data-q-part="heading">
              <button
                {...api.getItemTriggerProps(item)}
                ref={(el) => {
                  if (el) triggerRefs.current.set(item.value, el);
                  else triggerRefs.current.delete(item.value);
                }}
                className="q-accordion__trigger"
                data-q-part="trigger"
              >
                {item.title}
                <ChevronIndicator
                  {...{
                    ...api.getItemIndicatorProps(item),
                    className: "q-accordion__indicator",
                    "data-q-part": "indicator",
                  }}
                />
              </button>
            </h3>
            <div
              {...api.getItemContentProps(item)}
              className="q-accordion__content"
              data-q-part="content"
              data-q-value={item.value}
            >
              {mountContent ? body : null}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function Collapsible({
  id,
  label,
  open,
  defaultOpen,
  disabled,
  lazy,
  children,
  onOpenChange,
  className,
  ref,
  ...rest
}: CollapsibleProps) {
  const generatedId = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const machineId = id ?? `q-collapsible-${generatedId}`;
  const changeRef = useRef({ onOpenChange });
  changeRef.current = { onOpenChange };
  const lastEmittedRef = useRef<boolean | null>(null);
  const prevOpenRef = useRef<boolean | null>(null);
  const machineProps = useMemo<AccordionMachineProps & { id: string }>(
    () =>
      toCollapsibleProps(
        {
          open,
          defaultOpen,
          disabled,
          onOpenChange: (next) => {
            if (next === lastEmittedRef.current) return;
            lastEmittedRef.current = next;
            changeRef.current.onOpenChange?.(next);
          },
        },
        machineId,
      ) as AccordionMachineProps & { id: string },
    [open, defaultOpen, disabled, machineId],
  );
  const service = useMachine(accordionMachine, machineProps);
  const api = accordionConnect(service, normalizeProps);
  const isOpen = api.value.includes(COLLAPSIBLE_PANEL_VALUE);
  const [seen, setSeen] = useState(
    () => (open ?? defaultOpen ?? false) || isOpen,
  );
  if (isOpen && !seen) setSeen(true);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const focusedInsideRef = useRef(false);
  useEffect(() => {
    if (prevOpenRef.current !== null && prevOpenRef.current !== isOpen) {
      lastEmittedRef.current = isOpen;
    }
    prevOpenRef.current = isOpen;
  }, [isOpen]);
  const prevOpenStateRef = useRef<boolean | null>(null);
  useEffect(() => {
    const prev = prevOpenStateRef.current;
    if (prev === true && !isOpen && focusedInsideRef.current) {
      const active = document.activeElement;
      const contentEl =
        active instanceof Element
          ? active.closest?.("[data-q-part='content']")
          : null;
      if (!active || active === document.body || contentEl) {
        triggerRef.current?.focus();
      }
      focusedInsideRef.current = false;
    }
    prevOpenStateRef.current = isOpen;
  }, [isOpen]);
  const item = { value: COLLAPSIBLE_PANEL_VALUE, disabled: Boolean(disabled) };
  const labelText = label ?? "Collapsible";
  const body = children;
  const mountContent = !(lazy ?? false) || seen;
  return (
    <div
      {...mergeProps(api.getRootProps(), rest)}
      ref={ref}
      className={cx("q-collapsible", className)}
      data-q-component="Collapsible"
      data-q-part="root"
      data-state={isOpen ? "open" : "closed"}
      {...(disabled ? { "data-disabled": true } : {})}
      onFocusCapture={(event) => {
        const target = event.target as HTMLElement;
        focusedInsideRef.current = Boolean(
          target.closest?.("[data-q-part='content']"),
        );
      }}
    >
      <button
        {...api.getItemTriggerProps(item)}
        ref={triggerRef}
        className="q-collapsible__trigger"
        data-q-part="trigger"
      >
        {labelText}
        <ChevronIndicator
          {...{
            ...api.getItemIndicatorProps(item),
            className: "q-collapsible__indicator",
            "data-q-part": "indicator",
          }}
        />
      </button>
      <div
        {...api.getItemContentProps(item)}
        className="q-collapsible__content"
        data-q-part="content"
        data-q-value={COLLAPSIBLE_PANEL_VALUE}
      >
        {mountContent ? body : null}
      </div>
    </div>
  );
}
