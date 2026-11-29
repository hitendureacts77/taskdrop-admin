import path from 'node:path';
import { defineConfig, devices } from '@playwright/test';

/**
 * Admin v2 two-way tests (STAGING only). Run: npx playwright test -c e2e/v2
 * Needs: a production build with NEXT_PUBLIC_ADMIN_V2=on (npm run build), and the customer web
 * export in CUSTOMER_EXPORT_DIR. Both servers are started here unless already running.
 * See e2e/v2/README.md.
 */
const exportDir = process.env.CUSTOMER_EXPORT_DIR;
/** Ports: set ADMIN_V2_URL / CUSTOMER_V2_URL (e.g. http://localhost:3041) when 3001 / 8131 are taken. */
const adminUrl = process.env.ADMIN_V2_URL || 'http://localhost:3001';
const customerUrl = process.env.CUSTOMER_V2_URL || 'http://localhost:8131';
const adminPort = new URL(adminUrl).port || '3001';
const customerPort = new URL(customerUrl).port || '8131';

export default defineConfig({
  testDir: path.join(__dirname, 'specs'),
  testMatch: /\.e2e\.ts$/,
  outputDir: path.join(__dirname, 'test-results'),
  globalSetup: path.join(__dirname, 'global-setup.ts'),
  timeout: 600_000,
  expect: { timeout: 20_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list'], ['json', { outputFile: path.join(__dirname, 'test-results', 'results.json') }]],
  use: { trace: 'off', actionTimeout: 20_000, navigationTimeout: 60_000 },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: `npx next start --port ${adminPort}`,
      cwd: path.join(__dirname, '..', '..'),
      url: `${adminUrl}/login`,
      reuseExistingServer: true,
      timeout: 120_000,
    },
    ...(exportDir
      ? [{ command: `node e2e/v2/serve-customer.mjs "${exportDir}" ${customerPort}`, cwd: path.join(__dirname, '..', '..'), url: customerUrl, reuseExistingServer: true, timeout: 30_000 }]
      : []),
  ],
});
