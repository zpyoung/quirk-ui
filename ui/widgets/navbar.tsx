import { useEffect, useRef, useState } from "react";
import type { ComponentPropsWithRef, ReactNode } from "react";
import {
  NAVBAR_BREAKPOINT_PX,
  findNavbarLink,
  normalizeNavbarLinks,
  partitionNavbarLinks,
  resolveNavbarValue,
} from "@zpyoung/quirk-core";
import type { NavbarResolvedLink } from "@zpyoung/quirk-core";
import { mergeRefs } from "../adapter";
import { NavItem } from "../core";
import { cx } from "../cx";
import { Drawer } from "./dialog";
import { Menu } from "./menu";

export interface NavbarBrandProps {
  label: ReactNode;
  href?: string;
  icon?: ReactNode;
}

export interface NavbarLinkItem {
  value?: string;
  id?: string;
  label: string;
  href: string;
  icon?: ReactNode;
  disabled?: boolean;
  overflow?: boolean;
  current?: boolean;
}

export interface NavbarActionProps {
  label: ReactNode;
  href: string;
  icon?: ReactNode;
}

export type NavbarProps = ComponentPropsWithRef<"div"> & {
  label?: string;
  brand?: NavbarBrandProps;
  links?: readonly NavbarLinkItem[];
  value?: string;
  defaultValue?: string;
  mobileOpen?: boolean;
  defaultMobileOpen?: boolean;
  onValueChange?: (value: string) => void;
  onMobileOpenChange?: (open: boolean) => void;
  overflowLabel?: string;
  mobileLabel?: string;
  action?: NavbarActionProps;
  actions?: ReactNode;
};

function visible(el: Element | null | undefined): boolean {
  if (!el || !(el instanceof HTMLElement)) return false;
  return el.getClientRects().length > 0;
}

