import { expect, type Locator } from "@playwright/test";
import { scenario, type ScenarioArgs } from "./parity";

/**
 * Toaster behavior scenarios. Every scenario runs on react, vanilla and
 * html through the parity fixture: imperative calls go through the public
 * handle (vanilla/html) or the root-element API the React host mirrors
 * (react), expiry runs on Playwright's controlled clock, and assertions
 * observe DOM, focus and the fixture event trace only.
 */

type TraceEntry = { name: string; detail: unknown };

type ToastDetail = {
  toast: { id: string; title: string };
  queued?: boolean;
  reason?: string;
  count?: number;
  action?: { label: string };
};

interface ToastApiShape {
  create(input: { [key: string]: unknown }): string;
  update(id: string, patch: { [key: string]: unknown }): boolean;
  dismiss(id: string): boolean;
  clear(): void;
  getQueued(): { title: string }[];
}

interface HandleShape {
  create?: ToastApiShape["create"];
  update?: ToastApiShape["update"];
  dismiss?: ToastApiShape["dismiss"];
  clear?: ToastApiShape["clear"];
  getQueued?: ToastApiShape["getQueued"];
  element?: ToastApiShape;
}

function toastsOf(root: Locator) {
  return root.locator('[data-q-part="toast"]');
}

function regionOf(root: Locator) {
  return root.locator('[data-q-component="Toaster"]');
}

function byName(trace: TraceEntry[], name: string) {
  return trace.filter((entry) => entry.name === name);
}

function detailOf(entry: TraceEntry) {
  return entry.detail as ToastDetail;
}

type ToastInputShape = { [key: string]: unknown };

async function callCreate(args: ScenarioArgs, input: ToastInputShape) {
  const js = await args.handle();
  return js.evaluate((hd: HandleShape, arg: ToastInputShape) => {
    const api = (
      typeof hd.create === "function" ? hd : hd.element
    ) as ToastApiShape;
    return api.create(arg);
  }, input);
}

async function callUpdate(
  args: ScenarioArgs,
  id: string,
  patch: ToastInputShape,
) {
  const js = await args.handle();
  return js.evaluate(
    (hd: HandleShape, arg: { id: string; patch: ToastInputShape }) => {
      const api = (
        typeof hd.create === "function" ? hd : hd.element
      ) as ToastApiShape;
      return api.update(arg.id, arg.patch);
    },
    { id, patch },
  );
}

async function callDismiss(args: ScenarioArgs, id: string) {
  const js = await args.handle();
  return js.evaluate((hd: HandleShape, arg: string) => {
    const api = (
      typeof hd.create === "function" ? hd : hd.element
    ) as ToastApiShape;
    return api.dismiss(arg);
  }, id);
}

async function callClear(args: ScenarioArgs) {
  const js = await args.handle();
  return js.evaluate((hd: HandleShape) => {
    const api = (
      typeof hd.create === "function" ? hd : hd.element
    ) as ToastApiShape;
    api.clear();
    return true;
  });
}

async function callQueuedTitles(args: ScenarioArgs) {
  const js = await args.handle();
  return js.evaluate((hd: HandleShape) => {
    const api = (
      typeof hd.create === "function" ? hd : hd.element
    ) as ToastApiShape;
    return api.getQueued().map((t) => t.title);
  });
}

