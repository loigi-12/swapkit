import { defineConfig } from "@playwright/test";

// Uses the Chrome already installed on the machine, so no browser download is needed.
export default defineConfig({
  testDir: "test/e2e",
  timeout: 15_000,
  fullyParallel: true,
  reporter: "list",
  use: { channel: "chrome", headless: true },
});
