import { defineConfig, devices } from '@playwright/test';

/** Runs against an installed system, see infra/scripts/check.sh. */
export default defineConfig({
  testDir: './e2e-cluster',
  reporter: process.env['CI'] ? 'github' : 'list',
  expect: { timeout: 12_000 },
  use: {
    ...devices['Desktop Chrome'],
    baseURL: process.env['BASE_URL'] ?? 'http://obdeck.localhost:8080',
  },
});
