import { expect, test, type Page } from "@playwright/test";
import { mount } from "./parity";

// FAB-529 + FAB-533 lifecycle: vanilla runtime mount/Handle/Context contract,
// reversible enhancement, declarative init/destroy, scoped triggers, validation.

async function loadVanilla(page: Page): Promise<void> {
  await page.goto("/tests/fixture.html");
  await page.evaluate(async () => {
    const w = window as unknown as Record<string, any>;
    for (const p of ["/vanilla/index.ts", "/vanilla/dist/quirk.js"]) {
      try {
        w.__qv = await import(/* @vite-ignore */ p);
        break;
      } catch {
        /* try next */
      }
    }
    if (!w.__qv) throw new Error("vanilla entry failed to load");
  });
}

// Register a deterministic test panel in the generated factories map so init
// tests exercise the real declarative path without depending on a widget.
async function installPanel(page: Page): Promise<void> {
  await page.evaluate(() => {
    const w = window as unknown as Record<string, any>;
    const qv = w.__qv;
    const makePanel = (
      options: Record<string, any> = {},
      element?: HTMLElement,
    ) => {
      const el = (element ?? document.createElement("div")) as HTMLElement;
      const handle = qv.mount(el, { ...options }, !element, (ctx: any) => {
        el.setAttribute("data-q-component", "LifecyclePanel");
        el.setAttribute("data-q-part", "root");
        const btn = document.createElement("button");
        btn.type = "button";
        btn.textContent = String(ctx.options.label ?? "Panel");
        const status = document.createElement("span");
        status.setAttribute("data-q-part", "status");
        const render = () => {
          qv.attrs(el, {
            "data-open": ctx.options.open ? "true" : undefined,
            "data-state": ctx.options.open ? "open" : "closed",
          });
          btn.disabled = Boolean(ctx.options.disabled);
          qv.content(status, ctx.options.open ? "open" : "closed");
        };
        ctx.listen(btn, "click", () => {
          if (ctx.options.disabled) return;
          const open = !ctx.options.open;
          ctx.options.open = open;
          render();
          if (typeof ctx.options.onChange === "function")
            ctx.options.onChange(open);
          ctx.emit("change", open);
        });
        ctx.onUpdate(render);
        el.append(btn, status);
        render();
      });
      return Object.assign(handle, {
        setOpen(open: boolean) {
          handle.update({ open });
        },
      });
    };
    w.__makePanel = makePanel;
    if (qv.factories && typeof qv.factories === "object") {
      try {
        qv.factories.LifecyclePanel = makePanel;
      } catch {
        /* frozen factories */
      }
    }
  });
}

test("owned lifecycle: create, update, disable, events once, destroy, remount", async ({
  page,
}) => {
  await loadVanilla(page);
  await installPanel(page);
  const result = await page.evaluate(() => {
    const w = window as unknown as Record<string, any>;
    const host = document.createElement("div");
    document.body.append(host);
    const changes: unknown[] = [];
    const seen: unknown[] = [];
    const handle = w.__makePanel({
      label: "One",
      onChange: (v: unknown) => changes.push(v),
    });
    host.append(handle.element);
    const off = handle.on("change", (d: unknown) => seen.push(d));
    const btn = handle.element.querySelector("button") as HTMLButtonElement;
    btn.click();
    const afterFirst = {
      open: handle.element.getAttribute("data-open"),
      status: handle.element.querySelector('[data-q-part="status"]')
        ?.textContent,
      changes: [...changes],
      seen: [...seen],
    };
    // External update emits nothing; disabled blocks interaction.
    handle.update({ open: false });
    const afterExternal = { changes: [...changes], seen: [...seen] };
    handle.update({ disabled: true });
    btn.click();
    const afterDisabledClick = {
      changes: [...changes],
      seen: [...seen],
      disabled: btn.disabled,
    };
    handle.update({ disabled: false });
    off();
    btn.click();
    const afterUnsub = { changes: [...changes], seen: [...seen] };
    handle.destroy();
    handle.destroy(); // idempotent
    const detached = !handle.element.isConnected;
    btn.click();
    const afterDestroyClick = { changes: [...changes], seen: [...seen] };
    handle.update({ open: true }); // no-op after destroy
    return {
      afterFirst,
      afterExternal,
      afterDisabledClick,
      afterUnsub,
      detached,
      afterDestroyClick,
    };
  });
  expect(result.afterFirst).toEqual({
    open: "true",
    status: "open",
    changes: [true],
    seen: [true],
  });
  expect(result.afterExternal).toEqual({ changes: [true], seen: [true] });
  expect(result.afterDisabledClick).toEqual({
    changes: [true],
    seen: [true],
    disabled: true,
  });
  expect(result.afterUnsub.seen).toEqual([true]);
  expect(result.afterUnsub.changes).toEqual([true, true]);
  expect(result.detached).toBe(true);
  expect(result.afterDestroyClick.changes).toEqual([true, true]);
});

