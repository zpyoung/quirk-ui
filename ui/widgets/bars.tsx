import { createElement, useId, useRef, useState } from "react";
import {
  barActiveDetail,
  nextBarIndex,
  normalizeBars,
  resolveBarTitle,
  type BarActiveDetail,
  type BarDatum,
  type BarSort,
  type NormalizedBarDatum,
} from "@zpyoung/quirk-core";
import { cx } from "../cx";

export type {
  BarActiveDetail,
  BarDatum,
  BarItem,
  BarSort,
} from "@zpyoung/quirk-core";
export type BarListItem = BarDatum;
export type BarSegmentItem = BarDatum;

export interface BarSharedProps {
  label?: string;
  data?: readonly BarDatum[];
  unit?: string;
  sort?: BarSort;
  showValue?: boolean;
  showShare?: boolean;
  formatValue?: (value: number, datum: BarDatum) => string;
  activeKey?: string | null;
  defaultActiveKey?: string | null;
  emptyText?: string;
  onActiveChange?: (detail: BarActiveDetail) => void;
}

export type BarListProps = BarSharedProps & {
  className?: string;
  id?: string;
  ref?: unknown;
  [key: string]: unknown;
};

export type BarSegmentProps = BarListProps & { showLegend?: boolean };

interface BarKeyEventLike {
  key: string;
  currentTarget: HTMLElement;
  target: EventTarget;
  preventDefault: () => void;
}

function isRtl(el: HTMLElement): boolean {
  const view = el.ownerDocument.defaultView;
  return view ? view.getComputedStyle(el).direction === "rtl" : false;
}

function useActive(
  activeKey: string | null | undefined,
  defaultActiveKey: string | null | undefined,
  onActiveChange: BarSharedProps["onActiveChange"],
) {
  const [internal, setInternal] = useState(defaultActiveKey ?? null);
  const controlled = activeKey !== undefined;
  const active = controlled ? activeKey : internal;
  const activeRef = useRef(active);
  if (controlled) activeRef.current = activeKey;
  const activate = (item: NormalizedBarDatum, notify = true) => {
    if (activeRef.current === item.key) return;
    activeRef.current = item.key;
    if (!controlled) setInternal(item.key);
    if (notify && onActiveChange) onActiveChange(barActiveDetail(item));
  };
  return { active, activate };
}

function handleBarKey(
  event: BarKeyEventLike,
  part: string,
  onNavigate?: (index: number) => void,
) {
  const buttons = Array.from(
    event.currentTarget.querySelectorAll('button[data-q-part="' + part + '"]'),
  ) as HTMLElement[];
  const target = event.target as HTMLElement;
  const btn =
    target && target.closest
      ? target.closest('button[data-q-part="' + part + '"]')
      : null;
  const current = btn ? buttons.indexOf(btn as HTMLElement) : -1;
  const next = nextBarIndex(
    current,
    buttons.length,
    event.key,
    isRtl(event.currentTarget),
  );
  if (next === null) return;
  event.preventDefault();
  if (onNavigate) onNavigate(next);
  const el = buttons[next];
  if (el) el.focus();
}

export function BarList(props: BarListProps) {
  const {
    label,
    data,
    unit,
    sort,
    showValue = true,
    showShare = true,
    formatValue,
    activeKey,
    defaultActiveKey,
    emptyText,
    onActiveChange,
    className,
    id,
    ref,
    ...rest
  } = props;
  const titleId = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const normalized = normalizeBars(data, {
    unit,
    sort: sort ?? "descending",
    formatValue,
    widthMode: "bar",
  });
  const { active, activate } = useActive(
    activeKey,
    defaultActiveKey,
    onActiveChange,
  );
  const activeItem = normalized.items.find((item) => item.key === active);
  const title = createElement(
    "div",
    { id: titleId, "data-q-part": "title", className: "q-bar-list__title" },
    resolveBarTitle(label, "Bar list"),
  );
  const rows = normalized.items.map((item) =>
    createElement(
      "li",
      { key: item.key, className: "q-bar-list__item" },
      createElement(
        "button",
        {
          type: "button",
          "data-q-part": "row",
          "data-key": item.key,
          "data-state": item.valid ? "valid" : "invalid",
          "data-active":
            activeItem && activeItem.key === item.key ? "true" : undefined,
          "aria-current":
            activeItem && activeItem.key === item.key ? "true" : undefined,
          "aria-label": item.accessibleText,
          title: item.label,
          className: "q-bar-list__row",
          onFocus: () => activate(item, false),
          onPointerEnter: () => activate(item),
          onClick: () => activate(item),
        },
        createElement(
          "span",
          {
            "data-q-part": "rank",
            "aria-hidden": "true",
            className: "q-bar-list__rank",
          },
          item.rank === null ? "—" : String(item.rank),
        ),
        " ",
        createElement(
          "span",
          { "data-q-part": "label", className: "q-bar-list__label" },
          item.label,
        ),
        " ",
        createElement(
          "span",
          {
            "data-q-part": "track",
            "aria-hidden": "true",
            className: "q-bar-list__track",
          },
          createElement("span", {
            "data-q-part": "fill",
            className: "q-bar-list__fill",
            style: { width: item.width },
          }),
        ),
        " ",
        showValue
          ? createElement(
              "span",
              {
                "data-q-part": "value",
                "data-value": item.valid ? String(item.rawValue) : undefined,
                className: "q-bar-list__value",
              },
              item.valueText,
            )
          : null,
        " ",
        showShare
          ? createElement(
              "span",
              {
                "data-q-part": "share",
                "data-share": item.valid ? String(item.share) : undefined,
                className: "q-bar-list__share",
              },
              item.shareText,
            )
          : null,
      ),
    ),
  );
  const list = createElement(
    "ul",
    {
      "data-q-part": "list",
      className: "q-bar-list__list",
      onKeyDown: (event: BarKeyEventLike) =>
        handleBarKey(event, "row", (index) => {
          const item = normalized.items[index];
          if (item) activate(item);
        }),
    },
    ...rows,
  );
  const empty = createElement(
    "p",
    {
      "data-q-part": "empty",
      className: "q-bar-list__empty",
      hidden: normalized.items.length > 0 ? true : undefined,
    },
    normalized.items.length === 0 ? (emptyText ?? "No data") : "",
  );
  return createElement(
    "div",
    {
      ...rest,
      ref: ref as never,
      id,
      className: cx("q-bar-list", className),
      "data-q-component": "BarList",
      "data-q-part": "root",
      "data-state": normalized.state,
      "data-active-key": activeItem ? activeItem.key : undefined,
      "aria-labelledby": titleId,
      role: "region",
    },
    title,
    list,
    empty,
  );
}

