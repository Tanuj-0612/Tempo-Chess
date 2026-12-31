import { defineConfig } from "@playwright/test";
const local = "http://127.0.0.1:8766";
export default defineConfig({
  testDir: "./tests",
  workers: 1,
  timeout: 65000,
  webServer: {
    command:
      ".venv/bin/python -m uvicorn server:app --host 127.0.0.1 --port 8766 --no-access-log",
    url: local,
    gracefulShutdown: { signal: "SIGTERM", timeout: 8000 },
  },
  use: {
    baseURL: local,
    channel: "chrome",
    viewport: { width: 1360, height: 930 },
  },
});
