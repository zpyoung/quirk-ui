import * as datePicker from "@zag-js/date-picker";
import type {
  Api as DatePickerApi,
  DateValue,
  Props as ZagProps,
  Service as ZagService,
} from "@zag-js/date-picker";
import { spec } from "../contract";
export const datePickerMachine: typeof datePicker.machine = datePicker.machine;
export const datePickerConnect = datePicker.connect;
export const parseZagDateValue = datePicker.parse;
export type ZagDatePickerService = ZagService;
export type ZagDatePickerApi = DatePickerApi;
export type ZagDatePickerMachineProps = ZagProps;
/** Zag date-picker props without the required machine `id` (see `toDatePickerProps`). */
export type OmitZagDatePickerMachinePropsId = Omit<
  ZagDatePickerMachineProps,
  "id"
>;
export type ZagDateValue = DateValue;
export type DateOnlySelectionMode = "single" | "range";
export type DateOnlyValueChange = string | string[];
export interface DateOnlyOptions {
  id?: string;
  label?: string;
  value?: string | readonly string[] | null;
  defaultValue?: string | readonly string[] | null;
  selectionMode?: DateOnlySelectionMode;
  min?: string;
  max?: string;
  excludeDates?: readonly string[];
  startOfWeek?: number;
  locale?: string;
  timeZone?: string;
  focusedValue?: string;
  defaultFocusedValue?: string;
  name?: string;
  form?: string;
  placeholder?: string;
  hint?: string;
  error?: string;
  describedBy?: string;
  disabled?: boolean;
  readOnly?: boolean;
  required?: boolean;
  invalid?: boolean;
  open?: boolean;
  defaultOpen?: boolean;
  className?: string;
  onValueChange?: (value: DateOnlyValueChange) => void;
  onOpenChange?: (open: boolean) => void;
}
export interface DateOnlyParts {
  year: number;
  month: number;
  day: number;
}
export interface DateOnlyGridCell {
  date: string;
  day: number;
  inMonth: boolean;
  weekday: number;
}
const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
export function isLeapYear(y: number): boolean {
  return y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0);
}
export function daysInDateOnlyMonth(y: number, m: number): number {
  return m === 2
    ? isLeapYear(y)
      ? 29
      : 28
    : m === 4 || m === 6 || m === 9 || m === 11
      ? 30
      : 31;
}
export function parseDateOnly(v: unknown): DateOnlyParts | null {
  if (typeof v !== "string") return null;
  const m = ISO_RE.exec(v.trim());
  if (!m) return null;
  const year = +m[1],
    month = +m[2],
    day = +m[3];
  if (
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > daysInDateOnlyMonth(year, month)
  )
    return null;
  return { year, month, day };
}
export function toDateOnlyString(p: DateOnlyParts): string {
  const pad = (n: number, w: number) => String(n).padStart(w, "0");
  return `${pad(p.year, 4)}-${pad(p.month, 2)}-${pad(p.day, 2)}`;
}
export function isValidDateOnly(v: unknown): boolean {
  return parseDateOnly(v) !== null;
}
export function compareDateOnly(a: string, b: string): number {
  const pa = parseDateOnly(a),
    pb = parseDateOnly(b);
  if (!pa || !pb) return a < b ? -1 : a > b ? 1 : 0;
  return pa.year - pb.year || pa.month - pb.month || pa.day - pb.day;
}
function daysFromCivil(y0: number, m: number, d: number): number {
  const y = m <= 2 ? y0 - 1 : y0;
  const era = Math.floor(y / 400);
  const yoe = y - era * 400;
  const mp = m > 2 ? m - 3 : m + 9;
  const doy = Math.floor((153 * mp + 2) / 5) + d - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}