test("two independent owned roots do not share state or events", async ({
  page,
}) => {
  await loadVanilla(page);
  await installPanel(page);
  const result = await page.evaluate(() => {
    const w = window as unknown as Record<string, any>;
    const a = w.__makePanel({ label: "A" });
    const b = w.__makePanel({ label: "B" });
    document.body.append(a.element, b.element);
    (a.element.querySelector("button") as HTMLButtonElement).click();
    const snap = {
      a: a.element.getAttribute("data-open"),
      b: b.element.getAttribute("data-open"),
    };
    a.destroy();
    (b.element.querySelector("button") as HTMLButtonElement).click();
    return {
      snap,
      bAfter: b.element.getAttribute("data-open"),
      bConnected: b.element.isConnected,
    };
  });
  expect(result.snap).toEqual({ a: "true", b: null });
  expect(result.bAfter).toBe("true");
  expect(result.bConnected).toBe(true);
});

test("enhancing existing markup restores node identity, values, attrs and removes listeners", async ({
  page,
}) => {
  await loadVanilla(page);
  const result = await page.evaluate(() => {
    const w = window as unknown as Record<string, any>;
    const root = document.createElement("section");
    root.setAttribute("data-orig", "1");
    const input = document.createElement("input");
    input.value = "original";
    const span = document.createElement("span");
    span.textContent = "keep-me";
    root.append(input, span);
    document.body.append(root);
    const handle = w.__qv.mount(root, {}, false, (ctx: any) => {
      root.setAttribute("data-enhanced", "1");
      input.value = "changed";
      w.__qv.content(span, "replaced");
      const extra = document.createElement("em");
      extra.textContent = "widget";
      root.append(extra);
      ctx.listen(input, "input", () =>
        root.setAttribute("data-seen", input.value),
      );
      ctx.onDestroy(() => {
        root.setAttribute("data-destroyed-hook", "1");
      });
    });
    input.dispatchEvent(new Event("input", { bubbles: true }));
    const during = {
      value: input.value,
      enhanced: root.getAttribute("data-enhanced"),
      seen: root.getAttribute("data-seen"),
      text: span.textContent,
    };
    handle.destroy();
    const after = {
      sameInput: root.querySelector("input") === input,
      sameSpan: root.querySelector("span") === span,
      value: input.value,
      text: span.textContent,
      enhanced: root.getAttribute("data-enhanced"),
      orig: root.getAttribute("data-orig"),
      seen: root.getAttribute("data-seen"),
      hook: root.getAttribute("data-destroyed-hook"),
      extraPresent: Boolean(root.querySelector("em")),
      childCount: root.childNodes.length,
    };
    input.dispatchEvent(new Event("input", { bubbles: true }));
    const afterDispatch = root.getAttribute("data-seen");
    const handle2 = w.__qv.mount(root, {}, false, (ctx: any) => {
      ctx.listen(input, "input", () =>
        root.setAttribute("data-remounted", "1"),
      );
    });
    input.dispatchEvent(new Event("input", { bubbles: true }));
    const remounted = root.getAttribute("data-remounted");
    handle2.destroy();
    return { during, after, afterDispatch, remounted };
  });
  expect(result.during).toEqual({
    value: "changed",
    enhanced: "1",
    seen: "changed",
    text: "replaced",
  });
  expect(result.after).toEqual({
    sameInput: true,
    sameSpan: true,
    value: "original",
    text: "keep-me",
    enhanced: null,
    orig: "1",
    seen: null,
    hook: null,
    extraPresent: false,
    childCount: 2,
  });
  expect(result.afterDispatch).toBeNull();
  expect(result.remounted).toBe("1");
});

