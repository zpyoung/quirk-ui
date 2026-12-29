import { mount } from "../runtime";
import type { Handle } from "../runtime";
import {
  clampAutoGrowHeight,
  createFieldIds,
  createIdGenerator,
  createRadioOptionIds,
  mergeDescribedBy,
  normalizeRadioOptions,
} from "@zpyoung/quirk-core";
import type {
  FieldLabelPosition,
  RadioGroupOrientation,
  RadioOption,
  TextareaResize,
} from "@zpyoung/quirk-core";

export type { RadioGroupOrientation, RadioOption, TextareaResize };

const nextId = createIdGenerator("q-input");
const nextRadioGroupId = createIdGenerator("q-radio-group");

export interface TextareaOptions {
  label: string;
  hint?: string;
  error?: string;
  id?: string;
  describedBy?: string;
  "aria-describedby"?: string;
  labelPosition?: FieldLabelPosition;
  name?: string;
  form?: string;
  placeholder?: string;
  value?: string | null;
  defaultValue?: string | null;
  rows?: number;
  minLength?: number;
  maxLength?: number;
  required?: boolean;
  disabled?: boolean;
  readOnly?: boolean;
  resize?: TextareaResize;
  autoGrow?: boolean;
  maxRows?: number;
  className?: string;
}

export interface CheckboxOptions {
  label: string;
  hint?: string;
  error?: string;
  id?: string;
  describedBy?: string;
  "aria-describedby"?: string;
  checked?: boolean | null;
  defaultChecked?: boolean | null;
  indeterminate?: boolean;
  value?: string;
  name?: string;
  form?: string;
  required?: boolean;
  disabled?: boolean;
  className?: string;
}

export interface RadioGroupOptions {
  label: string;
  options: readonly RadioOption[];
  value?: string | null;
  defaultValue?: string | null;
  name?: string;
  form?: string;
  disabled?: boolean;
  required?: boolean;
  hint?: string;
  error?: string;
  id?: string;
  describedBy?: string;
  "aria-describedby"?: string;
  orientation?: RadioGroupOrientation;
  className?: string;
}

type Patch = Record<string, unknown>;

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

function describedByOf(options: {
  describedBy?: string;
  "aria-describedby"?: string;
  hint?: string;
  error?: string;
  id: string;
  extra?: string;
}): string | undefined {
  const ids = createFieldIds(options.id);
  return mergeDescribedBy(
    options.describedBy,
    options["aria-describedby"],
    options.extra,
    options.hint ? ids.hintId : undefined,
    options.error ? ids.errorId : undefined,
  );
}

function syncHintError(
  doc: Document,
  root: HTMLElement,
  state: { hintEl: HTMLElement | null; errorEl: HTMLElement | null },
  options: { hint?: string; error?: string },
  ids: { hintId: string; errorId: string },
  hintClass: string,
  errorClass: string,
) {
  if (options.hint) {
    if (!state.hintEl) {
      state.hintEl = make(doc, "p", hintClass, "hint");
      if (state.errorEl) root.insertBefore(state.hintEl, state.errorEl);
      else root.appendChild(state.hintEl);
    }
    state.hintEl.id = ids.hintId;
    state.hintEl.textContent = options.hint;
  } else if (state.hintEl) {
    state.hintEl.remove();
    state.hintEl = null;
  }
  if (options.error) {
    if (!state.errorEl) {
      state.errorEl = make(doc, "p", errorClass, "error");
      state.errorEl.setAttribute("role", "alert");
      root.appendChild(state.errorEl);
    }
    state.errorEl.id = ids.errorId;
    state.errorEl.textContent = options.error;
  } else if (state.errorEl) {
    state.errorEl.remove();
    state.errorEl = null;
  }
}

