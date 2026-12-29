/**
 * Two-root hydration fixture, shared expectations for the vanilla adapter:
 * two independent [data-hydration-root] .q-ui wrappers, unique ids per root
 * (React identifierPrefix), and user-action events logged to
 * window.__quirkEvents as "root:name[:detail]". Each root is server rendered
 * (see tests/react.spec.ts) and hydrated here under StrictMode; opened
 * directly via Vite the empty containers fall back to client rendering.
 */
import { StrictMode, useEffect, useRef, useState } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import {
  Button,
  QuirkProvider,
  SegmentedControl,
  SelectField,
  Slot,
  Switch,
  TextField,
  mergeRefs,
  useControlledState,
  useQuirkId,
} from "@zpyoung/quirk-ui";

declare global {
  interface Window {
    __quirkEvents?: string[];
    __quirkRefs?: Record<string, unknown>;
    __quirkErrors?: string[];
    __quirkHydratedRoots?: string[];
  }
}

function record(rootId: string, name: string, detail?: unknown): void {
  if (typeof window === "undefined") return;
  window.__quirkEvents ??= [];
  window.__quirkEvents.push(
    detail === undefined
      ? rootId + ":" + name
      : rootId + ":" + name + ":" + String(detail),
  );
}

function AdapterDemo({
  rootId,
  controlled,
}: {
  rootId: string;
  controlled: boolean;
}) {
  const [external, setExternal] = useState("off");
  const [value, setValue, isControlled] = useControlledState<string>({
    value: controlled ? external : undefined,
    defaultValue: controlled ? "off" : "on",
    onChange: (next) => {
      record(rootId, "adapter", next);
      if (controlled) setExternal(next);
    },
  });
  const generatedId = useQuirkId("q-generated");
  return (
    <div data-testid={rootId + "-adapter"}>
      <Button
        type="button"
        aria-pressed={value === "on"}
        onClick={() => setValue(value === "on" ? "off" : "on")}
      >
        {(isControlled ? "Controlled " : "Uncontrolled ") + value}
      </Button>
      <span data-testid={rootId + "-adapter-value"}>
        {(isControlled ? "controlled" : "uncontrolled") + ":" + value}
      </span>
      <span id={generatedId} data-testid={rootId + "-generated"}>
        generated
      </span>
      {controlled ? (
        <button
          type="button"
          data-testid={rootId + "-external"}
          onClick={() =>
            setExternal((previous) => (previous === "on" ? "off" : "on"))
          }
        >
          External update
        </button>
      ) : null}
    </div>
  );
}

export function HydrationRoot({ rootId }: { rootId: "a" | "b" }) {
  const [segment, setSegment] = useState(rootId === "a" ? "week" : "day");
  const saveRef = useRef<HTMLButtonElement>(null);
  const textRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    window.__quirkHydratedRoots ??= [];
    if (!window.__quirkHydratedRoots.includes(rootId)) {
      window.__quirkHydratedRoots.push(rootId);
    }
    window.__quirkRefs ??= {};
    if (saveRef.current)
      window.__quirkRefs[rootId + "-save-object"] = saveRef.current;
    if (textRef.current)
      window.__quirkRefs[rootId + "-text-object"] = textRef.current;
    return () => {
      window.__quirkHydratedRoots = (window.__quirkHydratedRoots ?? []).filter(
        (id) => id !== rootId,
      );
    };
  }, [rootId]);

  const saveMerged = mergeRefs(saveRef, (node: any) => {
    if (node && typeof window !== "undefined") {
      window.__quirkRefs ??= {};
      window.__quirkRefs[rootId + "-save"] = node;
    }
  });
  const textMerged = mergeRefs(textRef, (node: any) => {
    if (node && typeof window !== "undefined") {
      window.__quirkRefs ??= {};
      window.__quirkRefs[rootId + "-text"] = node;
    }
  });

  return (
    <QuirkProvider data-testid={"root-" + rootId} data-hydration-root={rootId}>
      <h2>{"Root " + rootId.toUpperCase()}</h2>
      <Button
        type="button"
        ref={saveMerged}
        onClick={() => record(rootId, "button")}
      >
        {"Save " + rootId.toUpperCase()}
      </Button>
      <TextField
        label={"Name " + rootId.toUpperCase()}
        defaultValue={rootId === "a" ? "Ada" : "Grace"}
        ref={textMerged}
        onChange={(event) => record(rootId, "text", event.currentTarget.value)}
      />
      <SelectField
        label={"Plan " + rootId.toUpperCase()}
        defaultValue={rootId === "a" ? "pro" : "free"}
        onChange={(event) =>
          record(rootId, "select", event.currentTarget.value)
        }
      >
        <option value="free">Free</option>
        <option value="pro">Pro</option>
      </SelectField>
      <SegmentedControl
        label={"Mode " + rootId.toUpperCase()}
        options={[
          { value: "day", label: "Day" },
          { value: "week", label: "Week" },
        ]}
        value={segment}
        onChange={(next) => {
          record(rootId, "segmented", next);
          setSegment(next);
        }}
      />
      <Switch
        label={"Alerts " + rootId.toUpperCase()}
        defaultChecked={rootId === "a"}
        onChange={(event) =>
          record(rootId, "switch", event.currentTarget.checked)
        }
      />
      <AdapterDemo rootId={rootId} controlled={rootId === "a"} />
      <Slot className="q-from-slot" onClick={() => record(rootId, "slot")}>
        <button type="button" className="slot-child">
          {"Slot " + rootId.toUpperCase()}
        </button>
      </Slot>
    </QuirkProvider>
  );
}

const HYDRATION_ROOTS: Array<{ rootId: "a" | "b"; domId: string }> = [
  { rootId: "a", domId: "root-a" },
  { rootId: "b", domId: "root-b" },
];

function boot(): void {
  for (const { rootId, domId } of HYDRATION_ROOTS) {
    const el = document.getElementById(domId);
    if (!el) continue;
    const tree = (
      <StrictMode>
        <HydrationRoot rootId={rootId} />
      </StrictMode>
    );
    const onError = (error: unknown) => {
      window.__quirkErrors ??= [];
      window.__quirkErrors.push(
        error instanceof Error ? error.message : String(error),
      );
    };
    if (el.childNodes.length > 0) {
      hydrateRoot(el, tree, {
        identifierPrefix: rootId,
        onRecoverableError: onError,
        onUncaughtError: onError,
      });
    } else {
      createRoot(el, {
        identifierPrefix: rootId,
        onUncaughtError: onError,
      }).render(tree);
    }
  }
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot, { once: true });
  } else {
    boot();
  }
}
