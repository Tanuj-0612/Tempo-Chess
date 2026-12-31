import { defineConfig } from "@playwright/test";
const local = "http://127.0.0.1:8766";
export default defineConfig({
  testDir: "./tests",
  testMatch: "**/*.spec.ts",
  workers: 1,
  timeout: 65000,
  webServer: {
    command: "node scripts/static.mjs",
    url: local,
    gracefulShutdown: { signal: "SIGTERM", timeout: 8000 },
  },
  use: {
    baseURL: local,
    channel: "chrome",
    viewport: { width: 1360, height: 930 },
  },
});
