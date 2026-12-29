/**
 * Type-only consumption-mapping exhibits for Button, Switch and Dialog.
 *
 * This file pins the shape shared by the three consumption modes without
 * importing any renderer at runtime: no React, React package, vanilla
 * package or lucide-react imports, and every sample is a type or an ambient
 * (`declare`) const, so the file erases on compile. Real prop types live in
 * the renderer packages and real component metadata lives in the generated
 * core registry; neither is duplicated here.
 *
 * Mapping pinned here (see docs/architecture.md):
 * - React props = shared props + React-only extras (icons, nodes) + an
 *   `on<Event>` callback per spec event.
 * - Vanilla options = shared (JSON-safe) props + optional JS callbacks;
 *   external control goes through `handle.update(patch)` and emits nothing,
 *   internal changes arrive via `handle.on("change", ...)` / `q:change`.
 * - HTML options = the JSON-safe subset only, parsed from `data-q-options`.
 * - Controlled state uses the value prop (`checked`, `open`); uncontrolled
 *   state uses `defaultChecked` / `defaultOpen` as the seed value.
 */
import type { ComponentSpec, Target } from "../core/contract";

export type Equal<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2
    ? true
    : false;
export type Expect<T extends true> = T;

export type CallbackPropName<EventName extends string> =
  `on${Capitalize<EventName>}`;

/** Spec event records (`{ valueChange: "..." }`) -> callback prop types. */
export type EventCallbackProps<Events extends Record<string, string>> = {
  [EventName in keyof Events as CallbackPropName<EventName & string>]: (
    payload: unknown,
  ) => void;
};
export type SpecEventCallbackProps<S extends ComponentSpec> =
  EventCallbackProps<S["events"]>;

export type JsonValue =
  string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };

export interface ConsumptionModes<ReactProps, VanillaOptions, HtmlOptions> {
  react: ReactProps;
  vanilla: VanillaOptions;
  html: HtmlOptions;
}

/** Minimal handle shape mirrored from the vanilla runtime contract. */
export interface SampleHandle<Options, Detail = unknown> {
  element: unknown;
  update(patch: Partial<Options>): void;
  on(name: string, listener: (detail: Detail) => void): () => void;
  destroy(): void;
  focus(): void;
}

/* ------------------------------- Button ------------------------------ */
/* Native <button>; no value state, so no controlled/uncontrolled split.
   `icon`/`children` nodes stay React-only in the real props (typed loosely
   here to keep this exhibit dependency-free); HTML carries them as markup. */

export interface ButtonSharedProps {
  variant?: "primary" | "secondary" | "quiet" | "danger";
  type?: "button" | "submit" | "reset";
  disabled?: boolean;
  children: string;
}

export interface ButtonReactProps extends ButtonSharedProps {
  icon?: unknown;
  onClick?: (event: { preventDefault(): void; currentTarget: unknown }) => void;
}

export type ButtonVanillaOptions = ButtonSharedProps;
export type ButtonHtmlOptions = Omit<ButtonSharedProps, "children">;

export type ButtonModes = ConsumptionModes<
  ButtonReactProps,
  ButtonVanillaOptions,
  ButtonHtmlOptions
>;

export declare const buttonReact: ButtonReactProps;
export declare const buttonVanillaOptions: ButtonVanillaOptions;
export declare const buttonHandle: SampleHandle<ButtonVanillaOptions>;
export declare const buttonHtmlOptions: ButtonHtmlOptions;

export type ButtonModesCoverAllTargets = Expect<
  Equal<keyof ButtonModes, Target>
>;
export type ButtonHtmlVariantIsJsonText = Expect<
  Equal<
    ButtonHtmlOptions["variant"],
    "primary" | "secondary" | "quiet" | "danger" | undefined
  >
>;

/* ------------------------------- Switch ------------------------------ */

export interface SwitchSharedProps {
  label: string;
  name?: string;
  value?: string;
  disabled?: boolean;
  required?: boolean;
}

export interface SwitchNativeEvent {
  currentTarget: { checked: boolean };
  preventDefault(): void;
}

/**
 * The Switch spec's only event is `change` (detail: checked boolean).
 * In React that event surfaces as the baseline native `onChange` (the DOM
 * event; read `currentTarget.checked`); vanilla/HTML surface the same
 * event as `q:change` with the boolean as detail. There is no separate
 * semantic value callback for this native control.
 */