test("detached enhancement works and restores without attaching", async ({
  page,
}) => {
  await loadVanilla(page);
  const result = await page.evaluate(() => {
    const w = window as unknown as Record<string, any>;
    const root = document.createElement("div");
    const btn = document.createElement("button");
    btn.textContent = "detached";
    root.append(btn);
    let clicks = 0;
    const handle = w.__qv.mount(root, {}, false, (ctx: any) => {
      root.setAttribute("data-on", "1");
      ctx.listen(btn, "click", () => {
        clicks += 1;
      });
    });
    btn.click();
    handle.destroy();
    btn.click();
    return {
      clicks,
      connected: root.isConnected,
      on: root.getAttribute("data-on"),
      sameBtn: root.querySelector("button") === btn,
      text: btn.textContent,
    };
  });
  expect(result).toEqual({
    clicks: 1,
    connected: false,
    on: null,
    sameBtn: true,
    text: "detached",
  });
});

test("helpers: uniqueId, content (safe literal markup), attrs", async ({
  page,
}) => {
  await loadVanilla(page);
  const result = await page.evaluate(() => {
    const w = window as unknown as Record<string, any>;
    const qv = w.__qv;
    const a = document.createElement("div");
    const b = document.createElement("div");
    b.id = "author-id";
    const ids = {
      a1: qv.uniqueId(a, "tabs"),
      a2: qv.uniqueId(a, "other"),
      aAttr: a.id,
      b: qv.uniqueId(b, "tabs"),
      sanitized: qv.uniqueId(document.createElement("div"), "my comp!"),
    };
    const box = document.createElement("div");
    qv.content(box, '<img src=x onerror="window.__pwned=1">1 < 2');
    const literal = {
      text: box.textContent,
      imgs: box.querySelectorAll("img").length,
      pwned: Boolean(w.__pwned),
    };
    const node = document.createElement("b");
    node.textContent = "node";
    qv.content(box, node);
    const afterNode = { html: box.innerHTML, same: box.firstChild === node };
    qv.content(box, 42);
    const afterNum = box.textContent;
    qv.content(box, null);
    const afterNull = box.childNodes.length;
    const input = document.createElement("input");
    document.body.append(input);
    qv.attrs(input, {
      value: "v1",
      checked: true,
      disabled: true,
      className: "x y",
      "data-n": 7,
      title: null,
      hidden: false,
      "aria-label": "L",
    });
    const attrSnap = {
      value: input.value,
      checked: input.checked,
      disabled: input.disabled,
      cls: input.getAttribute("class"),
      dataN: input.getAttribute("data-n"),
      title: input.getAttribute("title"),
      hiddenAttr: input.hasAttribute("hidden"),
      label: input.getAttribute("aria-label"),
    };
    qv.attrs(input, { value: null, checked: false });
    return {
      ids,
      literal,
      afterNode,
      afterNum,
      afterNull,
      attrSnap,
      cleared: { value: input.value, checked: input.checked },
    };
  });
  expect(result.ids.a1).toBe(result.ids.a2);
  expect(result.ids.a1).toBe(result.ids.aAttr);
  expect(result.ids.a1).not.toBe(result.ids.b);
  expect(result.ids.b).toBe("author-id");
  expect(result.ids.sanitized).toMatch(/^my-comp-\d+$/);
  expect(result.literal).toEqual({
    text: '<img src=x onerror="window.__pwned=1">1 < 2',
    imgs: 0,
    pwned: false,
  });
  expect(result.afterNode.same).toBe(true);
  expect(result.afterNum).toBe("42");
  expect(result.afterNull).toBe(0);
  expect(result.attrSnap).toEqual({
    value: "v1",
    checked: true,
    disabled: true,
    cls: "x y",
    dataN: "7",
    title: null,
    hiddenAttr: false,
    label: "L",
  });
  expect(result.cleared).toEqual({ value: "", checked: false });
});

