// Release rehearsal suite.
// Unit tests exercise the audit helpers against negative fixtures (missing
// vanilla export, bad font URL, inaccessible example, React in the vanilla
// graph, workspace specifiers in packed artifacts, unused machines, budget
// overruns). Browser tests serve the isolated consumers prepared by
// scripts/release.mjs (or prepare them here when run standalone) with a
// plain static server and verify the React, vanilla and static builds.
// Preparation is lazy and memoized per worker: unit/packed tests only load
// the registry (packing on demand in clean CI), and the isolated consumers
// are installed/built solely for the browser tests. When release.mjs
// drives this suite it has already done that work and hands over its
// measurements, which are reused instead of re-measuring.
//@ts-nocheck
import { test, expect } from "@playwright/test";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import * as audit from "../scripts/audit.mjs";
import * as release from "../scripts/release.mjs";

try {
  test.setTimeout(15 * 60_000);
} catch {
  /* per-hook timeouts below still apply */
}

function findRoot(start) {
  let dir = start;
  for (let i = 0; i !== 6; i += 1) {
    if (fs.existsSync(path.join(dir, "scripts", "audit.mjs"))) return dir;
    dir = path.dirname(dir);
  }
  return start;
}

const ROOT = findRoot(process.cwd());
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
};

const envWorkDir = process.env.QUIRK_RELEASE_WORKDIR || null;
const consumersReady =
  process.env.QUIRK_RELEASE_CONSUMERS_READY === "1" && Boolean(envWorkDir);
let ctx = {
  workDir: envWorkDir,
  registry: null,
  map: null,
  measurements: null,
  leakage: null,
  single: null,
  interactive: null,
  scaffolded: consumersReady,
  built: consumersReady,
};
let server = null;
let baseURL = "";
let packedPromise = null;
let scaffoldPromise = null;
let builtPromise = null;
let measurementsPromise = null;
let serverPromise = null;

function startStaticServer(workDir) {
  const roots = [
    ["/react/", path.join(workDir, "react-consumer", "dist")],
    ["/vanilla/", path.join(workDir, "vanilla-consumer", "dist")],
    ["/static/", path.join(workDir, "static-consumer")],
  ];
  const srv = http.createServer((req, res) => {
    const url = decodeURIComponent(
      new URL(req.url ?? "/", "http://127.0.0.1").pathname,
    );
    const bare = roots.find(([prefix]) => url === prefix.slice(0, -1));
    if (bare) {
      res.writeHead(301, { location: `${url}/` }).end();
      return;
    }
    const hit = roots.find(([prefix]) => url.startsWith(prefix));
    if (!hit) {
      res.writeHead(404).end("not found");
      return;
    }
    let rel = url.slice(hit[0].length);
    if (!rel || rel.endsWith("/")) rel += "index.html";
    const file = path.normalize(path.join(hit[1], rel));
    if (
      !file.startsWith(path.normalize(hit[1])) ||
      !fs.existsSync(file) ||
      fs.statSync(file).isDirectory()
    ) {
      res.writeHead(404).end("not found");
      return;
    }
    res.writeHead(200, {
      "content-type": MIME[path.extname(file)] ?? "application/octet-stream",
    });
    fs.createReadStream(file).pipe(res);
  });
  const { promise, resolve } = Promise.withResolvers();
  srv.listen(0, "127.0.0.1", () => resolve(srv));
  return promise;
}

/** Pack (only when artifacts/dist are missing) and load the registry. */
function ensurePackedState() {
  packedPromise ??= (async () => {
    const artifactsDir = path.join(ROOT, "artifacts");
    const builtDist =
      fs.existsSync(path.join(ROOT, "core", "dist", "index.js")) &&
      fs.existsSync(path.join(ROOT, "vanilla", "dist", "quirk.js"));
    const existing = audit.findTarballs(artifactsDir);
    const tarballs =
      existing.length === 4 && builtDist
        ? existing
        : release.ensurePacked({ root: ROOT });
    ctx.map = release.tarballMap(tarballs);
    ctx.registry = await release.loadRegistry(ROOT);
    return ctx;
  })();
  return packedPromise;
}

