import {
  NAVBAR_BREAKPOINT_PX,
  findNavbarLink,
  normalizeNavbarLinks,
  partitionNavbarLinks,
  resolveNavbarValue,
} from "@zpyoung/quirk-core";
import type {
  NavbarAction,
  NavbarBrand,
  NavbarLink,
  NavbarResolvedLink,
} from "@zpyoung/quirk-core";
import { mount } from "../runtime";
import type { Context, Handle } from "../runtime";
import { createNavItem } from "./base";
import { createDrawer } from "./dialog";
import { createMenu } from "./menu";

export interface NavbarVanillaLink extends Omit<NavbarLink, "icon"> {
  icon?: string | Node;
}

export interface NavbarVanillaOptions {
  label?: string;
  brand?: NavbarBrand;
  links?: readonly NavbarVanillaLink[];
  value?: string;
  defaultValue?: string;
  mobileOpen?: boolean;
  defaultMobileOpen?: boolean;
  onValueChange?: (value: string) => void;
  onMobileOpenChange?: (open: boolean) => void;
  overflowLabel?: string;
  mobileLabel?: string;
  action?: NavbarAction;
  actions?: string | Node;
  className?: string;
  id?: string;
  [key: string]: unknown;
}

export interface NavbarHandle extends Handle<
  NavbarVanillaOptions,
  HTMLElement
> {
  openMobile: () => NavbarHandle;
  closeMobile: () => NavbarHandle;
}

type SubHandle = { destroy: () => void };

function isNode(value: unknown): value is Node {
  return (
    typeof Node !== "undefined" &&
    value !== null &&
    typeof value === "object" &&
    "nodeType" in (value as Record<string, unknown>)
  );
}

function visible(el: Element | null | undefined): boolean {
  return !!el && el.getClientRects().length > 0;
}

