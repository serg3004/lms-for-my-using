import { assessmentThemeSchema, type AssessmentTheme } from '@lms/shared/assessment-presentation';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { withViewerLimit, type AttemptViewer } from '../../common/attempt-grants.js';
import { validateQuestionDefinition } from '../../common/assessment-question-definition.js';

import { PrismaService } from '../../database/prisma.service.js';
import { LEGACY_LIST_LIMIT } from '../../common/query-limits.js';
import type {
  AssessmentLibraryQuery,
  SaveAssessmentEditorInput,
  CreateAssessmentInput,
  AssessmentPlacementInput,
  UpdateAssessmentInput,
  UpdateAssessmentStatusInput,
} from './assessments.schemas.js';

import {
  assertModeAllowed,
  ensureCourseExists,
  ensureLessonBelongsToCourse,
  ensureQuestionsHaveCorrectOption,
  validateLimits,
  validatePresentationTimer,
} from './assessment-checks.js';
import { copyAssessmentIn } from './assessment-copy.js';
import { deleteAssessmentIn } from './assessment-delete.js';
import { describeAssessment, retitledDraft } from './assessment-description.js';
import { readAssessmentEditor } from './assessment-editor-read.js';
import { saveEditorIn } from './assessment-editor-save.js';
import { hiddenFromLibrary } from './assessment-library.hidden.js';
import { queryAssessmentLibrary } from './assessment-library.query.js';
import { attachPlacementIn } from './assessment-placement.js';
import { assessmentSelect } from './assessments.selects.js';

@Injectable()
export class AssessmentsService {
  constructor(private readonly prisma: PrismaService) {}

