import { defineConfig } from "vite";

export default defineConfig({
  publicDir: false,
  build: {
    outDir: "dist/ui",
    lib: { entry: "ui/index.ts", formats: ["es"], fileName: "index" },
    rollupOptions: {
      external: ["react", "react/jsx-runtime", "lucide-react"],
      output: { banner: '"use client";' },
    },
  },
});