/** Write (but do not install) the isolated consumers, unless release.mjs did. */
function ensureScaffold() {
  scaffoldPromise ??= (async () => {
    await ensurePackedState();
    if (!ctx.scaffolded) {
      ctx.workDir ??= fs.mkdtempSync(
        path.join(os.tmpdir(), "quirk-release-test-"),
      );
      const consumers = await release.createConsumers({
        workDir: ctx.workDir,
        tarballs: ctx.map,
        registry: ctx.registry,
        root: ROOT,
      });
      ctx.map = consumers.map;
      ctx.scaffolded = true;
    }
    return ctx;
  })();
  return scaffoldPromise;
}

/** Install and build the isolated consumers once, unless already ready. */
function ensureConsumersBuilt() {
  builtPromise ??= (async () => {
    await ensureScaffold();
    if (!ctx.built) {
      release.installConsumers(ctx.workDir, {});
      release.buildConsumers(ctx.workDir);
      ctx.built = true;
    }
    return ctx;
  })();
  return builtPromise;
}

/**
 * Bundle measurements, reusing the release runner's report (matched by
 * workDir) when it prepared the consumers, so the measure bundles are not
 * rebuilt just to re-measure them.
 */
function ensureMeasurements() {
  measurementsPromise ??= (async () => {
    await ensureConsumersBuilt();
    if (!ctx.measurements) {
      let reused = false;
      const reportFile = process.env.QUIRK_RELEASE_REPORT;
      if (consumersReady && reportFile && fs.existsSync(reportFile)) {
        try {
          const report = JSON.parse(fs.readFileSync(reportFile, "utf8"));
          if (
            report.workDir === ctx.workDir &&
            report.measurements &&
            report.leakage
          ) {
            // Never trust a reused report with missing/empty/zero
            // measurements; fall through to a fresh measurement below.
            release.assertNonEmptyMeasurements(report.measurements);
            ctx.measurements = report.measurements;
            ctx.leakage = report.leakage;
            reused = true;
          }
        } catch {
          /* fall through to a fresh measurement */
        }
      }
      if (!reused) {
        const measured = release.measureBundles({
          workDir: ctx.workDir,
          registry: ctx.registry,
          map: ctx.map,
        });
        ctx.measurements = measured.measurements;
        ctx.leakage = measured.leakage;
        ctx.single = measured.single;
        ctx.interactive = measured.interactive;
      }
    }
    release.assertNonEmptyMeasurements(ctx.measurements);
    return ctx;
  })();
  return measurementsPromise;
}

/** Start the plain static server for the browser tests, once built. */
function ensureServer() {
  serverPromise ??= (async () => {
    await ensureConsumersBuilt();
    server = await startStaticServer(ctx.workDir);
    baseURL = `http://127.0.0.1:${server.address().port}`;
    return baseURL;
  })();
  return serverPromise;
}

test.afterAll(async () => {
  if (!server) return;
  const { promise, resolve } = Promise.withResolvers();
  server.close(() => resolve());
  await promise;
});

