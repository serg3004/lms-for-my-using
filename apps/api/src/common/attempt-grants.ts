import type { Prisma } from '@prisma/client';

/**
 * Stage 28.10: an administrator may give one person more attempts of a test than the test allows. Every reader of
 * `maxAttempts` for a person adds these.
 */
type Reader = { assessmentAttemptGrant: Pick<Prisma.TransactionClient['assessmentAttemptGrant'], 'count' | 'groupBy'> };

export function extraAttempts(db: Reader, organizationId: string, assessmentId: string, userId: string) {
  return db.assessmentAttemptGrant.count({ where: { organizationId, assessmentId, userId } });
}

/** How many extra attempts the person has, by test. */
export async function extraAttemptsByAssessment(db: Reader, organizationId: string, userId: string) {
  const rows = await db.assessmentAttemptGrant.groupBy({ by: ['assessmentId'], where: { organizationId, userId }, _count: { _all: true } });
  return new Map(rows.map((row) => [row.assessmentId, row._count._all]));
}

export const withExtraAttempts = <T extends number | null | undefined>(maxAttempts: T, extra: number) =>
  (typeof maxAttempts === 'number' ? maxAttempts + extra : maxAttempts) as T;

type LimitedBlock = { question?: { assessment?: { id: string; maxAttempts: number | null } | null } | null };

/** The test limits frozen inside a longread, raised for this person. The blocks are changed in place. */
export async function raiseBlockLimits(db: Reader, organizationId: string, userId: string, blocks: readonly LimitedBlock[]) {
  const tests = blocks.flatMap((block) => typeof block.question?.assessment?.maxAttempts === 'number' ? [block.question.assessment] : []);
  if (tests.length === 0) return;
  const extra = await extraAttemptsByAssessment(db, organizationId, userId);
  if (extra.size === 0) return;
  for (const block of blocks) {
    const test = block.question?.assessment;
    if (test && extra.has(test.id)) block.question!.assessment = { ...test, maxAttempts: withExtraAttempts(test.maxAttempts, extra.get(test.id)!) };
  }
}