function setLabelText(
  doc: Document,
  labelEl: HTMLElement,
  text: string,
  required: boolean | undefined,
  markerClass: string,
) {
  labelEl.textContent = "";
  labelEl.appendChild(doc.createTextNode(text ?? ""));
  if (required) {
    const marker = make(doc, "span", markerClass);
    marker.setAttribute("aria-hidden", "true");
    marker.textContent = "*";
    labelEl.appendChild(marker);
  }
}

export function createTextarea(
  options: TextareaOptions,
  element?: HTMLElement,
): Handle<TextareaOptions, HTMLElement> {
  const doc = element ? element.ownerDocument : document;
  const generatedId = nextId();
  let rootEl: HTMLElement;
  let host: HTMLElement;
  let owned: boolean;
  let control: HTMLTextAreaElement;
  let bound: HTMLTextAreaElement | null = null;
  let boundParent: Node | null = null;
  let boundNext: ChildNode | null = null;
  let boundSnapshot: {
    attrs: [string, string | null][];
    className: string;
    value: string;
    defaultValue: string;
  } | null = null;

  const isSnippetRoot = !!element && element.dataset.qComponent === "Textarea";
  const existingIn = (container: HTMLElement) =>
    container.querySelector("textarea") as HTMLTextAreaElement | null;

  if (element instanceof HTMLTextAreaElement) {
    bound = element;
    boundParent = element.parentNode;
    boundNext = element.nextSibling;
    boundSnapshot = {
      attrs: Array.from(element.attributes).map(
        (a) => [a.name, a.value] as [string, string | null],
      ),
      className: element.className,
      value: element.value,
      defaultValue: element.defaultValue,
    };
    rootEl = make(doc, "div");
    if (boundParent) boundParent.insertBefore(rootEl, element);
    control = element;
    host = rootEl;
    owned = true;
  } else if (element && isSnippetRoot) {
    rootEl = element;
    const existing = existingIn(rootEl);
    control = existing ?? make(doc, "textarea");
    rootEl.textContent = "";
    host = rootEl;
    owned = false;
  } else if (element) {
    const existing = existingIn(element);
    control = existing ?? make(doc, "textarea");
    if (existing) existing.remove();
    rootEl = make(doc, "div");
    host = element;
    owned = false;
  } else {
    rootEl = make(doc, "div");
    control = make(doc, "textarea");
    host = rootEl;
    owned = true;
  }

  const boxEl = make(doc, "div", "q-field__box", "box");
  const labelEl = make(doc, "label", "q-field__label", "label");
  const state: { hintEl: HTMLElement | null; errorEl: HTMLElement | null } = {
    hintEl: null,
    errorEl: null,
  };
  let composing = false;
  let observer: ResizeObserver | null = null;
  let destroyed = false;

  const measure = () => {
    if (destroyed || !options.autoGrow) return;
    const view = doc.defaultView;
    if (!view) return;
    const cs = view.getComputedStyle(control);
    const lineHeight =
      parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.5 || 20;
    const extras =
      (parseFloat(cs.paddingTop) || 0) +
      (parseFloat(cs.paddingBottom) || 0) +
      (parseFloat(cs.borderTopWidth) || 0) +
      (parseFloat(cs.borderBottomWidth) || 0);
    const rows = options.rows ?? 3;
    const minH = rows * lineHeight + extras;
    const maxH =
      options.maxRows != null
        ? options.maxRows * lineHeight + extras
        : undefined;
    control.style.height = "auto";
    control.style.height = `${clampAutoGrowHeight(control.scrollHeight, minH, maxH)}px`;
  };

  const syncObserver = () => {
    if (options.autoGrow) {
      if (!observer && typeof ResizeObserver !== "undefined") {
        observer = new ResizeObserver(() => measure());
        observer.observe(control);
      }
    } else {
      if (observer) {
        observer.disconnect();
        observer = null;
      }
      control.style.height = "";
    }
  };

  const sync = (patch: Patch | undefined, initial: boolean) => {
    const position = options.labelPosition ?? "inside";
    const ids = createFieldIds(options.id ?? generatedId);
    rootEl.className = [
      "q-field",
      "q-textarea",
      `q-field--label-${position}`,
      options.error ? "q-field--error" : undefined,
      options.disabled ? "q-field--disabled" : undefined,
      options.required ? "q-field--required" : undefined,
      options.className || undefined,
    ]
      .filter(Boolean)
      .join(" ");
    rootEl.dataset.qComponent = "Textarea";
    rootEl.dataset.qPart = "root";
    rootEl.dataset.labelPosition = position;
    rootEl.dataset.state = options.error ? "error" : "valid";
    rootEl.dataset.resize = options.resize ?? "vertical";
    rootEl.dataset.autoGrow = options.autoGrow ? "true" : "false";
    if (position === "inside") boxEl.prepend(labelEl);
    else rootEl.insertBefore(labelEl, boxEl);
    labelEl.htmlFor = ids.id;
    setLabelText(
      doc,
      labelEl,
      options.label ?? "",
      options.required,
      "q-field__required",
    );
    syncHintError(
      doc,
      rootEl,
      state,
      options,
      ids,
      "q-field__hint",
      "q-field__error",
    );

    control.id = ids.id;
    control.className = "q-field__control q-textarea__control";
    control.dataset.qPart = "control";
    const describedBy = describedByOf({ ...options, id: ids.id });
    if (describedBy) control.setAttribute("aria-describedby", describedBy);
    else control.removeAttribute("aria-describedby");
    if (options.error) control.setAttribute("aria-invalid", "true");
    else control.removeAttribute("aria-invalid");
    if (options.required) control.setAttribute("aria-required", "true");
    else control.removeAttribute("aria-required");
    applyAttr(control, patch, "name", "name", options.name);
    applyAttr(control, patch, "form", "form", options.form);
    applyAttr(
      control,
      patch,
      "placeholder",
      "placeholder",
      options.placeholder,
    );
    applyBoolAttr(control, patch, "disabled", "disabled", options.disabled);
    applyBoolAttr(control, patch, "required", "required", options.required);
    applyBoolAttr(control, patch, "readOnly", "readonly", options.readOnly);
    const rows = options.rows ?? 3;
    control.rows = rows;
    if (options.minLength !== undefined && options.minLength !== null)
      control.minLength = options.minLength;
    else if (initial || patchHas(patch, "minLength"))
      control.removeAttribute("minlength");
    if (options.maxLength !== undefined && options.maxLength !== null)
      control.maxLength = options.maxLength;
    else if (initial || patchHas(patch, "maxLength"))
      control.removeAttribute("maxlength");

    if (initial) {
      if (options.value != null) {
        control.value = String(options.value);
        control.defaultValue = String(options.defaultValue ?? options.value);
      } else if (options.defaultValue != null) {
        control.defaultValue = String(options.defaultValue);
      }
    } else if (patchHas(patch, "value") && options.value !== undefined) {
      const v = options.value == null ? "" : String(options.value);
      control.value = v;
      control.defaultValue = String(
        patchHas(patch, "defaultValue") && options.defaultValue !== undefined
          ? (options.defaultValue ?? "")
          : v,
      );
    } else if (
      patchHas(patch, "defaultValue") &&
      options.defaultValue !== undefined
    ) {
      control.defaultValue = String(options.defaultValue ?? "");
    }
    syncObserver();
    if (options.autoGrow) measure();
  };

  const handle = mount(host, options, owned, (ctx) => {
    if (host !== rootEl && rootEl.parentNode !== host) host.appendChild(rootEl);
    if (boxEl.parentNode !== rootEl) rootEl.appendChild(boxEl);
    if (control.parentNode !== boxEl) boxEl.appendChild(control);
    ctx.listen(control, "compositionstart", () => {
      composing = true;
    });
    ctx.listen(control, "compositionend", () => {
      composing = false;
      ctx.emit("valueChange", control.value);
      measure();
    });
    ctx.listen(control, "input", (event: InputEvent) => {
      measure();
      if (composing || (event && (event as InputEvent).isComposing)) return;
      ctx.emit("valueChange", control.value);
    });
    ctx.listen(doc, "reset", () => {
      const view = doc.defaultView;
      const schedule = () => measure();
      if (view && typeof view.requestAnimationFrame === "function")
        view.requestAnimationFrame(schedule);
      else queueMicrotask(schedule);
    });
    ctx.onDestroy(() => {
      destroyed = true;
      if (observer) {
        observer.disconnect();
        observer = null;
      }
      if (bound && boundSnapshot) {
        const saved = boundSnapshot;
        if (bound.parentNode) bound.parentNode.removeChild(bound);
        if (boundParent) {
          const refNode =
            boundNext && boundNext.parentNode === boundParent
              ? boundNext
              : null;
          boundParent.insertBefore(bound, refNode);
        }
        for (const attr of Array.from(bound.attributes))
          bound.removeAttribute(attr.name);
        for (const [name, value] of saved.attrs)
          if (value !== null) bound.setAttribute(name, value);
        bound.className = saved.className;
        bound.value = saved.value;
        bound.defaultValue = saved.defaultValue;
      }
    });
    sync(undefined, true);
    ctx.onUpdate((patch) => sync(patch as unknown as Patch, false));
  });

  return Object.assign(handle, {
    focus: () => control.focus(),
  });
}

