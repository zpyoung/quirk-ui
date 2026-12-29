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
import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import type { ComponentSpec } from "@zpyoung/quirk-core";
import * as fs from "node:fs";
import * as http from "node:http";
import * as os from "node:os";
import * as path from "node:path";
import * as audit from "../scripts/audit.mjs";
import type { BundleChunk } from "../scripts/audit.mjs";
import * as release from "../scripts/release.mjs";
import type {
  BundleLeakage,
  BundleMeasurement,
  BundleMeasurements,
} from "../scripts/release.mjs";

try {
  test.setTimeout(15 * 60_000);
} catch {
  /* per-hook timeouts below still apply */
}

function findRoot(start: string): string {
  let dir = start;
  for (let i = 0; i !== 6; i += 1) {
    if (fs.existsSync(path.join(dir, "scripts", "audit.mjs"))) return dir;
    dir = path.dirname(dir);
  }
  return start;
}

const ROOT = findRoot(process.cwd());
const MIME: Record<string, string> = {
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

interface ReleaseContext {
  workDir: string | null;
  registry: ComponentSpec[] | null;
  map: Map<string, string> | null;
  measurements: BundleMeasurements | null;
  leakage: BundleLeakage | null;
  single: string | null;
  interactive: string | null;
  scaffolded: boolean;
  built: boolean;
}

let ctx: ReleaseContext = {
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
let server: http.Server | null = null;
let baseURL = "";
let packedPromise: Promise<ReleaseContext> | null = null;
let scaffoldPromise: Promise<ReleaseContext> | null = null;
let builtPromise: Promise<ReleaseContext> | null = null;
let measurementsPromise: Promise<ReleaseContext> | null = null;
let serverPromise: Promise<string> | null = null;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requireWorkDir(): string {
  if (!ctx.workDir) throw new Error("release workDir is not set");
  return ctx.workDir;
}

function requireRegistry(): ComponentSpec[] {
  if (!ctx.registry) throw new Error("registry is not loaded");
  return ctx.registry;
}

function requireMap(): Map<string, string> {
  if (!ctx.map) throw new Error("tarball map is not loaded");
  return ctx.map;
}

function requireMeasurements(): BundleMeasurements {
  if (!ctx.measurements) throw new Error("bundle measurements are missing");
  return ctx.measurements;
}

function requireLeakage(): BundleLeakage {
  if (!ctx.leakage) throw new Error("bundle leakage report is missing");
  return ctx.leakage;
}

function specByName(name: string): ComponentSpec {
  const spec = requireRegistry().find((s) => s.name === name);
  if (!spec) throw new Error(`registry is missing ${name}`);
  return spec;
}

function withoutField(
  obj: Record<string, unknown>,
  field: string,
): Record<string, unknown> {
  const copy: Record<string, unknown> = { ...obj };
  delete copy[field];
  return copy;
}

function exampleCollection(
  example: Record<string, unknown>,
  field: string,
): Record<string, unknown>[] {
  const value = example[field];
  if (!Array.isArray(value))
    throw new Error(`example.${field} must be an array`);
  return value.map((item: unknown): Record<string, unknown> => {
    if (!isRecord(item))
      throw new Error(`example.${field} entries must be objects`);
    return item;
  });
}

function isStringArray(value: unknown): value is string[] {
  return (
    Array.isArray(value) &&
    value.every((entry: unknown): entry is string => typeof entry === "string")
  );
}

function isBundleMeasurement(value: unknown): value is BundleMeasurement {
  return (
    isRecord(value) &&
    typeof value.sizeBytes === "number" &&
    typeof value.gzipBytes === "number" &&
    isStringArray(value.files)
  );
}

const MEASUREMENT_KEYS = [
  "singleControl",
  "interactive",
  "standaloneBundle",
  "stylesCss",
] as const;

function isBundleMeasurements(value: unknown): value is BundleMeasurements {
  if (!isRecord(value)) return false;
  return MEASUREMENT_KEYS.every((key) => isBundleMeasurement(value[key]));
}

function isBundleLeakage(value: unknown): value is BundleLeakage {
  if (!isRecord(value)) return false;
  return (
    isStringArray(value.singleControl) &&
    isStringArray(value.interactive) &&
    isStringArray(value.singleControlGraph) &&
    isStringArray(value.editorLazy) &&
    isStringArray(value.editorLazyChunks)
  );
}

function startStaticServer(workDir: string): Promise<http.Server> {
  const roots: readonly (readonly [string, string])[] = [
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
  return new Promise<http.Server>((resolve) => {
    srv.listen(0, "127.0.0.1", () => resolve(srv));
  });
}

/** Pack (only when artifacts/dist are missing) and load the registry. */
function ensurePackedState(): Promise<ReleaseContext> {
  if (!packedPromise) {
    packedPromise = (async (): Promise<ReleaseContext> => {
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
  }
  return packedPromise;
}

/** Write (but do not install) the isolated consumers, unless release.mjs did. */
function ensureScaffold(): Promise<ReleaseContext> {
  if (!scaffoldPromise) {
    scaffoldPromise = (async (): Promise<ReleaseContext> => {
      await ensurePackedState();
      if (!ctx.scaffolded) {
        ctx.workDir ??= fs.mkdtempSync(
          path.join(os.tmpdir(), "quirk-release-test-"),
        );
        const consumers = await release.createConsumers({
          workDir: requireWorkDir(),
          tarballs: requireMap(),
          registry: requireRegistry(),
          root: ROOT,
        });
        ctx.map = consumers.map;
        ctx.scaffolded = true;
      }
      return ctx;
    })();
  }
  return scaffoldPromise;
}

/** Install and build the isolated consumers once, unless already ready. */
function ensureConsumersBuilt(): Promise<ReleaseContext> {
  if (!builtPromise) {
    builtPromise = (async (): Promise<ReleaseContext> => {
      await ensureScaffold();
      if (!ctx.built) {
        release.installConsumers(requireWorkDir(), {});
        release.buildConsumers(requireWorkDir());
        ctx.built = true;
      }
      return ctx;
    })();
  }
  return builtPromise;
}

/**
 * Bundle measurements, reusing the release runner's report (matched by
 * workDir) when it prepared the consumers, so the measure bundles are not
 * rebuilt just to re-measure them.
 */
function ensureMeasurements(): Promise<ReleaseContext> {
  if (!measurementsPromise) {
    measurementsPromise = (async (): Promise<ReleaseContext> => {
      await ensureConsumersBuilt();
      if (!ctx.measurements) {
        let reused = false;
        const reportFile = process.env.QUIRK_RELEASE_REPORT;
        if (consumersReady && reportFile && fs.existsSync(reportFile)) {
          try {
            const report: unknown = JSON.parse(
              fs.readFileSync(reportFile, "utf8"),
            );
            if (isRecord(report)) {
              const reportWorkDir = report.workDir;
              const reportMeasurements = report.measurements;
              const reportLeakage = report.leakage;
              if (
                reportWorkDir === ctx.workDir &&
                isBundleMeasurements(reportMeasurements) &&
                isBundleLeakage(reportLeakage)
              ) {
                // Never trust a reused report with missing/empty/zero
                // measurements; fall through to a fresh measurement below.
                release.assertNonEmptyMeasurements(reportMeasurements);
                ctx.measurements = reportMeasurements;
                ctx.leakage = reportLeakage;
                reused = true;
              }
            }
          } catch {
            /* fall through to a fresh measurement */
          }
        }
        if (!reused) {
          const measured = release.measureBundles({
            workDir: requireWorkDir(),
            registry: requireRegistry(),
            map: requireMap(),
          });
          ctx.measurements = measured.measurements;
          ctx.leakage = measured.leakage;
          ctx.single = measured.single;
          ctx.interactive = measured.interactive;
        }
      }
      release.assertNonEmptyMeasurements(requireMeasurements());
      return ctx;
    })();
  }
  return measurementsPromise;
}

/** Start the plain static server for the browser tests, once built. */
function ensureServer(): Promise<string> {
  if (!serverPromise) {
    serverPromise = (async (): Promise<string> => {
      await ensureConsumersBuilt();
      server = await startStaticServer(requireWorkDir());
      const address = server.address();
      if (!address || typeof address === "string")
        throw new Error("static server did not bind a TCP port");
      baseURL = `http://127.0.0.1:${address.port}`;
      return baseURL;
    })();
  }
  return serverPromise;
}

test.afterAll(async () => {
  if (!server) return;
  const srv = server;
  await new Promise<void>((resolve) => {
    srv.close(() => resolve());
  });
});

test.describe("release audit unit fixtures", () => {
  test("registry covers the 19 baseline components, the provider and both targets", async () => {
    await ensurePackedState();
    const registry = requireRegistry();
    const coverage = await release.loadCoverage(ROOT, registry);
    expect(audit.auditRegistryCoverage(registry, coverage)).toEqual([]);
    for (const spec of registry)
      expect(
        coverage.vanilla.has(`create${spec.name}`),
        `${spec.name}: built vanilla package must actually export create${spec.name}`,
      ).toBe(true);
  });

  test("catches a missing vanilla export", async () => {
    await ensurePackedState();
    const registry = requireRegistry();
    const coverage = await release.loadCoverage(ROOT, registry);
    expect(
      coverage.vanilla.has("createButton"),
      "built vanilla package must actually export createButton",
    ).toBe(true);
    const vanilla = new Set(coverage.vanilla);
    vanilla.delete("createButton");
    const factories = new Set(coverage.factories);
    factories.delete("Button");
    const violations = audit.auditRegistryCoverage(registry, {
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
    const specs = requireRegistry().filter((s) => s.name !== "Button");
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
    const button = specByName("Button");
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
    const inbox = specByName("InboxRow");
    expect(inbox).toBeTruthy();
    expect(audit.auditSpec(inbox).join("\n")).not.toContain(
      "example has no accessible name",
    );
    for (const missing of ["sender", "subject"]) {
      const example = withoutField(inbox.example, missing);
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
    const card = specByName("Card");
    const button = specByName("Button");
    expect(card).toBeTruthy();
    expect(button).toBeTruthy();
    const separator: ComponentSpec = {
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

  test("meaningful name sources are validated per component", async () => {
    await ensurePackedState();
    type ExampleMutator = (
      example: Record<string, unknown>,
    ) => Record<string, unknown>;
    const cases: readonly (readonly [string, ExampleMutator])[] = [
      ["Calendar", (ex) => withoutField(ex, "label")],
      [
        "Accordion",
        (ex) => ({
          ...ex,
          items: exampleCollection(ex, "items").map((item) =>
            withoutField(item, "title"),
          ),
        }),
      ],
      [
        "Timeline",
        (ex) => ({
          ...ex,
          items: exampleCollection(ex, "items").map((item) =>
            withoutField(item, "heading"),
          ),
        }),
      ],
      [
        "Splitter",
        (ex) => ({
          ...ex,
          panels: exampleCollection(ex, "panels").map((panel) =>
            withoutField(panel, "label"),
          ),
        }),
      ],
      ["Box", (ex) => ({ ...ex, children: "  " })],
      ["Container", (ex) => ({ ...ex, children: "" })],
      ["Flex", (ex) => withoutField(ex, "children")],
    ];
    for (const [name, mutate] of cases) {
      const spec = specByName(name);
      expect(spec, name).toBeTruthy();
      expect(
        audit.auditSpec(spec).join("\n"),
        `${name} real example names itself`,
      ).not.toContain("example has no accessible name");
      expect(
        audit.auditSpec({ ...spec, example: mutate(spec.example) }).join("\n"),
        `${name} without its name source must fail`,
      ).toContain("example has no accessible name");
    }
    // One blank entry in a collection is enough to fail: every trigger,
    // event and pane is named.
    const accordion = specByName("Accordion");
    expect(
      audit
        .auditSpec({
          ...accordion,
          example: {
            ...accordion.example,
            items: exampleCollection(accordion.example, "items").map(
              (item, i) => (i === 0 ? { ...item, title: " " } : item),
            ),
          },
        })
        .join("\n"),
    ).toContain("example has no accessible name");
    const timeline = specByName("Timeline");
    expect(
      audit
        .auditSpec({
          ...timeline,
          example: {
            ...timeline.example,
            items: exampleCollection(timeline.example, "items").map(
              (item, i) => (i === 0 ? { ...item, heading: "" } : item),
            ),
          },
        })
        .join("\n"),
    ).toContain("example has no accessible name");
    const splitter = specByName("Splitter");
    expect(
      audit
        .auditSpec({
          ...splitter,
          example: {
            ...splitter.example,
            panels: exampleCollection(splitter.example, "panels").map(
              (panel, i) => (i === 0 ? { ...panel, label: "  " } : panel),
            ),
          },
        })
        .join("\n"),
    ).toContain("example has no accessible name");
    // Look-alike props do not substitute for the meaningful source.
    expect(
      audit
        .auditSpec({
          ...timeline,
          example: {
            ...timeline.example,
            title: "Decoy title attribute",
            items: exampleCollection(timeline.example, "items").map((item) =>
              withoutField(item, "heading"),
            ),
          },
        })
        .join("\n"),
    ).toContain("example has no accessible name");
    expect(
      audit
        .auditSpec({
          ...accordion,
          example: {
            ...accordion.example,
            title: "Decoy",
            items: exampleCollection(accordion.example, "items").map((item) =>
              withoutField(item, "title"),
            ),
          },
        })
        .join("\n"),
    ).toContain("example has no accessible name");
    const box = specByName("Box");
    expect(
      audit
        .auditSpec({
          ...box,
          example: { ...box.example, title: "Decoy", children: "" },
        })
        .join("\n"),
    ).toContain("example has no accessible name");
  });

  test("meaningful name source contracts must name their source", async () => {
    await ensurePackedState();
    const vague: Record<string, string> = {
      Calendar: "A grid with roving tabindex and keyboard selection.",
      Accordion: "Panels expand and collapse with keyboard support.",
      Timeline: "Events in reading order with status text.",
      Splitter: "Handles resize panes by keyboard and pointer.",
      Box: "A layout wrapper.",
      Container: "A centered wrapper.",
      Flex: "A row layout wrapper.",
    };
    for (const [name, accessibility] of Object.entries(vague)) {
      const spec = specByName(name);
      expect(spec, name).toBeTruthy();
      expect(
        audit.auditSpec({ ...spec, accessibility }).join("\n"),
        `${name} vague contract must fail`,
      ).toContain(
        "accessibility contract must name the accessible-name source",
      );
      expect(
        audit.auditSpec(spec).join("\n"),
        `${name} real contract names its source`,
      ).not.toContain(
        "accessibility contract must name the accessible-name source",
      );
    }
  });

  test("single-control graph excludes other machines and the editor engine", () => {
    const clean: BundleChunk[] = [
      {
        fileName: "bundle.js",
        isEntry: true,
        imports: [],
        dynamicImports: [],
        modules: [
          "/consumer/node_modules/@zag-js/react/dist/index.js",
          "/consumer/src/button.js",
        ],
      },
    ];
    expect(audit.auditSingleControlGraph(clean)).toEqual([]);
    const withMachine: BundleChunk[] = [
      {
        fileName: "bundle.js",
        isEntry: true,
        imports: ["chunk-a.js"],
        dynamicImports: [],
        modules: [],
      },
      {
        fileName: "chunk-a.js",
        isEntry: false,
        imports: [],
        dynamicImports: [],
        modules: [
          "/consumer/node_modules/.pnpm/@zag-js+accordion@1.0.0/node_modules/@zag-js/accordion/dist/index.js",
        ],
      },
    ];
    expect(audit.auditSingleControlGraph(withMachine).join("\n")).toContain(
      "@zag-js/accordion",
    );
    const withEngine: BundleChunk[] = [
      {
        fileName: "bundle.js",
        isEntry: true,
        imports: [],
        dynamicImports: ["chunk-engine.js"],
        modules: [],
      },
      {
        fileName: "chunk-engine.js",
        isEntry: false,
        isDynamicEntry: true,
        imports: [],
        dynamicImports: [],
        modules: ["/consumer/node_modules/prosemirror-view/dist/index.js"],
      },
    ];
    expect(audit.auditSingleControlGraph(withEngine).join("\n")).toContain(
      "prosemirror-view",
    );
    expect(audit.auditSingleControlGraph([]).join("\n")).toContain(
      "no entry chunk",
    );
  });

  test("editor engine loads only from lazy chunks", () => {
    const lazy: BundleChunk[] = [
      {
        fileName: "bundle.js",
        isEntry: true,
        imports: [],
        dynamicImports: ["chunk-engine.js"],
        modules: ["/consumer/src/editor.js"],
      },
      {
        fileName: "chunk-engine.js",
        isEntry: false,
        isDynamicEntry: true,
        imports: [],
        dynamicImports: [],
        modules: ["/consumer/node_modules/prosemirror-view/dist/index.js"],
      },
    ];
    expect(audit.auditLazyEditorGraph(lazy)).toEqual([]);
    expect(audit.lazyEngineChunks(lazy)).toEqual(["chunk-engine.js"]);
    const eager: BundleChunk[] = [
      {
        ...lazy[0],
        dynamicImports: [],
        modules: [
          "/consumer/src/editor.js",
          "/consumer/node_modules/prosemirror-model/dist/index.js",
        ],
      },
      lazy[1],
    ];
    expect(audit.auditLazyEditorGraph(eager).join("\n")).toContain(
      "lazy chunks",
    );
    const missing: BundleChunk[] = [
      {
        fileName: "bundle.js",
        isEntry: true,
        imports: [],
        dynamicImports: [],
        modules: ["/consumer/src/editor.js"],
      },
    ];
    expect(audit.auditLazyEditorGraph(missing).join("\n")).toContain(
      "no lazy engine chunk",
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
    // A measured bundle with no limit, a limit missing a bound, and a
    // zero-byte measurement all fail instead of passing silently.
    expect(
      audit
        .checkBudgets(
          { singleControl: { sizeBytes: 1, gzipBytes: 1 } },
          { limits: {} },
        )
        .join("\n"),
    ).toContain("no limit defined");
    expect(
      audit
        .checkBudgets(
          { singleControl: { sizeBytes: 1, gzipBytes: 1 } },
          { limits: { singleControl: { maxBytes: 10 } } },
        )
        .join("\n"),
    ).toContain("must define positive maxBytes and maxGzipBytes");
    expect(
      audit
        .checkBudgets(
          { singleControl: { sizeBytes: 0, gzipBytes: 0 } },
          { limits: { singleControl: { maxBytes: 10, maxGzipBytes: 10 } } },
        )
        .join("\n"),
    ).toContain("measurement must be positive");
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
    expect(await release.auditSnippets(requireRegistry())).toEqual([]);
  });

  test("catches a shipped spec missing any of the three targets", async () => {
    await ensurePackedState();
    const button = specByName("Button");
    expect(button).toBeTruthy();
    for (const missing of ["react", "vanilla", "html"] as const) {
      const targets = (["react", "vanilla", "html"] as const).filter(
        (t) => t !== missing,
      );
      const violations = audit.auditSpec({ ...button, targets });
      expect(violations.join("\n")).toContain(
        `must include target "${missing}"`,
      );
    }
  });

  test("isolated consumers pin exact package names and packed-tarball pnpm overrides", async () => {
    await ensureScaffold();
    expect(
      release.auditConsumerScaffold(requireWorkDir(), requireRegistry()),
    ).toEqual([]);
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
    const packageFiles = (name: string): string[] => {
      const info = result.packages.get(name);
      if (!info) throw new Error(`packed archive for ${name} is missing`);
      return info.files;
    };
    expect(packageFiles("@zpyoung/quirk-vanilla")).toContain(
      "package/dist/quirk.js",
    );
    expect(packageFiles("@zpyoung/quirk-vanilla")).toContain(
      "package/dist/quirk.css",
    );
    expect(packageFiles("@zpyoung/quirk-ui")).toContain(
      "package/dist/styles.css",
    );
    expect(packageFiles("@zpyoung/quirk-css")).toContain(
      "package/dist/quirk.css",
    );
    for (const [name, files] of Object.entries(audit.REQUIRED_SHIPPED_FILES)) {
      for (const rel of files)
        expect(packageFiles(name)).toContain(`package/${rel}`);
    }
  });
});

interface TrackedPage {
  errors: string[];
  failed: string[];
  bad: string[];
}

function trackPage(page: Page): TrackedPage {
  const tracked: TrackedPage = { errors: [], failed: [], bad: [] };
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

function expectClean(tracked: TrackedPage, where: string): void {
  expect(tracked.errors, `${where}: page/console errors`).toEqual([]);
  expect(tracked.failed, `${where}: failed requests`).toEqual([]);
  expect(tracked.bad, `${where}: failed responses`).toEqual([]);
}

async function expectEveryComponentAttached(
  page: Page,
  where: string,
): Promise<void> {
  for (const spec of requireRegistry()) {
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
    // The first button in document order may be an icon-only IconButton
    // (an empty text glyph with an accessible name), so the real Button
    // is located by its component marker and checked for visible text.
    const button = page.locator('[data-q-component="Button"]').first();
    await expect(button).toBeVisible();
    await expect(button).toBeEnabled();
    expect(((await button.textContent()) ?? "").trim()).not.toBe("");
    // IconButton is asserted separately through its accessible name: its
    // visible glyph is not text, but the registry example label must be
    // the button's accessible name.
    const iconLabel = specByName("IconButton").example.label;
    if (typeof iconLabel !== "string" || !iconLabel.trim())
      throw new Error("IconButton example must declare a non-empty label");
    const iconButton = page.locator('[data-q-component="IconButton"]').first();
    await expect(iconButton).toBeVisible();
    await expect(iconButton).toBeEnabled();
    await expect(iconButton).toHaveAccessibleName(iconLabel);
    await expect(page.getByRole("button", { name: iconLabel })).toHaveAttribute(
      "data-q-component",
      "IconButton",
    );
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
    for (const spec of requireRegistry()) {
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
    const dir = path.join(requireWorkDir(), "vanilla-consumer");
    expect(release.assertNoFrameworkInConsumer(dir)).toEqual([]);
    expect(
      fs.existsSync(path.join(dir, "node_modules", "@zpyoung", "quirk-ui")),
    ).toBe(false);
    expect(fs.existsSync(path.join(dir, "node_modules", "react"))).toBe(false);
  });

  test("browser: measured bundles stay within budgets without component leakage", async () => {
    await ensureMeasurements();
    const measurements = requireMeasurements();
    release.assertNonEmptyMeasurements(measurements);
    expect(measurements.singleControl.files).toContain("bundle.js");
    expect(measurements.interactive.files).toContain("bundle.js");
    const leakage = requireLeakage();
    expect(leakage.singleControl).toEqual([]);
    expect(leakage.interactive).toEqual([]);
    expect(leakage.singleControlGraph ?? []).toEqual([]);
    expect(leakage.editorLazy ?? []).toEqual([]);
    expect(leakage.editorLazyChunks ?? []).not.toEqual([]);
    expect(
      audit.checkBudgets(
        measurements,
        audit.loadBudgets(path.join(ROOT, "scripts", "budgets.json")),
      ),
    ).toEqual([]);
  });
});