scenario(
  "Toaster",
  "shows the seeded notification with named action and dismissal, announces creates once and preserves focus on arrival",
  async (args) => {
    const { root, trace } = args;
    const toasts = toastsOf(root);
    await expect(toasts).toHaveCount(1);
    await expect(root.locator('[data-q-part="title"]')).toHaveText("Saved");
    await expect(root.locator('[data-q-part="message"]')).toHaveText(
      "Your changes are live.",
    );
    const toast = toasts.first();
    await expect(toast).toHaveAttribute("role", "status");
    await expect(toast).toHaveAttribute("aria-live", "polite");
    await expect(regionOf(root)).toHaveAttribute("aria-label", "Notifications");
    const action = root.locator('[data-q-part="action"]');
    await expect(action).toHaveText("Undo");
    await expect(root.locator('[data-q-part="dismiss"]')).toHaveAttribute(
      "aria-label",
      "Dismiss Saved",
    );
    expect(byName((await trace()) as TraceEntry[], "create")).toHaveLength(0);

    await action.focus();
    await expect(action).toBeFocused();
    const id = await callCreate(args, {
      title: "Second",
      message: "Arrived quietly",
      duration: 0,
    });
    await expect(toasts).toHaveCount(2);
    await expect(action).toBeFocused();
    await expect(root.locator('[data-q-toast-id="' + id + '"]')).toHaveCount(1);
    const creates = byName((await trace()) as TraceEntry[], "create");
    expect(creates).toHaveLength(1);
    expect(detailOf(creates[0]).toast.id).toBe(id);
    expect(detailOf(creates[0]).queued).toBe(false);
  },
  { duration: 0 },
);

scenario(
  "Toaster",
  "seeds an initial toasts list in order without emitting events",
  async ({ root, trace }) => {
    await expect(
      root.locator('[data-q-part="title"]').allTextContents(),
    ).resolves.toEqual(["One", "Two"]);
    expect(await trace()).toHaveLength(0);
  },
  {
    toasts: [
      { title: "One", message: "first", duration: 0 },
      { title: "Two", message: "second", duration: 0 },
    ],
  },
);

scenario(
  "Toaster",
  "bounds visible toasts to maxVisible, queues overflow FIFO and promotes on keyboard dismissal",
  async (args) => {
    const { root, trace } = args;
    await callCreate(args, { title: "Bravo", message: "two", duration: 0 });
    await callCreate(args, { title: "Charlie", message: "three", duration: 0 });
    await callCreate(args, { title: "Delta", message: "four", duration: 0 });
    await expect(toastsOf(root)).toHaveCount(2);
    await expect(
      root.locator('[data-q-part="title"]').allTextContents(),
    ).resolves.toEqual(["First", "Bravo"]);
    expect(await callQueuedTitles(args)).toEqual(["Charlie", "Delta"]);

    const firstDismiss = toastsOf(root)
      .filter({ hasText: "First" })
      .locator('[data-q-part="dismiss"]');
    await firstDismiss.focus();
    await args.page.keyboard.press("Enter");
    await expect(toastsOf(root)).toHaveCount(2);
    await expect(
      root.locator('[data-q-part="title"]').allTextContents(),
    ).resolves.toEqual(["Bravo", "Charlie"]);
    expect(await callQueuedTitles(args)).toEqual(["Delta"]);

    const entries = (await trace()) as TraceEntry[];
    expect(byName(entries, "create")).toHaveLength(3);
    const dismisses = byName(entries, "dismiss");
    expect(dismisses).toHaveLength(1);
    expect(detailOf(dismisses[0]).reason).toBe("manual");
    expect(detailOf(dismisses[0]).toast.title).toBe("First");
  },
  { maxVisible: 2, duration: 0, title: "First", message: "one" },
);

scenario(
  "Toaster",
  "updates a toast in place under a stable id and restarts its expiry on the controlled clock",
  async (args) => {
    const { root, page, trace } = args;
    await page.clock.install();
    // Install() syncs fake time with real time between commands; freeze it
    // so the exact tick arithmetic below only counts explicit ticks.
    await page.clock.pauseAt(new Date(Date.now() + 60_000));
    const id = await callCreate(args, {
      id: "upload-1",
      title: "Uploading",
      message: "10 percent",
      duration: 1000,
    });
    expect(id).toBe("upload-1");
    const toast = root.locator('[data-q-toast-id="upload-1"]');
    await page.clock.runFor(600);
    await expect(toast).toHaveCount(1);
    const ok = await callUpdate(args, id, { message: "80 percent" });
    expect(ok).toBe(true);
    await expect(toast.locator('[data-q-part="message"]')).toHaveText(
      "80 percent",
    );
    await page.clock.runFor(999);
    await expect(toast).toHaveCount(1);
    await page.clock.runFor(1);
    await expect(toast).toHaveCount(0);
    const entries = (await trace()) as TraceEntry[];
    expect(byName(entries, "create")).toHaveLength(1);
    expect(detailOf(byName(entries, "create")[0]).toast.id).toBe("upload-1");
    expect(byName(entries, "update")).toHaveLength(1);
    const dismisses = byName(entries, "dismiss");
    expect(dismisses).toHaveLength(1);
    expect(detailOf(dismisses[0]).reason).toBe("timeout");
  },
  { duration: 0 },
);

