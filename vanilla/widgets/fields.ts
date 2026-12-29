import { mount } from "../runtime";
import type { Handle } from "../runtime";
import {
  createFieldIds,
  createIdGenerator,
  mergeDescribedBy,
} from "@zpyoung/quirk-core";
import type {
  FieldIds,
  FieldLabelPosition,
  SegmentedOption,
  SelectOption,
  TextFieldType,
} from "@zpyoung/quirk-core";

export type {
  FieldLabelPosition,
  SegmentedOption,
  SelectOption,
  TextFieldType,
};

const nextFieldId = createIdGenerator("q-field");
const nextSegmentedId = createIdGenerator("q-segmented");

export interface FieldOptions {
  label: string;
  hint?: string;
  error?: string;
  id?: string;
  describedBy?: string;
  required?: boolean;
  disabled?: boolean;
  labelPosition?: FieldLabelPosition;
  name?: string;
  form?: string;
  placeholder?: string;
  type?: string;
  value?: string;
  defaultValue?: string;
  className?: string;
}

export interface TextFieldOptions extends Omit<FieldOptions, "type"> {
  type?: TextFieldType;
}

export interface SelectFieldOptions extends Omit<
  FieldOptions,
  "type" | "placeholder" | "value" | "defaultValue"
> {
  options?: readonly (SelectOption | string)[];
  multiple?: boolean;
  value?: string | readonly string[];
  defaultValue?: string | readonly string[];
  size?: number;
}

export interface SwitchOptions {
  label: string;
  id?: string;
  checked?: boolean;
  defaultChecked?: boolean;
  value?: string;
  name?: string;
  form?: string;
  required?: boolean;
  disabled?: boolean;
  className?: string;
}

export interface SegmentedControlOptions {
  label: string;
  options: readonly SegmentedOption[];
  value?: string;
  defaultValue?: string;
  name?: string;
  form?: string;
  disabled?: boolean;
  id?: string;
  className?: string;
}

type Patch = Record<string, unknown>;
type FormControlEl = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

function patchHas(patch: Patch | undefined, key: string): boolean {
  return !!patch && Object.prototype.hasOwnProperty.call(patch, key);
}

function make<K extends keyof HTMLElementTagNameMap>(
  doc: Document,
  tag: K,
  className?: string,
  part?: string,
): HTMLElementTagNameMap[K] {
  const elm = doc.createElement(tag);
  if (className) elm.className = className;
  if (part) elm.dataset.qPart = part;
  return elm;
}

function isFormControl(
  elm: HTMLElement | undefined | null,
): elm is FormControlEl {
  return (
    !!elm &&
    (elm.tagName === "INPUT" ||
      elm.tagName === "SELECT" ||
      elm.tagName === "TEXTAREA")
  );
}

function applyAttr(
  elm: HTMLElement,
  patch: Patch | undefined,
  key: string,
  attr: string,
  value: string | undefined,
) {
  if (patchHas(patch, key)) {
    if (value) elm.setAttribute(attr, value);
    else elm.removeAttribute(attr);
  } else if (value !== undefined) {
    elm.setAttribute(attr, value);
  }
}

function applyBoolAttr(
  elm: HTMLElement,
  patch: Patch | undefined,
  key: string,
  attr: string,
  value: boolean | undefined,
) {
  if (patchHas(patch, key) || value !== undefined) {
    if (value) elm.setAttribute(attr, "");
    else elm.removeAttribute(attr);
  }
}

interface ControlSnapshot {
  attrs: Map<string, string | null>;
  className: string;
  value: string;
  checked: boolean;
  selectedValues: string[] | null;
}

