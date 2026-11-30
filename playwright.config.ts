import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/e2e",
  workers: 1,
  timeout: 60_000,
  use: { baseURL: process.env.E2E_BASE_URL || "http://localhost:3100", channel: "chrome", headless: true },
  outputDir: "./test-results",
});
