import {
  cloneElement,
  isValidElement,
  useCallback,
  useEffect,
  useId as useReactId,
  useRef,
  useState,
} from "react";
import type {
  ReactElement,
  ReactNode,
  Ref,
  RefCallback,
  RefObject,
} from "react";
import { cx } from "./cx";

/* Ref composition ------------------------------------------------------- */

export function mergeRefs<T>(
  ...refs: Array<Ref<T> | undefined | null>
): RefCallback<T> {
  return (instance) => {
    const cleanups: Array<() => void> = [];
    const cleaned = new Set<unknown>();
    for (const ref of refs) {
      if (!ref) continue;
      if (typeof ref === "function") {
        const cleanup = (ref as RefCallback<T>)(instance);
        if (typeof cleanup === "function") {
          cleanups.push(cleanup);
          cleaned.add(ref);
        }
      } else {
        (ref as { current: T | null }).current = instance;
      }
    }
    if (!cleanups.length) return undefined;
    return () => {
      for (const cleanup of cleanups) cleanup();
      for (const ref of refs) {
        if (!ref) continue;
        if (typeof ref === "function") {
          if (!cleaned.has(ref)) (ref as RefCallback<T>)(null);
        } else {
          (ref as { current: T | null }).current = null;
        }
      }
    };
  };
}

export const composeRefs = mergeRefs;

/* Callbacks ------------------------------------------------------------- */

export function useLatestCallback<A extends unknown[], R>(
  fn: (...args: A) => R,
): (...args: A) => R {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    ref.current = fn;
  });
  return useCallback((...args: A) => ref.current(...args), []);
}

export const useCallbackRef = useLatestCallback;

export type AnyHandler = ((event: any) => void) | undefined | null | false;

export function composeEventHandlers(
  ...handlers: AnyHandler[]
): (event: any) => void {
  return (event: any) => {
    for (const handler of handlers) {
      if (!handler) continue;
      handler(event);
      if (event?.defaultPrevented) break;
    }
  };
}

export function mergeProps<T extends Record<string, any>>(
  ...sets: Array<Partial<T> | undefined | null>
): T {
  const out: Record<string, any> = {};
  for (const set of sets) {
    if (!set) continue;
    for (const [key, value] of Object.entries(set)) {
      if (value === undefined) continue;
      if (key === "className") {
        out.className = cx(out.className, value as string);
      } else if (key === "style") {
        out.style = { ...out.style, ...(value as object) };
      } else if (key === "ref") {
        out.ref = out.ref ? mergeRefs(out.ref, value as Ref<unknown>) : value;
      } else if (/^on[A-Z]/.test(key) && typeof value === "function") {
        out[key] = out[key]
          ? composeEventHandlers(out[key], value as AnyHandler)
          : value;
      } else {
        out[key] = value;
      }
    }
  }
  return out as T;
}

/* Controlled state ------------------------------------------------------ */

export interface ControlledStateOptions<T> {
  value?: T;
  defaultValue?: T;
  onChange?: (value: T) => void;
}

export type SetControlledState<T> = (next: T | ((previous: T) => T)) => void;

export function useControlledState<T>({
  value,
  defaultValue,
  onChange,
}: ControlledStateOptions<T>): [T, SetControlledState<T>, boolean] {
  const [uncontrolledValue, setUncontrolledValue] = useState(defaultValue as T);
  const controlled = value !== undefined;
  const current = controlled ? (value as T) : uncontrolledValue;
  const currentRef = useRef(current);
  currentRef.current = current;
  const controlledRef = useRef(controlled);
  controlledRef.current = controlled;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const setValue = useCallback<SetControlledState<T>>((next) => {
    const resolved =
      typeof next === "function"
        ? (next as (previous: T) => T)(currentRef.current)
        : next;
    if (!controlledRef.current) setUncontrolledValue(resolved);
    onChangeRef.current?.(resolved);
  }, []);
  return [current, setValue, controlled];
}

export const useControllableState = useControlledState;

/* Stable ids ------------------------------------------------------------ */

