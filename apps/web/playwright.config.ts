import { defineConfig, devices } from '@playwright/test';
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore - plain ESM config module
import { E2E } from './e2e/env.mjs';

/**
 * Browser end-to-end tests. Runs the real web app (production build) against the real API and
 * an in-memory Postgres, with a local stand-in for Supabase Auth. Uses the installed Chrome by
 * default (PW_CHANNEL=chrome); set PW_CHANNEL= to use Playwright's bundled Chromium (CI).
 */
const channel = process.env.PW_CHANNEL ?? 'chrome';
const webEnv = {
  NEXT_PUBLIC_SUPABASE_URL: E2E.authUrl,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: 'e2e-anon-key',
  NEXT_PUBLIC_SITE_URL: E2E.webUrl,
  API_URL: E2E.apiUrl,
  NEXT_DIST_DIR: '.next-e2e',
};

export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: E2E.webUrl,
    trace: 'retain-on-failure',
    ...devices['Desktop Chrome'],
    ...(channel ? { channel } : {}),
  },
  webServer: [
    {
      command: 'node e2e/stack.mjs',
      url: `${E2E.apiUrl}/api/v1/health`,
      timeout: 120_000,
      reuseExistingServer: false,
      stdout: 'ignore',
      stderr: 'pipe',
    },
    {
      command: `npx next build && npx next start --hostname 127.0.0.1 --port ${E2E.webPort}`,
      url: E2E.webUrl,
      timeout: 300_000,
      reuseExistingServer: false,
      env: webEnv,
      stdout: 'ignore',
      stderr: 'pipe',
    },
  ],
});