test("handle.focus focuses first focusable descendant and is inert after destroy", async ({
  page,
}) => {
  await loadVanilla(page);
  await installPanel(page);
  const result = await page.evaluate(() => {
    const w = window as unknown as Record<string, any>;
    const handle = w.__makePanel({ label: "FocusMe" });
    document.body.append(handle.element);
    handle.focus();
    const activeIsButton =
      document.activeElement === handle.element.querySelector("button");
    (document.activeElement as HTMLElement)?.blur();
    handle.destroy();
    handle.focus();
    return {
      activeIsButton,
      afterDestroyActive: (document.activeElement as HTMLElement)?.tagName,
    };
  });
  expect(result.activeIsButton).toBe(true);
  expect(result.afterDestroyActive).not.toBe("BUTTON");
});

test("declarative init: scoped data-q-open, idempotent init, fragment destroy and remount", async ({
  page,
}) => {
  await loadVanilla(page);
  await installPanel(page);
  const result = await page.evaluate(() => {
    const w = window as unknown as Record<string, any>;
    const mk = () => {
      const frag = document.createElement("div");
      frag.innerHTML =
        '<button type="button" data-q-open="#panel-1">Open</button><section id="panel-1" data-q-component="LifecyclePanel"></section>';
      document.body.append(frag);
      return frag;
    };
    const fragA = mk();
    const fragB = mk();
    const first = w.__qv.init(fragA);
    const second = w.__qv.init(fragA); // double init must not double-bind
    const instA = w.__qv.getInstance(
      fragA.querySelector("[data-q-component]")!,
    ) as any;
    (fragA.querySelector("[data-q-open]") as HTMLButtonElement).click();
    const opened = fragA
      .querySelector("[data-q-component]")
      ?.getAttribute("data-open");
    const bUntouched = fragB
      .querySelector("[data-q-component]")
      ?.getAttribute("data-open");
    let events = 0;
    const off = instA.on("change", () => {
      events += 1;
    });
    w.__qv.destroy(fragA);
    off();
    const gone = !w.__qv.getInstance(
      fragA.querySelector("[data-q-component]")!,
    );
    (fragA.querySelector("[data-q-open]") as HTMLButtonElement).click();
    const afterDestroyOpen = fragA
      .querySelector("[data-q-component]")
      ?.getAttribute("data-open");
    // Remount the same fragment: fresh instance, scoped open works again.
    const remounted = w.__qv.init(fragA);
    (fragA.querySelector("[data-q-open]") as HTMLButtonElement).click();
    const reopened = fragA
      .querySelector("[data-q-component]")
      ?.getAttribute("data-open");
    w.__qv.destroy(fragB);
    return {
      firstCount: first.length,
      secondCount: second.length,
      remountedCount: remounted.length,
      opened,
      bUntouched,
      gone,
      afterDestroyOpen,
      reopened,
      events,
      componentName: first[0]?.component,
    };
  });
  expect(result.firstCount).toBe(1);
  expect(result.secondCount).toBe(0);
  expect(result.componentName).toBe("LifecyclePanel");
  expect(result.opened).toBe("true");
  expect(result.bUntouched).toBeNull();
  expect(result.gone).toBe(true);
  expect(result.afterDestroyOpen).toBeNull();
  expect(result.remountedCount).toBe(1);
  expect(result.reopened).toBe("true");
  expect(result.events).toBe(0);
});

