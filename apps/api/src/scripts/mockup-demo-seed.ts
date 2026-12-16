import { pathToFileURL } from 'node:url';

import { Prisma, PrismaClient } from '@prisma/client';

import { getSafeDatabaseTarget, parseAdminDemoSeedArgs } from './admin-demo-seed.js';

// Loads the demo dataset of the admin mockup into its own organization
// (`learnspace-demo`). Same safety flags as admin-demo-seed: without --apply it
// only reports; with --apply it needs the environment and database names.
// The dataset is never loaded by the app itself, only by this command.

const TRANSACTION_TIMEOUT_MS = 120_000;

type MockupSeedModule = {
  seedMockupDemo(prisma: Prisma.TransactionClient): Promise<void>;
  mockupDemoCounts(): Record<string, number>;
  MOCKUP_DEMO_ORG_SLUG: string;
};

async function loadSeed(): Promise<MockupSeedModule> {
  const url = new URL('../../prisma/mockup-demo-seed.mjs', import.meta.url).href;
  return await import(url) as MockupSeedModule;
}

function sanitizeError(message: string): string {
  return message
    .replace(/postgres(?:ql)?:\/\/[^\s]+/gi, 'DATABASE_URL_REDACTED')
    .replace(/password\s*[:=]\s*[^\s]+/gi, 'password=REDACTED')
    .trim();
}

export async function runMockupDemoSeed(
  args: string[],
  prisma = new PrismaClient(),
  environment = process.env.NODE_ENV || 'development',
  databaseUrl = process.env.DATABASE_URL,
): Promise<void> {
  try {
    const options = parseAdminDemoSeedArgs(args);
    const target = getSafeDatabaseTarget(databaseUrl, environment);
    if (target.environment === 'production' && !options.allowDemoEnvironment) {
      throw new Error('Mockup demo seed is disabled in production. Pass --allow-demo-environment only for a demo-only deployment.');
    }
    const seed = await loadSeed();
    const existing = await prisma.organization.findUnique({ where: { slug: seed.MOCKUP_DEMO_ORG_SLUG }, select: { id: true } });
    console.log(JSON.stringify({ target, mode: options.apply ? 'apply' : 'dry-run', present: existing !== null, expected: seed.mockupDemoCounts() }));
    if (!options.apply) {
      return;
    }
    if (options.confirmedEnvironment !== target.environment) {
      throw new Error(`Apply requires --confirm-environment=${target.environment}`);
    }
    if (options.confirmedDatabase !== target.database) {
      throw new Error(`Apply requires --confirm-database=${target.database}`);
    }
    await prisma.$transaction(async (transaction) => {
      await seed.seedMockupDemo(transaction);
    }, { maxWait: TRANSACTION_TIMEOUT_MS, timeout: TRANSACTION_TIMEOUT_MS });
    console.log(JSON.stringify({ mode: 'apply', status: 'complete' }));
  } finally {
    await prisma.$disconnect();
  }
}

const isDirectRun = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isDirectRun) {
  runMockupDemoSeed(process.argv.slice(2)).catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`Mockup demo seed failed: ${sanitizeError(message)}`);
    process.exitCode = 1;
  });
}