test.describe("release audit unit fixtures", () => {
  test("registry covers the 19 baseline components, the provider and both targets", async () => {
    await ensurePackedState();
    const coverage = await release.loadCoverage(ROOT, ctx.registry);
    expect(audit.auditRegistryCoverage(ctx.registry, coverage)).toEqual([]);
    for (const spec of ctx.registry)
      expect(
        coverage.vanilla.has(`create${spec.name}`),
        `${spec.name}: built vanilla package must actually export create${spec.name}`,
      ).toBe(true);
  });

  test("catches a missing vanilla export", async () => {
    await ensurePackedState();
    const coverage = await release.loadCoverage(ROOT, ctx.registry);
    expect(
      coverage.vanilla.has("createButton"),
      "built vanilla package must actually export createButton",
    ).toBe(true);
    const vanilla = new Set(coverage.vanilla);
    vanilla.delete("createButton");
    const factories = new Set(coverage.factories);
    factories.delete("Button");
    const violations = audit.auditRegistryCoverage(ctx.registry, {
      ...coverage,
      vanilla,
      factories,
    });
    expect(violations.join("\n")).toContain(
      'missing vanilla export "createButton"',
    );
  });

  test("catches a missing baseline component", async () => {
    await ensurePackedState();
    const specs = ctx.registry.filter((s) => s.name !== "Button");
    const violations = audit.auditRegistryCoverage(specs, null, {
      baseline: ["Button", "QuirkProvider"],
    });
    expect(violations.join("\n")).toContain(
      'baseline component "Button" is missing',
    );
  });

  test("catches a bad font URL", () => {
    expect(
      audit
        .auditCss(
          "@font-face{src:url(https://fonts.googleapis.com/css2?family=Inter)}",
          "fixture.css",
        )
        .join("\n"),
    ).toContain("external asset URL");
    expect(
      audit
        .auditCss("@font-face{src:url(/fonts/inter.woff2)}", "fixture.css")
        .join("\n"),
    ).toContain("root-absolute asset URL");
    expect(
      audit
        .auditCss(
          "@font-face{src:url(./assets/missing.woff2)}",
          "fixture.css",
          () => false,
        )
        .join("\n"),
    ).toContain("unresolved relative asset URL");
    expect(
      audit.auditCss(
        "@font-face{src:url(./assets/inter.woff2)}",
        "fixture.css",
        () => true,
      ),
    ).toEqual([]);
  });

  test("catches an inaccessible example", async () => {
    await ensurePackedState();
    const button = ctx.registry.find((s) => s.name === "Button");
    expect(button).toBeTruthy();
    const violations = audit.auditSpec({
      ...button,
      example: { disabled: true },
    });
    expect(violations.join("\n")).toContain("example has no accessible name");
    expect(audit.auditSpec(button).join("\n")).not.toContain(
      "example has no accessible name",
    );
  });

  test("InboxRow example is named by its sender and subject", async () => {
    await ensurePackedState();
    const inbox = ctx.registry.find((s) => s.name === "InboxRow");
    expect(inbox).toBeTruthy();
    expect(audit.auditSpec(inbox).join("\n")).not.toContain(
      "example has no accessible name",
    );
    for (const missing of ["sender", "subject"]) {
      const example = { ...inbox.example };
      delete example[missing];
      expect(
        audit.auditSpec({ ...inbox, example }).join("\n"),
        `InboxRow without ${missing} must fail`,
      ).toContain("example has no accessible name");
    }
    expect(
      audit
        .auditSpec({ ...inbox, example: { ...inbox.example, sender: "  " } })
        .join("\n"),
    ).toContain("example has no accessible name");
  });

  test("decorative specs may declare no name, interactive specs may not", async () => {
    await ensurePackedState();
    const card = ctx.registry.find((s) => s.name === "Card");
    const button = ctx.registry.find((s) => s.name === "Button");
    expect(card).toBeTruthy();
    expect(button).toBeTruthy();
    const separator = {
      ...card,
      name: "Separator",
      accessibility:
        "Decorative separator; aria-hidden, so it has no accessible name by design.",
      props: {
        ...card.props,
        orientation: "string; layout orientation of the rule",
      },
      example: { orientation: "horizontal" },
    };
    expect(audit.auditSpec(separator)).toEqual([]);
    // A vague decorative claim without aria-hidden/no-name still fails.
    const vague = { ...separator, accessibility: "A decorative line." };
    const vagueText = audit.auditSpec(vague).join("\n");
    expect(vagueText).toContain(
      "accessibility contract must name the accessible-name source",
    );
    expect(vagueText).toContain("example has no accessible name");
    // An interactive component cannot use the decorative exemption.
    const fake = {
      ...button,
      accessibility: separator.accessibility,
      example: { disabled: true },
    };
    expect(audit.auditSpec(fake).join("\n")).toContain(
      "example has no accessible name",
    );
  });

  test("catches a React import in the vanilla graph", () => {
    expect(
      audit.findFrameworkLeakage(
        "import { useState } from 'react';",
        "fixture.ts",
      ).length,
    ).toBeGreaterThan(0);
    expect(
      audit.findFrameworkLeakage(
        "import { createButton } from '@zpyoung/quirk-vanilla';",
        "fixture.ts",
      ),
    ).toEqual([]);
    expect(
      audit
        .auditPackageJson(
          {
            name: "@zpyoung/quirk-vanilla",
            dependencies: { react: "^19.0.0" },
          },
          { frameworkFree: true },
        )
        .join("\n"),
    ).toContain('must not depend on "react"');
  });

  test("catches workspace specifiers surviving into a packed package.json", () => {
    const violations = audit.auditPackageJson({
      name: "@zpyoung/quirk-ui",
      dependencies: { "@zpyoung/quirk-core": "workspace:*" },
    });
    expect(violations.join("\n")).toContain("workspace:*");
  });

  test("catches unused and undeclared machines", () => {
    const strict = audit.auditDeclaredMachines(
      [{ dependencies: { "@zag-js/tabs": "1.50.0" } }],
      new Set(),
      { strictUnused: true },
    );
    expect(strict.unused).toContain("@zag-js/tabs");
    expect(strict.violations.join("\n")).toContain("unused machine");
    const undeclared = audit.auditDeclaredMachines(
      [{ dependencies: {} }],
      new Set(["@zag-js/menu"]),
    );
    expect(undeclared.violations.join("\n")).toContain(
      'undeclared machine package "@zag-js/menu"',
    );
  });

  test("enforces size budgets", () => {
    const violations = audit.checkBudgets(
      { singleControl: { sizeBytes: 1000000000, gzipBytes: 1000000000 } },
      { limits: { singleControl: { maxBytes: 1, maxGzipBytes: 1 } } },
    );
    expect(violations.length).toBeGreaterThan(0);
    // Real bundle measurements are asserted against the same budgets in
    // "browser: measured bundles stay within budgets..." below (and by
    // scripts/release.mjs itself), so this fixture never triggers the
    // isolated-consumer builds.
  });

  test("rejects missing or empty bundle measurements", () => {
    const valid = {
      sizeBytes: 1,
      gzipBytes: 1,
      files: ["bundle.js"],
    };
    expect(() =>
      release.assertNonEmptyMeasurements({
        singleControl: valid,
        interactive: valid,
        standaloneBundle: valid,
        stylesCss: valid,
      }),
    ).not.toThrow();
    expect(() => release.assertNonEmptyMeasurements({})).toThrow(
      /singleControl/,
    );
    expect(() =>
      release.assertNonEmptyMeasurements({
        singleControl: { sizeBytes: 0, gzipBytes: 0, files: [] },
        interactive: valid,
        standaloneBundle: valid,
        stylesCss: valid,
      }),
    ).toThrow(/singleControl/);
  });

  test("generates public-import snippets for every spec and target", async () => {
    await ensurePackedState();
    expect(await release.auditSnippets(ctx.registry)).toEqual([]);
  });

  test("catches a shipped spec missing any of the three targets", async () => {
    await ensurePackedState();
    const button = ctx.registry.find((s) => s.name === "Button");
    expect(button).toBeTruthy();
    for (const missing of ["react", "vanilla", "html"]) {
      const targets = ["react", "vanilla", "html"].filter((t) => t !== missing);
      const violations = audit.auditSpec({ ...button, targets });
      expect(violations.join("\n")).toContain(
        `must include target "${missing}"`,
      );
    }
  });

  test("isolated consumers pin exact package names and packed-tarball pnpm overrides", async () => {
    await ensureScaffold();
    expect(release.auditConsumerScaffold(ctx.workDir, ctx.registry)).toEqual(
      [],
    );
  });
});

