import { defineConfig, devices } from '@playwright/test';

// «Сверка с эталоном» (plan 28, step 28.0): the app on the demo data of the reference (`admin:mockup-seed`, organization `learnspace-demo`)
// is compared with the artifact «Управление обучением». It is a separate run: `pnpm test:parity`, CI job «Сверка с эталоном».
const ci = Boolean(process.env.CI);
const nodeEnvironment = process.env.NODE_ENV ?? 'test';
const databaseUrl = process.env.DATABASE_URL ?? 'postgresql://postgres:postgres@localhost:5432/lms';
const databaseName = decodeURIComponent(new URL(databaseUrl).pathname.replace(/^\//, ''));

if (nodeEnvironment === 'production') {
  throw new Error('The parity check seeds demo data and cannot run against a production environment');
}

if (!/^[a-zA-Z0-9_-]+$/.test(databaseName) || !/^[a-zA-Z0-9_-]+$/.test(nodeEnvironment)) {
  throw new Error('Parity seed confirmations contain unsupported characters');
}

const startApiCommand = [
  'pnpm --filter @lms/api build',
  `pnpm --filter @lms/api admin:mockup-seed --apply --confirm-environment=${nodeEnvironment} --confirm-database=${databaseName}`,
  'pnpm --filter @lms/api start:prod',
].join(' && ');

export default defineConfig({
  testDir: './parity-tests',
  // A window that opens is looked at three times in four theme modes, so one check is longer than the default 30 seconds.
  timeout: 120_000,
  outputDir: '../../test-results/parity',
  fullyParallel: true,
  forbidOnly: ci,
  retries: 0,
  workers: ci ? 2 : undefined,
  // A whole matrix in one run: the line reporter keeps the log short, the list of failures says what changed.
  reporter: ci ? [['line'], ['github']] : [['list']],
  use: {
    baseURL: 'http://127.0.0.1:5173',
    locale: 'ru-RU',
    colorScheme: 'light',
    screenshot: 'off',
    trace: 'off',
    video: 'off',
  },
  projects: [
    { name: 'parity', testMatch: /.*\.spec\.ts/, use: { ...devices['Desktop Chrome'] } },
  ],
  webServer: [
    {
      command: startApiCommand,
      url: 'http://127.0.0.1:3000/api/v1/health/live',
      reuseExistingServer: !ci,
      timeout: 180_000,
      env: {
        ...process.env,
        NODE_ENV: nodeEnvironment,
        DATABASE_URL: databaseUrl,
        JWT_SECRET: process.env.JWT_SECRET ?? 'local-e2e-jwt-secret-at-least-32-characters',
        // The browser clock of the run is fixed (`parity-tests/lib/page.ts`); the API follows it, so «overdue», «last 30 days» and «in N days» give the numbers of the reference.
        LMS_FIXED_NOW: '2026-12-15T09:00:00Z',
      },
    },
    {
      command: 'pnpm --filter @lms/web dev --host 127.0.0.1',
      url: 'http://127.0.0.1:5173/login',
      reuseExistingServer: !ci,
      timeout: 120_000,
    },
  ],
});
