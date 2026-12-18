import { defineConfig } from "@playwright/test";
const baseURL = "http://127.0.0.1:4173";
export default defineConfig({
  testDir: "apps/playground/e2e",
  use: { baseURL, launchOptions: { executablePath: process.env.CHROMIUM_PATH } },
  webServer: {
    command: "pnpm --filter @memoria/playground dev --host 127.0.0.1 --port 4173 --strictPort",
    url: baseURL,
  },
});
