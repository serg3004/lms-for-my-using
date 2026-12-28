import type { Prisma } from '@prisma/client';

/**
 * Stage 28.10: an administrator may give one person more attempts of a test than the test allows. Every reader of
 * `maxAttempts` for a person adds these.
 */
type Reader = { assessmentAttemptGrant: Pick<Prisma.TransactionClient['assessmentAttemptGrant'], 'count' | 'groupBy'> };

export function extraAttempts(db: Reader, organizationId: string, assessmentId: string, userId: string) {
  return db.assessmentAttemptGrant.count({ where: { organizationId, assessmentId, userId } });
}

/** The extra attempts of the person who made an attempt; none when the test has no limit. */
export async function grantedFor(db: Reader, organizationId: string, attempt: { assessmentId: string; userId: string }, maxAttempts: number | null | undefined) {
  return maxAttempts ? extraAttempts(db, organizationId, attempt.assessmentId, attempt.userId) : 0;
}

/** The limit of the test plus the extra attempts of this person; the grants are read only when the limit itself is used up. */
export async function limitReached(db: Reader, used: number, maxAttempts: number, who: { organizationId: string; assessmentId: string; userId: string }) {
  return used >= maxAttempts && used >= maxAttempts + await extraAttempts(db, who.organizationId, who.assessmentId, who.userId);
}

export type AttemptViewer = { id: string; organizationId: string; roles: readonly string[] };

/** A learner sees the limit that applies to them; authors see the test as it is. */
export async function withViewerLimit<T extends { maxAttempts: number | null }>(db: Reader, assessmentId: string, test: T, viewer: AttemptViewer): Promise<T> {
  if (!test.maxAttempts || viewer.roles.includes('admin') || viewer.roles.includes('instructor')) return test;
  return { ...test, maxAttempts: test.maxAttempts + await extraAttempts(db, viewer.organizationId, assessmentId, viewer.id) };
}

/** How many extra attempts the person has, by test. */
export async function extraAttemptsByAssessment(db: Reader, organizationId: string, userId: string) {
  const rows = await db.assessmentAttemptGrant.groupBy({ by: ['assessmentId'], where: { organizationId, userId }, _count: { _all: true } });
  return new Map(rows.map((row) => [row.assessmentId, row._count._all]));
}

export const withExtraAttempts = <T extends number | null | undefined>(maxAttempts: T, extra: number) =>
  (typeof maxAttempts === 'number' ? maxAttempts + extra : maxAttempts) as T;

/** The frozen settings of a test with the limit raised by the extra attempts. */
export const withRaisedLimit = <T extends { maxAttempts?: number | null }>(test: T, extra: number): T =>
  (test.maxAttempts === undefined ? test : { ...test, maxAttempts: withExtraAttempts(test.maxAttempts, extra) });

type LimitedBlock = { question?: { assessment?: { id: string; maxAttempts: number | null } | null } | null };

/** The frozen content of a longread with its test limits raised for this person. */
export async function raisedSnapshot<T extends { chapters: readonly { blocks: readonly LimitedBlock[] }[] }>(db: Reader, actor: { id: string; organizationId: string }, snapshot: T) {
  await raiseBlockLimits(db, actor.organizationId, actor.id, snapshot.chapters.flatMap((chapter) => chapter.blocks));
  return snapshot;
}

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