function snapshotControl(control: FormControlEl): ControlSnapshot {
  const attrs = new Map<string, string | null>();
  for (const name of [
    "id",
    "aria-describedby",
    "aria-invalid",
    "aria-required",
    "name",
    "form",
    "required",
    "disabled",
    "placeholder",
    "type",
    "title",
  ]) {
    attrs.set(name, control.getAttribute(name));
  }
  return {
    attrs,
    className: control.className,
    value: (control as HTMLInputElement).value,
    checked: control instanceof HTMLInputElement ? control.checked : false,
    selectedValues:
      control instanceof HTMLSelectElement
        ? Array.from(control.selectedOptions).map((o) => o.value)
        : null,
  };
}

function restoreControl(control: FormControlEl, snapshot: ControlSnapshot) {
  for (const [name, value] of snapshot.attrs) {
    if (value === null) control.removeAttribute(name);
    else control.setAttribute(name, value);
  }
  control.className = snapshot.className;
  if (control instanceof HTMLSelectElement && snapshot.selectedValues) {
    for (const option of Array.from(control.options)) {
      option.selected = snapshot.selectedValues.includes(option.value);
    }
  } else if (control instanceof HTMLInputElement) {
    control.value = snapshot.value;
    control.checked = snapshot.checked;
  } else {
    (control as HTMLTextAreaElement).value = snapshot.value;
  }
}

function controlValue(control: HTMLElement): string | string[] | boolean {
  if (control instanceof HTMLSelectElement) {
    return control.multiple
      ? Array.from(control.selectedOptions).map((o) => o.value)
      : control.value;
  }
  if (
    control instanceof HTMLInputElement &&
    (control.type === "checkbox" || control.type === "radio")
  ) {
    return control.checked;
  }
  return (control as HTMLInputElement).value;
}

interface FieldDom {
  root: HTMLElement;
  box: HTMLElement;
  label: HTMLLabelElement;
  hintEl: HTMLParagraphElement | null;
  errorEl: HTMLParagraphElement | null;
  generatedId: string;
  componentName: string;
}

function createChevron(doc: Document): SVGElement {
  const ns = "http://www.w3.org/2000/svg";
  const svg = doc.createElementNS(ns, "svg") as SVGElement;
  svg.setAttribute("class", "q-field__chevron");
  svg.setAttribute("width", "16");
  svg.setAttribute("height", "16");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  const path = doc.createElementNS(ns, "path");
  path.setAttribute("d", "m6 9 5 5 5-5");
  svg.appendChild(path);
  return svg;
}

type FieldShellOptions = Omit<
  FieldOptions,
  "value" | "defaultValue" | "type" | "placeholder"
>;

