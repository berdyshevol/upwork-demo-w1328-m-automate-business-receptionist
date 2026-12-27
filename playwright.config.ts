import { defineConfig, devices } from '@playwright/test';

const PORT = Number(process.env.DEMO_TEST_PORT) || 3000;
const BASE = `http://localhost:${PORT}`;

export default defineConfig({
  testDir: './tests',
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 2,
  retries: 0,
  use: { baseURL: BASE, trace: 'off' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `pnpm dev --port ${PORT}`,
    url: BASE,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
    env: { DEMO_LLM_URL: '' },
  },
});
