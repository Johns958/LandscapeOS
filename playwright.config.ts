import { defineConfig, devices } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

function loadLocalEnvFile(fileName: string): void {
  const filePath = resolve(process.cwd(), fileName);
  if (!existsSync(filePath)) return;

  const content = readFileSync(filePath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const separator = line.indexOf('=');
    if (separator <= 0) continue;
    const key = line.slice(0, separator).trim();
    const value = line.slice(separator + 1).trim().replace(/^['\"]|['\"]$/g, '');
    if (!process.env[key]) {
      process.env[key] = value;
    }
  }
}

loadLocalEnvFile('.env.e2e.local');

const PRODUCTION_PROJECT_REF = 'seotisgafytmjdddxvrj';
const E2E_SERVER_PORT = 3201;
const e2eSupabaseUrl = process.env.E2E_SUPABASE_URL;
const e2eSupabasePublishableKey = process.env.E2E_SUPABASE_PUBLISHABLE_KEY;

if (!e2eSupabaseUrl) {
  throw new Error('Playwright blocked: missing E2E_SUPABASE_URL for disposable test project.');
}

if (!e2eSupabasePublishableKey) {
  throw new Error('Playwright blocked: missing E2E_SUPABASE_PUBLISHABLE_KEY for disposable test project.');
}

if (e2eSupabaseUrl.toLowerCase().includes(PRODUCTION_PROJECT_REF)) {
  throw new Error(`Playwright blocked: E2E_SUPABASE_URL points to protected production project ${PRODUCTION_PROJECT_REF}.`);
}

const e2eProjectRef = new URL(e2eSupabaseUrl).hostname.split('.')[0];
const e2eHost = new URL(e2eSupabaseUrl).hostname;
const maskedProjectRef = `${e2eProjectRef.slice(0, 4)}***${e2eProjectRef.slice(-4)}`;
const isNonProduction = e2eProjectRef !== PRODUCTION_PROJECT_REF;
console.log(`[playwright guard] host=${e2eHost} project=${maskedProjectRef} nonProduction=${isNonProduction}`);

/**
 * Read environment variables from file.
 * https://github.com/motdotla/dotenv
 */
// import dotenv from 'dotenv';
// import path from 'path';
// dotenv.config({ path: path.resolve(__dirname, '.env') });

/**
 * See https://playwright.dev/docs/test-configuration.
 */
export default defineConfig({
  testDir: './e2e',
  /* Run tests in files in parallel */
  fullyParallel: true,
  /* Fail the build on CI if you accidentally left test.only in the source code. */
  forbidOnly: !!process.env.CI,
  /* Retry on CI only */
  retries: process.env.CI ? 2 : 0,
  /* Opt out of parallel tests on CI. */
  workers: process.env.CI ? 1 : undefined,
  /* Reporter to use. See https://playwright.dev/docs/test-reporters */
  reporter: 'html',
  /* Shared settings for all the projects below. See https://playwright.dev/docs/api/class-testoptions. */
  use: {
    /* Base URL to use in actions like `await page.goto('')`. */
    baseURL: `http://localhost:${E2E_SERVER_PORT}`,

    /* Collect trace when retrying the failed test. See https://playwright.dev/docs/trace-viewer */
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },

  /* Configure projects for major browsers */
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },

    {
      name: 'firefox',
      use: { ...devices['Desktop Firefox'] },
    },

    {
      name: 'webkit',
      use: { ...devices['Desktop Safari'] },
    },

    /* Test against mobile viewports. */
    // {
    //   name: 'Mobile Chrome',
    //   use: { ...devices['Pixel 5'] },
    // },
    // {
    //   name: 'Mobile Safari',
    //   use: { ...devices['iPhone 12'] },
    // },

    /* Test against branded browsers. */
    // {
    //   name: 'Microsoft Edge',
    //   use: { ...devices['Desktop Edge'], channel: 'msedge' },
    // },
    // {
    //   name: 'Google Chrome',
    //   use: { ...devices['Desktop Chrome'], channel: 'chrome' },
    // },
  ],

  /* Run your local dev server before starting the tests */
  webServer: {
    command: `powershell.exe -NoProfile -Command "node ./node_modules/next/dist/bin/next build --webpack; node ./node_modules/next/dist/bin/next start --port ${E2E_SERVER_PORT}"`,
    url: `http://localhost:${E2E_SERVER_PORT}`,
    timeout: 180 * 1000,
    reuseExistingServer: false,
    env: {
      ...process.env,
      NODE_ENV: 'production',
      NEXT_PUBLIC_SUPABASE_URL: e2eSupabaseUrl,
      SUPABASE_URL: e2eSupabaseUrl,
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: e2eSupabasePublishableKey,
      SUPABASE_SERVICE_ROLE_KEY: process.env.E2E_SUPABASE_SERVICE_ROLE_KEY ?? '',
      SUPABASE_JWT_CLOCK_SKEW_SECONDS: process.env.E2E_SUPABASE_JWT_CLOCK_SKEW_SECONDS ?? '120',
    },
  },
});