function syncFieldShell(
  dom: FieldDom,
  options: FieldShellOptions,
  control: FormControlEl | null,
  patch: Patch | undefined,
): FieldIds {
  const position = options.labelPosition ?? "inside";
  const ids = createFieldIds(options.id ?? dom.generatedId);
  dom.root.className = [
    "q-field",
    `q-field--label-${position}`,
    options.error ? "q-field--error" : undefined,
    options.disabled ? "q-field--disabled" : undefined,
    options.required ? "q-field--required" : undefined,
    options.className || undefined,
  ]
    .filter(Boolean)
    .join(" ");
  dom.root.dataset.qComponent = dom.componentName;
  dom.root.dataset.qPart = "root";
  dom.root.dataset.labelPosition = position;
  dom.root.dataset.state = options.error ? "error" : "valid";
  if (position === "inside") dom.box.prepend(dom.label);
  else dom.root.insertBefore(dom.label, dom.box);
  dom.label.htmlFor = ids.id;
  const doc = dom.root.ownerDocument;
  dom.label.textContent = "";
  dom.label.appendChild(doc.createTextNode(options.label ?? ""));
  if (options.required) {
    const marker = make(doc, "span", "q-field__required");
    marker.setAttribute("aria-hidden", "true");
    marker.textContent = "*";
    dom.label.appendChild(marker);
  }
  if (options.hint) {
    if (!dom.hintEl) {
      dom.hintEl = make(doc, "p", "q-field__hint", "hint");
      if (dom.errorEl) dom.root.insertBefore(dom.hintEl, dom.errorEl);
      else dom.root.appendChild(dom.hintEl);
    }
    dom.hintEl.id = ids.hintId;
    dom.hintEl.textContent = options.hint;
  } else if (dom.hintEl) {
    dom.hintEl.remove();
    dom.hintEl = null;
  }
  if (options.error) {
    if (!dom.errorEl) {
      dom.errorEl = make(doc, "p", "q-field__error", "error");
      dom.errorEl.setAttribute("role", "alert");
      dom.root.appendChild(dom.errorEl);
    }
    dom.errorEl.id = ids.errorId;
    dom.errorEl.textContent = options.error;
  } else if (dom.errorEl) {
    dom.errorEl.remove();
    dom.errorEl = null;
  }
  if (control) {
    control.id = ids.id;
    const describedBy = mergeDescribedBy(
      options.describedBy,
      options.hint ? ids.hintId : undefined,
      options.error ? ids.errorId : undefined,
    );
    if (describedBy) control.setAttribute("aria-describedby", describedBy);
    else control.removeAttribute("aria-describedby");
    if (options.error) control.setAttribute("aria-invalid", "true");
    else control.removeAttribute("aria-invalid");
    if (options.required) control.setAttribute("aria-required", "true");
    else control.removeAttribute("aria-required");
    applyAttr(control, patch, "name", "name", options.name);
    applyAttr(control, patch, "form", "form", options.form);
    applyBoolAttr(control, patch, "disabled", "disabled", options.disabled);
    applyBoolAttr(control, patch, "required", "required", options.required);
  }
  return ids;
}

function syncTextControl(
  input: HTMLInputElement,
  options: TextFieldOptions,
  patch: Patch | undefined,
  initial: boolean,
) {
  if (patchHas(patch, "type") || options.type !== undefined) {
    input.type = options.type ?? "text";
  }
  applyAttr(input, patch, "placeholder", "placeholder", options.placeholder);
  input.classList.add("q-field__control");
  input.dataset.qPart = "control";
  if (initial) {
    if (options.value !== undefined) {
      input.value = String(options.value);
      input.defaultValue = String(options.defaultValue ?? options.value);
    } else if (options.defaultValue !== undefined) {
      input.defaultValue = String(options.defaultValue);
    }
  } else if (patchHas(patch, "value") && options.value !== undefined) {
    input.value = String(options.value);
    input.defaultValue = String(
      patchHas(patch, "defaultValue") && options.defaultValue !== undefined
        ? options.defaultValue
        : options.value,
    );
  } else if (
    patchHas(patch, "defaultValue") &&
    options.defaultValue !== undefined
  ) {
    input.defaultValue = String(options.defaultValue);
  }
}

function readSelectOptions(select: HTMLSelectElement): SelectOption[] {
  return Array.from(select.options).map((o) => ({
    value: o.hasAttribute("value") ? o.value : undefined,
    label: o.textContent ?? "",
    disabled: o.disabled,
    hidden: o.hidden,
  }));
}

function buildSelectOptions(
  select: HTMLSelectElement,
  list: readonly (SelectOption | string)[],
) {
  const doc = select.ownerDocument;
  const capturedSelected = Array.from(select.selectedOptions).map(
    (o) => o.value,
  );
  const capturedDefault = Array.from(select.options)
    .filter((o) => o.defaultSelected)
    .map((o) => o.value);
  select.textContent = "";
  for (const raw of list) {
    const data: SelectOption = typeof raw === "string" ? { label: raw } : raw;
    const opt = doc.createElement("option");
    opt.textContent = data.label;
    if (data.value !== undefined) opt.value = data.value;
    opt.disabled = !!data.disabled;
    opt.hidden = !!data.hidden;
    select.appendChild(opt);
  }
  for (const opt of Array.from(select.options)) {
    opt.selected = capturedSelected.includes(opt.value);
    opt.defaultSelected = capturedDefault.includes(opt.value);
  }
  if (!select.value && capturedSelected.length === 0 && list.length) {
    const first = select.options[0];
    if (first && !first.disabled) first.selected = true;
  }
}

