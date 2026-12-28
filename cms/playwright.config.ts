import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "tests",
  testMatch: "**/*.spec.ts",
  use: { launchOptions: { executablePath: process.env.CHROMIUM_PATH } },
});