test.describe("packed archives", () => {
  test("ships exactly the four packages with resolvable assets and no leakage", async () => {
    await ensurePackedState();
    const result = audit.auditTarballs(path.join(ROOT, "artifacts"));
    expect(result.violations).toEqual([]);
    expect([...result.packages.keys()].sort()).toEqual(
      [...audit.EXPECTED_PACKAGES].sort(),
    );
    const vanilla = result.packages.get("@zpyoung/quirk-vanilla");
    expect(vanilla.files).toContain("package/dist/quirk.js");
    expect(vanilla.files).toContain("package/dist/quirk.css");
    expect(result.packages.get("@zpyoung/quirk-ui").files).toContain(
      "package/dist/styles.css",
    );
    expect(result.packages.get("@zpyoung/quirk-css").files).toContain(
      "package/dist/quirk.css",
    );
    for (const [name, files] of Object.entries(audit.REQUIRED_SHIPPED_FILES)) {
      for (const rel of files)
        expect(result.packages.get(name).files).toContain(`package/${rel}`);
    }
  });
});

function trackPage(page) {
  const tracked = { errors: [], failed: [], bad: [] };
  page.on("pageerror", (e) => tracked.errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error") tracked.errors.push(`console: ${m.text()}`);
  });
  page.on("requestfailed", (r) =>
    tracked.failed.push(`${r.url()} (${r.failure()?.errorText ?? "failed"})`),
  );
  page.on("response", (r) => {
    if (r.status() >= 400) tracked.bad.push(`${r.status()} ${r.url()}`);
  });
  return tracked;
}

