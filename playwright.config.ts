import { defineConfig, devices } from "@playwright/test"
import { APP_URL } from "./playwright/ports.mjs"

export default defineConfig({
  testDir: "./playwright/tests",
  forbidOnly: !!process.env.CI,
  // A retry that passes is still reported as flaky
  retries: process.env.CI ? 1 : 0,
  // One at a time: the tests share a database, and it only handles one connection at once
  workers: 1,
  reporter: process.env.CI
    ? [["github"], ["list"], ["html", { open: "never" }]]
    : [["list"], ["html", { open: "on-failure" }]],
  use: {
    baseURL: APP_URL,
    trace: "retain-on-failure",
  },
  projects: [
    { name: "desktop", testIgnore: "**/phone.spec.ts", use: { ...devices["Desktop Chrome"] } },
    { name: "phone", testMatch: "**/phone.spec.ts", use: { ...devices["Pixel 7"] } },
  ],
  webServer: {
    // Builds the site and starts it with a throwaway database, photo store and mail server
    command: "node playwright/server.mjs",
    url: `${APP_URL}/login`,
    timeout: 180_000,
    // Never reuse whatever is on the port: the tests need their own database
    reuseExistingServer: false,
    gracefulShutdown: { signal: "SIGTERM", timeout: 5_000 },
  },
})
