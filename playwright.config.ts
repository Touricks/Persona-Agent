import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/e2e",
  timeout: 30_000,
  expect: {
    timeout: 5_000
  },
  use: {
    baseURL: "http://127.0.0.1:3100",
    trace: "retain-on-failure"
  },
  webServer: [
    {
      command: "pnpm --filter @persona-agent/api dev",
      url: "http://127.0.0.1:8787/health",
      reuseExistingServer: true,
      timeout: 60_000
    },
    {
      command: "NEXT_PUBLIC_API_BASE_URL=http://127.0.0.1:8787 pnpm --dir apps/web exec next dev -H 127.0.0.1 -p 3100",
      url: "http://127.0.0.1:3100",
      reuseExistingServer: true,
      timeout: 60_000
    }
  ],
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] }
    }
  ]
});
