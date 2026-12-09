import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./tests/built",
  outputDir: "test-results/built",
  fullyParallel: true,
  workers: 2,
  use: { baseURL: "http://127.0.0.1:4173", trace: "retain-on-failure" },
  projects: [
    { name: "built-chromium", use: { browserName: "chromium" } },
    { name: "built-webkit", use: { browserName: "webkit" } },
  ],
  webServer: {
    command:
      "node scripts/build-test-app.mjs && vite preview --host 127.0.0.1 --port 4173 --strictPort --outDir .bundle-test-dist",
    url: "http://127.0.0.1:4173",
    reuseExistingServer: false,
    timeout: 120000,
  },
});