scenario(
  "Toaster",
  "pauses expiration on hover and on focus and resumes with the remaining time",
  async (args) => {
    const { root, page } = args;
    await page.clock.install();
    // Freeze synced fake time (see the update-restart scenario) so pause
    // remaining-time assertions count only explicit ticks.
    await page.clock.pauseAt(new Date(Date.now() + 60_000));
    const id = await callCreate(args, {
      title: "Hold on",
      message: "Step aside",
      duration: 1000,
    });
    const toast = root.locator('[data-q-toast-id="' + id + '"]');
    await expect(toast).toHaveCount(1);
    await toast.hover();
    await page.clock.fastForward(5000);
    await expect(toast).toHaveCount(1);
    await page.mouse.move(0, 0);
    await page.clock.runFor(400);
    await expect(toast).toHaveCount(1);
    const dismissBtn = toast.locator('[data-q-part="dismiss"]');
    await dismissBtn.focus();
    await page.clock.fastForward(5000);
    await expect(toast).toHaveCount(1);
    await dismissBtn.evaluate((el) => el.blur());
    await page.clock.runFor(599);
    await expect(toast).toHaveCount(1);
    await page.clock.runFor(1);
    await expect(toast).toHaveCount(0);
  },
  { duration: 0 },
);

scenario(
  "Toaster",
  "runs a typed undo action once, dismisses with the action reason, and returns focus to the region on manual dismissal",
  async (args) => {
    const { root, page, trace } = args;
    const js = await args.handle();
    const undoId = await js.evaluate((hd: HandleShape) => {
      const api = (
        typeof hd.create === "function" ? hd : hd.element
      ) as ToastApiShape;
      const win = window as unknown as { __qUndo?: number };
      win.__qUndo = 0;
      return api.create({
        title: "Message deleted",
        message: "Gone for now",
        duration: 0,
        action: {
          label: "Undo",
          dismiss: true,
          onClick: () => {
            win.__qUndo = (win.__qUndo || 0) + 1;
          },
        },
      });
    });
    const undoToast = root.locator('[data-q-toast-id="' + undoId + '"]');
    await undoToast.locator('[data-q-part="action"]').click();
    await expect(undoToast).toHaveCount(0);
    const undoCount = await page.evaluate(() => {
      const win = window as unknown as { __qUndo?: number };
      return win.__qUndo || 0;
    });
    expect(undoCount).toBe(1);
    const entries = (await trace()) as TraceEntry[];
    const actions = byName(entries, "action");
    expect(actions).toHaveLength(1);
    expect(detailOf(actions[0]).action?.label).toBe("Undo");
    const dismisses = byName(entries, "dismiss");
    expect(dismisses).toHaveLength(1);
    expect(detailOf(dismisses[0]).reason).toBe("action");

    const id2 = await callCreate(args, {
      title: "Focus me",
      message: "Dismiss me",
      duration: 0,
    });
    const toast2 = root.locator('[data-q-toast-id="' + id2 + '"]');
    const dismissBtn = toast2.locator('[data-q-part="dismiss"]');
    await dismissBtn.focus();
    await page.keyboard.press("Enter");
    await expect(toast2).toHaveCount(0);
    const activePart = await page.evaluate(() => {
      const el = document.activeElement;
      return el ? el.getAttribute("data-q-part") : null;
    });
    expect(activePart).toBe("root");
  },
  { duration: 0 },
);

