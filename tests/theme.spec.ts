import { expect, test, type Page } from "@playwright/test";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";

const root = process.cwd();
const outputs = [
  "css/dist/quirk.css",
  "ui/dist/styles.css",
  "vanilla/dist/quirk.css",
];
const profile = JSON.parse(
  readFileSync(path.join(root, "quirk-style.json"), "utf8"),
) as { tokens: { [name: string]: string | number } };
function runCss(extraEnv: { [name: string]: string } = {}) {
  return spawnSync(process.execPath, ["scripts/css.mjs"], {
    cwd: root,
    encoding: "utf8",
    env: { ...process.env, ...extraEnv },
  });
}

// Read-only: never rebuild into the real dist from a test. Other workers
// may be serving those files concurrently; regeneration is verified in a
// temp output root instead (see the deterministic-output test below).
function assertBuilt() {
  const needed = [...outputs, "css/dist/tokens.css", "css/dist/LICENSE"];
  const missing = needed.filter((file) => !existsSync(path.join(root, file)));
  if (missing.length)
    throw new Error(
      `missing built CSS (${missing.join(", ")}); run the build first`,
    );
}

const hashOutputs = (base = root) =>
  outputs.map((file) =>
    createHash("sha256")
      .update(readFileSync(path.join(base, file)))
      .digest("hex"),
  );

const MIME: { [name: string]: string } = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
};
function fixtureHtml(cssHref: string) {
  let html =
    "\u003c!doctype html>\u003chtml>\u003chead>\u003cmeta charset=utf-8>\u003ctitle>theme\u003c/title>\u003clink rel=stylesheet href='" +
    cssHref +
    "'>\u003c/head>\u003cbody>";
  html +=
    "\u003cdiv class=q-ui id=plain>\u003cbutton class=q-button id=plain-btn>Plain\u003c/button>\u003cspan class='q-badge q-info' id=plain-badge>Info\u003c/span>\u003cspan class=q-avatar id=plain-avatar>AB\u003c/span>\u003c/div>";
  html +=
    "\u003cdiv class=q-ui id=provider data-q-react=''>\u003cbutton class=q-button id=provider-btn>Provider\u003c/button>\u003c/div>";
  html +=
    "\u003cdiv class=q-ui id=override style='--accent:rgb(255, 0, 0);--button-height:44px'>\u003cbutton class=q-button id=override-btn>Override\u003c/button>\u003c/div>";
  html +=
    "\u003cdiv class=q-ui id=button-override style='--accent:rgb(0, 0, 255);--button-bg:rgb(255, 165, 0)'>\u003cbutton class=q-button id=button-override-btn>ButtonOverride\u003c/button>\u003c/div>";
  html +=
    "\u003cdiv class=q-ui id=outer style='--accent:rgb(0, 0, 255)'>\u003cbutton class=q-button id=outer-btn>Outer\u003c/button>";
  html +=
    "\u003cdiv class=q-ui id=inner style='--accent:rgb(0, 128, 0)'>\u003cbutton class=q-button id=inner-btn>Inner\u003c/button>\u003c/div>";
  html +=
    "\u003cbutton class=q-button id=outer-after>After\u003c/button>\u003c/div>";
  return html + "\u003c/body>\u003c/html>";
}
let server: Server;
let baseUrl = "";

test.beforeAll(async () => {
  assertBuilt();
  server = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    if (url.pathname === "/fixture") {
      const which = url.searchParams.get("css");
      const href =
        which === "ui"
          ? "/ui/dist/styles.css"
          : which === "vanilla"
            ? "/vanilla/dist/quirk.css"
            : "/css/dist/quirk.css";
      res.writeHead(200, { "content-type": MIME[".html"] });
      res.end(fixtureHtml(href));
      return;
    }
    const filePath = path.join(root, decodeURIComponent(url.pathname));
    if (!filePath.startsWith(root) || !existsSync(filePath)) {
      res.writeHead(404).end("not found");
      return;
    }
    res.writeHead(200, {
      "content-type":
        MIME[path.extname(filePath)] ?? "application/octet-stream",
    });
    res.end(readFileSync(filePath));
  });
  await new Promise<void>((resolve) =>
    server.listen(0, "127.0.0.1", () => resolve()),
  );
  const address = server.address();
  if (!address || typeof address === "string")
    throw new Error("server did not bind");
  baseUrl = `http://127.0.0.1:${address.port}`;
});
test.afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
});