function civilFromDays(z0: number): DateOnlyParts {
  const z = z0 + 719468;
  const era = Math.floor(z / 146097);
  const doe = z - era * 146097;
  const yoe = Math.floor(
    (doe -
      Math.floor(doe / 1460) +
      Math.floor(doe / 36524) -
      Math.floor(doe / 146096)) /
      365,
  );
  const y = yoe + era * 400;
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const day = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const month = mp < 10 ? mp + 3 : mp - 9;
  return { year: month <= 2 ? y + 1 : y, month, day };
}
export function addDateOnlyDays(iso: string, days: number): string {
  const p = parseDateOnly(iso);
  if (!p) return iso;
  return toDateOnlyString(
    civilFromDays(daysFromCivil(p.year, p.month, p.day) + days),
  );
}
export function dateOnlyWeekday(iso: string): number {
  const p = parseDateOnly(iso);
  if (!p) return 0;
  const z = daysFromCivil(p.year, p.month, p.day);
  return ((((z % 7) + 7) % 7) + 4) % 7;
}
export function normalizeDateOnlyValue(
  value: string | readonly string[] | null | undefined,
  mode: DateOnlySelectionMode = "single",
): string[] {
  const raw: unknown[] =
    value == null ? [] : typeof value === "string" ? [value] : [...value];
  const valid = raw
    .filter(
      (v): v is string => typeof v === "string" && isValidDateOnly(v.trim()),
    )
    .map((v) => v.trim());
  if (mode === "single") return valid.length ? [valid[0]] : [];
  return [...new Set(valid)].sort().slice(0, 2);
}
export function dateOnlyPayload(
  values: readonly string[],
  mode: DateOnlySelectionMode,
): DateOnlyValueChange {
  const norm = normalizeDateOnlyValue(values, mode);
  return mode === "single" ? (norm[0] ?? "") : norm;
}
export interface DateOnlyBounds {
  min?: string;
  max?: string;
  excludeDates?: readonly string[];
}
export function isDateOnlyUnavailable(
  iso: string,
  bounds: DateOnlyBounds,
): boolean {
  if (!isValidDateOnly(iso)) return true;
  if (
    bounds.min &&
    isValidDateOnly(bounds.min) &&
    compareDateOnly(iso, bounds.min) < 0
  )
    return true;
  if (
    bounds.max &&
    isValidDateOnly(bounds.max) &&
    compareDateOnly(iso, bounds.max) > 0
  )
    return true;
  return (bounds.excludeDates ?? []).some((d) => d === iso);
}
export function formatDateOnly(
  iso: string,
  locale = "en-US",
  timeZone = "UTC",
  options?: Intl.DateTimeFormatOptions,
): string {
  const p = parseDateOnly(iso);
  if (!p) return iso;
  let tz = timeZone;
  try {
    const dv = parseZagDateValue(iso) as unknown as {
      toDate: (tz: string) => Date;
    };
    const fmt = new Intl.DateTimeFormat(locale, {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      ...options,
    });
    return fmt.format(dv.toDate(tz));
  } catch {
    try {
      tz = "UTC";
      const dv = parseZagDateValue(iso) as unknown as {
        toDate: (tz: string) => Date;
      };
      return new Intl.DateTimeFormat(locale, {
        timeZone: tz,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        ...options,
      }).format(dv.toDate(tz));
    } catch {
      return iso;
    }
  }
}
function convertDigits(s: string): string {
  return s
    .replace(/[٠-٩۰-۹]/g, (ch) => {
      const c = ch.charCodeAt(0);
      const base = c <= 0x669 ? 0x660 : 0x6f0;
      return String(c - base);
    })
    .replace(/[०-९]/g, (ch) => String(ch.charCodeAt(0) - 0x966));
}
function localeOrder(locale: string): string[] {
  try {
    const parts = new Intl.DateTimeFormat(locale, {
      timeZone: "UTC",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    }).formatToParts(new Date(Date.UTC(2024, 0, 15)));
    const order = parts
      .filter(
        (p) => p.type === "day" || p.type === "month" || p.type === "year",
      )
      .map((p) => p.type);
    return order.length === 3 ? order : ["month", "day", "year"];
  } catch {
    return ["month", "day", "year"];
  }
}
function monthNameNumber(token: string, locale: string): number | null {
  const t = token.toLowerCase().replace(/[^\p{L}]/gu, "");
  if (!t) return null;
  for (let m = 1; m <= 12; m++) {
    for (const style of ["long", "short"] as const) {
      try {
        const name = new Intl.DateTimeFormat(locale, { month: style })
          .format(new Date(Date.UTC(2024, m - 1, 15)))
          .toLowerCase()
          .replace(/[^\p{L}]/gu, "");
        if (
          name &&
          (t === name ||
            (name.length > 3 && t.startsWith(name)) ||
            (t.length > 3 && name.startsWith(t)))
        )
          return m;
      } catch {
        /* ignore locale */
      }
    }
  }
  return null;
}
/** Parse typed input in `locale` order (or ISO) into an ISO date; undefined when invalid. */
export function parseDateOnlyInput(
  text: string,
  locale = "en-US",
): string | undefined {
  const cleaned = convertDigits(text).trim();
  if (!cleaned) return undefined;
  const isoParts = parseDateOnly(cleaned);
  if (isoParts) return toDateOnlyString(isoParts);
  const tokens = cleaned.split(/[^\p{L}\p{N}]+/gu).filter(Boolean);
  let month: number | null = null;
  let monthIndex = -1;
  tokens.forEach((tok, i) => {
    if (month == null && !/^\d+$/.test(tok)) {
      const n = monthNameNumber(tok, locale);
      if (n != null) {
        month = n;
        monthIndex = i;
      }
    }
  });
  const numeric = tokens
    .map((tok, i) => ({ tok, i }))
    .filter((x) => /^\d+$/.test(x.tok));
  const nums = numeric.map((x) => Number(x.tok));
  let day = 0,
    year = 0;
  if (month != null) {
    if (nums.length !== 2) return undefined;
    const fourIdx = numeric.findIndex(
      (x) => x.tok.length >= 3 || x.tok.length === 4,
    );
    const bigIdx = nums.findIndex((n) => n > 31);
    const yearIdx = fourIdx >= 0 ? fourIdx : bigIdx;
    if (yearIdx >= 0) {
      year = nums[yearIdx];
      day = nums[1 - yearIdx];
    } else {
      const after = numeric.findIndex((x) => x.i > monthIndex);
      if (after >= 0) {
        year = nums[after];
        day = nums[1 - after];
      } else {
        day = nums[0];
        year = nums[1];
      }
    }
  } else {
    if (nums.length !== 3) return undefined;
    const order = localeOrder(locale);
    const byType: Record<string, number> = {};
    order.forEach((type, i) => {
      byType[type] = nums[i];
    });
    day = byType.day ?? 0;
    month = byType.month ?? 0;
    year = byType.year ?? 0;
  }
  if (!month || day < 1 || day > 31 || year < 100 || year > 9999)
    return undefined;
  if (day > daysInDateOnlyMonth(year, month)) return undefined;
  return toDateOnlyString({ year, month, day });
}
export interface DateOnlyInputResult {
  iso?: string;
  error?: string;
}
export function validateDateOnlyInput(
  text: string,
  options: DateOnlyBounds & {
    locale?: string;
    timeZone?: string;
    required?: boolean;
  },
): DateOnlyInputResult {
  const trimmed = text.trim();
  if (!trimmed)
    return options.required ? { error: "This field is required." } : {};
  const iso = parseDateOnlyInput(trimmed, options.locale ?? "en-US");
  if (!iso) return { error: "Enter a valid date." };
  const locale = options.locale ?? "en-US";
  const tz = options.timeZone ?? "UTC";
  if ((options.excludeDates ?? []).includes(iso))
    return { error: "That date is unavailable.", iso };
  const minOk =
    options.min && isValidDateOnly(options.min)
      ? compareDateOnly(iso, options.min) >= 0
      : true;
  const maxOk =
    options.max && isValidDateOnly(options.max)
      ? compareDateOnly(iso, options.max) <= 0
      : true;
  if (!minOk || !maxOk) {
    const min =
      options.min && isValidDateOnly(options.min)
        ? formatDateOnly(options.min, locale, tz)
        : null;
    const max =
      options.max && isValidDateOnly(options.max)
        ? formatDateOnly(options.max, locale, tz)
        : null;
    const msg =
      min && max
        ? `Choose a date between ${min} and ${max}.`
        : min
          ? `Choose a date on or after ${min}.`
          : max
            ? `Choose a date on or before ${max}.`
            : "That date is unavailable.";
    return { error: msg, iso };
  }
  return { iso };
}
export function getDateOnlyMonthWeeks(
  year: number,
  month: number,
  startOfWeek = 0,
): string[][] {
  const sow = ((Math.round(startOfWeek) % 7) + 7) % 7;
  const first = toDateOnlyString({ year, month, day: 1 });
  const offset = (dateOnlyWeekday(first) - sow + 7) % 7;
  const start = addDateOnlyDays(first, -offset);
  const cells = offset + daysInDateOnlyMonth(year, month);
  const weekCount = Math.ceil(cells / 7);
  const weeks: string[][] = [];
  for (let w = 0; w < weekCount; w++) {
    const week: string[] = [];
    for (let d = 0; d < 7; d++) week.push(addDateOnlyDays(start, w * 7 + d));
    weeks.push(week);
  }
  return weeks;
}
export function getDateOnlyMonthGrid(
  year: number,
  month: number,
  startOfWeek = 0,
): DateOnlyGridCell[][] {
  return getDateOnlyMonthWeeks(year, month, startOfWeek).map((week) =>
    week.map((date) => {
      const p = parseDateOnly(date) as DateOnlyParts;
      return {
        date,
        day: p.day,
        inMonth: p.year === year && p.month === month,
        weekday: dateOnlyWeekday(date),
      };
    }),
  );
}
export function toZagDateValues(values: readonly string[]): DateValue[] {
  const out: DateValue[] = [];
  for (const v of values) {
    if (!isValidDateOnly(v)) continue;
    try {
      out.push(parseZagDateValue(v) as DateValue);
    } catch {
      /* skip invalid */
    }
  }
  return out;
}
export function fromZagDateValues(values: readonly DateValue[]): string[] {
  return values.filter(Boolean).map((v) => v.toString());
}
export function toZagDateValue(
  iso: string | undefined | null,
): DateValue | undefined {
  if (!iso || !isValidDateOnly(iso)) return undefined;
  try {
    return parseZagDateValue(iso) as DateValue;
  } catch {
    return undefined;
  }
}
export function toDatePickerProps(
  options: DateOnlyOptions & { inline?: boolean },
  id: string,
): ZagDatePickerMachineProps;
export function toDatePickerProps(
  options: DateOnlyOptions & { inline?: boolean },
  id?: string,
): OmitZagDatePickerMachinePropsId & { id?: string };
export function toDatePickerProps(
  options: DateOnlyOptions & { inline?: boolean },
  id?: string,
): OmitZagDatePickerMachinePropsId & { id?: string } {
  const mode = options.selectionMode ?? "single";
  const locale = options.locale ?? "en-US";
  const timeZone = options.timeZone ?? "UTC";
  const bounds: DateOnlyBounds = {
    min: options.min,
    max: options.max,
    excludeDates: options.excludeDates,
  };
  const controlled = options.value !== undefined;
  const value = controlled
    ? normalizeDateOnlyValue(options.value ?? null, mode)
    : undefined;
  const defaultValue = normalizeDateOnlyValue(
    options.defaultValue ?? null,
    mode,
  );
  const focused = toZagDateValue(options.focusedValue);
  const defaultFocused = toZagDateValue(options.defaultFocusedValue);
  const startOfWeek =
    options.startOfWeek === undefined
      ? undefined
      : ((Math.round(options.startOfWeek) % 7) + 7) % 7;
  const machineId = id ?? options.id;
  const props: OmitZagDatePickerMachinePropsId & { id?: string } = {
    locale,
    timeZone,
    selectionMode: mode,
    closeOnSelect: true,
    outsideDaySelectable: true,
    ...(machineId ? { id: machineId } : {}),
    ...(controlled ? { value: toZagDateValues(value ?? []) } : {}),
    ...(options.defaultValue !== undefined
      ? { defaultValue: toZagDateValues(defaultValue) }
      : {}),
    ...(focused ? { focusedValue: focused } : {}),
    ...(defaultFocused ? { defaultFocusedValue: defaultFocused } : {}),
    ...(options.min && isValidDateOnly(options.min)
      ? { min: toZagDateValue(options.min) }
      : {}),
    ...(options.max && isValidDateOnly(options.max)
      ? { max: toZagDateValue(options.max) }
      : {}),
    ...(startOfWeek !== undefined ? { startOfWeek } : {}),
    ...(options.disabled !== undefined ? { disabled: options.disabled } : {}),
    ...(options.readOnly !== undefined ? { readOnly: options.readOnly } : {}),
    ...(options.required !== undefined ? { required: options.required } : {}),
    ...(options.invalid || options.error ? { invalid: true } : {}),
    ...(options.placeholder ? { placeholder: options.placeholder } : {}),
    ...(options.open !== undefined ? { open: options.open } : {}),
    ...(options.defaultOpen !== undefined
      ? { defaultOpen: options.defaultOpen }
      : {}),
    ...(options.inline ? { inline: true } : {}),
    isDateUnavailable: (date: DateValue) =>
      isDateOnlyUnavailable(date.toString(), bounds),
    format: (date: DateValue, details: { locale: string; timeZone: string }) =>
      formatDateOnly(
        date.toString(),
        details.locale || locale,
        details.timeZone || timeZone,
      ),
    parse: (value: string, details: { locale: string }) => {
      const iso = parseDateOnlyInput(value, details.locale || locale);
      if (!iso || isDateOnlyUnavailable(iso, bounds)) return undefined;
      return toZagDateValue(iso);
    },
    onValueChange: (details: { value: DateValue[] }) => {
      options.onValueChange?.(
        dateOnlyPayload(fromZagDateValues(details.value), mode),
      );
    },
    onOpenChange: (details: { open: boolean }) => {
      if (!options.inline) options.onOpenChange?.(details.open);
    },
  };
  return props;
}
const dateTokens = [
  "--accent",
  "--danger",
  "--focus-ring",
  "--ink",
  "--line",
  "--muted",
  "--on-accent",
  "--radius",
  "--shadow",
  "--surface",
  "--subtle",
  "--tint",
];
const dateProps: Record<string, string> = {
  label: "string; accessible label text",
  value:
    "string|string[]; controlled ISO yyyy-mm-dd value (string in single mode, string[] in range mode)",
  defaultValue:
    "string|string[]; uncontrolled initial ISO value, restored on form reset",
  selectionMode:
    "'single'|'range'; single date or date range (default 'single')",
  min: "string; earliest selectable ISO date, inclusive",
  max: "string; latest selectable ISO date, inclusive",
  excludeDates: "string[]; ISO dates that cannot be selected",
  startOfWeek:
    "number; first weekday 0=Sunday..6=Saturday; locale default when omitted",
  locale: "string; BCP-47 locale for labels and typed entry (default 'en-US')",
  timeZone:
    "string; time zone used to render dates (default 'UTC'); ISO values stay on the same calendar day in any zone",
  focusedValue: "string; controlled focused ISO date",
  defaultFocusedValue: "string; initial focused ISO date",
  name: "string; hidden form field name; submitted values are ISO dates",
  form: "string; id of the form the hidden field belongs to",
  placeholder: "string; input placeholder for DatePicker",
  hint: "string; hint text referenced via aria-describedby",
  error:
    "string; error text via aria-describedby with aria-invalid and role=alert",
  describedBy: "string; external element ids merged into aria-describedby",
  disabled: "boolean; disables input (DatePicker) and grid cells",
  readOnly: "boolean; prevents selection changes",
  required: "boolean; marks the field required",
  invalid: "boolean; sets aria-invalid",
  id: "string; component id; generated when omitted",
  className: "string; extra classes on the root",
};
const dateEvents = {
  valueChange:
    "ISO yyyy-mm-dd string (single) or string[] of up to two ISO dates (range); fired on user selection or valid typed entry, never on external updates",
};
export const datesSpecs = [
  spec({
    name: "DatePicker",
    description:
      "Text entry plus a popup Zag calendar grid sharing date-only ISO helpers. Supports single and range values, min/max and excluded dates, locale-aware typed entry, clear, and form submission of ISO dates.",
    parts: [
      "root",
      "label",
      "control",
      "input",
      "trigger",
      "clear",
      "positioner",
      "content",
      "view-control",
      "prev",
      "next",
      "view-trigger",
      "table",
      "table-header",
      "table-body",
      "row",
      "weekday",
      "cell-wrap",
      "cell",
      "range-text",
      "hint",
      "error",
    ],
    props: {
      ...dateProps,
      open: "boolean; controlled popup open state",
      defaultOpen: "boolean; initial popup open state when uncontrolled",
      onValueChange:
        "function; called with the new ISO value(s) on user change",
      onOpenChange: "function; called with the popup open boolean",
    },
    defaults: {
      selectionMode: "single",
      locale: "en-US",
      timeZone: "UTC",
      disabled: false,
      required: false,
    },
    states: ["open", "closed", "disabled", "invalid", "empty"],
    events: {
      ...dateEvents,
      openChange: "boolean; fired when the popup opens or closes",
    },
    methods: [
      "open",
      "close",
      "clear",
      "setValue",
      "reset",
      "getValue",
      "focus",
      "update",
      "destroy",
    ],
    accessibility:
      "Labelled text input(s) open a grid popup; arrow keys move days, PageUp/PageDown move months, Home/End move weeks, Enter/Space select, Escape closes the popup and returns focus to the trigger when pressed from the grid or trigger, or keeps focus on the text input when pressed from it. Selected, focused, today, outside and unavailable days are exposed through grid ARIA from Zag.",
    form: "Hidden input(s) named by `name` submit ISO yyyy-mm-dd values (repeated for a range end), honour `form`, and form reset restores defaultValue.",
    tokens: dateTokens,
    preferences: ["field", "radius"],
    example: {
      label: "Date",
      name: "date",
      defaultValue: "2028-02-29",
      min: "2028-01-01",
      max: "2028-12-31",
      locale: "en-US",
      timeZone: "UTC",
      hint: "Pick a day.",
    },
  }),
  spec({
    name: "Calendar",
    description:
      "Standalone inline Zag calendar grid sharing the DatePicker date-only selection logic, localized labels, keyboard navigation and range validation, without popup or text entry.",
    parts: [
      "root",
      "label",
      "content",
      "view-control",
      "prev",
      "next",
      "view-trigger",
      "table",
      "table-header",
      "table-body",
      "row",
      "weekday",
      "cell-wrap",
      "cell",
      "range-text",
      "hint",
      "error",
    ],
    props: {
      ...dateProps,
      onValueChange:
        "function; called with the new ISO value(s) on user change",
    },
    defaults: {
      selectionMode: "single",
      locale: "en-US",
      timeZone: "UTC",
      disabled: false,
      required: false,
    },
    states: ["open", "disabled", "invalid", "empty"],
    events: { ...dateEvents },
    methods: [
      "clear",
      "setValue",
      "reset",
      "getValue",
      "focus",
      "update",
      "destroy",
    ],
    accessibility:
      "A labelled grid with roving tabindex: arrow keys move days, PageUp/PageDown move months, Home/End move weeks, Enter/Space select. Month and year views are reached from the view trigger. Selected and unavailable days use grid ARIA from Zag.",
    form: "Hidden input(s) named by `name` submit ISO yyyy-mm-dd values (repeated for a range end), honour `form`, and form reset restores defaultValue.",
    tokens: dateTokens,
    preferences: ["field", "radius"],
    example: {
      label: "Choose date",
      name: "calendar-date",
      defaultValue: "2028-02-29",
      min: "2028-01-01",
      max: "2028-12-31",
      locale: "en-US",
      timeZone: "UTC",
      hint: "Pick a day.",
    },
  }),
];
