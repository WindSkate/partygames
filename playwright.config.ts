import { defineConfig } from '@playwright/test';

/**
 * End-to-end tests drive a real screen and phones in Chromium.
 * Needs the infrastructure (`npm run infra:up`); the dev servers start
 * automatically unless already running. E2E_BASE_URL points at another stack.
 */
export default defineConfig({
  testDir: 'tests/e2e',
  testMatch: '**/*.e2e.ts',
  timeout: 180_000,
  expect: { timeout: 20_000 },
  fullyParallel: false,
  // Tests share one database and one set of game services; run them one at a time.
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:5173',
    trace: 'retain-on-failure',
  },
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: 'npm run dev',
        url: 'http://localhost:5173',
        reuseExistingServer: true,
        timeout: 60_000,
      },
});