function syncSelectSelection(
  select: HTMLSelectElement,
  options: SelectFieldOptions,
  patch: Patch | undefined,
  initial: boolean,
) {
  const valuesOf = (v: string | readonly string[] | undefined): string[] =>
    v == null ? [] : typeof v === "string" ? [v] : [...v];
  if (initial) {
    const controlled = options.value != null;
    const values = valuesOf(controlled ? options.value : options.defaultValue);
    if (!controlled && options.defaultValue === undefined) return;
    for (const opt of Array.from(select.options)) {
      const match = values.includes(opt.value);
      opt.selected = match;
      if (controlled || options.defaultValue != null) {
        opt.defaultSelected = match;
      }
    }
  } else if (patchHas(patch, "value") && options.value !== undefined) {
    const values = valuesOf(options.value);
    for (const opt of Array.from(select.options)) {
      opt.selected = values.includes(opt.value);
      opt.defaultSelected = opt.selected;
    }
  } else if (
    patchHas(patch, "defaultValue") &&
    options.defaultValue !== undefined
  ) {
    const values = valuesOf(options.defaultValue);
    for (const opt of Array.from(select.options)) {
      opt.defaultSelected = values.includes(opt.value);
    }
  }
}

type FieldKind = "field" | "text" | "select";

function mountField<
  O extends FieldOptions | TextFieldOptions | SelectFieldOptions,
