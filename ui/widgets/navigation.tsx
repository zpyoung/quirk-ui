import {
  createElement as h,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import {
  breadcrumbTrail,
  normalizeTimelineItems,
  paginationChangeDetail,
  paginationHref,
  paginationPageLabel,
  paginationRange,
  resolvePagination,
  type BreadcrumbItem,
  type PaginationChangeDetail,
  type ResolvedTimelineItem,
  type TimelineActionInput,
  type TimelineItemInput,
} from "@zpyoung/quirk-core";
import { cx } from "../cx";
import { Link, Separator, Text } from "./typography";
import { Status } from "./feedback";

export type {
  BreadcrumbItem,
  PaginationChangeDetail,
} from "@zpyoung/quirk-core";
export type {
  TimelineActionInput,
  TimelineItemInput,
} from "@zpyoung/quirk-core";

type StyleValue = CSSProperties | string;
type StringRecord = { [key: string]: string };

function toStyleObject(
  style: StyleValue | undefined,
): CSSProperties | undefined {
  if (!style) return undefined;
  if (typeof style !== "string") return style;
  const out: StringRecord = {};
  for (const chunk of style.split(";")) {
    const at = chunk.indexOf(":");
    if (!(at > 0)) continue;
    const key = chunk.slice(0, at).trim();
    const value = chunk.slice(at + 1).trim();
    if (key && value) out[key] = value;
  }
  return out as CSSProperties;
}

type ClickHandler = (event: {
  currentTarget: HTMLElement;
  preventDefault: () => void;
}) => void;

type ElementRef =
  | { current: HTMLElement | null }
  | ((instance: HTMLElement | null) => void)
  | null
  | undefined;

interface RootProps {
  id?: string;
  title?: string;
  className?: string;
  style?: StyleValue;
  hidden?: boolean;
  lang?: string;
  dir?: string;
  ref?: ElementRef;
}

function forwardRef(ref: ElementRef, node: HTMLElement | null): void {
  if (typeof ref === "function") ref(node);
  else if (ref && typeof ref === "object") ref.current = node;
}
export interface BreadcrumbProps extends RootProps {
  label?: string;
  "aria-label"?: string;
  items?: readonly BreadcrumbItem[];
  currentId?: string;
  maxItems?: number;
  disabled?: boolean;
  children?: ReactNode;
  onClick?: ClickHandler;
}

export function Breadcrumb(props: BreadcrumbProps) {
  const {
    label = "Breadcrumb",
    items,
    currentId,
    maxItems = 0,
    disabled = false,
    children,
    className,
    id,
    title,
    style,
    hidden,
    lang,
    dir,
    onClick,
    ref,
  } = props;
  const ariaLabel = props["aria-label"] ?? label;
  const segments = breadcrumbTrail(items, { currentId, maxItems });
  const itemNodes: ReactNode[] = [];
  segments.forEach((segment, segIndex) => {
    const isLast = segIndex === segments.length - 1;
    let content: ReactNode = null;
    let state: string | undefined;
    if (segment.kind === "ellipsis") {
      content = h(
        "span",
        {
          "data-q-part": "ellipsis",
          className: "q-breadcrumb__ellipsis",
        },
        h("span", { "aria-hidden": true }, "…"),
        h(
          "span",
          { className: "q-visually-hidden" },
          `Hidden crumbs: ${segment.hidden.map((entry) => entry.label).join(", ")}`,
        ),
      );
    } else if (segment.item.current) {
      state = "current";
      content = h(
        "span",
        {
          "data-q-part": "current",
          className: "q-breadcrumb__current",
          "aria-current": "page",
        },
        segment.item.label,
      );
    } else if (disabled || segment.item.disabled) {
      state = "disabled";
      content = h(
        "span",
        {
          "data-q-part": "link",
          className: "q-breadcrumb__link",
          "aria-disabled": true,
        },
        segment.item.label,
      );
    } else if (!segment.item.href) {
      content = h(
        "span",
        { "data-q-part": "link", className: "q-breadcrumb__link" },
        segment.item.label,
      );
    } else {
      content = h(
        "span",
        { "data-q-part": "link", className: "q-breadcrumb__link" },
        h(Link, { href: segment.item.href }, segment.item.label),
      );
    }
    const liChildren: ReactNode[] = [content];
    if (!isLast) {
      liChildren.push(
        h(
          "span",
          {
            "data-q-part": "separator",
            className: "q-breadcrumb__separator",
            "aria-hidden": true,
          },
          h(Separator, { decorative: true, orientation: "vertical" }),
        ),
      );
    }
    itemNodes.push(
      h(
        "li",
        {
          key:
            segment.kind === "item" ? segment.item.id : `ellipsis-${segIndex}`,
          "data-q-part": "item",
          className: "q-breadcrumb__item",
          "data-state": state,
        },
        ...liChildren,
      ),
    );
  });
  return h(
    "div",
    {
      ref: (node: HTMLElement | null) => forwardRef(ref, node),
      id,
      title,
      hidden,
      lang,
      dir,
      className: cx("q-breadcrumb", className),
      style: toStyleObject(style),
      "data-q-component": "Breadcrumb",
      "data-q-part": "root",
      onClick,
    },
    h(
      "nav",
      {
        "aria-label": ariaLabel,
        "data-q-part": "nav",
        className: "q-breadcrumb__nav",
      },
      h(
        "ol",
        { "data-q-part": "list", className: "q-breadcrumb__list" },
        ...(children != null ? [children] : itemNodes),
      ),
    ),
  );
}
export interface PaginationProps extends RootProps {
  label?: string;
  "aria-label"?: string;
  page?: number;
  defaultPage?: number;
  pageSize?: number;
  defaultPageSize?: number;
  totalItems?: number;
  totalPages?: number;
  siblingCount?: number;
  boundaryCount?: number;
  hrefTemplate?: string;
  hrefFor?: (page: number) => string;
  disabled?: boolean;
  onPageChange?: (detail: PaginationChangeDetail) => void;
}

export function Pagination(props: PaginationProps) {
  const {
    label = "Pagination",
    page,
    defaultPage,
    pageSize,
    defaultPageSize,
    totalItems,
    totalPages,
    siblingCount = 1,
    boundaryCount = 1,
    hrefTemplate,
    hrefFor,
    disabled = false,
    onPageChange,
    className,
    id,
    title,
    style,
    hidden,
    lang,
    dir,
    ref,
  } = props;
  const ariaLabel = props["aria-label"] ?? label;
  const controlled = page !== undefined;
  const [internalPage, setInternalPage] = useState(defaultPage ?? page ?? 1);
  const pendingFocus = useRef(0);
  const rootRef = useRef(null);
  // useRef(null) infers a null holder; name the DOM holder once here.
  const rootHolder: { current: HTMLElement | null } = rootRef as unknown as {
    current: HTMLElement | null;
  };
  const resolved = resolvePagination({
    page: controlled ? page : internalPage,
    defaultPage,
    pageSize,
    defaultPageSize,
    totalItems,
    totalPages,
    siblingCount,
    boundaryCount,
  });
  useEffect(() => {
    if (!controlled && internalPage !== resolved.page)
      setInternalPage(resolved.page);
  }, [controlled, internalPage, resolved.page]);
  useEffect(() => {
    if (!(pendingFocus.current > 0)) return;
    pendingFocus.current = 0;
    const root = rootHolder.current;
    const doc = root?.ownerDocument ?? null;
    const active = doc?.activeElement ?? null;
    const activeEl = active instanceof HTMLElement ? active : null;
    const activeDisabled = Boolean(
      activeEl &&
      ((activeEl instanceof HTMLButtonElement && activeEl.disabled) ||
        activeEl.getAttribute("aria-disabled") === "true"),
    );
    if (
      root &&
      doc &&
      (!active ||
        active === doc.body ||
        !root.contains(active) ||
        activeDisabled)
    ) {
      const current = root.querySelector('[aria-current="page"]');
      if (current instanceof HTMLElement) current.focus();
    }
  }, [resolved.page]);
  const hrefForPage = (target: number): string | undefined => {
    if (hrefFor) return hrefFor(target);
    if (hrefTemplate) return paginationHref(hrefTemplate, target);
    return undefined;
  };
  const navigate = (target: number) => {
    const clamped = Math.min(
      Math.max(1, Math.floor(target)),
      Math.max(1, resolved.totalPages),
    );
    if (clamped === resolved.page || resolved.totalPages === 0) return;
    if (!controlled) setInternalPage(clamped);
    pendingFocus.current = clamped;
    onPageChange?.(paginationChangeDetail({ ...resolved, page: clamped }));
  };
  const control = (
    part: string,
    target: number,
    content: ReactNode,
    accessibleName: string,
    isDisabled: boolean,
    isCurrent: boolean,
  ): ReactNode => {
    const className = cx(
      "q-pagination__control",
      part === "previous"
        ? "q-pagination__previous"
        : part === "next"
          ? "q-pagination__next"
          : "q-pagination__page",
      isCurrent ? "q-pagination__current" : undefined,
    );
    const shared = {
      "data-page": part === "page" ? target : undefined,
      className,
      "aria-label": accessibleName,
      "aria-current": isCurrent ? ("page" as const) : undefined,
      "data-state": isCurrent ? "current" : isDisabled ? "disabled" : undefined,
    };
    let node: ReactNode;
    if (isDisabled) {
      if (hrefForPage(target) !== undefined) {
        node = h("span", { ...shared, "aria-disabled": true }, content);
      } else {
        node = h(
          "button",
          { ...shared, type: "button", disabled: true },
          content,
        );
      }
    } else {
      const href = hrefForPage(target);
      if (href !== undefined) {
        node = h(
          Link,
          { ...shared, href, onClick: () => navigate(target) },
          content,
        );
      } else {
        node = h(
          "button",
          { ...shared, type: "button", onClick: () => navigate(target) },
          content,
        );
      }
    }
    return h(
      "span",
      {
        "data-q-part": part,
        className: "q-pagination__controlwrap",
        "aria-disabled": isDisabled ? true : undefined,
      },
      node,
    );
  };
  const tokens = paginationRange(resolved);
  const entries: ReactNode[] = [];
  entries.push(
    h(
      "li",
      {
        key: "previous",
        "data-q-part": "item",
        className: "q-pagination__item",
      },
      control(
        "previous",
        resolved.page - 1,
        "Previous",
        "Go to previous page",
        disabled || !(resolved.page > 1),
        false,
      ),
    ),
  );
  tokens.forEach((token, tokenIndex) => {
    if (token === "ellipsis") {
      entries.push(
        h(
          "li",
          {
            key: `ellipsis-${tokenIndex}`,
            "data-q-part": "item",
            className: "q-pagination__item",
          },
          h(
            "span",
            {
              "data-q-part": "ellipsis",
              className: "q-pagination__ellipsis",
              "aria-hidden": true,
            },
            "…",
          ),
        ),
      );
      return;
    }
    const isCurrent = token === resolved.page;
    entries.push(
      h(
        "li",
        {
          key: `page-${token}`,
          "data-q-part": "item",
          className: "q-pagination__item",
        },
        control(
          "page",
          token,
          String(token),
          paginationPageLabel(token, isCurrent),
          disabled,
          isCurrent,
        ),
      ),
    );
  });
  entries.push(
    h(
      "li",
      { key: "next", "data-q-part": "item", className: "q-pagination__item" },
      control(
        "next",
        resolved.page + 1,
        "Next",
        "Go to next page",
        disabled || !(resolved.totalPages > resolved.page),
        false,
      ),
    ),
  );
  return h(
    "div",
    {
      ref: (node: HTMLElement | null) => {
        rootHolder.current = node;
        forwardRef(ref, node);
      },
      id,
      title,
      hidden,
      lang,
      dir,
      className: cx("q-pagination", className),
      style: toStyleObject(style),
      "data-q-component": "Pagination",
      "data-q-part": "root",
    },
    h(
      "nav",
      {
        "aria-label": ariaLabel,
        "data-q-part": "nav",
        className: "q-pagination__nav",
      },
      h(
        "ol",
        { "data-q-part": "list", className: "q-pagination__list" },
        ...entries,
      ),
    ),
    h(
      "span",
      {
        "data-q-part": "summary",
        className: "q-pagination__summary",
        role: "status",
      },
      h(
        Text,
        { as: "span" },
        `Page ${resolved.page} of ${resolved.totalPages}`,
      ),
    ),
  );
}
export interface TimelineActionDetail {
  id: string;
  actionId: string;
  label: string;
}

export type TimelineReactAction = TimelineActionInput & {
  onClick?: ClickHandler;
};

export interface TimelineReactItem extends TimelineItemInput {
  action?: TimelineReactAction;
}

export interface TimelineProps extends RootProps {
  items?: readonly TimelineReactItem[];
  reverse?: boolean;
  live?: boolean;
  emptyLabel?: string;
  formatTime?: (date: Date, raw: string | number | Date) => string | undefined;
  onAction?: (detail: TimelineActionDetail) => void;
}

export function Timeline(props: TimelineProps) {
  const {
    items,
    reverse = false,
    live = false,
    emptyLabel = "No events yet.",
    formatTime,
    onAction,
    className,
    id,
    title,
    style,
    hidden,
    lang,
    dir,
    ref,
  } = props;
  const resolved = normalizeTimelineItems(items, { reverse, formatTime });
  const activate = (
    item: ResolvedTimelineItem,
    event: { currentTarget: HTMLElement; preventDefault: () => void },
  ) => {
    const raw = items ? items[item.index] : undefined;
    const rawAction =
      raw && raw.action ? (raw.action as TimelineReactAction) : undefined;
    if (rawAction && typeof rawAction.onClick === "function")
      rawAction.onClick(event);
    if (item.action)
      onAction?.({
        id: item.id,
        actionId: item.action.id,
        label: item.action.label,
      });
  };
  const nodes: ReactNode[] = resolved.map((item) => {
    const pieces: ReactNode[] = [
      h("span", {
        key: "marker",
        "data-q-part": "marker",
        className: cx("q-timeline__marker", `q-${item.tone}`),
        "aria-hidden": true,
      }),
    ];
    const content: ReactNode[] = [];
    content.push(
      h(
        "h3",
        {
          key: "heading",
          "data-q-part": "heading",
          className: "q-timeline__heading",
        },
        item.heading,
      ),
    );
    if (item.hasTime && item.timeLabel !== "")
      content.push(
        h(
          "time",
          {
            key: "time",
            "data-q-part": "time",
            className: "q-timeline__time",
            dateTime: item.dateTime,
          },
          item.timeLabel,
        ),
      );
    if (item.body !== undefined)
      content.push(
        h(
          "span",
          {
            key: "body",
            "data-q-part": "body",
            className: "q-timeline__body",
          },
          h(Text, { as: "p" }, item.body),
        ),
      );
    if (item.status)
      content.push(
        h(
          "span",
          {
            key: "status",
            "data-q-part": "status",
            className: "q-timeline__status",
          },
          h(Status, {
            label: item.status.label,
            tone: item.status.tone,
            pending: item.status.pending,
            live: item.status.live,
          }),
        ),
      );
    if (item.action) {
      const action = item.action;
      if (action.disabled)
        content.push(
          h(
            "span",
            {
              key: "action",
              "data-q-part": "action",
              className: "q-timeline__action",
              "aria-disabled": true,
            },
            action.label,
          ),
        );
      else if (action.href)
        content.push(
          h(
            "span",
            {
              key: "action",
              "data-q-part": "action",
              className: "q-timeline__action",
            },
            h(
              Link,
              {
                href: action.href,
                onClick: (event: {
                  currentTarget: HTMLElement;
                  preventDefault: () => void;
                }) => activate(item, event),
              },
              action.label,
            ),
          ),
        );
      else
        content.push(
          h(
            "button",
            {
              key: "action",
              type: "button",
              "data-q-part": "action",
              className: "q-timeline__action",
              onClick: (event: {
                currentTarget: HTMLElement;
                preventDefault: () => void;
              }) => activate(item, event),
            },
            action.label,
          ),
        );
    }
    pieces.push(
      h(
        "div",
        {
          key: "content",
          "data-q-part": "content",
          className: "q-timeline__content",
        },
        ...content,
      ),
    );
    return h(
      "li",
      {
        key: item.id,
        "data-q-part": "item",
        className: "q-timeline__item",
        "data-tone": item.tone,
      },
      ...pieces,
    );
  });
  return h(
    "div",
    {
      ref: (node: HTMLElement | null) => forwardRef(ref, node),
      id,
      title,
      hidden,
      lang,
      dir,
      className: cx("q-timeline", className),
      style: toStyleObject(style),
      "data-q-component": "Timeline",
      "data-q-part": "root",
      "data-state": resolved.length > 0 ? "ready" : "empty",
    },
    h(
      "ol",
      {
        "data-q-part": "list",
        className: "q-timeline__list",
        "aria-live": live ? "polite" : undefined,
        "aria-relevant": live ? "additions" : undefined,
      },
      ...nodes,
    ),
    resolved.length === 0
      ? h(
          "span",
          { "data-q-part": "empty", className: "q-timeline__empty" },
          h(Text, { as: "p" }, emptyLabel),
        )
      : null,
  );
}
