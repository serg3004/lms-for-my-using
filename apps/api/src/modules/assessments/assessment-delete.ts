import type { Prisma } from '@prisma/client';

import { releaseSlugOnDelete } from '../../common/soft-delete-slug.js';
import { assessmentCourseScope } from './assessment-author-scope.js';
import { lockAssessmentFolders } from './assessment-folder-lock.js';

type Locked = { id: string; slug: string; timeLimitMinutes: number | null };

async function lockAssessment(tx: Prisma.TransactionClient, assessmentId: string, organizationId: string) {
  const rows = await tx.$queryRaw<Locked[]>`
    SELECT id, slug, time_limit_minutes AS "timeLimitMinutes" FROM assessments
    WHERE id = ${assessmentId}::uuid AND organization_id = ${organizationId}::uuid AND deleted_at IS NULL
    FOR UPDATE
  `;
  return rows[0];
}

/**
 * An in_progress attempt only blocks deletion while it's still within its time limit — an
 * abandoned attempt past its deadline is spent (createAttempt would force passed: false on
 * late submission anyway) and shouldn't hold the assessment hostage forever. If the time
 * limit itself was since removed, there's no expiry to check against, so any in_progress
 * attempt still blocks.
 */
const runningAttempt = (tx: Prisma.TransactionClient, assessmentId: string, timeLimitMinutes: number | null) =>
  tx.assessmentAttempt.findFirst({
    where: {
      assessmentId,
      status: 'in_progress',
      deletedAt: null,
      ...(timeLimitMinutes
        ? { startedAt: { gt: new Date(Date.now() - timeLimitMinutes * 60_000) } }
        : {}),
    },
    select: { id: true },
  });

export async function deleteAssessmentIn(tx: Prisma.TransactionClient, assessmentId: string, organizationId: string, instructorId?: string) {
  await lockAssessmentFolders(tx, organizationId);
  const assessment = await lockAssessment(tx, assessmentId, organizationId);

  if (!assessment) {
    return 'not-found' as const;
  }

  if (instructorId && !await tx.assessment.findFirst({
    where: { id: assessmentId, organizationId, ...assessmentCourseScope(organizationId, instructorId) },
    select: { id: true },
  })) return 'not-found' as const;

  if (await runningAttempt(tx, assessmentId, assessment.timeLimitMinutes)) {
    return 'conflict' as const;
  }

  await tx.assessment.update({
    where: { id: assessmentId, organizationId },
    data: { deletedAt: new Date(), slug: releaseSlugOnDelete(assessment.slug, assessment.id) },
  });

  return 'ok' as const;
}