test("malformed declarative markup is isolated and reported without breaking siblings", async ({
  page,
}) => {
  await loadVanilla(page);
  await installPanel(page);
  const result = await page.evaluate(() => {
    const w = window as unknown as Record<string, any>;
    const errors: Array<Record<string, unknown>> = [];
    const onErr = (e: Event) =>
      errors.push({
        ...(e as CustomEvent).detail,
        invalid: (e.target as Element).getAttribute?.("data-q-invalid"),
      });
    document.addEventListener("q:error", onErr as EventListener);
    const box = document.createElement("div");
    box.innerHTML = [
      '<section data-q-component="LifecyclePanel" data-q-options="{broken"></section>',
      '<section data-q-component="NoSuchWidget"></section>',
      '<section data-q-component="LifecyclePanel"><span id="dup">a</span><span id="dup">b</span></section>',
      '<section id="good" data-q-component="LifecyclePanel" data-q-options=\'{"label":"Good"}\'></section>',
    ].join("");
    document.body.append(box);
    const handles = w.__qv.init(box);
    const good = box.querySelector("#good");
    (good?.querySelector("button") as HTMLButtonElement | undefined)?.click();
    const snap = {
      handleCount: handles.length,
      invalidFlags: Array.from(
        box.querySelectorAll('[data-q-invalid="true"]'),
      ).map((el) => el.getAttribute("data-q-component")),
      goodOpen: good?.getAttribute("data-open"),
      goodLabel: good?.querySelector("button")?.textContent,
      errorComponents: errors.map((e) => e.component),
    };
    document.removeEventListener("q:error", onErr as EventListener);
    w.__qv.destroy(box);
    return snap;
  });
  expect(result.handleCount).toBe(1);
  expect(result.invalidFlags).toEqual(
    expect.arrayContaining([
      "LifecyclePanel",
      "NoSuchWidget",
      "LifecyclePanel",
    ]),
  );
  expect(result.goodOpen).toBe("true");
  expect(result.goodLabel).toBe("Good");
  expect(result.errorComponents.length).toBe(3);
});

test("init skips React-owned subtrees", async ({ page }) => {
  await loadVanilla(page);
  await installPanel(page);
  const result = await page.evaluate(() => {
    const w = window as unknown as Record<string, any>;
    const box = document.createElement("div");
    box.innerHTML =
      '<div data-q-react><section data-q-component="LifecyclePanel"></section></div><section data-q-component="LifecyclePanel"></section>';
    document.body.append(box);
    const handles = w.__qv.init(box);
    const sections = Array.from(box.querySelectorAll("[data-q-component]"));
    const snap = {
      count: handles.length,
      reactOwned: Boolean(w.__qv.getInstance(sections[0])),
      reactInvalid: sections[0].getAttribute("data-q-invalid"),
      plain: Boolean(w.__qv.getInstance(sections[1])),
    };
    w.__qv.destroy(box);
    return snap;
  });
  expect(result).toEqual({
    count: 1,
    reactOwned: false,
    reactInvalid: null,
    plain: true,
  });
});

test("nested roots initialise independently and restore identity on destroy", async ({
  page,
}) => {
  await loadVanilla(page);
  await installPanel(page);
  const result = await page.evaluate(() => {
    const w = window as unknown as Record<string, any>;
    const box = document.createElement("div");
    box.innerHTML =
      '<section id="outer" data-q-component="LifecyclePanel"><span>outer-text</span><section id="inner" data-q-component="LifecyclePanel"></section></section>';
    document.body.append(box);
    const outer = box.querySelector("#outer") as HTMLElement;
    const inner = box.querySelector("#inner") as HTMLElement;
    const handles = w.__qv.init(box);
    const both =
      Boolean(w.__qv.getInstance(outer)) && Boolean(w.__qv.getInstance(inner));
    (inner.querySelector("button") as HTMLButtonElement).click();
    const snapInnerOpen = inner.getAttribute("data-open");
    const snapOuterOpen = outer.getAttribute("data-open");
    w.__qv.destroy(outer);
    return {
      count: handles.length,
      both,
      snapInnerOpen,
      snapOuterOpen,
      bothGone: !w.__qv.getInstance(outer) && !w.__qv.getInstance(inner),
      innerStillInside: inner.parentElement === outer,
      outerText: outer.querySelector("span")?.textContent,
    };
  });
  expect(result.count).toBe(2);
  expect(result.both).toBe(true);
  expect(result.snapInnerOpen).toBe("true");
  expect(result.snapOuterOpen).toBeNull();
  expect(result.bothGone).toBe(true);
  expect(result.innerStillInside).toBe(true);
  expect(result.outerText).toBe("outer-text");
});