>(
  options: O,
  element: HTMLElement | undefined,
  componentName: string,
  kind: FieldKind,
): Handle<O, HTMLElement> {
  const doc = element ? element.ownerDocument : document;
  const bound = isFormControl(element) ? element : null;
  const isSnippetRoot =
    !!element &&
    !bound &&
    (element.classList.contains("q-field") ||
      element.dataset.qComponent === componentName);
  let existing: FormControlEl | null = null;
  let host: HTMLElement;
  let owned: boolean;
  let rootEl: HTMLElement;
  let boundParent: Node | null = null;
  let boundNext: ChildNode | null = null;
  let snapshot: ControlSnapshot | null = null;

  const findExisting = (container: HTMLElement): FormControlEl | null => {
    const found = container.querySelector(
      "input, select, textarea",
    ) as HTMLElement | null;
    return found && isFormControl(found) ? found : null;
  };

  if (bound) {
    snapshot = snapshotControl(bound);
    boundParent = bound.parentNode;
    boundNext = bound.nextSibling;
    rootEl = make(doc, "div");
    if (boundParent) {
      boundParent.insertBefore(rootEl, bound);
    }
    rootEl.appendChild(bound);
    host = rootEl;
    owned = true;
  } else if (element && isSnippetRoot) {
    rootEl = element;
    existing = findExisting(rootEl);
    if (existing) existing.remove();
    rootEl.textContent = "";
    host = rootEl;
    owned = false;
  } else if (element) {
    existing = findExisting(element);
    if (existing) existing.remove();
    rootEl = make(doc, "div");
    host = element;
    owned = false;
  } else {
    rootEl = make(doc, "div");
    host = rootEl;
    owned = true;
  }

  let controlEl: FormControlEl;
  let selectWrap: HTMLElement | null = null;
  let chevron: SVGElement | null = null;
  const initialSelectOptions: readonly (SelectOption | string)[] | undefined =
    kind === "select"
      ? ((options as SelectFieldOptions).options ??
        (bound instanceof HTMLSelectElement
          ? readSelectOptions(bound)
          : undefined) ??
        (existing instanceof HTMLSelectElement
          ? readSelectOptions(existing)
          : undefined))
      : undefined;

  if (kind === "select") {
    const selectOptions = (options as SelectFieldOptions).options;
    let selectEl: HTMLSelectElement;
    if (bound instanceof HTMLSelectElement) selectEl = bound;
    else if (existing instanceof HTMLSelectElement) selectEl = existing;
    else {
      selectEl = make(doc, "select");
      if (initialSelectOptions)
        buildSelectOptions(selectEl, initialSelectOptions);
    }
    if (bound instanceof HTMLSelectElement && selectOptions) {
      buildSelectOptions(selectEl, selectOptions);
    } else if (existing instanceof HTMLSelectElement && selectOptions) {
      buildSelectOptions(selectEl, selectOptions);
    }
    selectEl.classList.add("q-field__control", "q-field__select");
    selectEl.dataset.qPart = "control";
    selectWrap = make(doc, "div", "q-field__select-wrap", "control-wrap");
    selectWrap.appendChild(selectEl);
    chevron = createChevron(doc);
    selectWrap.appendChild(chevron);
    controlEl = selectEl;
  } else if (kind === "text") {
    if (bound instanceof HTMLInputElement) controlEl = bound;
    else if (existing instanceof HTMLInputElement) controlEl = existing;
    else {
      controlEl = make(doc, "input");
      (controlEl as HTMLInputElement).type =
        (options as TextFieldOptions).type ?? "text";
    }
  } else {
    if (bound) controlEl = bound;
    else if (existing) controlEl = existing;
    else {
      const input = make(doc, "input");
      input.type = (options as FieldOptions).type ?? "text";
      controlEl = input;
    }
    controlEl.classList.add("q-field__control");
    controlEl.dataset.qPart = "control";
  }

  const boxEl = make(doc, "div", "q-field__box", "box");
  const labelEl = make(doc, "label", "q-field__label", "label");
  const dom: FieldDom = {
    root: rootEl,
    box: boxEl,
    label: labelEl,
    hintEl: null,
    errorEl: null,
    generatedId: nextFieldId(),
    componentName,
  };

  const syncSelectKind = (patch: Patch | undefined, initial: boolean) => {
    if (!(controlEl instanceof HTMLSelectElement)) return;
    const selectOptions = options as SelectFieldOptions;
    controlEl.multiple = !!selectOptions.multiple;
    if (selectWrap && chevron) {
      if (selectOptions.multiple) chevron.remove();
      else if (chevron.parentNode !== selectWrap)
        selectWrap.appendChild(chevron);
    }
    if (!initial && patchHas(patch, "options")) {
      buildSelectOptions(
        controlEl,
        selectOptions.options ?? initialSelectOptions ?? [],
      );
    }
    if (selectOptions.size !== undefined) {
      controlEl.size = selectOptions.size;
    }
    syncSelectSelection(controlEl, selectOptions, patch, initial);
  };

  const syncAll = (patch: Patch | undefined, initial: boolean) => {
    syncFieldShell(dom, options, controlEl, patch);
    if (kind === "text" && controlEl instanceof HTMLInputElement) {
      syncTextControl(controlEl, options as TextFieldOptions, patch, initial);
    } else if (kind === "field" && controlEl instanceof HTMLInputElement) {
      const fieldOptions = options as FieldOptions;
      applyAttr(
        controlEl,
        patch,
        "placeholder",
        "placeholder",
        fieldOptions.placeholder,
      );
      if (patchHas(patch, "type") || fieldOptions.type !== undefined) {
        controlEl.type = fieldOptions.type ?? "text";
      }
      if (initial) {
        if (fieldOptions.value !== undefined) {
          controlEl.value = String(fieldOptions.value);
          controlEl.defaultValue = String(
            fieldOptions.defaultValue ?? fieldOptions.value,
          );
        } else if (fieldOptions.defaultValue !== undefined) {
          controlEl.defaultValue = String(fieldOptions.defaultValue);
        }
      } else if (patchHas(patch, "value") && fieldOptions.value !== undefined) {
        controlEl.value = String(fieldOptions.value);
        controlEl.defaultValue = String(
          fieldOptions.defaultValue ?? fieldOptions.value,
        );
      } else if (
        patchHas(patch, "defaultValue") &&
        fieldOptions.defaultValue !== undefined
      ) {
        controlEl.defaultValue = String(fieldOptions.defaultValue);
      }
    }
    if (kind === "select") syncSelectKind(patch, initial);
  };

  const handle = mount(host, options, owned, (ctx) => {
    if (host !== rootEl && rootEl.parentNode !== host) host.appendChild(rootEl);
    if (boxEl.parentNode !== rootEl) rootEl.appendChild(boxEl);
    const holder = selectWrap ?? controlEl;
    if (holder.parentNode !== boxEl) boxEl.appendChild(holder);
    ctx.listen(controlEl, "input", () => {
      ctx.emit("change", controlValue(controlEl));
    });
    syncAll(undefined, true);
    ctx.onUpdate((patch) => {
      syncAll(patch as unknown as Patch, false);
    });
    if (bound && snapshot) {
      const boundControl = bound;
      const saved = snapshot;
      ctx.onDestroy(() => {
        if (boundControl.parentNode)
          boundControl.parentNode.removeChild(boundControl);
        if (boundParent) {
          const ref =
            boundNext && boundNext.parentNode === boundParent
              ? boundNext
              : null;
          boundParent.insertBefore(boundControl, ref);
        }
        restoreControl(boundControl, saved);
      });
    }
  });
  return Object.assign(handle, {
    focus: () => {
      controlEl.focus();
    },
  });
}

