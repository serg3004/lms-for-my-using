import { surveyQuestionTypes } from '@lms/shared/assessment-question-types';
import { assessmentPresentationSchema, assessmentThemeSchema, type AssessmentTheme } from '@lms/shared/assessment-presentation';
import { randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { extraAttempts } from '../../common/attempt-grants.js';
import { frozenAssessmentQuestionSchema } from '../../common/assessment-frozen.js';
import { documentWhere, refreshPublishedAssessmentExercises } from '../longreads/public.js';
import { validateQuestionDefinition } from '../../common/assessment-question-definition.js';

import { stableJson } from '../../common/stable-json.js';
import { releaseSlugOnDelete } from '../../common/soft-delete-slug.js';
import { PrismaService } from '../../database/prisma.service.js';
import { LEGACY_LIST_LIMIT } from '../../common/query-limits.js';
import {
  AssessmentLibraryQuery,
  SaveAssessmentEditorInput,
  assessmentEditorContentSchema,
  CreateAssessmentInput,
  AssessmentPlacementInput,
  UpdateAssessmentInput,
  UpdateAssessmentStatusInput,
} from './assessments.schemas.js';

import { lockAssessmentFolders } from './assessment-folder-lock.js';
import { describeAssessment } from './assessment-description.js';
import { assessmentCourseScope } from './assessment-author-scope.js';

import { hiddenFolderIds } from './assessment-folder-access.js';
import { queryAssessmentLibrary } from './assessment-library.query.js';

const assessmentSelect = {
  id: true,
  organizationId: true,
  courseId: true,
  lessonId: true,
  folderId: true,
  isLongreadExercise: true,
  title: true,
  slug: true,
  description: true, material: true, presentation: true,
  status: true,
  mode: true,
  passingScore: true,
  maxAttempts: true,
  timeLimitMinutes: true,
  bankSampleSize: true,
  policy: true,
  availableAfterCourseCompletion: true,
  passMessage: true,
  failMessage: true,
  showCorrectAnswers: true,
  randomizeOrder: true,
  createdAt: true,
  updatedAt: true,
} as const;

const assessmentRevisionQuestionSelect = {
  id: true, type: true, title: true, text: true, imageUrl: true, material: true, order: true, points: true,
  scoringMode: true, definition: true, correctFeedback: true, incorrectFeedback: true,
  options: { where: { deletedAt: null }, orderBy: [{ order: 'asc' }, { id: 'asc' }],
    select: { id: true, text: true, imageUrl: true, material: true, order: true, isCorrect: true } },
} as const satisfies Prisma.AssessmentQuestionSelect;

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
    return queryAssessmentLibrary(this.prisma, organizationId, actor.id, courseScoped, query, await hiddenFolderIds(this.prisma, organizationId, actor));
  }

  async getAssessment(assessmentId: string, organizationId: string) {
    const assessment = await this.prisma.assessment.findFirst({
      where: {
        id: assessmentId,
        organizationId,
        deletedAt: null,
      },
      select: assessmentSelect,
    });

    if (!assessment) {
      throw new NotFoundException('Assessment not found');
    }

    return assessment;
  }

  /** A learner sees the limit that applies to them: the limit of the test plus the extra attempts they were given. Authors see the test as it is. */
  async getAssessmentFor(assessmentId: string, actor: { id: string; organizationId: string; roles: readonly string[] }) {
    const assessment = await this.getAssessment(assessmentId, actor.organizationId);
    if (!assessment.maxAttempts || actor.roles.includes('admin') || actor.roles.includes('instructor')) return assessment;
    const extra = await extraAttempts(this.prisma, actor.organizationId, assessmentId, actor.id);
    return { ...assessment, maxAttempts: assessment.maxAttempts + extra };
  }

  async createAssessment(input: CreateAssessmentInput, createdBy?: string) {
    if (input.courseId) await this.ensureCourseExists(input.courseId, input.organizationId);

    if (input.lessonId) {
      if (!input.courseId) throw new BadRequestException('A lesson requires a course');
      await this.ensureLessonBelongsToCourse(input.lessonId, input.courseId, input.organizationId);
    }

    if (input.mode === 'survey' && (input.courseId || input.lessonId)) throw new BadRequestException('A survey is a standalone assessment');
    this.validatePresentationTimer(input.presentation, input.timeLimitMinutes);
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
    return this.prisma.$transaction(async (tx) => {
      await lockAssessmentFolders(tx, organizationId);
      const source = await tx.assessment.findFirst({
        where: { id, organizationId, deletedAt: null },
        select: {
          ...assessmentSelect,
          editorDraft: true,
          questions: {
            where: { organizationId, deletedAt: null },
            select: {
              type: true, title: true, text: true, imageUrl: true, material: true, points: true, order: true, definition: true, scoringMode: true, correctFeedback: true, incorrectFeedback: true,
              options: { where: { organizationId, deletedAt: null }, select: { text: true, imageUrl: true, material: true, isCorrect: true, order: true } },
            },
          },
        },
      });
      if (!source) throw new NotFoundException('Assessment not found');
      const { questions, isLongreadExercise, courseId, folderId, title, description, material, mode, passingScore, maxAttempts,
        timeLimitMinutes, availableAfterCourseCompletion, passMessage, failMessage, showCorrectAnswers, randomizeOrder } = source;
      const draft = source.editorDraft == null ? null : assessmentEditorContentSchema.parse(source.editorDraft);
      const copiedQuestions = draft?.questions.map(({ type, title, text, imageUrl, material, points, definition, scoringMode, options, correctFeedback, incorrectFeedback }, order) => ({
        type, title, text, imageUrl, material, points, definition, scoringMode, order, correctFeedback, incorrectFeedback,
        options: options.map(({ text, imageUrl, material, isCorrect }, order) => ({ text, imageUrl, material, isCorrect, order })),
      })) ?? questions;
      return tx.assessment.create({
        data: {
          courseId, folderId, title, description, material, mode, passingScore, maxAttempts, timeLimitMinutes,
          availableAfterCourseCompletion, passMessage, failMessage, showCorrectAnswers, randomizeOrder,
          policy: source.policy ?? Prisma.DbNull,
          presentation: source.presentation ?? Prisma.DbNull,
          ...draft?.settings,
          organizationId, createdBy, slug: `copy-${randomUUID()}`, status: 'draft',
          // A copy is an independent assessment, even when the source came from a longread.
          lessonId: isLongreadExercise ? null : source.lessonId,
          questions: { create: copiedQuestions.map(({ options, definition, ...question }) => ({
            ...question, organizationId, definition: definition ?? Prisma.DbNull,
            options: { create: options.map((option) => ({ ...option, organizationId })) },
          })) },
        },
        select: assessmentSelect,
      });
    });
  }

  async getEditor(id: string, organizationId: string) {
    const record = await this.prisma.assessment.findFirst({
      where: { id, organizationId, deletedAt: null },
      select: {
        ...assessmentSelect,
        editorDraft: true,
        attempts: { where: { deletedAt: null }, take: 1, select: { id: true } },
        questions: {
          where: { organizationId, deletedAt: null, bankSampleCandidate: false },
          orderBy: [{ order: 'asc' }, { id: 'asc' }],
          select: {
            id: true, bankEntryId: true, type: true, title: true, text: true, imageUrl: true, material: true, points: true, definition: true, scoringMode: true, correctFeedback: true, incorrectFeedback: true,
            options: {
              where: { organizationId, deletedAt: null },
              orderBy: [{ order: 'asc' }, { id: 'asc' }],
              select: { id: true, text: true, imageUrl: true, material: true, isCorrect: true },
            },
          },
        },
        placements: {
          where: { organizationId, deletedAt: null, course: { deletedAt: null } },
          select: { id: true, longreadBlockId: true, course: { select: { title: true } }, lesson: { select: { title: true } } },
        },
        standaloneAssignments: {
          where: { organizationId, user: { deletedAt: null } },
          select: { userId: true, dueAt: true, user: { select: { firstName: true, lastName: true } } },
          orderBy: { dueAt: 'asc' },
        },
      },
    });
    if (!record) throw new NotFoundException('Assessment not found');
    const { editorDraft, questions, placements, standaloneAssignments, attempts, ...assessment } = record;
    const draft = editorDraft == null ? null : assessmentEditorContentSchema.parse(editorDraft);
    if (draft) {
      const linked = new Map(questions.filter((question) => question.bankEntryId).map((question) => [question.id, question]));
      draft.questions = draft.questions.map((question) => {
        const source = linked.get(question.id);
        return source ? { ...source, points: question.points, definition: validateQuestionDefinition(source.type, source.definition) } : question;
      });
    }
    return { assessment, draft, questions, placements, assignments: standaloneAssignments, hasAttempts: !!attempts?.length };
  }

  /** PR 543: the versioned description of a test (the draft when there is one). Internal: no route reads it until the export exists. */
  async getDescription(id: string, organizationId: string) {
    return describeAssessment(await this.getEditor(id, organizationId));
  }

  async saveEditor(id: string, organizationId: string, input: SaveAssessmentEditorInput, actorId?: string) {
    const { content, action, confirmPublished, revision } = input;
    for (const question of content.questions) validateQuestionDefinition(question.type, question.definition);
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM assessments WHERE id = ${id}::uuid AND organization_id = ${organizationId}::uuid FOR UPDATE`;
      const where = { id, organizationId, deletedAt: null };
      const current = await tx.assessment.findFirst({ where, select: assessmentSelect });
      if (!current) throw new NotFoundException('Assessment not found');
      const mode = content.settings.mode ?? current.mode;
      await this.assertModeAllowed(tx, current, mode);
      if (mode === 'survey' && content.questions.some((question) => !surveyQuestionTypes.includes(question.type))) {
        throw new BadRequestException('A survey offers choice and text questions only');
      }
      // A survey has no right answers, so only a graded test needs a correct option before it is published.
      if (action === 'publish' && mode === 'graded') {
        const missing = content.questions.filter((question) => {
          const correct = question.options.filter((option) => option.isCorrect).length;
          return !question.definition && (correct === 0 || (question.type !== 'multiple_choice' && correct !== 1));
        });
        if (missing.length) throw new BadRequestException(missing.map((question) => question.title).join(', '));
      }
      if (action === 'publish' && !content.questions.length && !current.bankSampleSize) {
        throw new BadRequestException('Cannot publish assessment: it has no questions');
      }
      if (current.updatedAt.toISOString() !== revision) throw new ConflictException('Assessment was changed by another editor');
      if (current.status === 'published' && !confirmPublished) throw new ConflictException('Confirm changes to the published assessment');

      this.validateLimits(content.settings, current);
      this.validatePresentationTimer(content.settings.presentation ?? current.presentation, content.settings.timeLimitMinutes);
      const updatedAt = new Date(Math.max(Date.now(), current.updatedAt.getTime() + 1));
      if (current.status === 'published' && (action === 'save' || action === 'archive')) {
        const result = await tx.assessment.update({
          where, data: { updatedAt, editorDraft: content, ...(action === 'archive' ? { status: 'archived' } : {}) }, select: { updatedAt: true, status: true },
        });
        if (action === 'archive') await tx.auditLog.create({ data: {
          organizationId, actorId, action: 'assessment.editor.archive', targetType: 'assessment', targetId: id,
          summary: current.title, metadata: { revision },
        } });
        return result;
      }

      const changedSettings = Object.entries(content.settings).filter(([key, value]) =>
        value !== undefined && stableJson(value) !== stableJson(current[key as keyof typeof content.settings]),
      ).map(([key]) => key);
      if (current.status === 'published' || action === 'publish') {
        const active = await tx.assessmentAttempt.findFirst({
          where: {
            assessmentId: id, organizationId, status: 'in_progress', longreadRevisionId: null, deletedAt: null,
            ...(action === 'publish' && !changedSettings.length ? { bankQuestionSnapshot: { equals: Prisma.DbNull } } : {}),
            ...(current.timeLimitMinutes ? { startedAt: { gt: new Date(Date.now() - current.timeLimitMinutes * 60_000) } } : {}),
          },
          select: { id: true },
        });
        if (active) throw new ConflictException('Cannot publish while an attempt is in progress');
      }

      const liveQuestions = { assessmentId: id, organizationId, deletedAt: null, bankSampleCandidate: false };
      const tracksPublication = current.status === 'published' || action === 'publish';
      const previousQuestions = tracksPublication ? await tx.assessmentQuestion.findMany({
        where: liveQuestions, select: { ...assessmentRevisionQuestionSelect, bankEntryId: true },
      }) : [];
      const linked = tracksPublication ? previousQuestions : await tx.assessmentQuestion.findMany({
        where: { ...liveQuestions, bankEntryId: { not: null } }, select: { id: true, bankEntryId: true },
      });
      const linkedIds = new Set(linked.filter((question) => question.bankEntryId).map((question) => question.id));
      const deletedAt = new Date();
      await tx.assessmentQuestion.updateMany({
        where: { ...liveQuestions, id: { notIn: content.questions.map((question) => question.id) } },
        data: { deletedAt },
      });
      for (const [order, { id: questionId, options, definition, ...fields }] of content.questions.entries()) {
        if (linkedIds.has(questionId)) {
          await tx.assessmentQuestion.update({ where: { id: questionId }, data: { points: fields.points, order } });
          continue;
        }
        const question = { ...fields, order, definition: definition ?? Prisma.DbNull, deletedAt: null };
        await tx.assessmentQuestion.upsert({
          where: { id: questionId, assessmentId: id, organizationId },
          update: question,
          create: { ...question, id: questionId, assessmentId: id, organizationId },
        });
        await tx.assessmentAnswerOption.updateMany({
          where: { questionId, organizationId, deletedAt: null, id: { notIn: options.map((option) => option.id) } },
          data: { deletedAt },
        });
        for (const [optionOrder, { id: optionId, ...fields }] of options.entries()) {
          const option = { ...fields, order: optionOrder, deletedAt: null };
          await tx.assessmentAnswerOption.upsert({
            where: { id: optionId, questionId, organizationId },
            update: option,
            create: { ...option, id: optionId, questionId, organizationId },
          });
        }
      }
      const result = await tx.assessment.update({
        where,
        data: {
          ...content.settings,
          updatedAt,
          status: action === 'save' ? current.status : ({ publish: 'published', archive: 'archived', draft: 'draft' } as const)[action],
          editorDraft: Prisma.DbNull,
        },
        select: { updatedAt: true, status: true },
      });
      if (tracksPublication) {
        const [placements, questions] = await Promise.all([
          action === 'publish' ? tx.assessmentPlacement.findMany({
            where: { assessmentId: id, organizationId, deletedAt: null, longreadBlockId: { not: null } },
            select: { lessonId: true, longreadId: true, longreadBlockId: true },
          }) : [],
          tx.assessmentQuestion.findMany({ where: liveQuestions, select: assessmentRevisionQuestionSelect }),
        ]);
        const byId = new Map(questions.map((question) => [question.id, question]));
        const previousById = new Map(previousQuestions.map((question) => [question.id, { ...question, bankEntryId: undefined }]));
        const added = questions.filter((question) => !previousById.has(question.id)).map(({ id, title }) => ({ id, title }));
        const modified = questions.filter((question) => {
          const previous = previousById.get(question.id);
          return previous && stableJson(previous) !== stableJson(question);
        }).map(({ id, title }) => ({ id, title }));
        const archived = previousQuestions.filter((question) => !byId.has(question.id)).map(({ id, title }) => ({ id, title }));
        if (placements.length) {
          const { title, passingScore, maxAttempts } = content.settings;
          const assessment = { id, title, passingScore, maxAttempts };
          const lessons = [...new Set(placements.flatMap(({ lessonId }) => lessonId ? [lessonId] : []))];
          const blocks = new Set(placements.map(({ longreadBlockId }) => longreadBlockId));
          const longreadIds = [...new Set(placements.flatMap(({ longreadId }) => longreadId ? [longreadId] : []))];
          await refreshPublishedAssessmentExercises(tx, organizationId, lessons, (old, blockId) => {
            if (old.assessment.id !== id || !blocks.has(blockId)) return old;
            const question = byId.get(old.id);
            return question ? frozenAssessmentQuestionSchema.parse({ ...question, points: old.points, assessment }) : null;
          }, actorId, longreadIds);
        }
        await tx.auditLog.create({ data: {
          organizationId, actorId, action: `assessment.editor.${action}`, targetType: 'assessment', targetId: id,
          summary: content.settings.title,
          metadata: { revision, changedSettings, added, modified, archived, previousStatus: current.status, status: result.status },
        } });
      }
      return result;
    }, { timeout: 15000 });
  }

  async setDefaultTheme(organizationId: string, theme: AssessmentTheme) {
    await this.prisma.organization.update({ where: { id: organizationId }, data: { assessmentTheme: theme } });
    return theme;
  }

  private validatePresentationTimer(presentation: unknown, timeLimitMinutes?: number | null) {
    if (timeLimitMinutes && assessmentPresentationSchema.safeParse(presentation).data?.titleScreen === false) {
      throw new BadRequestException('A timed assessment requires a title screen');
    }
  }

  /**
   * PR 540: a survey is standalone (not in a course or a longread) and its mode is fixed once someone has answered,
   * so neither a test's pass statistics nor a survey's report is ever rewritten by a later switch.
   */
  private async assertModeAllowed(db: Prisma.TransactionClient | PrismaService,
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

  private validateLimits(input: UpdateAssessmentInput, current: { maxAttempts: number | null; timeLimitMinutes: number | null }) {
    if (input.maxAttempts != null && input.maxAttempts > 10 && input.maxAttempts !== current.maxAttempts) {
      throw new BadRequestException('Attempt limit must be between 1 and 10');
    }
    if (input.timeLimitMinutes != null && input.timeLimitMinutes > 600 && input.timeLimitMinutes !== current.timeLimitMinutes) {
      throw new BadRequestException('Time limit must be between 1 and 600 minutes');
    }
  }

  async listPlacements(assessmentId: string, organizationId: string) {
    await this.getAssessment(assessmentId, organizationId);
    return this.prisma.assessmentPlacement.findMany({
      where: { assessmentId, organizationId, deletedAt: null, course: { deletedAt: null } },
      orderBy: { id: 'asc' },
    });
  }

  async attachPlacement(assessmentId: string, organizationId: string, input: AssessmentPlacementInput) {
    const { questionId, ...location } = { ...input };
    const target = await this.prisma.assessment.findFirst({ where: { id: assessmentId, organizationId, deletedAt: null }, select: { mode: true } });
    if (target?.mode === 'survey') throw new BadRequestException('A survey cannot be placed in a course');
    if (input.courseId) await this.ensureCourseExists(input.courseId, organizationId);
    if (input.lessonId && input.courseId) await this.ensureLessonBelongsToCourse(input.lessonId, input.courseId, organizationId);
    return this.prisma.$transaction(async (tx) => {
      const assessment = await tx.assessment.findFirst({
        where: { id: assessmentId, organizationId, deletedAt: null }, select: { id: true },
      });
      if (!assessment) throw new NotFoundException('Assessment not found');
      if (input.longreadBlockId) {
        const document = await tx.longreadDocument.findFirst({
          where: input.longreadId ? { longreadId: input.longreadId, organizationId, longread: { deletedAt: null } } : documentWhere(input.lessonId!, organizationId),
          select: { id: true, longreadId: true },
        });
        if (!document) throw new NotFoundException('Longread not found');
        location.longreadId = document.longreadId ?? undefined;
        await tx.$queryRaw`SELECT id FROM longread_documents WHERE id = ${document.id}::uuid FOR UPDATE`;
        const block = await tx.longreadBlock.findFirst({
          where: { id: input.longreadBlockId, organizationId, type: 'exercise',
            chapter: { documentId: document.id } },
          select: { id: true, content: true },
        });
        if (!block) throw new NotFoundException('Longread exercise not found');
        const question = await tx.assessmentQuestion.findFirst({
          where: { id: questionId, assessmentId, organizationId, deletedAt: null }, select: { id: true },
        });
        if (!question) throw new NotFoundException('Assessment question not found');
        await tx.assessmentPlacement.updateMany({
          where: { organizationId, longreadBlockId: block.id, assessmentId: { not: assessmentId }, deletedAt: null },
          data: { deletedAt: new Date() },
        });
        const content = block.content && typeof block.content === 'object' && !Array.isArray(block.content) ? block.content : {};
        await tx.longreadBlock.update({ where: { id: block.id }, data: { content: { ...content, questionId: question.id } } });
        await tx.longreadDocument.update({ where: { id: document.id }, data: { draftRevision: { increment: 1 } } });
      }
      const locationKey = input.longreadBlockId ? `block:${input.longreadBlockId}`
        : input.lessonId ? `lesson:${input.lessonId}` : `course:${input.courseId}`;
      return tx.assessmentPlacement.upsert({
        where: { assessmentId_locationKey: { assessmentId, locationKey } },
        create: { assessmentId, organizationId, locationKey, ...location },
        update: { deletedAt: null },
      });
    });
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
      await this.ensureQuestionsHaveCorrectOption(assessmentId, organizationId, assessment.mode);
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
      select: { id: true, organizationId: true, courseId: true, isLongreadExercise: true, mode: true, maxAttempts: true, timeLimitMinutes: true, presentation: true },
    });

    if (!assessment) {
      throw new NotFoundException('Assessment not found');
    }
    await this.assertModeAllowed(this.prisma, assessment, input.mode ?? assessment.mode);

    this.validateLimits(input, assessment);
    this.validatePresentationTimer(assessment.presentation, input.timeLimitMinutes);
    if (input.status === 'published') await this.ensureQuestionsHaveCorrectOption(assessmentId, organizationId, input.mode ?? assessment.mode);
    return this.prisma.assessment.update({
      where: { id: assessmentId, organizationId },
      data: input,
      select: assessmentSelect,
    });
  }

  async deleteAssessment(assessmentId: string, organizationId: string, instructorId?: string) {
    // SELECT ... FOR UPDATE locks the assessment row for the rest of this transaction, so a
    // concurrent startAttempt() (which takes the same lock before creating its attempt row —
    // see AssessmentAttemptsService.startAttempt) is fully serialized against this delete:
    // whichever transaction gets the lock first is the one the other sees committed.
    const outcome = await this.prisma.$transaction(async (tx) => {
      await lockAssessmentFolders(tx, organizationId);
      const rows = await tx.$queryRaw<{ id: string; slug: string; timeLimitMinutes: number | null }[]>`
        SELECT id, slug, time_limit_minutes AS "timeLimitMinutes" FROM assessments
        WHERE id = ${assessmentId}::uuid AND organization_id = ${organizationId}::uuid AND deleted_at IS NULL
        FOR UPDATE
      `;
      const assessment = rows[0];

      if (!assessment) {
        return 'not-found' as const;
      }

      if (instructorId && !await tx.assessment.findFirst({
        where: { id: assessmentId, organizationId, ...assessmentCourseScope(organizationId, instructorId) },
        select: { id: true },
      })) return 'not-found' as const;

      // An in_progress attempt only blocks deletion while it's still within its time limit — an
      // abandoned attempt past its deadline is spent (createAttempt would force passed: false on
      // late submission anyway) and shouldn't hold the assessment hostage forever. If the time
      // limit itself was since removed, there's no expiry to check against, so any in_progress
      // attempt still blocks.
      const activeAttempt = await tx.assessmentAttempt.findFirst({
        where: {
          assessmentId,
          status: 'in_progress',
          deletedAt: null,
          ...(assessment.timeLimitMinutes
            ? { startedAt: { gt: new Date(Date.now() - assessment.timeLimitMinutes * 60_000) } }
            : {}),
        },
        select: { id: true },
      });

      if (activeAttempt) {
        return 'conflict' as const;
      }

      await tx.assessment.update({
        where: { id: assessmentId, organizationId },
        data: { deletedAt: new Date(), slug: releaseSlugOnDelete(assessment.slug, assessment.id) },
      });

      return 'ok' as const;
    });

    if (outcome === 'not-found') {
      throw new NotFoundException('Assessment not found');
    }

    if (outcome === 'conflict') {
      throw new AssessmentAttemptInProgressException();
    }
  }

  private async ensureCourseExists(courseId: string, organizationId: string) {
    const course = await this.prisma.course.findFirst({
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

  /**
   * Publishing an empty test or one with a question nobody can answer correctly would otherwise
   * only surface as a hard failure for the first learner to attempt it (createAttempt).
   */
  private async ensureQuestionsHaveCorrectOption(assessmentId: string, organizationId: string, mode: 'graded' | 'survey' = 'graded') {
    const questions = await this.prisma.assessmentQuestion.findMany({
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

  private async ensureLessonBelongsToCourse(lessonId: string, courseId: string, organizationId: string) {
    const lesson = await this.prisma.lesson.findFirst({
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
}

export class AssessmentAttemptInProgressException extends BadRequestException {
  constructor() {
    super('Cannot delete an assessment with an attempt in progress');
  }
}
