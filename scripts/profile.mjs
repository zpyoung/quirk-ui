import { lstat, mkdir, open, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";

const MiB = 1024 * 1024;
const maxImage = 3 * MiB;
const maxHtml = MiB;
const usage = `Usage:
  pnpm run profile [path | --dir <directory>] [--out <directory>]
  pnpm run profile capture <local URL> <output directory>

Without a path, look for .quirk/profile.json in the current directory or its parents.
Extraction writes to ./profile-package by default. Capture writes screen.html and screen.png.`;

async function info(path) {
  try {
    return await lstat(path);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    return null;
  }
}

async function discover(dir) {
  for (;;) {
    const candidate = join(dir, ".quirk", "profile.json");
    if (await info(candidate)) return candidate;
    const parent = dirname(dir);
    if (parent === dir)
      throw new Error(
        "No .quirk/profile.json found. Pass the exported profile.json path.",
      );
    dir = parent;
  }
}

async function destination(path) {
  const dir = resolve(path);
  await mkdir(dir, { recursive: true });
  if (!(await lstat(dir)).isDirectory())
    throw new Error(`Not a regular output directory: ${dir}`);
  return dir;
}

function write(dir, file, data) {
  // All names originate here, not in a bundle. Exclusive creation also rejects
  // existing symlinks and prevents accidental overwrite of local files.
  return writeFile(join(dir, file), data, { flag: "wx" });
}

async function readBundle(path) {
  if (!(await info(path))?.isFile())
    throw new Error(`Not a regular profile file: ${path}`);
  const file = await open(path, "r");
  try {
    const { size } = await file.stat();
    if (size > 24 * MiB) throw new Error("The profile exceeds 24 MiB.");
    const bytes = Buffer.alloc(size + 1);
    const { bytesRead } = await file.read(bytes, 0, bytes.length, 0);
    if (bytesRead !== size)
      throw new Error("The profile changed while it was being read.");
    return JSON.parse(bytes.toString("utf8", 0, bytesRead));
  } finally {
    await file.close();
  }
}

function raster(image) {
  if (
    typeof image !== "string" ||
    image.length > Math.ceil(maxImage / 3) * 4 + 32
  )
    throw new Error(
      "A screenshot is not a supported raster image or exceeds 3 MiB.",
    );
  const match =
    /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(image);
  if (!match)
    throw new Error("A screenshot is not a PNG, JPEG, or WebP data URL.");
  const [, type, encoded] = match;
  const bytes = Buffer.from(encoded, "base64");
  const valid =
    type === "png"
      ? bytes.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"))
      : type === "jpeg"
        ? bytes.subarray(0, 3).equals(Buffer.from("ffd8ff", "hex"))
        : bytes.toString("ascii", 0, 4) === "RIFF" &&
          bytes.toString("ascii", 8, 12) === "WEBP";
  if (!valid || bytes.length > maxImage || bytes.toString("base64") !== encoded)
    throw new Error("A screenshot contains invalid raster data.");
  return { type: type === "jpeg" ? "jpg" : type, bytes };
}

function htmlPreview(html, css = "") {
  const policy =
    "default-src 'none'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'";
  const markup = html.replace(
    /<(\/?)q-import-(html|body)(?=[\s/>])/gi,
    "<$1$2",
  );
  const source =
    `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${policy}">` +
    `<style>${css.replace(/<\/style/gi, "\\3c /style")}</style><body inert>${markup}`;
  const srcdoc = source.replaceAll("&", "&amp;").replaceAll('"', "&quot;");
  // Bundles can come from anywhere. The iframe blocks scripts, forms,
  // popups and top-level navigation even if the input is not sanitized.
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${policy}; frame-src about:"><title>Screen preview</title><style>body{margin:0}iframe{display:block;border:0;width:100%;height:100vh}</style><iframe sandbox title="Screen preview" srcdoc="${srcdoc}"></iframe></html>\n`;
}

async function extract(args) {
  let input;
  let dir;
  let out;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--dir" || arg === "--out") {
      const value = args[++i];
      if (!value || value.startsWith("--")) throw new Error(usage);
      if (arg === "--dir" && !dir) dir = resolve(value);
      else if (arg === "--out" && !out) out = value;
      else throw new Error(usage);
    } else if (!input && !arg.startsWith("-")) input = resolve(arg);
    else throw new Error(usage);
  }
  if (dir && input)
    throw new Error("Pass either a profile path or --dir, not both.");
  if (dir && !(await info(dir))?.isDirectory())
    throw new Error(`Not a directory: ${dir}`);
  const path =
    input && !(await info(input))?.isDirectory()
      ? input
      : await discover(input ?? dir ?? process.cwd());
  const profile = await readBundle(path);
  const map = (value) =>
    !!value && typeof value === "object" && !Array.isArray(value);
  if (
    profile?.format !== "quirk-design/1" ||
    typeof profile.name !== "string" ||
    !map(profile.style) ||
    !map(profile.tokens?.light) ||
    !map(profile.tokens?.dark) ||
    !map(profile.overrides) ||
    !map(profile.components) ||
    !map(profile.compositions) ||
    !Array.isArray(profile.interactions) ||
    !Array.isArray(profile.locks) ||
    !Array.isArray(profile.screens) ||
    profile.screens.length > 64 ||
    typeof profile.css !== "string" ||
    typeof profile.instructions !== "string"
  ) {
    throw new Error("Expected a Quirk Design profile (quirk-design/1).");
  }
  const constraints = profile.constraints ?? {
    effectiveLocks: profile.locks,
    childLocks: profile.locks,
  };
  const lockList = (value) =>
    Array.isArray(value) && value.every((field) => typeof field === "string");
  if (
    !map(constraints) ||
    !lockList(constraints.effectiveLocks) ||
    !lockList(constraints.childLocks)
  )
    throw new Error("The profile contains invalid constraints.");

  const files = new Map();
  const screens = profile.screens.map((screen, i) =>
    extractScreen(screen, `screen-${i + 1}`),
  );
  if (profile.reference !== undefined)
    screens.push(extractScreen(profile.reference, "reference"));

  function extractScreen(screen, basename) {
    if (
      !screen ||
      typeof screen.name !== "string" ||
      !Number.isSafeInteger(screen.width) ||
      !Number.isSafeInteger(screen.height) ||
      screen.width < 1 ||
      screen.height < 1
    )
      throw new Error("A reference screen has invalid metadata.");
    const { name, width, height } = screen;
    const entry = { name, width, height };
    if (screen.image != null) {
      const { type, bytes } = raster(screen.image);
      entry.file = `${basename}.${type}`;
      files.set(entry.file, bytes);
    }
    if (screen.html != null) {
      if (
        typeof screen.html !== "string" ||
        screen.html.length > 4 * MiB ||
        (screen.css != null &&
          (typeof screen.css !== "string" || screen.css.length > MiB))
      )
        throw new Error("A reference screen contains invalid HTML or CSS.");
      entry.html = `${basename}.html`;
      files.set(entry.html, htmlPreview(screen.html, screen.css ?? ""));
    }
    return entry;
  }
  for (const [name, value] of Object.entries({
    style: profile.style,
    tokens: profile.tokens,
    overrides: profile.overrides,
    components: profile.components,
    compositions: profile.compositions,
    interactions: profile.interactions,
    locks: profile.locks,
    constraints: {
      effectiveLocks: constraints.effectiveLocks,
      childLocks: constraints.childLocks,
    },
    screens,
  }))
    files.set(`${name}.json`, JSON.stringify(value, null, 2) + "\n");
  files.set("theme.css", profile.css);
  files.set(
    "AGENTS.md",
    [
      "# Working with this design profile",
      "Read `constraints.json` before proposing changes. Keep `effectiveLocks` fixed when adapting this profile and `childLocks` fixed when building user themes for the app.",
      "Use `style.json` as the resolved style. `overrides.json` shows local changes only. Read `tokens.json` for theme values and load `theme.css` after the Quirk UI stylesheet.",
      "Use `components.json` for widget settings, `compositions.json` for layouts, and `interactions.json` for interaction rules.",
      "Open `screens.json` to find screenshot and HTML preview files. Use them as visual references, not as app code.",
      profile.instructions.trim(),
    ].join("\n\n") + "\n",
  );
  const output = await destination(out ?? "profile-package");
  await save(output, files);
}

