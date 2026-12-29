import { spec } from "../contract";

/** One entry in the single navigation model shared by the desktop list, the overflow menu and the mobile drawer. */
export interface NavbarLink {
  /** Stable route value reported by `valueChange`; defaults to `id`, then `href`. */
  value?: string;
  /** Alias for {@link NavbarLink.value} when `value` is omitted. */
  id?: string;
  /** Visible link text and accessible name. */
  label: string;
  /** Native anchor href, applied verbatim. */
  href: string;
  /** Icon content rendered before the label inside an aria-hidden span. JSON strings render as text. */
  icon?: string;
  /** Disabled links render without href, with aria-disabled, and never activate. */
  disabled?: boolean;
  /** Overflow links render in the overflow menu instead of the primary list, and in every drawer list. */
  overflow?: boolean;
  /** Marks this link as the initially current route (uncontrolled only). */
  current?: boolean;
}

/** Brand link shown at the inline-start edge of the bar. */
export interface NavbarBrand {
  label: string;
  href?: string;
  icon?: string;
}

/** Single structured action rendered as a native link in the actions area. */
export interface NavbarAction {
  label: string;
  href: string;
  icon?: string;
}

/** Link after normalization: value and flags are always resolved. */
export interface NavbarResolvedLink {
  value: string;
  label: string;
  href: string;
  icon?: string;
  disabled: boolean;
  overflow: boolean;
}

/** Framework-agnostic Navbar options shared by the React and vanilla adapters. */
export interface NavbarOptions {
  /** aria-label for the primary nav landmark (default "Primary"). */
  label?: string;
  brand?: NavbarBrand;
  links?: readonly NavbarLink[];
  /** Controlled current route value. */
  value?: string;
  /** Initial current route value (uncontrolled only). */
  defaultValue?: string;
  /** Controlled mobile drawer state. */
  mobileOpen?: boolean;
  /** Initial mobile drawer state (uncontrolled only). */
  defaultMobileOpen?: boolean;
  /** Fires with the new route value on user activation only. */
  onValueChange?: (value: string) => void;
  /** Fires with the drawer state on user interaction only. */
  onMobileOpenChange?: (open: boolean) => void;
  /** Overflow menu trigger text (default "More"). */
  overflowLabel?: string;
  /** Mobile drawer trigger text (default "Menu"). */
  mobileLabel?: string;
  /** Structured action link in the actions area. */
  action?: NavbarAction;
  className?: string;
  id?: string;
}

/** Resolve every link's value (value ?? id ?? href) and flags, dropping entries without label/href. */
export function normalizeNavbarLinks(
  links: readonly NavbarLink[] | null | undefined,
): NavbarResolvedLink[] {
  if (!Array.isArray(links)) return [];
  const out: NavbarResolvedLink[] = [];
  for (const link of links) {
    if (!link || typeof link !== "object") continue;
    const label = link.label == null ? "" : String(link.label);
    const href = link.href == null ? "" : String(link.href);
    if (!label || !href) continue;
    const rawValue =
      link.value != null && String(link.value) !== ""
        ? String(link.value)
        : link.id != null && String(link.id) !== ""
          ? String(link.id)
          : href;
    out.push({
      value: rawValue,
      label,
      href,
      icon:
        link.icon != null && String(link.icon) !== ""
          ? String(link.icon)
          : undefined,
      disabled: Boolean(link.disabled),
      overflow: Boolean(link.overflow),
    });
  }
  return out;
}

/** A link is primary unless flagged overflow. The drawer always lists every link. */
export function partitionNavbarLinks(links: readonly NavbarResolvedLink[]): {
  primary: NavbarResolvedLink[];
  overflow: NavbarResolvedLink[];
  all: NavbarResolvedLink[];
} {
  return {
    primary: links.filter((link) => !link.overflow),
    overflow: links.filter((link) => link.overflow),
    all: [...links],
  };
}

/** Current route: controlled value, then defaultValue, then the first link flagged current. */
export function resolveNavbarValue(
  links: readonly NavbarLink[],
  value?: string | null,
  defaultValue?: string | null,
): string | undefined {
  if (value != null && value !== "") return String(value);
  if (defaultValue != null && defaultValue !== "") return String(defaultValue);
  const flagged = (links ?? []).find((link) => link && link.current);
  if (flagged) {
    const resolved = normalizeNavbarLinks([flagged])[0];
    return resolved?.value;
  }
  return undefined;
}

/** Find a resolved link by its route value. */
export function findNavbarLink(
  links: readonly NavbarResolvedLink[],
  value: string | null | undefined,
): NavbarResolvedLink | undefined {
  if (value == null || value === "") return undefined;
  return links.find((link) => link.value === String(value));
}

/** Viewport width (px) below which the mobile drawer replaces the primary list. Keep in sync with css/widgets/navbar.css. */
export const NAVBAR_BREAKPOINT_PX = 768;