  async listAssessments(organizationId: string, instructorId?: string) {
    return this.prisma.assessment.findMany({
      where: {
        organizationId,
        deletedAt: null,
        ...(instructorId ? { course: { instructors: { some: { instructorId, organizationId, deletedAt: null } } } } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: LEGACY_LIST_LIMIT,
      select: assessmentSelect,
    });
  }

  async listLibrary(organizationId: string, actor: { id: string; roles: readonly string[] }, courseScoped: boolean, query: AssessmentLibraryQuery) {
    return queryAssessmentLibrary(this.prisma, { organizationId, actorId: actor.id, courseScoped }, query, await hiddenFromLibrary(this.prisma, organizationId, actor));
  }

  async getAssessment(assessmentId: string, organizationId: string, viewer?: AttemptViewer) {
    const assessment = await this.prisma.assessment.findFirst({
      where: { id: assessmentId, organizationId, deletedAt: null },
      select: assessmentSelect,
    });

    if (!assessment) {
      throw new NotFoundException('Assessment not found');
    }

    return viewer ? withViewerLimit(this.prisma, assessmentId, assessment, viewer) : assessment;
  }

  async createAssessment(input: CreateAssessmentInput, createdBy?: string) {
    if (input.courseId) await ensureCourseExists(this.prisma, input.courseId, input.organizationId);

    if (input.lessonId) {
      if (!input.courseId) throw new BadRequestException('A lesson requires a course');
      await ensureLessonBelongsToCourse(this.prisma, input.lessonId, input.courseId, input.organizationId);
    }

    if (input.mode === 'survey' && (input.courseId || input.lessonId)) throw new BadRequestException('A survey is a standalone assessment');
    validatePresentationTimer(input.presentation, input.timeLimitMinutes);
    const organization = await this.prisma.organization.findUnique({
      where: { id: input.organizationId }, select: { assessmentTheme: true },
    });
    const theme = assessmentThemeSchema.safeParse(organization?.assessmentTheme);
    const presentation = theme.success ? { theme: theme.data, ...input.presentation } : input.presentation;
    return this.prisma.assessment.create({
      data: { ...input, presentation, ...(createdBy ? { createdBy } : {}) },
      select: assessmentSelect,
    });
  }

  copyAssessment(id: string, organizationId: string, createdBy: string) {
    return this.prisma.$transaction((tx) => copyAssessmentIn(tx, id, organizationId, createdBy));
  }

  getEditor(id: string, organizationId: string) {
    return readAssessmentEditor(this.prisma, id, organizationId);
  }

  /** PR 543: the versioned description of a test (the draft when there is one). Internal: no route reads it until the export exists. */
  async getDescription(id: string, organizationId: string) {
    return describeAssessment(await this.getEditor(id, organizationId));
  }

  async saveEditor(id: string, organizationId: string, input: SaveAssessmentEditorInput, actorId?: string) {
    for (const question of input.content.questions) validateQuestionDefinition(question.type, question.definition);
    return this.prisma.$transaction((tx) => saveEditorIn({ tx, id, organizationId }, input, actorId), { timeout: 15000 });
  }

  async setDefaultTheme(organizationId: string, theme: AssessmentTheme) {
    await this.prisma.organization.update({ where: { id: organizationId }, data: { assessmentTheme: theme } });
    return theme;
  }

  async listPlacements(assessmentId: string, organizationId: string) {
    await this.getAssessment(assessmentId, organizationId);
    return this.prisma.assessmentPlacement.findMany({
      where: { assessmentId, organizationId, deletedAt: null, course: { deletedAt: null } },
      orderBy: { id: 'asc' },
    });
  }

  async attachPlacement(assessmentId: string, organizationId: string, input: AssessmentPlacementInput) {
    const target = await this.prisma.assessment.findFirst({ where: { id: assessmentId, organizationId, deletedAt: null }, select: { mode: true } });
    if (target?.mode === 'survey') throw new BadRequestException('A survey cannot be placed in a course');
    if (input.courseId) await ensureCourseExists(this.prisma, input.courseId, organizationId);
    if (input.lessonId && input.courseId) await ensureLessonBelongsToCourse(this.prisma, input.lessonId, input.courseId, organizationId);
    return this.prisma.$transaction((tx) => attachPlacementIn(tx, { assessmentId, organizationId }, input));
  }

  async detachPlacement(assessmentId: string, placementId: string, organizationId: string) {
    const result = await this.prisma.assessmentPlacement.updateMany({
      where: { id: placementId, assessmentId, organizationId, deletedAt: null },
      data: { deletedAt: new Date() },
    });
    if (!result.count) throw new NotFoundException('Assessment placement not found');
  }

  async updateAssessmentStatus(
    assessmentId: string,
    organizationId: string,
    status: UpdateAssessmentStatusInput['status'],
  ) {
    const assessment = await this.prisma.assessment.findFirst({
      where: { id: assessmentId, organizationId, deletedAt: null },
      select: { id: true, mode: true },
    });

    if (!assessment) {
      throw new NotFoundException('Assessment not found');
    }

    if (status === 'published') {
      await ensureQuestionsHaveCorrectOption(this.prisma, assessmentId, organizationId, assessment.mode);
    }

    return this.prisma.assessment.update({
      where: { id: assessmentId, organizationId },
      data: { status },
      select: assessmentSelect,
    });
  }

  async updateAssessment(assessmentId: string, organizationId: string, input: UpdateAssessmentInput) {
    const assessment = await this.prisma.assessment.findFirst({
      where: { id: assessmentId, organizationId, deletedAt: null },
      select: { id: true, organizationId: true, courseId: true, isLongreadExercise: true, mode: true, maxAttempts: true, timeLimitMinutes: true, presentation: true, editorDraft: true },
    });

    if (!assessment) {
      throw new NotFoundException('Assessment not found');
    }
    await assertModeAllowed(this.prisma, assessment, input.mode ?? assessment.mode);

    validateLimits(input, assessment);
    validatePresentationTimer(assessment.presentation, input.timeLimitMinutes);
    if (input.status === 'published') await ensureQuestionsHaveCorrectOption(this.prisma, assessmentId, organizationId, input.mode ?? assessment.mode);
    return this.prisma.assessment.update({
      where: { id: assessmentId, organizationId },
      data: { ...input, ...retitledDraft(assessment.editorDraft, input.title) },
      select: assessmentSelect,
    });
  }

  async deleteAssessment(assessmentId: string, organizationId: string, instructorId?: string) {
    // SELECT ... FOR UPDATE locks the assessment row for the rest of this transaction, so a
    // concurrent startAttempt() (which takes the same lock before creating its attempt row —
    // see AssessmentAttemptsService.startAttempt) is fully serialized against this delete:
    // whichever transaction gets the lock first is the one the other sees committed.
    const outcome = await this.prisma.$transaction((tx) => deleteAssessmentIn(tx, assessmentId, organizationId, instructorId));

    if (outcome === 'not-found') {
      throw new NotFoundException('Assessment not found');
    }

    if (outcome === 'conflict') {
      throw new AssessmentAttemptInProgressException();
    }
  }

}

export class AssessmentAttemptInProgressException extends BadRequestException {
  constructor() {
    super('Cannot delete an assessment with an attempt in progress');
  }
}
