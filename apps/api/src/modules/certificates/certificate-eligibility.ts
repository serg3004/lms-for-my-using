import { assessmentAttemptOrder, completedAssessmentAttempts, effectiveAssessmentResult, readAssessmentPolicy } from '../../common/assessment-policy.js';
import type { PrismaService } from '../../database/prisma.service.js';
import type { IssueCertificateInput } from './certificates.schemas.js';

export async function isCourseCompleted(prisma: PrismaService, courseId: string, userId: string, organizationId: string) {
  const [totalLessons, completedLessons] = await Promise.all([
    prisma.lesson.count({
      where: {
        courseId,
        organizationId,
        deletedAt: null,
        status: 'published',
      },
    }),
    prisma.progress.count({
      where: {
        courseId,
        userId,
        organizationId,
        deletedAt: null,
        status: 'completed',
        lessonId: { not: null },
        lesson: {
          status: 'published',
          deletedAt: null,
        },
      },
    }),
  ]);

  return totalLessons > 0 && completedLessons >= totalLessons;
}

export async function findPassedAssessmentAttempt(prisma: PrismaService, input: IssueCertificateInput, completedAfter?: Date) {
  const assessmentAttempt = await prisma.assessmentAttempt.findFirst({
    where: {
      ...(input.assessmentAttemptId ? { id: input.assessmentAttemptId } : { passed: true }),
      status: 'completed',
      organizationId: input.organizationId,
      userId: input.userId,
      countsTowardResults: true,
      deletedAt: null,
      ...(completedAfter ? { completedAt: { gt: completedAfter } } : {}),
      courseId: input.courseId,
      assessment: {
        deletedAt: null,
      },
    },
    orderBy: { completedAt: 'desc' },
    select: { id: true, passed: true, assessmentId: true, placementId: true, longreadRevisionId: true,
      assessment: { select: { policy: true, passingScore: true } } },
  });

  if (!assessmentAttempt) return null;
  const policy = readAssessmentPolicy(assessmentAttempt.assessment?.policy).attemptPolicy;
  if (!policy || assessmentAttempt.longreadRevisionId) return assessmentAttempt.passed ? { id: assessmentAttempt.id } : null;
  const attempts = await prisma.assessmentAttempt.findMany({
    where: completedAssessmentAttempts({ assessmentId: assessmentAttempt.assessmentId, userId: input.userId,
      organizationId: input.organizationId, placementId: assessmentAttempt.placementId, longreadRevisionId: null }),
    orderBy: assessmentAttemptOrder, select: { id: true, percentage: true, passed: true },
  });
  const effectiveResult = effectiveAssessmentResult(policy, attempts, assessmentAttempt.assessment.passingScore);
  return effectiveResult?.passed ? { id: effectiveResult.attemptId, effectiveResult } : null;
}