export function Navbar({
  label = "Primary",
  brand,
  links: linksInput,
  value,
  defaultValue,
  mobileOpen,
  defaultMobileOpen = false,
  onValueChange,
  onMobileOpenChange,
  overflowLabel = "More",
  mobileLabel = "Menu",
  action,
  actions,
  className,
  id,
  ref,
  ...rest
}: NavbarProps) {
  const coreLinks = (linksInput ?? []).map((link) => ({
    ...link,
    icon: typeof link.icon === "string" ? link.icon : undefined,
  }));
  const links = normalizeNavbarLinks(coreLinks);
  const parts = partitionNavbarLinks(links);
  const [internalValue, setInternalValue] = useState<string | undefined>(() =>
    resolveNavbarValue(coreLinks, undefined, defaultValue),
  );
  const currentValue =
    value !== undefined
      ? value
      : internalValue !== undefined
        ? internalValue
        : resolveNavbarValue(coreLinks, undefined, defaultValue);
  const [internalMobile, setInternalMobile] = useState(
    Boolean(defaultMobileOpen),
  );
  const mobileResolved = mobileOpen !== undefined ? mobileOpen : internalMobile;
  // The Drawer's portal content only enters the DOM after DialogRoot's
  // overlay effect runs. Entering the machine's open state after mount
  // ensures Zag's dismissable/focus tracking finds content already present
  // (a mount-open drawer otherwise never registers its Escape layer).
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);
  const drawerOpen = mounted ? mobileResolved : false;
  const rootRef = useRef<HTMLDivElement>(null);
  const mobileControlledRef = useRef(mobileOpen);
  mobileControlledRef.current = mobileOpen;
  const mobileRef = useRef(mobileResolved);
  mobileRef.current = mobileResolved;
  const onValueRef = useRef(onValueChange);
  onValueRef.current = onValueChange;
  const onMobileRef = useRef(onMobileOpenChange);
  onMobileRef.current = onMobileOpenChange;
  const valueRef = useRef(value);
  valueRef.current = value;

  const selectLink = (link: NavbarResolvedLink): void => {
    if (link.disabled) return;
    if (valueRef.current === undefined) setInternalValue(link.value);
    onValueRef.current?.(link.value);
  };

  const setMobile = (open: boolean, notify = true): void => {
    if (mobileControlledRef.current === undefined) setInternalMobile(open);
    if (notify) onMobileRef.current?.(open);
  };

  const focusVisiblePrimary = (): void => {
    const root = rootRef.current;
    if (!root) return;
    const nav = root.querySelector<HTMLElement>('[data-q-part="nav"]');
    const candidates: Array<HTMLElement | null> = [
      nav?.querySelector<HTMLElement>('a[aria-current="page"]') ?? null,
      nav?.querySelector<HTMLElement>("a[href]") ?? null,
      root.querySelector<HTMLElement>("a.q-navbar__brand[href]"),
    ];
    for (const candidate of candidates) {
      if (candidate && visible(candidate)) {
        candidate.focus();
        return;
      }
    }
  };

  useEffect(() => {
    if (
      typeof window === "undefined" ||
      typeof window.matchMedia !== "function"
    )
      return;
    const query = window.matchMedia(`(min-width: ${NAVBAR_BREAKPOINT_PX}px)`);
    const onChange = (event: MediaQueryListEvent): void => {
      if (!event.matches || !mobileRef.current) return;
      setMobile(false);
      if (typeof requestAnimationFrame === "function") {
        requestAnimationFrame(() => focusVisiblePrimary());
      } else {
        focusVisiblePrimary();
      }
    };
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
    // setMobile/focusVisiblePrimary read refs and stable setters only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const iconFor = (valueKey: string): ReactNode => {
    const original = (linksInput ?? []).find(
      (link) => (link.value ?? link.id ?? link.href) === valueKey,
    );
    return original?.icon;
  };

  const renderLink = (link: NavbarResolvedLink, drawer: boolean): ReactNode => {
    const icon = iconFor(link.value);
    const isCurrent = currentValue === link.value;
    if (link.disabled) {
      return (
        <a
          aria-disabled="true"
          className="q-nav-item q-navbar__link q-navbar__link--disabled"
          data-q-component="NavItem"
          data-q-part="root"
        >
          {icon ? (
            <span data-q-part="icon" aria-hidden="true">
              {icon}
            </span>
          ) : null}
          {link.label}
        </a>
      );
    }
    return (
      <NavItem
        className="q-navbar__link"
        current={isCurrent}
        href={link.href}
        icon={icon}
        onClick={() => {
          selectLink(link);
          if (drawer && mobileResolved) setMobile(false);
        }}
      >
        {link.label}
      </NavItem>
    );
  };

  const renderList = (
    list: readonly NavbarResolvedLink[],
    drawer: boolean,
  ): ReactNode => (
    <ul
      className={drawer ? "q-navbar__drawer-list" : "q-navbar__list"}
      data-q-part={drawer ? "drawer-list" : "list"}
    >
      {list.map((link) => (
        <li
          className="q-navbar__item"
          data-q-part="item"
          key={`${drawer ? "drawer:" : "primary:"}${link.value}`}
        >
          {renderLink(link, drawer)}
        </li>
      ))}
    </ul>
  );

  const currentOverflow = findNavbarLink(parts.overflow, currentValue);
  const overflowTrigger = currentOverflow
    ? currentOverflow.label
    : overflowLabel;
  const showActions = action !== undefined || actions !== undefined;

  return (
    <div
      {...rest}
      ref={mergeRefs(ref, rootRef)}
      id={id}
      className={cx("q-navbar", className)}
      data-q-component="Navbar"
      data-q-part="root"
      data-state={mobileResolved ? "mobile-open" : "mobile-closed"}
    >
      {brand ? (
        <NavItem
          className="q-navbar__brand"
          href={brand.href ?? "#"}
          icon={brand.icon}
        >
          {brand.label}
        </NavItem>
      ) : null}
      {parts.primary.length > 0 || parts.overflow.length > 0 ? (
        <nav aria-label={label} className="q-navbar__nav" data-q-part="nav">
          {parts.primary.length > 0 ? renderList(parts.primary, false) : null}
          {parts.overflow.length > 0 ? (
            <span
              className="q-navbar__overflow"
              data-q-part="overflow"
              data-state={currentOverflow ? "current" : undefined}
            >
              <Menu
                label={`${label} overflow`}
                trigger={overflowTrigger}
                items={parts.overflow.map((link) => ({
                  id: link.value,
                  label: link.label,
                  disabled: link.disabled,
                }))}
                onSelect={(itemId) => {
                  const link = findNavbarLink(parts.overflow, itemId);
                  if (link) selectLink(link);
                }}
              />
            </span>
          ) : null}
        </nav>
      ) : null}
      {showActions ? (
        <span className="q-navbar__actions" data-q-part="actions">
          {action ? (
            <NavItem
              className="q-navbar__action"
              href={action.href}
              icon={action.icon}
            >
              {action.label}
            </NavItem>
          ) : null}
          {actions}
        </span>
      ) : null}
      {links.length > 0 ? (
        <span className="q-navbar__mobile" data-q-part="mobile">
          <Drawer
            edge="start"
            open={drawerOpen}
            title={label}
            description={`${label} navigation`}
            trigger={mobileLabel}
            onOpenChange={(open) => {
              if (typeof open === "boolean") setMobile(open);
            }}
          >
            <nav
              aria-label={label}
              className="q-navbar__drawer-nav"
              data-q-part="drawer-nav"
            >
              {renderList(links, true)}
            </nav>
          </Drawer>
        </span>
      ) : null}
    </div>
  );
}
