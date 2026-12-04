import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "tests",
  projects: [
    { name: "integration", testMatch: "**/*.integration.spec.ts" },
    { name: "e2e", testMatch: "**/*.spec.ts", testIgnore: "**/*.integration.spec.ts" },
  ],
  timeout: 60000,
  use: {
    baseURL: "http://127.0.0.1:5174",
    launchOptions: { executablePath: process.env.CHROMIUM_PATH || undefined },
  },
  webServer: {
    command: "npm run dev -- --port 5174 --bypass-lock",
    env: { CHIBI_E2E: "1" },
    url: "http://127.0.0.1:5174",
    reuseExistingServer: false,
    timeout: 60000,
  },
});