export function createCheckbox(
  options: CheckboxOptions,
  element?: HTMLElement,
): Handle<CheckboxOptions, HTMLElement> {
  const doc = element ? element.ownerDocument : document;
  const generatedId = nextId();
  let rootEl: HTMLElement;
  let host: HTMLElement;
  let owned: boolean;
  let input: HTMLInputElement;
  let bound: HTMLInputElement | null = null;
  let boundParent: Node | null = null;
  let boundNext: ChildNode | null = null;
  let boundSnapshot: {
    attrs: [string, string | null][];
    className: string;
    value: string;
    checked: boolean;
    defaultChecked: boolean;
  } | null = null;

  const isSnippetRoot = !!element && element.dataset.qComponent === "Checkbox";
  const existingIn = (container: HTMLElement) =>
    container.querySelector(
      'input[type="checkbox"], input',
    ) as HTMLInputElement | null;

  if (element instanceof HTMLInputElement) {
    bound = element;
    boundParent = element.parentNode;
    boundNext = element.nextSibling;
    boundSnapshot = {
      attrs: Array.from(element.attributes).map(
        (a) => [a.name, a.value] as [string, string | null],
      ),
      className: element.className,
      value: element.value,
      checked: element.checked,
      defaultChecked: element.defaultChecked,
    };
    rootEl = make(doc, "div");
    if (boundParent) boundParent.insertBefore(rootEl, element);
    input = element;
    host = rootEl;
    owned = true;
  } else if (element && isSnippetRoot) {
    rootEl = element;
    const existing = existingIn(rootEl);
    input = existing ?? make(doc, "input");
    rootEl.textContent = "";
    host = rootEl;
    owned = false;
  } else if (element) {
    const existing = existingIn(element);
    input = existing ?? make(doc, "input");
    if (existing) existing.remove();
    rootEl = make(doc, "div");
    host = element;
    owned = false;
  } else {
    rootEl = make(doc, "div");
    input = make(doc, "input");
    host = rootEl;
    owned = true;
  }

  const labelEl = make(doc, "label", "q-checkbox__label", "label");
  const textEl = make(doc, "span", "q-checkbox__text", "text");
  const state: { hintEl: HTMLElement | null; errorEl: HTMLElement | null } = {
    hintEl: null,
    errorEl: null,
  };
  input.type = "checkbox";

  const sync = (patch: Patch | undefined, initial: boolean) => {
    const ids = createFieldIds(options.id ?? generatedId);
    rootEl.className = [
      "q-checkbox",
      options.error ? "q-checkbox--error" : undefined,
      options.disabled ? "q-checkbox--disabled" : undefined,
      options.required ? "q-checkbox--required" : undefined,
      options.className || undefined,
    ]
      .filter(Boolean)
      .join(" ");
    rootEl.dataset.qComponent = "Checkbox";
    rootEl.dataset.qPart = "root";
    rootEl.dataset.state = options.error
      ? "error"
      : options.disabled
        ? "disabled"
        : "valid";
    if (options.indeterminate) rootEl.dataset.indeterminate = "true";
    else delete rootEl.dataset.indeterminate;
    labelEl.htmlFor = ids.id;
    setLabelText(
      doc,
      textEl,
      options.label ?? "",
      options.required,
      "q-checkbox__required",
    );
    syncHintError(
      doc,
      rootEl,
      state,
      options,
      ids,
      "q-checkbox__hint",
      "q-checkbox__error",
    );

    input.id = ids.id;
    input.type = "checkbox";
    input.className = "q-checkbox__control";
    input.dataset.qPart = "control";
    const describedBy = describedByOf({ ...options, id: ids.id });
    if (describedBy) input.setAttribute("aria-describedby", describedBy);
    else input.removeAttribute("aria-describedby");
    if (options.error) input.setAttribute("aria-invalid", "true");
    else input.removeAttribute("aria-invalid");
    if (options.required) input.setAttribute("aria-required", "true");
    else input.removeAttribute("aria-required");
    if (initial) {
      if (options.checked != null) {
        input.checked = options.checked;
        input.defaultChecked = options.defaultChecked ?? options.checked;
      } else if (options.defaultChecked != null) {
        input.defaultChecked = options.defaultChecked;
      }
      input.indeterminate = Boolean(options.indeterminate);
    } else {
      if (patchHas(patch, "checked") && options.checked !== undefined) {
        input.checked = Boolean(options.checked);
        input.defaultChecked =
          patchHas(patch, "defaultChecked") &&
          options.defaultChecked !== undefined
            ? Boolean(options.defaultChecked)
            : Boolean(options.checked);
      } else if (
        patchHas(patch, "defaultChecked") &&
        options.defaultChecked !== undefined
      ) {
        input.defaultChecked = Boolean(options.defaultChecked);
      }
      if (patchHas(patch, "indeterminate"))
        input.indeterminate = Boolean(options.indeterminate);
    }
    if (options.value !== undefined && options.value !== null)
      input.value = String(options.value);
    else if (patchHas(patch, "value")) input.removeAttribute("value");
    applyAttr(input, patch, "name", "name", options.name);
    applyAttr(input, patch, "form", "form", options.form);
    applyBoolAttr(input, patch, "disabled", "disabled", options.disabled);
    applyBoolAttr(input, patch, "required", "required", options.required);
  };

  const handle = mount(host, options, owned, (ctx) => {
    if (host !== rootEl && rootEl.parentNode !== host) host.appendChild(rootEl);
    if (labelEl.parentNode !== rootEl) rootEl.appendChild(labelEl);
    if (input.parentNode !== labelEl) labelEl.appendChild(input);
    if (textEl.parentNode !== labelEl) labelEl.appendChild(textEl);
    ctx.listen(input, "change", () => {
      ctx.emit("valueChange", input.checked);
    });
    ctx.onDestroy(() => {
      if (bound && boundSnapshot) {
        const saved = boundSnapshot;
        if (bound.parentNode) bound.parentNode.removeChild(bound);
        if (boundParent) {
          const refNode =
            boundNext && boundNext.parentNode === boundParent
              ? boundNext
              : null;
          boundParent.insertBefore(bound, refNode);
        }
        for (const attr of Array.from(bound.attributes))
          bound.removeAttribute(attr.name);
        for (const [name, value] of saved.attrs)
          if (value !== null) bound.setAttribute(name, value);
        bound.className = saved.className;
        bound.value = saved.value;
        bound.checked = saved.checked;
        bound.defaultChecked = saved.defaultChecked;
      }
    });
    sync(undefined, true);
    ctx.onUpdate((patch) => sync(patch as unknown as Patch, false));
  });

  return Object.assign(handle, {
    focus: () => input.focus(),
  });
}