export function createField(
  options: FieldOptions,
  element?: HTMLElement,
): Handle<FieldOptions, HTMLElement> {
  return mountField(options, element, "Field", "field");
}

export function createTextField(
  options: TextFieldOptions,
  element?: HTMLElement,
): Handle<TextFieldOptions, HTMLElement> {
  return mountField(options, element, "TextField", "text");
}

export function createSelectField(
  options: SelectFieldOptions,
  element?: HTMLElement,
): Handle<SelectFieldOptions, HTMLElement> {
  return mountField(options, element, "SelectField", "select");
}

export function createSwitch(
  options: SwitchOptions,
  element?: HTMLElement,
): Handle<SwitchOptions, HTMLElement> {
  const doc = element ? element.ownerDocument : document;
  const generatedId = nextFieldId();
  let labelEl: HTMLLabelElement;
  let input: HTMLInputElement;
  let textEl: HTMLSpanElement;
  let host: HTMLElement;
  let owned: boolean;
  let boundInput: HTMLInputElement | null = null;
  let boundParent: Node | null = null;
  let boundNext: ChildNode | null = null;
  let snapshot: ControlSnapshot | null = null;

  if (element instanceof HTMLInputElement) {
    boundInput = element;
    snapshot = snapshotControl(element);
    boundParent = element.parentNode;
    boundNext = element.nextSibling;
    labelEl = make(doc, "label", "q-switch", "root");
    textEl = make(doc, "span", "q-switch__text", "text");
    if (boundParent) boundParent.insertBefore(labelEl, element);
    labelEl.appendChild(element);
    labelEl.appendChild(textEl);
    input = element;
    host = labelEl;
    owned = true;
  } else if (element instanceof HTMLLabelElement) {
    labelEl = element;
    const found = labelEl.querySelector("input") as HTMLInputElement | null;
    input = found ?? make(doc, "input");
    const foundText = labelEl.querySelector(
      ".q-switch__text",
    ) as HTMLSpanElement | null;
    textEl = foundText ?? make(doc, "span", "q-switch__text", "text");
    labelEl.textContent = "";
    labelEl.appendChild(input);
    labelEl.appendChild(textEl);
    host = labelEl;
    owned = false;
  } else {
    labelEl = make(doc, "label", "q-switch", "root");
    input = make(doc, "input");
    textEl = make(doc, "span", "q-switch__text", "text");
    labelEl.appendChild(input);
    labelEl.appendChild(textEl);
    host = element ?? labelEl;
    owned = !element;
  }
  input.type = "checkbox";
  input.classList.add("q-switch__input");
  input.dataset.qPart = "control";
  input.setAttribute("role", "switch");

  const syncSwitch = (patch: Patch | undefined, initial: boolean) => {
    labelEl.className =
      "q-switch" + (options.className ? ` ${options.className}` : "");
    labelEl.dataset.qComponent = "Switch";
    labelEl.dataset.qPart = "root";
    input.id = options.id ?? generatedId;
    textEl.textContent = options.label ?? "";
    if (initial) {
      if (options.checked != null) {
        input.checked = options.checked;
        input.defaultChecked = options.defaultChecked ?? options.checked;
      } else if (options.defaultChecked != null) {
        input.defaultChecked = options.defaultChecked;
      }
    } else if (patchHas(patch, "checked") && options.checked !== undefined) {
      input.checked = options.checked;
      input.defaultChecked =
        patchHas(patch, "defaultChecked") &&
        options.defaultChecked !== undefined
          ? options.defaultChecked
          : options.checked;
    } else if (
      patchHas(patch, "defaultChecked") &&
      options.defaultChecked !== undefined
    ) {
      input.defaultChecked = options.defaultChecked;
    }
    if (options.value !== undefined) input.value = options.value;
    applyAttr(input, patch, "name", "name", options.name);
    applyAttr(input, patch, "form", "form", options.form);
    applyBoolAttr(input, patch, "disabled", "disabled", options.disabled);
    applyBoolAttr(input, patch, "required", "required", options.required);
  };

  const handle = mount(host, options, owned, (ctx) => {
    if (host !== labelEl && labelEl.parentNode !== host)
      host.appendChild(labelEl);
    ctx.listen(input, "change", () => {
      ctx.emit("change", input.checked);
    });
    syncSwitch(undefined, true);
    ctx.onUpdate((patch) => {
      syncSwitch(patch as unknown as Patch, false);
    });
    if (boundInput && snapshot) {
      const boundControl = boundInput;
      const saved = snapshot;
      ctx.onDestroy(() => {
        if (boundControl.parentNode)
          boundControl.parentNode.removeChild(boundControl);
        if (boundParent) {
          const ref =
            boundNext && boundNext.parentNode === boundParent
              ? boundNext
              : null;
          boundParent.insertBefore(boundControl, ref);
        }
        restoreControl(boundControl, saved);
      });
    }
  });
  return Object.assign(handle, {
    focus: () => {
      input.focus();
    },
  });
}

