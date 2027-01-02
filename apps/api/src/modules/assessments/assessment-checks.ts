import { assessmentPresentationSchema } from '@lms/shared/assessment-presentation';
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';

import { validateQuestionDefinition } from '../../common/assessment-question-definition.js';
import type { PrismaService } from '../../database/prisma.service.js';
import type { UpdateAssessmentInput } from './assessments.schemas.js';

type Db = Prisma.TransactionClient | PrismaService;

export async function ensureCourseExists(db: Db, courseId: string, organizationId: string) {
  const course = await db.course.findFirst({
    where: {
      id: courseId,
      organizationId,
      deletedAt: null,
    },
    select: { id: true },
  });

  if (!course) {
    throw new NotFoundException('Course not found');
  }
}

export async function ensureLessonBelongsToCourse(db: Db, lessonId: string, courseId: string, organizationId: string) {
  const lesson = await db.lesson.findFirst({
    where: {
      id: lessonId,
      courseId,
      organizationId,
      deletedAt: null,
    },
    select: { id: true },
  });

  if (!lesson) {
    throw new NotFoundException('Lesson not found');
  }
}

/**
 * Publishing an empty test or one with a question nobody can answer correctly would otherwise
 * only surface as a hard failure for the first learner to attempt it (createAttempt).
 */
export async function ensureQuestionsHaveCorrectOption(db: Db, assessmentId: string, organizationId: string, mode: 'graded' | 'survey' = 'graded') {
  const questions = await db.assessmentQuestion.findMany({
    where: { assessmentId, organizationId, deletedAt: null },
    select: {
      title: true,
      type: true,
      definition: true,
      options: { where: { deletedAt: null, isCorrect: true }, select: { id: true }, take: 1 },
    },
  });

  if (questions.length === 0) {
    throw new BadRequestException('Cannot publish assessment: it has no questions');
  }

  if (mode === 'survey') return;
  const missing = questions.filter((question) => {
    const definition = validateQuestionDefinition(question.type, question.definition);
    return !definition && question.options.length === 0;
  });

  if (missing.length > 0) {
    throw new BadRequestException(
      `Cannot publish assessment: questions without a correct answer option: ${missing.map((question) => question.title).join(', ')}`,
    );
  }
}

export function validatePresentationTimer(presentation: unknown, timeLimitMinutes?: number | null) {
  if (timeLimitMinutes && assessmentPresentationSchema.safeParse(presentation).data?.titleScreen === false) {
    throw new BadRequestException('A timed assessment requires a title screen');
  }
}

/**
 * PR 540: a survey is standalone (not in a course or a longread) and its mode is fixed once someone has answered,
 * so neither a test's pass statistics nor a survey's report is ever rewritten by a later switch.
 */
export async function assertModeAllowed(db: Db,
  current: { id: string; organizationId: string; courseId: string | null; isLongreadExercise: boolean; mode: 'graded' | 'survey' },
  mode: 'graded' | 'survey') {
  if (mode === 'survey') {
    const placed = await db.assessmentPlacement.count({ where: { assessmentId: current.id, organizationId: current.organizationId, deletedAt: null } });
    if (current.courseId || current.isLongreadExercise || placed) throw new BadRequestException('A survey is a standalone assessment');
  }
  if (mode !== current.mode
    && await db.assessmentAttempt.count({ where: { assessmentId: current.id, organizationId: current.organizationId, deletedAt: null } })) {
    throw new ConflictException('Cannot change the mode of an assessment that has attempts');
  }
}

export function validateLimits(input: UpdateAssessmentInput, current: { maxAttempts: number | null; timeLimitMinutes: number | null }) {
  if (input.maxAttempts != null && input.maxAttempts > 10 && input.maxAttempts !== current.maxAttempts) {
    throw new BadRequestException('Attempt limit must be between 1 and 10');
  }
  if (input.timeLimitMinutes != null && input.timeLimitMinutes > 600 && input.timeLimitMinutes !== current.timeLimitMinutes) {
    throw new BadRequestException('Time limit must be between 1 and 600 minutes');
  }
}