export function BarSegment(props: BarSegmentProps) {
  const {
    label,
    data,
    unit,
    sort,
    showValue = true,
    showShare = true,
    showLegend = true,
    formatValue,
    activeKey,
    defaultActiveKey,
    emptyText,
    onActiveChange,
    className,
    id,
    ref,
    ...rest
  } = props;
  const titleId = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const normalized = normalizeBars(data, {
    unit,
    sort: sort ?? "input",
    formatValue,
    widthMode: "segment",
  });
  const { active, activate } = useActive(
    activeKey,
    defaultActiveKey,
    onActiveChange,
  );
  const activeItem = normalized.items.find((item) => item.key === active);
  const title = createElement(
    "div",
    { id: titleId, "data-q-part": "title", className: "q-bar-segment__title" },
    resolveBarTitle(label, "Bar segment"),
  );
  const segments = normalized.items.map((item) =>
    createElement("button", {
      key: item.key,
      type: "button",
      "data-q-part": "segment",
      "data-key": item.key,
      "data-state": item.valid ? "valid" : "invalid",
      "data-active":
        activeItem && activeItem.key === item.key ? "true" : undefined,
      "aria-current":
        activeItem && activeItem.key === item.key ? "true" : undefined,
      "aria-label": item.accessibleText,
      title: item.label,
      className: cx(
        "q-bar-segment__segment",
        "q-bar-segment__segment--" + item.colorIndex,
      ),
      style: { width: item.width },
      onFocus: () => activate(item, false),
      onPointerEnter: () => activate(item),
      onClick: () => activate(item),
    }),
  );
  const track = createElement(
    "div",
    {
      "data-q-part": "track",
      className: "q-bar-segment__track",
      onKeyDown: (event: BarKeyEventLike) =>
        handleBarKey(event, "segment", (index) => {
          const item = normalized.items[index];
          if (item) activate(item);
        }),
    },
    ...segments,
  );
  const legendItems = normalized.items.map((item) =>
    createElement(
      "li",
      {
        key: item.key,
        "data-q-part": "legend-item",
        "data-key": item.key,
        "data-state": item.valid ? "valid" : "invalid",
        "data-active":
          activeItem && activeItem.key === item.key ? "true" : undefined,
        className: "q-bar-segment__legend-item",
        onPointerEnter: () => activate(item),
        onClick: () => activate(item),
      },
      createElement("span", {
        "data-q-part": "swatch",
        "aria-hidden": "true",
        className: cx(
          "q-bar-segment__swatch",
          "q-bar-segment__swatch--" + item.colorIndex,
        ),
      }),
      " ",
      createElement(
        "span",
        { "data-q-part": "label", className: "q-bar-segment__label" },
        item.label,
      ),
      " ",
      showValue
        ? createElement(
            "span",
            {
              "data-q-part": "value",
              "data-value": item.valid ? String(item.rawValue) : undefined,
              className: "q-bar-segment__value",
            },
            item.valueText,
          )
        : null,
      " ",
      showShare
        ? createElement(
            "span",
            {
              "data-q-part": "share",
              "data-share": item.valid ? String(item.share) : undefined,
              className: "q-bar-segment__share",
            },
            item.shareText,
          )
        : null,
    ),
  );
  const legend = showLegend
    ? createElement(
        "ul",
        { "data-q-part": "legend", className: "q-bar-segment__legend" },
        ...legendItems,
      )
    : null;
  const empty = createElement(
    "p",
    {
      "data-q-part": "empty",
      className: "q-bar-segment__empty",
      hidden: normalized.items.length > 0 ? true : undefined,
    },
    normalized.items.length === 0 ? (emptyText ?? "No data") : "",
  );
  return createElement(
    "div",
    {
      ...rest,
      ref: ref as never,
      id,
      className: cx("q-bar-segment", className),
      "data-q-component": "BarSegment",
      "data-q-part": "root",
      "data-state": normalized.state,
      "data-active-key": activeItem ? activeItem.key : undefined,
      "aria-labelledby": titleId,
      role: "region",
    },
    title,
    track,
    legend,
    empty,
  );
}