export function createNavbar(
  options: NavbarVanillaOptions,
  element?: HTMLElement,
): NavbarHandle {
  const el = element ?? document.createElement("div");
  const doc = el.ownerDocument ?? document;
  const initialClasses: string[] = Array.from(el.classList);
  let internalValue: string | undefined = resolveNavbarValue(
    (options?.links ?? []) as NavbarLink[],
    undefined,
    options?.defaultValue,
  );
  let internalMobile = Boolean(options?.defaultMobileOpen);
  let subs: SubHandle[] = [];
  let ctxRef: Context<NavbarVanillaOptions, HTMLElement> | null = null;
  let pendingFocus: string | null = null;
  let destroyed = false;

  const opts = (): NavbarVanillaOptions => ctxRef?.options ?? options;
  const mobileResolved = (): boolean =>
    opts().mobileOpen !== undefined
      ? Boolean(opts().mobileOpen)
      : internalMobile;
  const currentValue = (): string | undefined =>
    opts().value !== undefined
      ? opts().value
      : internalValue !== undefined
        ? internalValue
        : resolveNavbarValue(
            (opts().links ?? []) as NavbarLink[],
            undefined,
            opts().defaultValue,
          );

  const destroySubs = (): void => {
    const old = subs;
    subs = [];
    for (let i = old.length - 1; i >= 0; i -= 1) {
      try {
        old[i].destroy();
      } catch {
        // Keep tearing down sibling sub-handles.
      }
    }
  };

  const setFocusKey = (target: HTMLElement, key: string): void => {
    (target as unknown as Record<string, unknown>).__qNavbarFocusKey = key;
  };
  const focusKeyOf = (target: Element): string | null => {
    const value = (target as unknown as Record<string, unknown>)
      .__qNavbarFocusKey;
    return typeof value === "string" ? value : null;
  };

  const focusHolder = (key: string | null): boolean => {
    if (!key) return false;
    const holders = Array.from(el.querySelectorAll<HTMLElement>("*"));
    const holder = holders.find((candidate) => focusKeyOf(candidate) === key);
    if (!holder) return false;
    const target = holder.matches("a[href], button")
      ? holder
      : holder.querySelector<HTMLElement>("a[href], button");
    if (target && visible(target)) {
      target.focus();
      return true;
    }
    return false;
  };

  const captureFocusKey = (): string | null => {
    const active = doc.activeElement;
    if (!active || !el.contains(active)) return null;
    let node: Element | null = active as Element;
    while (node && node !== el) {
      const key = focusKeyOf(node);
      if (key) return key;
      node = node.parentElement;
    }
    return null;
  };

  const notifyMobile = (open: boolean): void => {
    const current = opts();
    if (typeof current.onMobileOpenChange === "function") {
      current.onMobileOpenChange(open);
    }
    ctxRef?.emit("mobileOpenChange", open);
  };

  const setMobileState = (open: boolean): void => {
    if (opts().mobileOpen === undefined) internalMobile = open;
  };

  const closeMobile = (focusKey?: string): void => {
    if (!mobileResolved()) return;
    setMobileState(false);
    if (focusKey) pendingFocus = focusKey;
    renderAll();
    pendingFocus = null;
    notifyMobile(false);
  };

  const selectLink = (link: NavbarResolvedLink, drawer: boolean): void => {
    if (link.disabled || destroyed) return;
    if (opts().value === undefined) internalValue = link.value;
    const wasOpen = mobileResolved();
    if (drawer && wasOpen) {
      setMobileState(false);
      pendingFocus = "brand";
    } else if (!drawer && pendingFocus === null) {
      pendingFocus = captureFocusKey();
    }
    renderAll();
    pendingFocus = null;
    const current = opts();
    if (typeof current.onValueChange === "function") {
      current.onValueChange(link.value);
    }
    ctxRef?.emit("valueChange", link.value);
    if (drawer && wasOpen) notifyMobile(false);
  };

  const iconFor = (
    rawLinks: readonly NavbarVanillaLink[],
    valueKey: string,
  ): string | Node | undefined => {
    const found = rawLinks.find(
      (link) => (link?.value ?? link?.id ?? link?.href) === valueKey,
    );
    const icon = found?.icon;
    return typeof icon === "string" || isNode(icon) ? icon : undefined;
  };

  const makeLink = (
    link: NavbarResolvedLink,
    rawLinks: readonly NavbarVanillaLink[],
    drawer: boolean,
    current: string | undefined,
  ): HTMLElement => {
    const focusKey = `${drawer ? "drawer" : "primary"}:${link.value}`;
    const icon = iconFor(rawLinks, link.value);
    if (link.disabled) {
      const anchor = doc.createElement("a");
      anchor.className = "q-nav-item q-navbar__link q-navbar__link--disabled";
      anchor.setAttribute("aria-disabled", "true");
      anchor.setAttribute("data-q-component", "NavItem");
      anchor.setAttribute("data-q-part", "root");
      setFocusKey(anchor, focusKey);
      if (icon) {
        const span = doc.createElement("span");
        span.setAttribute("data-q-part", "icon");
        span.setAttribute("aria-hidden", "true");
        if (isNode(icon)) span.appendChild(icon);
        else span.textContent = String(icon);
        anchor.appendChild(span);
      }
      anchor.appendChild(doc.createTextNode(link.label));
      return anchor;
    }
    const anchor = doc.createElement("a");
    const handle = createNavItem(
      {
        label: link.label,
        icon,
        href: link.href,
        current: current === link.value,
        className: "q-navbar__link",
        onClick: () => selectLink(link, drawer),
      },
      anchor,
    );
    subs.push(handle);
    setFocusKey(anchor, focusKey);
    return anchor;
  };

  const makeList = (
    list: readonly NavbarResolvedLink[],
    rawLinks: readonly NavbarVanillaLink[],
    drawer: boolean,
    current: string | undefined,
  ): HTMLUListElement => {
    const ul = doc.createElement("ul");
    ul.className = drawer ? "q-navbar__drawer-list" : "q-navbar__list";
    ul.setAttribute("data-q-part", drawer ? "drawer-list" : "list");
    for (const link of list) {
      const li = doc.createElement("li");
      li.className = "q-navbar__item";
      li.setAttribute("data-q-part", "item");
      li.appendChild(makeLink(link, rawLinks, drawer, current));
      ul.appendChild(li);
    }
    return ul;
  };

  const makeNavAnchor = (args: {
    label: string;
    href: string;
    icon?: string | Node;
    className: string;
    focusKey: string;
  }): HTMLElement => {
    const anchor = doc.createElement("a");
    const handle = createNavItem(
      {
        label: args.label,
        icon: args.icon,
        href: args.href,
        className: args.className,
      },
      anchor,
    );
    subs.push(handle);
    setFocusKey(anchor, args.focusKey);
    return anchor;
  };

  const renderAll = (): void => {
    if (destroyed) return;
    const focusKey = pendingFocus ?? captureFocusKey();
    destroySubs();
    const current = opts();
    const rawLinks = (current.links ?? []) as NavbarVanillaLink[];
    const links = normalizeNavbarLinks(rawLinks as NavbarLink[]);
    const parts = partitionNavbarLinks(links);
    const currentRoute = currentValue();
    const labelText =
      current.label !== undefined && current.label !== ""
        ? String(current.label)
        : "Primary";
    const overflowLabel =
      current.overflowLabel !== undefined && current.overflowLabel !== ""
        ? String(current.overflowLabel)
        : "More";
    const mobileLabel =
      current.mobileLabel !== undefined && current.mobileLabel !== ""
        ? String(current.mobileLabel)
        : "Menu";
    const rootClasses = [
      ...initialClasses.filter((name) => name !== "q-navbar"),
      "q-navbar",
      ...(typeof current.className === "string"
        ? current.className.split(/\s+/).filter(Boolean)
        : []),
    ];
    el.className = Array.from(new Set(rootClasses)).join(" ");
    el.setAttribute("data-q-component", "Navbar");
    el.setAttribute("data-q-part", "root");
    el.setAttribute(
      "data-state",
      mobileResolved() ? "mobile-open" : "mobile-closed",
    );
    if (current.id) el.id = String(current.id);
    el.replaceChildren();

    if (current.brand && current.brand.label) {
      el.appendChild(
        makeNavAnchor({
          label: String(current.brand.label),
          href: current.brand.href ? String(current.brand.href) : "#",
          icon: current.brand.icon,
          className: "q-navbar__brand",
          focusKey: "brand",
        }),
      );
    }

    if (parts.primary.length > 0 || parts.overflow.length > 0) {
      const nav = doc.createElement("nav");
      nav.className = "q-navbar__nav";
      nav.setAttribute("data-q-part", "nav");
      nav.setAttribute("aria-label", labelText);
      if (parts.primary.length > 0) {
        nav.appendChild(makeList(parts.primary, rawLinks, false, currentRoute));
      }
      if (parts.overflow.length > 0) {
        const overflowLink = findNavbarLink(parts.overflow, currentRoute);
        const wrap = doc.createElement("span");
        wrap.className = "q-navbar__overflow";
        wrap.setAttribute("data-q-part", "overflow");
        setFocusKey(wrap, "overflow-trigger");
        if (overflowLink) wrap.setAttribute("data-state", "current");
        const menuHost = doc.createElement("div");
        wrap.appendChild(menuHost);
        // Attach before creating sub-widgets so their overlay anchors resolve
        // the .q-ui container (dir/theme inheritance) instead of falling back
        // to document.body while detached.
        nav.appendChild(wrap);
        el.appendChild(nav);
        const menuHandle = createMenu(
          {
            label: `${labelText} overflow`,
            trigger: overflowLink ? overflowLink.label : overflowLabel,
            items: parts.overflow.map((link) => ({
              id: link.value,
              label: link.label,
              disabled: link.disabled,
            })),
            onSelect: (itemId: string) => {
              const link = findNavbarLink(parts.overflow, itemId);
              if (link) {
                pendingFocus = "overflow-trigger";
                selectLink(link, false);
              }
            },
          },
          menuHost,
        );
        subs.push(menuHandle);
        nav.appendChild(wrap);
      }
      el.appendChild(nav);
    }

    if (current.action !== undefined || current.actions !== undefined) {
      const actionsWrap = doc.createElement("span");
      actionsWrap.className = "q-navbar__actions";
      actionsWrap.setAttribute("data-q-part", "actions");
      if (current.action && current.action.label && current.action.href) {
        actionsWrap.appendChild(
          makeNavAnchor({
            label: String(current.action.label),
            href: String(current.action.href),
            icon: current.action.icon,
            className: "q-navbar__action",
            focusKey: "action",
          }),
        );
      }
      const extra = current.actions;
      if (isNode(extra)) actionsWrap.appendChild(extra);
      else if (extra !== undefined && extra !== null) {
        actionsWrap.appendChild(doc.createTextNode(String(extra)));
      }
      el.appendChild(actionsWrap);
    }

    if (links.length > 0) {
      const mobileWrap = doc.createElement("span");
      mobileWrap.className = "q-navbar__mobile";
      mobileWrap.setAttribute("data-q-part", "mobile");
      setFocusKey(mobileWrap, "mobile-trigger");
      const drawerHost = doc.createElement("div");
      mobileWrap.appendChild(drawerHost);
      const drawerNav = doc.createElement("nav");
      drawerNav.className = "q-navbar__drawer-nav";
      drawerNav.setAttribute("data-q-part", "drawer-nav");
      drawerNav.setAttribute("aria-label", labelText);
      drawerNav.appendChild(makeList(links, rawLinks, true, currentRoute));
      // Attach before creating the drawer for the same overlay-container
      // reason as the overflow menu above.
      el.appendChild(mobileWrap);
      const drawerHandle = createDrawer(
        {
          title: labelText,
          description: `${labelText} navigation`,
          trigger: mobileLabel,
          edge: "start",
          open: mobileResolved(),
          children: drawerNav,
          onOpenChange: (detail: unknown) => {
            const open =
              typeof detail === "boolean"
                ? detail
                : (detail as { open?: unknown } | null)?.open;
            if (typeof open !== "boolean") return;
            if (open === mobileResolved()) return;
            setMobileState(open);
            if (!open) pendingFocus = "mobile-trigger";
            renderAll();
            pendingFocus = null;
            notifyMobile(open);
          },
        },
        drawerHost,
      );
      subs.push(drawerHandle);
      el.appendChild(mobileWrap);
    }

    if (focusKey && !mobileResolved()) focusHolder(focusKey);
  };

  const handle = mount(el, options, !element, (ctx) => {
    ctxRef = ctx;
    ctx.onDestroy(() => {
      destroyed = true;
      destroySubs();
    });
    ctx.onUpdate(() => {
      renderAll();
    });
    const view = doc.defaultView;
    if (view && typeof view.matchMedia === "function") {
      const query = view.matchMedia(`(min-width: ${NAVBAR_BREAKPOINT_PX}px)`);
      ctx.listen(query, "change", (event: MediaQueryListEvent) => {
        if (!event.matches || !mobileResolved()) return;
        const current = currentValue();
        const links = normalizeNavbarLinks(
          (opts().links ?? []) as NavbarLink[],
        );
        const named =
          current &&
          findNavbarLink(partitionNavbarLinks(links).primary, current)
            ? `primary:${current}`
            : "brand";
        closeMobile(named);
      });
    }
    renderAll();
  });

  const openMobile = (): NavbarHandle => {
    if (destroyed || mobileResolved()) return handle as NavbarHandle;
    setMobileState(true);
    renderAll();
    notifyMobile(true);
    return handle as NavbarHandle;
  };
  const closeMobileMethod = (): NavbarHandle => {
    closeMobile("brand");
    return handle as NavbarHandle;
  };

  return Object.assign(handle, {
    openMobile,
    closeMobile: closeMobileMethod,
  }) as NavbarHandle;
}