async function computed(page: Page, selector: string, props: string[]) {
  return page.evaluate(
    ({ selector: sel, props: names }) => {
      const el = document.querySelector(sel);
      if (!el) throw new Error(`missing ${sel}`);
      const styles = getComputedStyle(el);
      const out: { [name: string]: string } = {};
      for (const name of names)
        out[name] = styles.getPropertyValue(name).trim();
      out["background-color"] = styles.backgroundColor;
      out["min-height"] = styles.minHeight;
      out["font-family"] = styles.fontFamily;
      out["border-radius"] = styles.borderRadius;
      return out;
    },
    { selector, props },
  );
}
test("compiled CSS is flattened and served statically with Inter fonts and license", async () => {
  const response = await fetch(`${baseUrl}/css/dist/quirk.css`);
  expect(response.status).toBe(200);
  expect(response.headers.get("content-type")).toContain("text/css");
  const cssText = await response.text();
  expect(cssText).toContain(".q-ui");
  expect(cssText).toContain(`--accent: ${profile.tokens["--accent"]}`);
  if (
    String(profile.tokens["--button-bg"]).trim().toLowerCase() ===
    String(profile.tokens["--accent"]).trim().toLowerCase()
  )
    expect(cssText).toContain("--button-bg: var(--accent)");
  expect(cssText).toContain("--focus-ring: 2px solid var(--accent)");
  expect(cssText).not.toContain("@import");
  expect(cssText).not.toContain("@fontsource");
  const fonts = [...cssText.matchAll(/url\(\.\/fonts\/([^)]+\.woff2)\)/g)];
  expect(fonts.length).toBeGreaterThan(0);
  for (const match of fonts) {
    const fontResponse = await fetch(`${baseUrl}/css/dist/fonts/${match[1]}`);
    expect(fontResponse.status).toBe(200);
    const bytes = Buffer.from(await fontResponse.arrayBuffer());
    expect(bytes.subarray(0, 4).toString("ascii")).toBe("wOF2");
  }
  const license = await fetch(`${baseUrl}/css/dist/LICENSE`);
  expect(license.status).toBe(200);
  expect(await license.text()).toContain("SIL OPEN FONT LICENSE");
  const bodies = await Promise.all(
    outputs.map(async (file) =>
      Buffer.from(await (await fetch(`${baseUrl}/${file}`)).arrayBuffer()),
    ),
  );
  expect(bodies[1].equals(bodies[0])).toBe(true);
  expect(bodies[2].equals(bodies[0])).toBe(true);
});
test("plain HTML and provider roots compute the same saved tokens", async ({
  page,
}) => {
  await page.goto(`${baseUrl}/fixture`);
  const names = [
    "--accent",
    "--bg",
    "--surface",
    "--ink",
    "--muted",
    "--button-height",
    "--button-radius",
    "--radius",
    "--gap",
    "--body-size",
    "--leading",
  ];
  const plain = await computed(page, "#plain", names);
  const provider = await computed(page, "#provider", names);
  for (const name of names) {
    expect(provider[name], name).toBe(plain[name]);
    expect(plain[name], name).toBe(String(profile.tokens[name]).trim());
  }
  expect(await page.getAttribute("#provider", "data-q-react")).toBe("");
  const plainBtn = await computed(page, "#plain-btn", []);
  const providerBtn = await computed(page, "#provider-btn", []);
  expect(providerBtn["background-color"]).toBe(plainBtn["background-color"]);
  expect(plainBtn["min-height"]).toBe(
    String(profile.tokens["--button-height"]),
  );
  const accentRgb = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(
    String(profile.tokens["--accent"]).trim(),
  );
  if (!accentRgb) throw new Error("--accent must be a saved #rrggbb token");
  expect(plainBtn["background-color"]).toBe(
    `rgb(${parseInt(accentRgb[1], 16)}, ${parseInt(accentRgb[2], 16)}, ${parseInt(accentRgb[3], 16)})`,
  );
  expect(plainBtn["font-family"]).toContain("Inter Variable");
  const badge = await computed(page, "#plain-badge", []);
  expect(badge["background-color"]).toBe(plainBtn["background-color"]);
  const avatar = await computed(page, "#plain-avatar", []);
  expect(avatar["border-radius"]).toContain("25%");
});
test("local inline overrides win and nested roots do not leak", async ({
  page,
}) => {
  await page.goto(`${baseUrl}/fixture`);
  const override = await computed(page, "#override", [
    "--accent",
    "--button-height",
  ]);
  expect(override["--accent"]).toBe("rgb(255, 0, 0)");
  expect(override["--button-height"]).toBe("44px");
  const overrideBtn = await computed(page, "#override-btn", []);
  expect(overrideBtn["background-color"]).toBe("rgb(255, 0, 0)");
  expect(overrideBtn["min-height"]).toBe("44px");
  const buttonOverrideBtn = await computed(page, "#button-override-btn", []);
  expect(buttonOverrideBtn["background-color"]).toBe("rgb(255, 165, 0)");
  const innerBtn = await computed(page, "#inner-btn", []);
  expect(innerBtn["background-color"]).toBe("rgb(0, 128, 0)");
  for (const id of ["#outer-btn", "#outer-after"]) {
    const btn = await computed(page, id, []);
    expect(btn["background-color"]).toBe("rgb(0, 0, 255)");
  }
  const plainBtn = await computed(page, "#plain-btn", []);
  expect(plainBtn["background-color"]).not.toBe("rgb(0, 0, 255)");
  expect(plainBtn["background-color"]).not.toBe("rgb(0, 128, 0)");
});

