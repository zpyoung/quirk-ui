import { defineConfig, devices } from "@playwright/test";
import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

function localChromiumInstalled(): boolean {
  const envRoot = process.env.PLAYWRIGHT_BROWSERS_PATH;
  const fallback =
    process.platform === "darwin"
      ? join(homedir(), "Library", "Caches", "ms-playwright")
      : process.platform === "win32"
        ? join(homedir(), "AppData", "Local", "ms-playwright")
        : join(homedir(), ".cache", "ms-playwright");
  const root = envRoot ? envRoot : fallback;
  if (!existsSync(root)) return false;
  try {
    return readdirSync(root).some((entry) => entry.startsWith("chromium"));
  } catch {
    return false;
  }
}

const requestedChannel =
  process.env.QUIRK_PLAYWRIGHT_CHANNEL ?? process.env.PLAYWRIGHT_CHANNEL;
const channel = requestedChannel
  ? requestedChannel
  : localChromiumInstalled()
    ? undefined
    : "chrome";

const browserUse = {
  ...devices["Desktop Chrome"],
  channel: channel as string | undefined,
};

export default defineConfig({
  testDir: "./tests",
  testMatch: /.*\.(spec|test)\.(ts|tsx)$/,
  timeout: 30_000,
  expect: { timeout: 5_000 },
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  // Bounded in CI for the parity matrix. The release project below is
  // capped at one worker regardless, so its per-worker memoized isolated
  // consumer installs/builds are never repeated in parallel.
  workers: process.env.CI ? 2 : undefined,
  reporter: process.env.CI
    ? [["list"], ["html", { outputFolder: "playwright-report", open: "never" }]]
    : "list",
  outputDir: "test-results",
  use: {
    baseURL: "http://127.0.0.1:4173",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
    actionTimeout: 10_000,
    navigationTimeout: 15_000,
  },
  projects: [
    {
      name: "chromium",
      // release.spec.ts runs in the single-worker "release" project below
      // (and as its own CI step), never as part of the parallel matrix.
      testIgnore: "**/release.spec.ts",
      use: browserUse,
    },
    {
      name: "release",
      testMatch: "**/release.spec.ts",
      // Serial equivalent of a serial describe: one worker, no
      // fullyParallel fan-out, so the isolated-consumer pnpm
      // installs/builds memoized in tests/release.spec.ts run exactly once.
      workers: 1,
      fullyParallel: false,
      // Isolated-consumer install/build inside the browser tests needs
      // the same headroom scripts/release.mjs passes via --timeout.
      timeout: 900_000,
      use: browserUse,
    },
  ],
  webServer: {
    command: "pnpm exec vite --host 127.0.0.1 --port 4173",
    url: "http://127.0.0.1:4173/tests/fixture.html",
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
