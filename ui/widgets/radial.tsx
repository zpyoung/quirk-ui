import {
  useId,
  useMemo,
  useState,
  type HTMLAttributes,
  type KeyboardEvent as ReactKeyboardEvent,
  type Ref,
} from "react";
import {
  RADIAL_PATTERN_COUNT,
  buildRadialLayout,
  formatChartValue,
  formatRadialShare,
  radialBreakdownRows,
  radialIndexForKey,
  radialLegendLabel,
  radialSliceText,
  resolveRadialSelection,
  type RadialCategory,
} from "@zpyoung/quirk-core";
import { cx } from "../cx";

export type PieChartCategory = RadialCategory;
export type DonutChartCategory = RadialCategory;

interface RadialBaseProps extends HTMLAttributes<HTMLDivElement> {
  /** Accessible name of the chart. */
  label: string;
  data: readonly RadialCategory[];
  formatValue?: (value: number) => string;
  /** Controlled selection by category key; omit or pass null for uncontrolled. */
  selectedKey?: string | null;
  /** Initial uncontrolled selection; defaults to first positive slice. */
  defaultSelectedKey?: string;
  disabled?: boolean;
  onSelectionChange?: (key: string) => void;
  ref?: Ref<HTMLDivElement>;
}

export type PieChartProps = RadialBaseProps;

export interface DonutChartProps extends RadialBaseProps {
  /** Hole radius as a fraction of the outer radius, default 0.55. */
  innerRadius?: number;
  /** Center summary shown in place of the selected share. */
  summary?: string;
}

/* Six slice patterns: solid, diagonals, dots, horizontal, cross, vertical. */
function RadialPatterns({ uid }: { uid: string }) {
  const motifs = [
    <rect
      key="bg"
      className="q-radial__pat-bg q-radial__pat-bg--0"
      width={8}
      height={8}
    />,
    <path key="d" d="M0 8L8 0" className="q-radial__pat-line" />,
    <g key="dots" className="q-radial__pat-dots">
      <circle cx={2} cy={2} r={1.3} />
      <circle cx={6} cy={6} r={1.3} />
    </g>,
    <path key="h" d="M0 2H8M0 6H8" className="q-radial__pat-line" />,
    <path key="x" d="M0 0L8 8M0 8L8 0" className="q-radial__pat-line" />,
    <path key="v" d="M2 0V8M6 0V8" className="q-radial__pat-line" />,
  ];
  return (
    <defs>
      {motifs.map((motif, n) => (
        <pattern
          key={n}
          id={uid + "-p" + n}
          width={8}
          height={8}
          patternUnits="userSpaceOnUse"
        >
          {n === 0 ? null : (
            <rect
              className={"q-radial__pat-bg q-radial__pat-bg--" + n}
              width={8}
              height={8}
            />
          )}
          {n === 0 ? (
            <rect
              className="q-radial__pat-bg q-radial__pat-bg--0"
              width={8}
              height={8}
            />
          ) : (
            motif
          )}
        </pattern>
      ))}
    </defs>
  );
}

type RadialVariantProps = RadialBaseProps & {
  variant: "PieChart" | "DonutChart";
  innerRadius?: number;
  summary?: string;
};