scenario(
  "Toaster",
  "deduplicates by stable id and dedupeKey instead of stacking copies",
  async (args) => {
    const { root, trace } = args;
    const a = await callCreate(args, {
      id: "save-1",
      title: "Saved",
      message: "first copy",
      duration: 0,
    });
    const b = await callCreate(args, {
      id: "save-1",
      title: "Saved",
      message: "second copy",
      duration: 0,
    });
    expect(b).toBe(a);
    await expect(root.locator('[data-q-toast-id="save-1"]')).toHaveCount(1);
    await expect(
      root
        .locator('[data-q-toast-id="save-1"]')
        .locator('[data-q-part="message"]'),
    ).toHaveText("second copy");
    const c = await callCreate(args, {
      dedupeKey: "sync",
      title: "Sync",
      message: "v1",
      duration: 0,
    });
    const d = await callCreate(args, {
      dedupeKey: "sync",
      title: "Sync",
      message: "v2",
      duration: 0,
    });
    expect(d).toBe(c);
    await expect(
      root
        .locator('[data-q-toast-id="' + c + '"]')
        .locator('[data-q-part="message"]'),
    ).toHaveText("v2");
    await expect(toastsOf(root)).toHaveCount(3);
    expect(await callUpdate(args, "missing-id", { message: "x" })).toBe(false);
    expect(await callDismiss(args, "missing-id")).toBe(false);
    const entries = (await trace()) as TraceEntry[];
    expect(byName(entries, "create")).toHaveLength(2);
    expect(byName(entries, "update")).toHaveLength(2);
  },
  { duration: 0 },
);

scenario(
  "Toaster",
  "applies placement, label and seed message updates silently through update()",
  async ({ root, update, trace }) => {
    await update({
      placement: "top-start",
      label: "Alerts",
      message: "Edited message",
    });
    const region = regionOf(root).first();
    await expect(region).toHaveAttribute("aria-label", "Alerts");
    await expect(region).toHaveClass(/q-toaster--top-start/);
    await expect(root.locator('[data-q-part="message"]')).toHaveText(
      "Edited message",
    );
    expect(await trace()).toHaveLength(0);
  },
  { duration: 0 },
);

scenario(
  "Toaster",
  "announces urgent toasts assertively and drops entry animation under reduced motion",
  async (args) => {
    const { root, page } = args;
    await page.emulateMedia({ reducedMotion: "reduce" });
    const id = await callCreate(args, {
      title: "Urgent",
      message: "Act now",
      duration: 0,
      urgent: true,
      tone: "danger",
    });
    const toast = root.locator('[data-q-toast-id="' + id + '"]');
    await expect(toast).toHaveAttribute("role", "alert");
    await expect(toast).toHaveAttribute("aria-live", "assertive");
    await expect(toast).toHaveClass(/q-toast--urgent/);
    const animationName = await toast.evaluate(
      (el) => getComputedStyle(el).animationName,
    );
    expect(animationName).toBe("none");
    await page.emulateMedia({ reducedMotion: "no-preference" });
  },
  { duration: 0 },
);

scenario(
  "Toaster",
  "clear empties visible and queued toasts and destroy tears down DOM and timers",
  async (args) => {
    const { root, page, trace, destroy } = args;
    await page.clock.install();
    await callCreate(args, {
      title: "Alpha",
      message: "a",
      duration: 1000,
    });
    await callCreate(args, {
      title: "Beta",
      message: "b",
      duration: 1000,
    });
    await callClear(args);
    await expect(toastsOf(root)).toHaveCount(0);
    const entries = (await trace()) as TraceEntry[];
    const clears = byName(entries, "clear");
    expect(clears).toHaveLength(1);
    expect(detailOf(clears[0]).count).toBe(3);

    await callCreate(args, {
      title: "Ephemeral",
      message: "short lived",
      duration: 500,
    });
    await destroy();
    await expect(regionOf(root)).toHaveCount(0);
    await page.clock.fastForward(5000);
    await expect(toastsOf(root)).toHaveCount(0);
  },
  { duration: 0 },
);

