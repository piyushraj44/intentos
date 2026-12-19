import { defineConfig } from "@playwright/test";

const PORT = 5311;

export default defineConfig({
  testDir: "e2e",
  timeout: 180_000,
  expect: { timeout: 20_000 },
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    channel: "chrome",
    headless: false,
    viewport: null,
    launchOptions: { args: ["--window-size=1440,960"] },
    acceptDownloads: true,
  },
  webServer: {
    command: `rm -rf /tmp/intentos-e2e-data && INTENTOS_PORT=${PORT} INTENTOS_DATA_DIR=/tmp/intentos-e2e-data INTENTOS_VOICE_URL=off INTENTOS_OLLAMA_URL=http://127.0.0.1:5319 npx tsx src/server/main.ts`,
    url: `http://127.0.0.1:${PORT}/api/status`,
    reuseExistingServer: false,
    timeout: 30_000,
  },
});