export type SwitchReactStateProps =
  | { checked: boolean; defaultChecked?: undefined }
  | { checked?: undefined; defaultChecked?: boolean };

export type SwitchVanillaStateProps =
  { checked: boolean } | { checked?: undefined; defaultChecked?: boolean };

export type SwitchReactProps = SwitchSharedProps &
  SwitchReactStateProps & {
    /** Native `change` event, not the boolean detail vanilla delivers. */
    onChange?: (event: SwitchNativeEvent) => void;
  };

export type SwitchVanillaOptions = SwitchSharedProps & SwitchVanillaStateProps;

/** HTML/JSON has no callbacks: state arrives via options, leaves via events. */
export type SwitchHtmlOptions = SwitchSharedProps & SwitchVanillaStateProps;

export type SwitchModes = ConsumptionModes<
  SwitchReactProps,
  SwitchVanillaOptions,
  SwitchHtmlOptions
>;

/** Externally controlled vanilla update: patch the value, emit nothing. */
export type SwitchExternalUpdate = { checked: boolean };

export declare const switchReactControlled: SwitchReactProps;
export declare const switchReactUncontrolled: SwitchReactProps;
export declare const switchVanilla: SampleHandle<SwitchVanillaOptions, boolean>;
export declare const switchHtmlControlled: SwitchHtmlOptions;
export declare const switchHtmlUncontrolled: SwitchHtmlOptions;

export type SwitchControlledMember = Expect<
  Equal<
    Extract<SwitchReactStateProps, { checked: boolean }>,
    { checked: boolean; defaultChecked?: undefined }
  >
>;
export type SwitchModesCoverAllTargets = Expect<
  Equal<keyof SwitchModes, Target>
>;
export type SwitchHtmlLabelIsText = Expect<
  Equal<SwitchHtmlOptions["label"], string>
>;

/* ------------------------------- Dialog ------------------------------ */

export interface DialogSharedProps {
  title: string;
  description?: string;
  modal?: boolean;
}

export type DialogReactStateProps =
  | {
      open: boolean;
      onOpenChange: (open: boolean) => void;
      defaultOpen?: undefined;
    }
  | {
      open?: undefined;
      defaultOpen?: boolean;
      onOpenChange?: (open: boolean) => void;
    };

export type DialogVanillaStateProps =
  { open: boolean } | { open?: undefined; defaultOpen?: boolean };

export type DialogReactProps = DialogSharedProps &
  DialogReactStateProps & {
    /** ReactNode in the real props; kept loose for this type-only exhibit. */
    children?: unknown;
    trigger?: unknown;
  };

export type DialogVanillaOptions = DialogSharedProps &
  DialogVanillaStateProps & {
    onOpenChange?: (open: boolean) => void;
  };

export type DialogHtmlOptions = DialogSharedProps & DialogVanillaStateProps;

export type DialogModes = ConsumptionModes<
  DialogReactProps,
  DialogVanillaOptions,
  DialogHtmlOptions
>;

/** Externally controlled vanilla update: patch visibility, emit nothing. */
export type DialogExternalUpdate = { open: boolean };

export declare const dialogReactControlled: DialogReactProps;
export declare const dialogReactUncontrolled: DialogReactProps;
export declare const dialogVanilla: SampleHandle<DialogVanillaOptions, boolean>;
export declare const dialogHtmlControlled: DialogHtmlOptions;
export declare const dialogHtmlUncontrolled: DialogHtmlOptions;

export type DialogControlledMember = Expect<
  Equal<
    Extract<DialogReactStateProps, { open: boolean }>,
    {
      open: boolean;
      onOpenChange: (open: boolean) => void;
      defaultOpen?: undefined;
    }
  >
>;
export type DialogModesCoverAllTargets = Expect<
  Equal<keyof DialogModes, Target>
>;
export type DialogHtmlTitleIsText = Expect<
  Equal<DialogHtmlOptions["title"], string>
>;
export type EventCallbackNamesArePrefixed = Expect<
  Equal<
    EventCallbackProps<{ valueChange: string; openChange: string }>,
    {
      onValueChange: (payload: unknown) => void;
      onOpenChange: (payload: unknown) => void;
    }
  >
>;