test("side-effect-free index does not initialise until init() is called; auto entry initialises", async ({
  page,
}) => {
  await page.goto("/tests/fixture.html");
  const indexResult = await page.evaluate(async () => {
    const w = window as unknown as Record<string, any>;
    let qv: any;
    for (const p of ["/vanilla/index.ts", "/vanilla/dist/quirk.js"]) {
      try {
        qv = await import(/* @vite-ignore */ p);
        break;
      } catch {
        /* next */
      }
    }
    if (!qv) throw new Error("index entry failed");
    w.__qv = qv;
    return {
      quirkGlobal: typeof w.Quirk,
      factories: Object.keys(qv.factories ?? {}),
    };
  });
  expect(indexResult.quirkGlobal).toBe("undefined");

  await installPanel(page);
  const beforeInit = await page.evaluate(() => {
    const w = window as unknown as Record<string, any>;
    const box = document.createElement("div");
    box.innerHTML = '<section data-q-component="LifecyclePanel"></section>';
    document.body.append(box);
    w.__lifecycleBox = box;
    return {
      enhanced: Boolean(box.querySelector('[data-q-part="status"]')),
      instance: Boolean(
        w.__qv.getInstance(box.querySelector("[data-q-component]")!),
      ),
    };
  });
  expect(beforeInit).toEqual({ enhanced: false, instance: false });
  const handles = await page.evaluate(() => {
    const w = window as unknown as Record<string, any>;
    return w.__qv.init(w.__lifecycleBox).length;
  });
  expect(handles).toBe(1);
  await page.evaluate(() => {
    const w = window as unknown as Record<string, any>;
    w.__qv.destroy(w.__lifecycleBox);
  });

  // Auto entry: fresh import initialises declarative markup present in the page.
  await page.evaluate(async () => {
    const w = window as unknown as Record<string, any>;
    const box = document.createElement("div");
    box.id = "auto-box";
    box.innerHTML = '<section data-q-component="LifecyclePanel"></section>';
    document.body.append(box);
    let auto: any;
    for (const p of ["/vanilla/auto.ts", "/vanilla/dist/quirk.js"]) {
      try {
        auto = await import(/* @vite-ignore */ p);
        break;
      } catch {
        /* next */
      }
    }
    w.__auto = auto;
  });
  const autoEnhanced = await page
    .locator('#auto-box [data-q-part="status"]')
    .count();
  expect(autoEnhanced).toBe(1);
});

for (const target of ["vanilla", "html"] as const) {
  test(`fixture Toggle (${target}): toggle, one event per action, disable, destroy, remount`, async ({
    page,
  }) => {
    const mounted = await mount(page, target, "Toggle", {
      defaultPressed: false,
    });
    const root = mounted.root;
    const button = root.locator("button").first();
    await expect(button).toHaveAttribute("aria-pressed", "false");
    const before = (await mounted.events()).length;
    await button.click();
    await expect(button).toHaveAttribute("aria-pressed", "true");
    expect((await mounted.events()).length).toBe(before + 1);
    await mounted.update({ disabled: true });
    await expect(button).toBeDisabled();
    await button.click({ force: true }).catch(() => undefined);
    await expect(button).toHaveAttribute("aria-pressed", "true");
    await mounted.update({ disabled: false });
    await mounted.destroy();
    if (target === "vanilla") {
      await expect(root.locator('[data-q-component="Toggle"]')).toHaveCount(0);
    } else if ((await root.locator("button").count()) === 0) {
      // Enhancement fully removed by destroy (created trigger gone).
    } else {
      // Declarative markup is restored inert: interaction no longer toggles.
      const restored = await button.getAttribute("aria-pressed");
      await button.click().catch(() => undefined);
      await expect(button).toHaveAttribute("aria-pressed", restored as string);
    }
    const remounted = await mount(page, target, "Toggle", {
      defaultPressed: true,
    });
    await expect(remounted.root.locator("button").first()).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    const remountedBefore = (await remounted.events()).length;
    await remounted.root.locator("button").first().click();
    await expect(remounted.root.locator("button").first()).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    expect((await remounted.events()).length).toBe(remountedBefore + 1);
    await remounted.destroy();
  });
}