test("ui styles alias computes the same tokens over HTTP", async ({ page }) => {
  await page.goto(`${baseUrl}/fixture?css=ui`);
  const plain = await computed(page, "#plain", ["--accent", "--bg"]);
  expect(plain["--accent"]).toBe(String(profile.tokens["--accent"]));
  expect(plain["--bg"]).toBe(String(profile.tokens["--bg"]));
});
test("regeneration is deterministic and invalid tokens fail without touching outputs", async () => {
  test.setTimeout(60000);
  const distBefore = hashOutputs();
  const dir1 = mkdtempSync(path.join(tmpdir(), "quirk-theme-"));
  const dir2 = mkdtempSync(path.join(tmpdir(), "quirk-theme-"));
  try {
    const run1 = runCss({ QUIRK_CSS_OUT_ROOT: dir1 });
    expect(run1.status, run1.stderr).toBe(0);
    const first = hashOutputs(dir1);
    const run2 = runCss({ QUIRK_CSS_OUT_ROOT: dir2 });
    expect(run2.status, run2.stderr).toBe(0);
    expect(hashOutputs(dir2)).toEqual(first);
    const rerun = runCss({ QUIRK_CSS_OUT_ROOT: dir1 });
    expect(rerun.status, rerun.stderr).toBe(0);
    expect(hashOutputs(dir1)).toEqual(first);
    const broken = JSON.parse(JSON.stringify(profile)) as {
      tokens: { [name: string]: string | number };
    };
    delete broken.tokens["--accent"];
    const brokenPath = path.join(dir1, "quirk-style.json");
    writeFileSync(brokenPath, JSON.stringify(broken));
    const failed = runCss({
      QUIRK_STYLE_PATH: brokenPath,
      QUIRK_CSS_OUT_ROOT: dir1,
    });
    expect(failed.status).not.toBe(0);
    expect(failed.stderr).toContain("--accent");
    expect(hashOutputs(dir1)).toEqual(first);
    expect(hashOutputs()).toEqual(distBefore);
  } finally {
    rmSync(dir1, { recursive: true, force: true });
    rmSync(dir2, { recursive: true, force: true });
  }
});
