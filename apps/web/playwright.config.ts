import { defineConfig, devices } from '@playwright/test';

const ci = Boolean(process.env['CI']);
const baseURL = 'http://localhost:4173';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: ci,
  retries: ci ? 1 : 0,
  reporter: ci ? 'github' : 'list',
  expect: { timeout: 12_000 },
  use: { baseURL, trace: 'on-first-retry' },
  projects: [
    {
      name: 'laptop',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 840 } },
    },
  ],
  webServer: {
    command: 'pnpm build && pnpm exec vite preview --port 4173 --strictPort',
    url: baseURL,
    reuseExistingServer: !ci,
  },
});