export type QuirkIdOptions = { prefix?: string; id?: string };

export function useQuirkId(
  prefixOrOptions: string | QuirkIdOptions = "q",
  explicitId?: string,
): string {
  const generated = useReactId().replace(/[^a-zA-Z0-9_-]/g, "");
  const prefix =
    typeof prefixOrOptions === "string"
      ? prefixOrOptions
      : (prefixOrOptions.prefix ?? "q");
  const explicit =
    explicitId ??
    (typeof prefixOrOptions === "string" ? undefined : prefixOrOptions.id);
  return explicit ?? (prefix ? prefix + "-" + generated : generated);
}

export const useStableId = useQuirkId;

export function resolveId(
  explicitId: string | undefined,
  fallback: string,
): string {
  return explicitId ?? fallback;
}

export function partId(baseId: string, part: string): string {
  return baseId + "-" + part;
}

/* Part attributes ------------------------------------------------------- */

export function partProps(
  part: string,
  extra?: Record<string, unknown>,
): Record<string, unknown> {
  return { "data-q-part": part, ...extra };
}

export function rootProps(
  component: string,
  extra?: Record<string, unknown>,
): Record<string, unknown> {
  return { "data-q-component": component, "data-q-part": "root", ...extra };
}

export const getPartProps = partProps;
export const getRootProps = rootProps;

export function dataState(
  state: boolean | string | undefined,
): string | undefined {
  if (typeof state === "boolean") return state ? "open" : "closed";
  return state;
}

/* Hydration ------------------------------------------------------------- */

export function useHydrated(): boolean {
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => {
    setHydrated(true);
  }, []);
  return hydrated;
}

export const useIsMounted = useHydrated;

export function ClientOnly({
  children,
  fallback = null,
}: {
  children: ReactNode | (() => ReactNode);
  fallback?: ReactNode;
}) {
  const hydrated = useHydrated();
  if (!hydrated) return <>{fallback}</>;
  return <>{typeof children === "function" ? children() : children}</>;
}

/* Native listeners (effect lifetime = component lifetime) --------------- */

type EventTargetInput =
  | EventTarget
  | RefObject<EventTarget | null>
  | (() => EventTarget | null | undefined)
  | null
  | undefined;

function resolveTarget(target: EventTargetInput): EventTarget | undefined {
  if (!target) return undefined;
  if (typeof target === "function") return target() ?? undefined;
  if ("current" in target) return target.current ?? undefined;
  return target;
}

export function useEventListener(
  target: EventTargetInput,
  type: string,
  handler: (event: any) => void,
  options?: AddEventListenerOptions | boolean,
): void {
  const latest = useLatestCallback(handler);
  useEffect(() => {
    const el = resolveTarget(target);
    if (!el) return;
    const listener = (event: Event) => latest(event);
    el.addEventListener(type, listener, options);
    return () => el.removeEventListener(type, listener, options);
  }, [target, type, latest, options]);
}

/* Slots ----------------------------------------------------------------- */

export type SlotProps = Record<string, any> & { children?: ReactNode };

/**
 * Renders the single child element with this component's props merged onto
 * it: className/style combine, event handlers compose (child first, stop on
 * preventDefault), refs compose. Non-element children render unchanged.
 */
export function Slot({ children, ...props }: SlotProps) {
  if (!isValidElement(children)) return <>{children}</>;
  const child = children as ReactElement<Record<string, any>>;
  const childRef = (child as unknown as { ref?: Ref<unknown> }).ref;
  const merged = mergeProps<Record<string, any>>(child.props, props);
  merged.ref = mergeRefs(childRef, (props as { ref?: Ref<unknown> }).ref);
  // mergeProps already composed any ref found in props; drop duplicates.
  if (!childRef && !(props as { ref?: unknown }).ref) delete merged.ref;
  return cloneElement(child, merged);
}

export function IconSlot({
  children,
  className,
}: {
  children?: ReactNode;
  className?: string;
}) {
  if (!children) return null;
  return (
    <span aria-hidden="true" className={cx("q-icon", className)}>
      {children}
    </span>
  );
}
