import { defineConfig, devices } from "@playwright/test";
export default defineConfig({
  testDir: "tests/browser",
  timeout: 30000,
  use: {
    baseURL: "http://localhost:5183",
    launchOptions: {
      executablePath: process.env.CHROMIUM_PATH,
    },
  },
  projects: [
    { name: "desktop", use: { viewport: { width: 1440, height: 960 } } },
    {
      name: "mobile",
      use: { ...devices["iPhone 13"], defaultBrowserType: "chromium" },
    },
  ],
  webServer: {
    command: "npm run dev:web -- --port 5183 --strictPort",
    url: "http://localhost:5183",
    reuseExistingServer: true,
  },
  reporter: "list",
});