scenario(
  "Toaster",
  "keeps two roots isolated and tears the second root down independently",
  async ({ root, page, target, destroy }) => {
    const firstRegion = regionOf(root).first();
    await expect(firstRegion).toBeVisible();
    const second = await page.evaluate(
      async (arg) => {
        const win = window as unknown as {
          __qToasterSecond?: {
            handle: { destroy?: () => void } | null;
            host: HTMLElement;
          };
        };
        const host = document.createElement("div");
        host.id = "q-toast-second";
        const fixtureRoot = document.querySelector("#q-fixture-root");
        if (!fixtureRoot) throw new Error("fixture root missing");
        fixtureRoot.appendChild(host);
        let handle: { destroy?: () => void } | null = null;
        let extraId = "";
        if (arg.target === "react") {
          const reactMountUrl = "/tests/reactMount.tsx";
          const mod = (await import(
            /* @vite-ignore */ reactMountUrl
          )) as unknown as {
            mountReact: (
              hostEl: HTMLElement,
              name: string,
              props: { [key: string]: unknown },
            ) => unknown;
          };
          handle = (await mod.mountReact(host, "Toaster", {
            title: "Second root",
            message: "Isolated",
            duration: 0,
          })) as unknown as { destroy?: () => void } | null;
          const el = host.querySelector(
            '[data-q-component="Toaster"]',
          ) as unknown as ToastApiShape | null;
          if (el && typeof el.create === "function") {
            extraId = el.create({
              title: "Second extra",
              message: "Only here",
              duration: 0,
            });
          }
        } else {
          // Dynamic import loads the module in the page realm so the second
          // root coexists with the fixture mount; a static import would run
          // in the Node test realm and could not touch this DOM.
          const toastUrl = "/vanilla/widgets/toast.ts";
          const mod = (await import(
            /* @vite-ignore */ toastUrl
          )) as unknown as {
            createToaster: (
              options: { [key: string]: unknown },
              hostEl: HTMLElement,
            ) => { destroy?: () => void; create: ToastApiShape["create"] };
          };
          const vanillaHandle = mod.createToaster(
            { title: "Second root", message: "Isolated", duration: 0 },
            host,
          );
          handle = vanillaHandle;
          extraId = vanillaHandle.create({
            title: "Second extra",
            message: "Only here",
            duration: 0,
          });
        }
        win.__qToasterSecond = { handle, host };
        const titles = Array.from(
          host.querySelectorAll('[data-q-part="title"]'),
        ).map((node) => node.textContent || "");
        return { titles, extraId };
      },
      { target },
    );
    expect(second.titles).toEqual(["Second root", "Second extra"]);
    expect(second.extraId).toBeTruthy();
    await expect(
      firstRegion.locator('[data-q-part="title"]', {
        hasText: "Second root",
      }),
    ).toHaveCount(0);
    await expect(
      page
        .locator("#q-toast-second")
        .locator('[data-q-part="title"]', { hasText: "Second extra" }),
    ).toHaveCount(1);

    await firstRegion
      .locator('[data-q-part="toast"]')
      .first()
      .locator('[data-q-part="dismiss"]')
      .click();
    await expect(toastsOf(firstRegion)).toHaveCount(0);
    await expect(
      page.locator("#q-toast-second").locator('[data-q-part="toast"]'),
    ).toHaveCount(2);

    await page.evaluate(() => {
      const win = window as unknown as {
        __qToasterSecond?: {
          handle: { destroy?: () => void } | null;
          host: HTMLElement;
        };
      };
      const mounted = win.__qToasterSecond;
      if (mounted) {
        try {
          mounted.handle?.destroy?.();
        } catch {
          /* second-instance teardown continues with DOM removal */
        }
        mounted.host?.remove?.();
        delete win.__qToasterSecond;
      }
    });
    await expect(page.locator("#q-toast-second")).toHaveCount(0);
    await destroy();
    await expect(regionOf(root)).toHaveCount(0);
  },
  { duration: 0 },
);
