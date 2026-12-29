// Packs the four publishable packages into artifacts/ via `pnpm pack`
// (local tarballs only, nothing published). Builds first when dist output
// is missing; pass --build to force a fresh build. Invoked as `pnpm pack:local`.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "./build.mjs";

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const PACKAGES = ["core", "css", "ui", "vanilla"];
const EXPECTED = [
  "core/dist/index.js",
  "css/dist/quirk.css",
  "ui/dist/index.js",
  "ui/dist/styles.css",
  "vanilla/dist/index.js",
  "vanilla/dist/quirk.js",
  "vanilla/dist/quirk.css",
];

export async function pack({ forceBuild = false } = {}) {
  if (forceBuild || EXPECTED.some((p) => !existsSync(join(ROOT, p))))
    await build();

  const dest = join(ROOT, "artifacts");
  mkdirSync(dest, { recursive: true });
  for (const f of readdirSync(dest))
    if (f.endsWith(".tgz")) rmSync(join(dest, f));

  for (const pkg of PACKAGES) {
    const r = spawnSync("pnpm", ["pack", "--pack-destination", dest], {
      cwd: join(ROOT, pkg),
      stdio: "inherit",
    });
    if (r.error)
      throw new Error(
        `pnpm pack failed to start for ${pkg}: ${r.error.message}`,
      );
    if (r.status !== 0)
      throw new Error(`pnpm pack exited with ${r.status} for ${pkg}`);
  }

  const archives = readdirSync(dest)
    .filter((f) => f.endsWith(".tgz"))
    .sort();
  if (archives.length !== PACKAGES.length) {
    throw new Error(
      `Expected ${PACKAGES.length} archives in artifacts/, found ${archives.length}: ${archives.join(", ") || "(none)"}`,
    );
  }
  console.log(
    `Packed ${archives.length} artifacts:\n${archives.map((f) => `  artifacts/${f}`).join("\n")}`,
  );
  return archives;
}

const isMain =
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (isMain) {
  pack({ forceBuild: process.argv.includes("--build") }).catch((e) => {
    console.error(e?.message ?? e);
    process.exit(1);
  });
}
