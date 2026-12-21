import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "tests/e2e",
  outputDir: ".local/test-results",
  workers: 1,
  use: { baseURL: "http://localhost:3100", channel: "chrome" },
  webServer: {
    command:
      process.env.E2E_PREBUILT === "1"
        ? "node node_modules/next/dist/bin/next start --hostname localhost --port 3100"
        : "node node_modules/next/dist/bin/next dev --hostname localhost --port 3100",
    env: { BETTER_AUTH_URL: "http://localhost:3100" },
    url: "http://localhost:3100",
    reuseExistingServer: false,
    timeout: 120000,
  },
});