function RadialChart({
  variant,
  label,
  data,
  formatValue,
  selectedKey,
  defaultSelectedKey,
  disabled,
  onSelectionChange,
  innerRadius,
  summary,
  className,
  ref,
  ...rest
}: RadialVariantProps) {
  const fmt = formatValue ?? formatChartValue;
  const uid = "q-radial-" + useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const hintId = uid + "-hint";
  const [internalKey, setInternalKey] = useState<string | null>(
    defaultSelectedKey ?? null,
  );
  const layout = useMemo(
    () =>
      buildRadialLayout(data, {
        innerRadius: variant === "DonutChart" ? (innerRadius ?? 0.55) : 0,
      }),
    [data, innerRadius, variant],
  );
  const requested =
    selectedKey !== undefined && selectedKey !== null
      ? selectedKey
      : internalKey;
  const selectedIndex = resolveRadialSelection(layout.slices, requested);
  const selected = selectedIndex >= 0 ? layout.slices[selectedIndex] : null;

  const select = (key: string) => {
    if (disabled || !selected) return;
    const slice = layout.slices.find((s) => s.key === key);
    if (!slice || !slice.valid || slice.key === selected.key) return;
    if (selectedKey === undefined || selectedKey === null) setInternalKey(key);
    onSelectionChange?.(key);
  };

  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (disabled) return;
    const next = radialIndexForKey(layout.slices, selectedIndex, e.key);
    if (next === null) return;
    e.preventDefault();
    select(layout.slices[next].key);
  };

  const rootClass = cx(
    "q-radial",
    variant === "PieChart" ? "q-pie-chart" : "q-donut-chart",
    className,
  );

  if (layout.state === "empty" || !selected) {
    return (
      <div
        ref={ref}
        className={rootClass}
        data-q-component={variant}
        data-q-part="root"
        data-state="empty"
        data-disabled={disabled ? "true" : undefined}
        {...rest}
      >
        <div
          className="q-radial__empty"
          data-q-part="empty"
          role="img"
          aria-label={label + ": no data"}
        >
          <p>No data available</p>
        </div>
      </div>
    );
  }

  const rows = radialBreakdownRows(layout.slices, fmt);
  const shareText = formatRadialShare(selected.fraction);
  return (
    <div
      ref={ref}
      className={rootClass}
      data-q-component={variant}
      data-q-part="root"
      data-state="ready"
      data-disabled={disabled ? "true" : undefined}
      {...rest}
    >
      <div className="q-radial__body">
        <div
          className="q-radial__plot"
          data-q-part="plot"
          tabIndex={disabled ? -1 : 0}
          role="slider"
          aria-label={label}
          aria-describedby={hintId}
          aria-orientation="horizontal"
          aria-disabled={disabled ? "true" : undefined}
          aria-valuemin={0}
          aria-valuemax={rows.filter((r) => r.valid).length - 1}
          aria-valuenow={selected.selectIndex}
          aria-valuetext={radialSliceText(selected, fmt)}
          onKeyDown={onKeyDown}
        >
          <svg
            className="q-radial__svg"
            width={layout.size}
            height={layout.size}
            viewBox={"0 0 " + layout.size + " " + layout.size}
            aria-hidden="true"
            focusable="false"
            data-q-part="svg"
          >
            <RadialPatterns uid={uid} />
            {layout.slices
              .filter((s) => s.available)
              .map((s) => (
                <path
                  key={s.key}
                  className={cx(
                    "q-radial__slice",
                    "q-radial__slice--" + s.patternIndex,
                    s.index === selected.index && "q-radial__slice--selected",
                  )}
                  data-q-part="slice"
                  data-key={s.key}
                  data-selected={
                    s.index === selected.index ? "true" : undefined
                  }
                  d={s.path}
                  fill={"url(#" + uid + "-p" + s.patternIndex + ")"}
                  onClick={() => select(s.key)}
                />
              ))}
          </svg>
          {variant === "DonutChart" && (
            <div
              className="q-radial__center"
              data-q-part="center"
              aria-hidden="true"
            >
              <span
                className="q-radial__center-value"
                data-q-part="center-value"
              >
                {summary ? summary : shareText}
              </span>
              <span
                className="q-radial__center-label"
                data-q-part="center-label"
              >
                {summary ? selected.label + " · " + shareText : selected.label}
              </span>
            </div>
          )}
        </div>
        <ul className="q-radial__legend" data-q-part="legend">
          {layout.slices.map((s, i) => (
            <li key={s.key}>
              <button
                type="button"
                className={cx(
                  "q-radial__legend-item",
                  s.index === selected.index &&
                    "q-radial__legend-item--selected",
                )}
                data-q-part="legend-item"
                data-key={s.key}
                aria-pressed={s.index === selected.index ? "true" : "false"}
                aria-label={radialLegendLabel(s, fmt)}
                disabled={disabled || !s.valid}
                onClick={() => select(s.key)}
              >
                <span
                  className={
                    "q-radial__swatch q-radial__swatch--" + s.patternIndex
                  }
                  aria-hidden="true"
                >
                  {/* decorative pattern swatch */}
                </span>
                <span className="q-radial__legend-label">{s.label}</span>
                <span className="q-radial__legend-value">
                  {" " + rows[i].valueText}
                </span>
                <span className="q-radial__legend-share">
                  {" " + rows[i].shareText}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
      <p className="q-radial__detail" data-q-part="detail">
        {radialSliceText(selected, fmt)}
      </p>
      <p id={hintId} className="q-radial__sr" data-q-part="hint">
        Use the left and right arrow keys to inspect values.
      </p>
      <table className="q-radial__sr" data-q-part="table">
        <caption>{label + " data"}</caption>
        <thead>
          <tr>
            <th scope="col">Label</th>
            <th scope="col" data-numeric>
              Value
            </th>
            <th scope="col" data-numeric>
              Share
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key}>
              <th scope="row">{row.label}</th>
              <td data-numeric>{row.valueText}</td>
              <td data-numeric>{row.shareText}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function PieChart(props: PieChartProps) {
  return <RadialChart {...props} variant="PieChart" />;
}

export function DonutChart(props: DonutChartProps) {
  return <RadialChart {...props} variant="DonutChart" />;
}
