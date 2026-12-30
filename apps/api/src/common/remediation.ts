import type { Prisma } from '@prisma/client';
import { z } from 'zod';

/** Plan 28.11 (1): a mistake in a test or a check gives the person the lesson about it; the repeat follows the reading. */
const DAY_MS = 24 * 60 * 60 * 1000;

export const REMEDIAL_DUE_DAYS = 7;

/** The setting of a test: one lesson for any mistake, and lessons of its own for single topics of questions. */
export const testRemedialSchema = z.object({
  longreadId: z.guid().nullable().default(null),
  topics: z.record(z.string().min(1).max(100), z.guid()).default({}),
  dueDays: z.number().int().min(1).max(365).default(REMEDIAL_DUE_DAYS),
  recheck: z.boolean().default(true),
}).strict();

export type MistakeSource = {
  organizationId: string; userId: string; sourceId: string; assessmentId?: string; checklistId?: string; recheck: boolean;
};

/** A lesson already finished before the mistake is opened again, so that it is really read; the old result is kept in the history. */
async function reopenReading(tx: Prisma.TransactionClient, organizationId: string, userId: string, longreadId: string) {
  const row = await tx.longreadReading.findFirst({
    where: { organizationId, userId, longreadId, status: 'completed' },
    select: { id: true, score: true, completedAt: true, longreadRevision: { select: { number: true } } },
  });
  if (!row) return;
  await tx.longreadProgressReset.create({ data: {
    organizationId, userId, longreadId,
    previous: { status: 'completed', score: row.score, completedAt: row.completedAt?.toISOString() ?? null, version: row.longreadRevision?.number ?? null },
  } });
  await tx.longreadReading.update({ where: { id: row.id }, data: {
    status: 'in_progress', score: null, completedAt: null, longreadReadingState: { resetAt: Date.now() }, longreadRevisionId: null,
  } });
}

/** Assigns the published lessons among `longreadIds` to the person; the same mistake gives a lesson only once. */
export async function openRemediations(tx: Prisma.TransactionClient, source: MistakeSource, longreadIds: Array<string | null | undefined>, dueDays: number, now = new Date()) {
  const wanted = [...new Set(longreadIds.filter((id): id is string => Boolean(id)))];
  if (wanted.length === 0) return 0;
  const { organizationId, userId } = source;
  const lessons = await tx.longread.findMany({
    where: { organizationId, id: { in: wanted }, deletedAt: null, archivedAt: null, document: { is: { publishedRevisionId: { not: null } } } },
    select: { id: true, title: true },
  });
  const dueAt = new Date(now.getTime() + dueDays * DAY_MS);
  let given = 0;
  for (const lesson of lessons) {
    const made = await tx.remediation.createMany({ data: [{ ...source, longreadId: lesson.id }], skipDuplicates: true });
    if (made.count === 0) continue;
    await tx.longreadAssignment.upsert({
      where: { longreadId_userId: { longreadId: lesson.id, userId } },
      create: { organizationId, userId, longreadId: lesson.id, dueAt, source: 'remedial' },
      update: { dueAt, remindedAt: null },
    });
    await reopenReading(tx, organizationId, userId, lesson.id);
    await tx.notification.create({ data: {
      organizationId, userId, type: 'remedial_assigned', link: `/learn/longreads/${lesson.id}`,
      data: { longreadId: lesson.id, longreadTitle: lesson.title, dueDate: dueAt.toISOString().slice(0, 10) },
    } });
    given += 1;
  }
  return given;
}

type Attempt = { organizationId: string; userId: string; assessmentId: string; longreadRevisionId?: string | null; countsTowardResults?: boolean };

/** A failed attempt: the lessons of the topics answered wrong, and the lesson of the test for the rest. */
export async function openTestRemediations(tx: Prisma.TransactionClient, attempt: Attempt, attemptId: string, passed: boolean) {
  const { organizationId, userId, assessmentId } = attempt;
  // A test inside a longread is its own lesson; a passed or a trial attempt is not a mistake to learn from.
  if (passed || attempt.longreadRevisionId || attempt.countsTowardResults === false) return 0;
  const test = await tx.assessment.findFirst({ where: { id: assessmentId, organizationId }, select: { remedial: true } });
  const parsed = testRemedialSchema.safeParse(test?.remedial);
  if (!parsed.success) return 0;
  const { longreadId, topics, dueDays, recheck } = parsed.data;
  let lessons: Array<string | null> = [longreadId];
  if (Object.keys(topics).length > 0) {
    const wrong = await tx.assessmentAttemptAnswer.findMany({ where: { attemptId, organizationId, isCorrect: false, deletedAt: null }, select: { frozenQuestion: true } });
    const byTopic = wrong.map((answer) => {
      const topic = (answer.frozenQuestion as { question?: { topic?: string | null } } | null)?.question?.topic;
      return (topic ? topics[topic] : undefined) ?? longreadId;
    });
    if (byTopic.length > 0) lessons = byTopic;
  }
  return openRemediations(tx, { organizationId, userId, assessmentId, sourceId: attemptId, recheck }, lessons, dueDays);
}
