import { copyFileSync, existsSync, mkdirSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";

const rootDir = fileURLToPath(new URL(".", import.meta.url));

// Compiled package output (css/ui/vanilla dist) is generated before the
// playground build (`pnpm build:ui`). The fixture page links the compiled
// stylesheet by its repo path (/css/dist/quirk.css) and static consumers
// load /vanilla/dist/quirk.js, so copy those trees into dist/ unchanged
// (fonts and lazy chunks keep their relative locations) for `vite preview`.
const STATIC_TREES = ["css/dist", "ui/dist", "vanilla/dist"] as const;

function copyTree(src: string, dest: string): void {
  mkdirSync(dest, { recursive: true });
  for (const entry of readdirSync(src, { withFileTypes: true })) {
    if (entry.name.endsWith(".d.ts")) continue;
    const from = join(src, entry.name);
    const to = join(dest, entry.name);
    if (entry.isDirectory()) copyTree(from, to);
    else if (entry.isFile()) {
      mkdirSync(dirname(to), { recursive: true });
      copyFileSync(from, to);
    }
  }
}

function compiledAssets(): Plugin {
  return {
    name: "quirk-compiled-assets",
    writeBundle(options) {
      const outDir = options.dir ?? join(rootDir, "dist");
      for (const tree of STATIC_TREES) {
        const src = join(rootDir, tree);
        if (existsSync(src)) copyTree(src, join(outDir, tree));
      }
    },
  };
}

export default defineConfig({
  plugins: [compiledAssets()],
  server: { host: "127.0.0.1", port: 4173 },
  preview: { host: "127.0.0.1", port: 4173 },
  build: {
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL("index.html", import.meta.url)),
        fixture: fileURLToPath(new URL("tests/fixture.html", import.meta.url)),
        labPreview: fileURLToPath(new URL("lab/preview.html", import.meta.url)),
      },
    },
  },
});