export const navbarSpecs = [
  spec({
    name: "Navbar",
    description:
      "Top navigation bar composed from NavItem links, an overflow Menu and a mobile Drawer over one shared link model. Brand link, primary links, structured/slot actions and overflow items keep native anchor semantics; the drawer repeats the same labels and current route on narrow viewports. Crossing to desktop width closes an open drawer and moves focus to a visible link.",
    parts: [
      "root",
      "nav",
      "list",
      "item",
      "actions",
      "overflow",
      "mobile",
      "drawer-nav",
      "drawer-list",
    ],
    props: {
      label:
        "string; aria-label for the primary nav landmark and the mobile drawer title (default 'Primary')",
      brand:
        "{label:string,href?:string,icon?:string}; brand NavItem at the inline-start edge, rendered only when supplied",
      links:
        "NavbarLink[]; the single navigation model. Each entry: {value?,id?,label:string,href:string,icon?:string,disabled?:boolean,overflow?:boolean,current?:boolean}. Value defaults to id then href. Overflow links go to the overflow menu, other links to the primary list; the drawer lists all links in model order.",
      value:
        "string; controlled current route value, matched against link values",
      defaultValue:
        "string; initial current route value for uncontrolled use; falls back to the first link with current=true",
      mobileOpen: "boolean; controlled mobile drawer state",
      defaultMobileOpen:
        "boolean; initial mobile drawer state for uncontrolled use (default false)",
      onValueChange:
        "function (React/vanilla options only, never JSON); called with the selected link value on user activation of a primary, drawer or overflow link. Never fires for external updates.",
      onMobileOpenChange:
        "function (React/vanilla options only, never JSON); called with the drawer open boolean on user interaction (trigger, Escape, outside activation, drawer link activation, resize to desktop). Never fires for external updates.",
      overflowLabel: "string; overflow menu trigger text (default 'More')",
      mobileLabel: "string; mobile drawer trigger text (default 'Menu')",
      action:
        "{label:string,href:string,icon?:string}; structured action rendered as a native NavItem link inside the actions area",
      actions:
        "string | Node (ReactNode in React); extra action content rendered after the structured action inside the actions area",
      className: "string; extra classes appended to q-navbar",
      id: "string; id applied to the root div",
    },
    defaults: {
      label: "Primary",
      overflowLabel: "More",
      mobileLabel: "Menu",
      defaultMobileOpen: false,
    },
    slots: ["actions"],
    states: ["current", "mobile-open", "mobile-closed"],
    events: {
      valueChange:
        "Payload is the selected link value string. React calls onValueChange(value); vanilla emits a bubbling cancelable q:valueChange event with the value string. Fires once per user activation, never on external updates.",
      mobileOpenChange:
        "Payload is the drawer open boolean. React calls onMobileOpenChange(open); vanilla emits a bubbling cancelable q:mobileOpenChange event with the boolean. Fires on user interaction only, never on external updates.",
    },
    methods: ["focus", "openMobile", "closeMobile"],
    accessibility:
      "Root div contains a native nav landmark labelled by label. Brand, primary, drawer and action entries are real anchors (NavItem contract) with aria-current='page' on the single current route; when the current route is an overflow link the overflow trigger carries its label and the wrapper is tinted instead, so the current route is announced once. Only links in visible containers are focusable: the primary list is display:none at mobile width, the drawer trigger is display:none at desktop width, and closed menu/drawer content is hidden by their own contracts. Escape closes the drawer or menu through their dismissal handling and returns focus to their trigger; resizing to desktop while the drawer is open closes it and moves focus to the first visible primary link. The mobile drawer renders the landmark label as its title and a description of the label followed by 'navigation', referenced by the drawer's aria-describedby so open labeling references always resolve. Logical CSS properties make brand, actions and drawer edge follow RTL.",
    form: "Not a form control: navigation anchors and buttons. It submits no form data.",
    tokens: [
      "--surface",
      "--line",
      "--ink",
      "--muted",
      "--accent",
      "--tint",
      "--subtle",
      "--gap",
      "--radius",
      "--button-radius",
      "--font",
      "--q-navbar-height",
      "--q-navbar-drawer-width",
    ],
    preferences: ["navigation", "navActive", "density"],
    assertions: ["render", "a11y", "visual", "cleanup", "keyboard"],
    example: {
      label: "Primary",
      brand: { label: "Quirk", href: "#home", icon: "◆" },
      links: [
        { value: "home", label: "Home", href: "#home", icon: "⌂" },
        { value: "docs", label: "Docs", href: "#docs" },
        { value: "pricing", label: "Pricing", href: "#pricing" },
        { value: "about", label: "About", href: "#about", overflow: true },
      ],
      defaultValue: "home",
      action: { label: "Sign in", href: "#signin" },
    },
  }),
];