export function createSegmentedControl(
  options: SegmentedControlOptions,
  element?: HTMLElement,
): Handle<SegmentedControlOptions, HTMLElement> {
  const doc = element ? element.ownerDocument : document;
  const generatedId = nextSegmentedId();
  const isSnippetRoot =
    !!element &&
    (element.dataset.qComponent === "SegmentedControl" ||
      element.getAttribute("role") === "radiogroup");
  let rootEl: HTMLElement;
  let host: HTMLElement;
  let owned: boolean;
  if (element && isSnippetRoot) {
    rootEl = element;
    rootEl.textContent = "";
    host = rootEl;
    owned = false;
  } else if (element) {
    rootEl = make(doc, "div");
    host = element;
    owned = false;
  } else {
    rootEl = make(doc, "div");
    host = rootEl;
    owned = true;
  }
  const labelSpan = make(doc, "span", "q-segmented__label", "label");
  const trackEl = make(doc, "div", "q-segmented__track", "track");
  let radios: HTMLInputElement[] = [];

  const syncSegmented = (patch: Patch | undefined, initial: boolean) => {
    const base = options.id ?? generatedId;
    const labelId = `${base}-label`;
    const groupName = options.name ?? `${base}-group`;
    rootEl.className =
      "q-segmented" +
      (options.disabled ? " q-segmented--disabled" : "") +
      (options.className ? ` ${options.className}` : "");
    rootEl.dataset.qComponent = "SegmentedControl";
    rootEl.dataset.qPart = "root";
    rootEl.dataset.state = options.disabled ? "disabled" : "valid";
    if (options.id) rootEl.id = options.id;
    else rootEl.removeAttribute("id");
    rootEl.setAttribute("role", "radiogroup");
    rootEl.setAttribute("aria-labelledby", labelId);
    if (options.disabled) rootEl.setAttribute("aria-disabled", "true");
    else rootEl.removeAttribute("aria-disabled");
    labelSpan.id = labelId;
    labelSpan.textContent = options.label ?? "";

    const rebuild = initial || patchHas(patch, "options");
    let preservedChecked: string | undefined;
    let preservedDefault: string | undefined;
    if (rebuild) {
      preservedChecked = radios.find((r) => r.checked)?.value;
      preservedDefault = radios.find((r) => r.defaultChecked)?.value;
      trackEl.textContent = "";
      radios = [];
      for (const option of options.options ?? []) {
        const optionEl = make(doc, "label", "q-segmented__option", "option");
        const radio = make(doc, "input", "q-segmented__input", "control");
        radio.type = "radio";
        radio.value = option.value;
        const text = make(doc, "span", "q-segmented__text", "text");
        text.textContent = option.label;
        optionEl.appendChild(radio);
        optionEl.appendChild(text);
        trackEl.appendChild(optionEl);
        radios.push(radio);
      }
    }
    const hasCheckedPatch =
      patchHas(patch, "value") || patchHas(patch, "defaultValue");
    for (let i = 0; i < radios.length; i++) {
      const radio = radios[i];
      const option = (options.options ?? [])[i];
      radio.name = groupName;
      applyAttr(radio, patch, "form", "form", options.form);
      radio.disabled = !!options.disabled || !!option?.disabled;
      if (rebuild && !hasCheckedPatch && !initial) {
        if (preservedChecked !== undefined)
          radio.checked = radio.value === preservedChecked;
        if (preservedDefault !== undefined) {
          radio.defaultChecked = radio.value === preservedDefault;
        }
      }
    }
    if (initial) {
      const selected = options.value ?? options.defaultValue;
      for (const radio of radios) {
        radio.checked = radio.value === selected;
        radio.defaultChecked = radio.checked;
      }
    } else if (patchHas(patch, "value") && options.value !== undefined) {
      const useDefault =
        patchHas(patch, "defaultChecked") &&
        (patch as Patch).defaultChecked !== undefined;
      for (const radio of radios) {
        radio.checked = radio.value === options.value;
        radio.defaultChecked = useDefault
          ? radio.value === (patch as Patch).defaultChecked
          : radio.checked;
      }
    } else if (
      patchHas(patch, "defaultValue") &&
      options.defaultValue !== undefined
    ) {
      for (const radio of radios) {
        radio.defaultChecked = radio.value === options.defaultValue;
      }
    }
  };

  const handle = mount(host, options, owned, (ctx) => {
    if (host !== rootEl && rootEl.parentNode !== host) host.appendChild(rootEl);
    if (labelSpan.parentNode !== rootEl) rootEl.appendChild(labelSpan);
    if (trackEl.parentNode !== rootEl) rootEl.appendChild(trackEl);
    ctx.listen(trackEl, "change", (event: Event) => {
      const target = event.target as HTMLInputElement | null;
      if (target && target.type === "radio") ctx.emit("change", target.value);
    });
    syncSegmented(undefined, true);
    ctx.onUpdate((patch) => {
      syncSegmented(patch as unknown as Patch, false);
    });
  });
  return Object.assign(handle, {
    focus: () => {
      const target = radios.find((r) => r.checked) ?? radios[0];
      if (target) target.focus();
    },
  });
}
