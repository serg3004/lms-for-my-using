import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { AssessmentPolicy } from '@lms/shared/assessment-policy';
import { completedAssessmentAttempts, limitReached } from '../../common/assessment-policy.js';
import { seededShuffle } from '../../common/seeded-shuffle.js';
import { attemptScopeOf, bankSnapshotSchema, type AttemptLocation, type AttemptRun } from './attempt-data.js';

/* What an attempt needs to know before it starts or ends. Every read takes the connection, so it works inside a transaction. */

export async function getQuestions(db: Prisma.TransactionClient, assessmentId: string, organizationId: string, includeCandidates = false) {
  const questions = await db.assessmentQuestion.findMany({
    where: {
      assessmentId,
      organizationId,
      deletedAt: null,
      ...(!includeCandidates ? { bankSampleCandidate: false } : {}),
    },
    orderBy: [{ order: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      bankSampleCandidate: true,
      title: true,
      text: true,
      imageUrl: true, material: true,
      order: true,
      type: true,
      points: true,
      scoringMode: true,
      definition: true,
      correctFeedback: true,
      incorrectFeedback: true,
      topic: true,
      options: {
        where: { deletedAt: null },
        orderBy: [{ order: 'asc' }, { id: 'asc' }],
        select: {
          id: true,
          order: true,
          isCorrect: true,
          text: true,
          imageUrl: true, material: true,
        },
      },
    },
  });

  if (!questions.length) {
    throw new BadRequestException('Assessment has no questions');
  }

  return questions;
}

/** The questions frozen with a running attempt, or the current ones of the test. */
export async function attemptQuestions(db: Prisma.TransactionClient, run: AttemptRun, active: { bankQuestionSnapshot?: Prisma.JsonValue } | null) {
  return active?.bankQuestionSnapshot
    ? bankSnapshotSchema.parse(active.bankQuestionSnapshot)
    : getQuestions(db, run.assessmentId, run.organizationId);
}

export async function loadAssessmentForAttempt(db: Prisma.TransactionClient, assessmentId: string, organizationId: string) {
  const assessment = await db.assessment.findFirst({
    where: {
      id: assessmentId,
      organizationId,
      deletedAt: null,
    },
    select: {
      id: true,
      title: true,
      courseId: true,
      status: true,
      mode: true,
      passingScore: true,
      passMessage: true,
      presentation: true,
      failMessage: true,
      showCorrectAnswers: true,
      maxAttempts: true,
      timeLimitMinutes: true,
      randomizeOrder: true,
      policy: true,
      bankSampleSize: true,
      availableAfterCourseCompletion: true,
    },
  });

  if (!assessment) {
    throw new NotFoundException('Assessment not found');
  }

  if (assessment.status !== 'published') {
    throw new BadRequestException('Assessment must be published before attempting');
  }

  return assessment;
}

export type AttemptAssessment = Awaited<ReturnType<typeof loadAssessmentForAttempt>>;

export async function lockAssessment(tx: Prisma.TransactionClient, assessmentId: string, organizationId: string) {
  await tx.$queryRaw`SELECT id FROM assessments WHERE id = ${assessmentId}::uuid AND organization_id = ${organizationId}::uuid AND deleted_at IS NULL FOR UPDATE`;
  return loadAssessmentForAttempt(tx, assessmentId, organizationId);
}

export async function resolvePlacement(db: Prisma.TransactionClient, assessment: { id: string; courseId: string | null }, organizationId: string, placementId?: string | null): Promise<AttemptLocation> {
  if (placementId === null || (placementId === undefined && !assessment.courseId)) {
    return { placementId: null, courseId: null };
  }
  const placement = await db.assessmentPlacement.findFirst({
    where: {
      assessmentId: assessment.id, organizationId, deletedAt: null, longreadBlockId: null,
      course: { deletedAt: null },
      ...(placementId ? { id: placementId, course: { deletedAt: null, status: 'published' } } : { legacy: true }),
    },
    select: { id: true, courseId: true },
  });
  if (!placement?.courseId) throw new NotFoundException('Assessment placement not found');
  return { placementId: placement.id, courseId: placement.courseId };
}

export async function ensureUserExists(db: Prisma.TransactionClient, userId: string, organizationId: string) {
  const user = await db.user.findFirst({
    where: {
      id: userId,
      organizationId,
      deletedAt: null,
    },
    select: { id: true },
  });

  if (!user) {
    throw new NotFoundException('User not found');
  }
}

export async function ensureAssessmentIsAvailable(db: Prisma.TransactionClient, run: AttemptRun, availableAfterCourseCompletion: boolean) {
  const { userId, organizationId, location: { courseId } } = run;
  if (!courseId || !availableAfterCourseCompletion) {
    return;
  }

  const [totalLessons, completedLessons] = await Promise.all([
    db.lesson.count({
      where: {
        courseId,
        organizationId,
        deletedAt: null,
        status: 'published',
      },
    }),
    db.progress.count({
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

  if (totalLessons === 0 || completedLessons < totalLessons) {
    throw new BadRequestException('Course must be completed before assessment attempt');
  }
}

export async function ensureAttemptsLimit(db: Prisma.TransactionClient, run: AttemptRun, maxAttempts: number | null) {
  if (!maxAttempts) {
    return;
  }

  const { assessmentId, userId, organizationId, location: { placementId } } = run;
  const attemptsCount = await db.assessmentAttempt.count({
    where: {
      assessmentId,
      placementId,
      longreadRevisionId: null,
      countsTowardResults: true,
      userId,
      organizationId,
      deletedAt: null,
    },
  });

  if (await limitReached(db, attemptsCount, maxAttempts, { organizationId, assessmentId, userId })) {
    throw new BadRequestException('Assessment attempts limit reached');
  }
}

export async function ensureAttemptAllowed(db: Prisma.TransactionClient, run: AttemptRun, maxAttempts: number | null, policy: AssessmentPolicy) {
  const scope = attemptScopeOf(run);
  const completed = { ...completedAssessmentAttempts(scope), status: { in: ['completed', 'pending_review'] as ('completed' | 'pending_review')[] } };
  if (maxAttempts && await limitReached(db, await db.assessmentAttempt.count({ where: completed }), maxAttempts, scope)) {
    throw new BadRequestException('Assessment attempts limit reached');
  }
  if (policy.cooldownHours) {
    const previous = await db.assessmentAttempt.findFirst({
      where: { ...completed, completedAt: { gt: new Date(Date.now() - policy.cooldownHours * 3600000) } },
      select: { id: true },
    });
    if (previous) throw new BadRequestException('Assessment retry cooldown is active');
  }
}

export async function snapshotQuestions(db: Prisma.TransactionClient, run: AttemptRun, shuffle: boolean) {
  const questions = await getQuestions(db, run.assessmentId, run.organizationId);
  const ordered = shuffle ? seededShuffle(questions, `${run.assessmentId}:${run.userId}`) : questions;
  return ordered.map((question) => bankSnapshotSchema.element.strip().parse(question));
}

export async function sampleQuestions(db: Prisma.TransactionClient, run: AttemptRun, attemptId: string, size: number, shuffle: boolean) {
  const questions = await getQuestions(db, run.assessmentId, run.organizationId, true);
  const candidates = questions.filter((question) => question.bankSampleCandidate);
  if (candidates.length < size) throw new BadRequestException('The question bank has too few sample questions');
  const seed = `${run.assessmentId}:${run.userId}:${attemptId}`;
  const chosen = [...questions.filter((question) => !question.bankSampleCandidate), ...seededShuffle(candidates, seed).slice(0, size)];
  return (shuffle ? seededShuffle(chosen, seed) : chosen).map((question, order) => bankSnapshotSchema.element.strip().parse({ ...question, order }));
}