async function save(dir, files) {
  for (const name of files.keys()) {
    if (await info(join(dir, name)))
      throw new Error(`Output already exists: ${join(dir, name)}`);
  }
  for (const [name, data] of files) await write(dir, name, data);
  console.log(`Wrote ${files.size} files to ${dir}`);
}

const privateControls =
  "input:not([type=checkbox i], [type=radio i], [type=range i], [type=color i]), textarea, select, [contenteditable]:not([contenteditable=false i]), [role=textbox], [role=searchbox], iframe, object, embed";

// Executed in the page. Rebuild markup from an allowlist rather than trying to
// strip dangerous attributes out of copied HTML. No page scripts are exported.
function snapshot({ privateControls, limit }) {
  const allowed = new Set(
    "body div span p h1 h2 h3 h4 h5 h6 main nav header footer aside section article a label form button fieldset legend details summary ul ol li dl dt dd table caption colgroup col thead tbody tfoot tr th td strong b em i u s small code pre blockquote figure figcaption hr br img svg g path circle ellipse rect line polyline polygon text tspan".split(
      " ",
    ),
  );
  const omit = new Set(
    "script style link meta base template noscript iframe object embed canvas video audio source track".split(
      " ",
    ),
  );
  const svgTags = new Set(
    "svg g path circle ellipse rect line polyline polygon text tspan".split(
      " ",
    ),
  );
  const svgAttrs =
    "viewBox d x y x1 x2 y1 y2 cx cy r rx ry points width height transform preserveAspectRatio".split(
      " ",
    );
  const properties =
    "display position top left right bottom z-index box-sizing width height min-width min-height max-width max-height margin padding border border-radius border-collapse box-shadow outline background-color background-image background-size background-position background-repeat color font-family font-size font-weight font-style line-height letter-spacing text-align text-decoration text-transform text-indent white-space word-break overflow-wrap overflow vertical-align float clear grid-template-columns grid-template-rows grid-column grid-row grid-auto-flow flex-direction flex-wrap flex-grow flex-shrink flex-basis align-items align-self justify-content gap row-gap column-gap order list-style-type object-fit opacity transform transform-origin aspect-ratio color-scheme fill fill-opacity fill-rule stroke stroke-width stroke-opacity stroke-linecap stroke-linejoin stroke-dasharray".split(
      " ",
    );
  const xml = "http://www.w3.org/2000/svg";
  const escape = (text) =>
    text
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  const safe = (value) =>
    value.length <= 2048 &&
    !/[\\@]|(?:url|image-set|src|attr|paint|element)\s*\(/i.test(value);
  let remaining = limit - 512;
  let nodes = 0;
  function take(text) {
    // Count pessimistically for non-ASCII text, without allocating another copy.
    remaining -= text.length + (text.match(/[^\x00-\x7f]/g)?.length ?? 0) * 2;
    if (remaining < 0)
      throw new Error("The snapshot exceeds 1 MiB. Capture a smaller page.");
    return text;
  }
  function render(node, depth) {
    if (++nodes > 6000 || depth > 100)
      throw new Error(
        "The snapshot contains too many elements. Capture a smaller page.",
      );
    if (node.nodeType === Node.TEXT_NODE) return take(escape(node.textContent));
    if (!(node instanceof Element) || omit.has(node.localName)) return "";
    const computed = getComputedStyle(node);
    if (computed.display === "none" || computed.visibility === "hidden")
      return "";
    const redacted = node.matches(privateControls);
    const isSvg = node.namespaceURI === xml && svgTags.has(node.localName);
    const known =
      allowed.has(node.localName) && (!svgTags.has(node.localName) || isSvg);
    const tag =
      !redacted && known
        ? node.localName === "form"
          ? "div"
          : node.localName
        : "div";
    const props = [];
    for (const name of properties) {
      const value = computed.getPropertyValue(name);
      if (
        value &&
        safe(value) &&
        !(redacted && name.startsWith("background-image"))
      )
        props.push(`${name}:${value}`);
    }
    if (redacted) props.push("background-color:#727681");
    let attrs = props.length ? ` style="${escape(props.join(";"))}"` : "";
    if (isSvg) {
      for (const name of svgAttrs) {
        const value = node.getAttribute(name);
        if (value && /^[\d.eE+,\s()a-z-]+$/i.test(value) && value.length < 4096)
          attrs += ` ${name}="${escape(value)}"`;
      }
    }
    if (tag === "details" && node.open) attrs += " open";
    if (tag === "img")
      attrs += ` alt="${escape((node.getAttribute("alt") ?? "").slice(0, 256))}"`;
    if (!redacted && node instanceof HTMLInputElement) {
      if (node.type === "checkbox" || node.type === "radio")
        return take(
          `<input type="${node.type}" disabled${node.checked ? " checked" : ""}${attrs}>`,
        );
      if (node.type === "range" || node.type === "color")
        return take(`<input type="${node.type}" disabled${attrs}>`);
    }
    const start = take(`<${tag}${attrs}>`);
    if (["img", "col", "hr", "br"].includes(tag)) return start;
    const children = redacted
      ? ""
      : Array.from(node.childNodes, (child) => render(child, depth + 1)).join(
          "",
        );
    return start + children + take(`</${tag}>`);
  }
  return (
    '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'"><title>Captured screen</title></head>' +
    render(document.body, 0) +
    "</html>"
  );
}

async function capture(args) {
  if (args.length !== 2) throw new Error(usage);
  const url = new URL(args[0]);
  if (
    !["http:", "https:"].includes(url.protocol) ||
    !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) ||
    url.username ||
    url.password
  ) {
    throw new Error(
      "Capture requires an HTTP(S) loopback URL: localhost, 127.0.0.1, or [::1], without credentials.",
    );
  }
  const { chromium } = await import("@playwright/test");
  // The browser cannot reach either remote servers or other local ports.
  // Supply allowed responses ourselves rather than continuing browser requests
  // (which can follow redirects without re-running the route handler).
  const browser = await chromium.launch({
    proxy: { server: "http://127.0.0.1:1", bypass: "<-loopback>" },
    args: [
      "--disable-background-networking",
      "--force-webrtc-ip-handling-policy=disable_non_proxied_udp",
    ],
  });
  let files;
  try {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 1000 },
      reducedMotion: "reduce",
      serviceWorkers: "block",
      acceptDownloads: false,
    });
    await context.routeWebSocket("**/*", (socket) => socket.close());
    let count = 0;
    let total = 0;
    let resourceLimit;
    let navigationError;
    await context.route("**/*", async (route) => {
      const request = route.request();
      const target = new URL(request.url());
      const allowed =
        target.origin === url.origin &&
        ["GET", "HEAD"].includes(request.method());
      if (allowed && ++count > 256)
        resourceLimit ??= new Error(
          "The page exceeds the capture resource limit.",
        );
      if (!allowed || resourceLimit) {
        await route.abort("blockedbyclient");
        return;
      }
      try {
        const headers = await request.allHeaders();
        delete headers["accept-encoding"];
        // Pin the name to loopback rather than trusting the workstation's DNS.
        if (target.hostname === "localhost") {
          headers.host = target.host;
          target.hostname = "127.0.0.1";
        }
        const response = await fetch(target, {
          method: request.method(),
          headers,
          redirect: "manual",
          signal: AbortSignal.timeout(10000),
        });
        if (
          response.status >= 300 &&
          response.status < 400 &&
          response.headers.has("location")
        ) {
          await response.body?.cancel();
          throw new Error(
            "The server redirected this request. Pass the final loopback URL to capture it.",
          );
        }
        const chunks = [];
        let length = 0;
        if (response.body) {
          for await (const chunk of response.body) {
            length += chunk.byteLength;
            total += chunk.byteLength;
            if (length > 12 * MiB || total > 64 * MiB) {
              resourceLimit ??= new Error(
                "The page exceeds the capture resource limit.",
              );
              throw resourceLimit;
            }
            chunks.push(chunk);
          }
        }
        const outputHeaders = Object.fromEntries(response.headers);
        for (const key of [
          "content-encoding",
          "content-length",
          "transfer-encoding",
          "connection",
          "link",
          "refresh",
          "alt-svc",
        ])
          delete outputHeaders[key];
        await route.fulfill({
          status: response.status,
          headers: outputHeaders,
          body: Buffer.concat(chunks, length),
        });
      } catch (error) {
        if (request.isNavigationRequest()) navigationError = error;
        await route.abort("blockedbyclient");
      }
    });
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    const response = await page
      .goto(url.href, { waitUntil: "load", timeout: 15000 })
      .catch((error) => {
        throw navigationError ?? error;
      });
    if (resourceLimit) throw resourceLimit;
    if (!response?.ok() || new URL(page.url()).origin !== url.origin)
      throw new Error("The loopback page could not be loaded.");
    const html = await page.evaluate(snapshot, {
      privateControls,
      limit: maxHtml,
    });
    const png = await page.screenshot({
      type: "png",
      animations: "disabled",
      caret: "hide",
      mask: [page.locator(privateControls)],
      maskColor: "#727681",
      timeout: 10000,
    });
    if (resourceLimit) throw resourceLimit;
    if (Buffer.byteLength(html) > maxHtml || png.length > maxImage)
      throw new Error(
        "The capture exceeds the output size limit. Capture a smaller page.",
      );
    files = new Map([
      ["screen.html", html],
      ["screen.png", png],
    ]);
  } finally {
    await browser.close();
  }
  await save(await destination(args[1]), files);
}

try {
  const args = process.argv.slice(2);
  if (args[0] === "--help" || args[0] === "-h") console.log(usage);
  else if (args[0] === "capture") await capture(args.slice(1));
  else await extract(args);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