export function createRadioGroup(
  options: RadioGroupOptions,
  element?: HTMLElement,
): Handle<RadioGroupOptions, HTMLElement> {
  const doc = element ? element.ownerDocument : document;
  const generatedId = nextRadioGroupId();
  let rootEl: HTMLElement;
  let host: HTMLElement;
  let owned: boolean;

  const isSnippetRoot =
    !!element && element.dataset.qComponent === "RadioGroup";

  if (element && isSnippetRoot) {
    rootEl = element;
    rootEl.textContent = "";
    host = rootEl;
    owned = false;
  } else if (element) {
    rootEl = make(doc, "fieldset");
    host = element;
    owned = false;
  } else {
    rootEl = make(doc, "fieldset");
    host = rootEl;
    owned = true;
  }

  const legendEl = make(
    doc,
    "legend",
    "q-radio-group__label",
    "label",
  ) as HTMLElement;
  const optionsEl = make(doc, "div", "q-radio-group__options", "options");
  const state: { hintEl: HTMLElement | null; errorEl: HTMLElement | null } = {
    hintEl: null,
    errorEl: null,
  };
  let radios: HTMLInputElement[] = [];

  const sync = (patch: Patch | undefined, initial: boolean) => {
    const baseId = options.id ?? generatedId;
    const fieldIds = createFieldIds(baseId);
    const groupName = options.name ?? `${baseId}-group`;
    const normalized = normalizeRadioOptions(options.options);
    const orientation = options.orientation ?? "vertical";
    rootEl.className = [
      "q-radio-group",
      options.disabled ? "q-radio-group--disabled" : undefined,
      options.error ? "q-radio-group--error" : undefined,
      options.required ? "q-radio-group--required" : undefined,
      orientation === "inline" ? "q-radio-group--inline" : undefined,
      options.className || undefined,
    ]
      .filter(Boolean)
      .join(" ");
    rootEl.dataset.qComponent = "RadioGroup";
    rootEl.dataset.qPart = "root";
    rootEl.dataset.state = options.disabled
      ? "disabled"
      : options.error
        ? "error"
        : "valid";
    rootEl.dataset.orientation = orientation;
    if (rootEl instanceof HTMLFieldSetElement)
      rootEl.disabled = Boolean(options.disabled);
    rootEl.id = baseId;
    legendEl.id = fieldIds.labelId;
    setLabelText(
      doc,
      legendEl,
      options.label ?? "",
      options.required,
      "q-radio-group__required",
    );
    syncHintError(
      doc,
      rootEl,
      state,
      options,
      fieldIds,
      "q-radio-group__hint",
      "q-radio-group__error",
    );

    const rebuild = initial || patchHas(patch, "options");
    let preservedChecked: string | undefined;
    let preservedDefault: string | undefined;
    if (rebuild) {
      preservedChecked = radios.find((r) => r.checked)?.value;
      preservedDefault = radios.find((r) => r.defaultChecked)?.value;
      optionsEl.textContent = "";
      radios = [];
      for (const option of normalized) {
        const optionEl = make(doc, "div", "q-radio-group__option", "option");
        const optionLabel = make(doc, "label", "q-radio-group__option-label");
        const optionIds = createRadioOptionIds(baseId, option.value);
        optionLabel.htmlFor = optionIds.id;
        const radio = make(doc, "input", "q-radio-group__control", "control");
        radio.type = "radio";
        radio.id = optionIds.id;
        radio.value = option.value;
        const wrap = make(doc, "span", "q-radio-group__text-wrap", "text-wrap");
        const text = make(doc, "span", "q-radio-group__text", "text");
        text.textContent = option.label;
        wrap.appendChild(text);
        optionLabel.appendChild(radio);
        optionLabel.appendChild(wrap);
        optionEl.appendChild(optionLabel);
        if (option.description) {
          const desc = make(
            doc,
            "span",
            "q-radio-group__description",
            "description",
          );
          desc.id = optionIds.descriptionId;
          desc.textContent = option.description;
          optionEl.appendChild(desc);
        }
        optionsEl.appendChild(optionEl);
        radios.push(radio);
      }
    }

    const requiredIndex = normalized.findIndex(
      (option) => !options.disabled && !option.disabled,
    );
    const hasSelectionPatch =
      patchHas(patch, "value") || patchHas(patch, "defaultValue");
    for (let i = 0; i < radios.length; i++) {
      const radio = radios[i];
      const option = normalized[i];
      const optionIds = createRadioOptionIds(baseId, option.value);
      radio.id = optionIds.id;
      radio.name = groupName;
      radio.className = "q-radio-group__control";
      radio.dataset.qPart = "control";
      applyAttr(radio, patch, "form", "form", options.form);
      const optionDisabled = Boolean(options.disabled || option.disabled);
      radio.disabled = optionDisabled;
      if (options.required && i === requiredIndex)
        radio.setAttribute("required", "");
      else radio.removeAttribute("required");
      const describedBy = describedByOf({
        ...options,
        id: baseId,
        extra: option.description ? optionIds.descriptionId : undefined,
      });
      if (describedBy) radio.setAttribute("aria-describedby", describedBy);
      else radio.removeAttribute("aria-describedby");
      const optionEl = radio.closest(
        '[data-q-part="option"]',
      ) as HTMLElement | null;
      if (optionEl) {
        optionEl.className =
          "q-radio-group__option" +
          (optionDisabled ? " q-radio-group__option--disabled" : "");
        if (optionDisabled) optionEl.dataset.disabled = "true";
        else delete optionEl.dataset.disabled;
      }
      if (rebuild && !hasSelectionPatch && !initial) {
        if (preservedChecked !== undefined)
          radio.checked = radio.value === preservedChecked;
        if (preservedDefault !== undefined)
          radio.defaultChecked = radio.value === preservedDefault;
      }
    }

    if (initial) {
      const selected = options.value ?? options.defaultValue;
      for (const radio of radios) {
        radio.checked = radio.value === selected;
        radio.defaultChecked = radio.checked;
      }
    } else if (patchHas(patch, "value") && options.value !== undefined) {
      for (const radio of radios) {
        radio.checked = radio.value === options.value;
        radio.defaultChecked =
          patchHas(patch, "defaultChecked") &&
          (patch as Patch).defaultChecked !== undefined
            ? radio.value === (patch as Patch).defaultChecked
            : radio.checked;
      }
    } else if (
      patchHas(patch, "defaultValue") &&
      options.defaultValue !== undefined
    ) {
      for (const radio of radios)
        radio.defaultChecked = radio.value === options.defaultValue;
    }
  };

  const handle = mount(host, options, owned, (ctx) => {
    if (host !== rootEl && rootEl.parentNode !== host) host.appendChild(rootEl);
    if (legendEl.parentNode !== rootEl) rootEl.appendChild(legendEl);
    if (optionsEl.parentNode !== rootEl) rootEl.appendChild(optionsEl);
    ctx.listen(optionsEl, "change", (event: Event) => {
      const target = event.target as HTMLInputElement | null;
      if (target && target.type === "radio")
        ctx.emit("valueChange", target.value);
    });
    sync(undefined, true);
    ctx.onUpdate((patch) => sync(patch as unknown as Patch, false));
  });

  return Object.assign(handle, {
    focus: () => {
      const target =
        radios.find((r) => r.checked && !r.disabled) ??
        radios.find((r) => !r.disabled) ??
        radios[0];
      if (target) target.focus();
    },
  });
}
