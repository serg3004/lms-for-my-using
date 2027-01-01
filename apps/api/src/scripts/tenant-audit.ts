import { PrismaClient } from '@prisma/client';

import { crossTenantReferences } from '../database/tenant-references.js';

/** Plan 28.17: a read-only report of records that point into another organization. Exit code 1 when there are any. */
const prisma = new PrismaClient();
try {
  const report = await crossTenantReferences(prisma);
  process.stdout.write(`${JSON.stringify(report)}\n`);
  if (report.found.length) process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
