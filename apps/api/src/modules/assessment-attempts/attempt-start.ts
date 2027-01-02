import { randomUUID } from 'node:crypto';
import { NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { assertAssessmentWindow, readAssessmentPolicy } from '../../common/assessment-policy.js';
import { carriedData } from './assessment-attempt-extras.js';
import { attemptScopeOf, totalPoints, type AttemptRun } from './attempt-data.js';
import { ensureAttemptAllowed, ensureAttemptsLimit, lockAssessment, sampleQuestions, snapshotQuestions, type AttemptAssessment } from './attempt-lookups.js';

const runningSelect = { id: true, lockedAnswers: true, bankQuestionSnapshot: true, carriedAnswers: true } as const;

/** The running attempt of a draft, policy or bank test, with its questions frozen; a new one when there is none. */
export async function openDraftAttempt(tx: Prisma.TransactionClient, run: AttemptRun) {
  const current = await lockAssessment(tx, run.assessmentId, run.organizationId);
  const policy = readAssessmentPolicy(current.policy);
  assertAssessmentWindow(policy);
  const scope = attemptScopeOf(run);
  const existing = await tx.assessmentAttempt.findFirst({
    where: { ...scope, status: 'in_progress', deletedAt: null },
    select: runningSelect,
  });
  if (existing?.bankQuestionSnapshot) return existing;
  if (existing) {
    const bankQuestionSnapshot = await snapshotQuestions(tx, run, current.randomizeOrder);
    return tx.assessmentAttempt.update({
      where: { id: existing.id }, data: { bankQuestionSnapshot, maxScore: totalPoints(bankQuestionSnapshot) },
      select: runningSelect,
    });
  }
  await ensureAttemptAllowed(tx, run, current.maxAttempts, policy);
  const id = current.bankSampleSize ? randomUUID() : undefined;
  const bankQuestionSnapshot = current.bankSampleSize
    ? await sampleQuestions(tx, run, id!, current.bankSampleSize, current.randomizeOrder)
    : await snapshotQuestions(tx, run, current.randomizeOrder);
  const { assessmentId, userId, organizationId, location } = run;
  return tx.assessmentAttempt.create({
    data: { ...(id ? { id } : {}), organizationId, assessmentId, userId, ...location, status: 'in_progress', startedAt: new Date(),
      bankQuestionSnapshot, maxScore: totalPoints(bankQuestionSnapshot), ...(await carriedData(tx, scope, bankQuestionSnapshot, policy)),
    },
    select: runningSelect,
  });
}

/**
 * The start of a plain timed test. SELECT ... FOR UPDATE takes the same lock deleteAssessment() takes before soft-deleting,
 * so the two are fully serialized: whichever of the two transactions acquires the lock first, the other only proceeds once
 * it's committed and can see the up-to-date row.
 * PR 584: the resume check and the attempts limit run under that lock, so two parallel starts cannot both pass the limit.
 */
export async function openTimedAttempt(tx: Prisma.TransactionClient, run: AttemptRun, assessment: AttemptAssessment) {
  const { assessmentId, userId, organizationId, location } = run;
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM assessments
    WHERE id = ${assessmentId}::uuid AND organization_id = ${organizationId}::uuid AND deleted_at IS NULL
    FOR UPDATE
  `;

  if (!rows[0]) {
    throw new NotFoundException('Assessment not found');
  }

  const existing = await tx.assessmentAttempt.findFirst({
    where: { ...attemptScopeOf(run), status: 'in_progress', deletedAt: null },
    select: { id: true },
  });
  if (existing) return existing.id;

  await ensureAttemptsLimit(tx, run, assessment.maxAttempts);
  const bankQuestionSnapshot = await snapshotQuestions(tx, run, assessment.randomizeOrder);
  const attempt = await tx.assessmentAttempt.create({
    data: { organizationId, assessmentId, userId, ...location, status: 'in_progress', startedAt: new Date(),
      bankQuestionSnapshot, maxScore: totalPoints(bankQuestionSnapshot) },
    select: { id: true },
  });

  return attempt.id;
}