function expectClean(tracked, where) {
  expect(tracked.errors, `${where}: page/console errors`).toEqual([]);
  expect(tracked.failed, `${where}: failed requests`).toEqual([]);
  expect(tracked.bad, `${where}: failed responses`).toEqual([]);
}

async function expectEveryComponentAttached(page, where) {
  for (const spec of ctx.registry) {
    await expect(
      page.locator(`[data-q-component="${spec.name}"]`).first(),
      `${where}: ${spec.name} renders`,
    ).toBeAttached();
  }
}

test.describe("browser consumers", () => {
  test("browser: react consumer renders every registry snippet from packed tarballs", async ({
    page,
  }) => {
    await ensureServer();
    const tracked = trackPage(page);
    const res = await page.goto(`${baseURL}/react/`);
    expect(res?.ok()).toBe(true);
    expectClean(tracked, "react consumer (early)");
    await expectEveryComponentAttached(page, "react");
    const button = page.getByRole("button").first();
    await expect(button).toBeVisible();
    await expect(button).toBeEnabled();
    expect(((await button.textContent()) ?? "").trim()).not.toBe("");
    await expect(page.locator("body")).not.toContainText("missing #root");
    expectClean(tracked, "react consumer");
  });

  test("browser: vanilla consumer renders every snippet without any framework runtime", async ({
    page,
  }) => {
    await ensureServer();
    const tracked = trackPage(page);
    const res = await page.goto(`${baseURL}/vanilla/`);
    expect(res?.ok()).toBe(true);
    expectClean(tracked, "vanilla consumer (early)");
    await expectEveryComponentAttached(page, "vanilla");
    await expect(page.locator("body")).not.toContainText("missing #root");
    expectClean(tracked, "vanilla consumer");
  });

  test("browser: every standalone HTML snippet inits over HTTP with no failed assets", async ({
    page,
  }) => {
    await ensureServer();
    const tracked = trackPage(page);
    for (const spec of ctx.registry) {
      tracked.errors.length = 0;
      tracked.failed.length = 0;
      tracked.bad.length = 0;
      const res = await page.goto(`${baseURL}/static/${spec.name}.html`);
      expect(res?.ok(), `static ${spec.name}: page loads`).toBe(true);
      const root = page.locator(`[data-q-component="${spec.name}"]`).first();
      await expect(root, `static ${spec.name}: root renders`).toBeAttached();
      await expect(
        root,
        `static ${spec.name}: init did not fail`,
      ).not.toHaveAttribute("data-q-invalid", "true");
      expectClean(tracked, `static ${spec.name}`);
    }
    const script = await page.request.get(`${baseURL}/static/quirk.js`);
    expect(script.ok()).toBe(true);
    expect(script.headers()["content-type"] ?? "").toContain("javascript");
    expect((await script.text()).length).toBeGreaterThan(0);
    const styles = await page.request.get(`${baseURL}/static/quirk.css`);
    expect(styles.ok()).toBe(true);
    expect(styles.headers()["content-type"] ?? "").toContain("text/css");
    expect((await styles.text()).length).toBeGreaterThan(0);
  });

  test("browser: vanilla consumer tree contains no React, JSX runtime or lucide-react", async () => {
    await ensureConsumersBuilt();
    const dir = path.join(ctx.workDir, "vanilla-consumer");
    expect(release.assertNoFrameworkInConsumer(dir)).toEqual([]);
    expect(
      fs.existsSync(path.join(dir, "node_modules", "@zpyoung", "quirk-ui")),
    ).toBe(false);
    expect(fs.existsSync(path.join(dir, "node_modules", "react"))).toBe(false);
  });

  test("browser: measured bundles stay within budgets without component leakage", async () => {
    await ensureMeasurements();
    release.assertNonEmptyMeasurements(ctx.measurements);
    expect(ctx.measurements.singleControl.files).toContain("bundle.js");
    expect(ctx.measurements.interactive.files).toContain("bundle.js");
    expect(ctx.leakage.singleControl).toEqual([]);
    expect(ctx.leakage.interactive).toEqual([]);
    expect(
      audit.checkBudgets(
        ctx.measurements,
        audit.loadBudgets(path.join(ROOT, "scripts", "budgets.json")),
      ),
    ).toEqual([]);
  });
});
