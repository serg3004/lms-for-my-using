import { assertNoForeignLeases } from './longread-editor-leases.js';
import { metricBlockId } from './longread-metric-block.js';
import { incompleteLongreadLanguages, remapLongreadTranslations } from '@lms/shared/longread-translations';
import { randomUUID } from 'node:crypto';
import { frozenAssessmentQuestionSchema } from '../../common/assessment-frozen.js';
import { captureExerciseQuestions, publicExerciseQuestion, visibleExercises } from './longread-exercise-snapshot.js';
import { stableJson } from '../../common/stable-json.js';
import { checkLongreadFiles } from './longread-file-references.js';
import { documentWhere, placementLessons, refLessonId, type DocRef } from './longread-document-ref.js';
import { ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { Prisma, type LongreadRevision } from '@prisma/client';

import { countOutcome, longreadEvents } from '../../common/observability/metrics.js';
import { PrismaService } from '../../database/prisma.service.js';
import { AuditLogService } from '../audit-log/public.js';
import { longreadBlockSettingsSchema } from '@lms/shared/longread-theme';
import { accessibilityWarnings, checkPublishable, type SnapshotChapter } from './longread-publish-check.js';
import { longreadSettingsSchema, type LongreadSettings } from './longreads.schemas.js';
import { LongreadsService } from './longreads.service.js';

type Tx = Prisma.TransactionClient;

const documentScope = documentWhere;
const auditTarget = (ref: DocRef) => (typeof ref !== 'string' && 'longreadId' in ref ? { targetType: 'longread', targetId: ref.longreadId } : { targetType: 'lesson', targetId: refLessonId(ref)! });

function readSettings(raw: unknown): LongreadSettings {
  return { ...longreadSettingsSchema.parse({}), ...(typeof raw === 'object' && raw !== null ? raw : {}) } as LongreadSettings;
}

function asSnapshot(raw: unknown): SnapshotChapter[] {
  return Array.isArray(raw) ? (raw as SnapshotChapter[]) : [];
}

/** Publishing, immutable versions, history, restore and the learner-facing read (PR 382). */
@Injectable()
export class LongreadVersionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly longreads: LongreadsService,
    private readonly auditLog: AuditLogService = new AuditLogService(prisma),
  ) {}

  /** Serialises publishes, restores and unpublishes of one document: they queue on the row lock instead of racing. */
  private async lockDocument(tx: Tx, documentId: string) {
    await tx.$queryRaw`SELECT id FROM longread_documents WHERE id = ${documentId}::uuid FOR UPDATE`;
  }

  private async draftSnapshot(db: Tx | PrismaService, documentId: string, translations?: LongreadSettings['translations']): Promise<SnapshotChapter[]> {
    const chapters = await db.longreadChapter.findMany({
      where: { documentId },
      orderBy: { order: 'asc' },
      include: { blocks: { orderBy: { order: 'asc' } } },
    });
    return chapters.map((chapter) => ({
      title: chapter.title,
      anchor: chapter.anchor,
      hidden: chapter.hidden,
      ...(chapter.cover ? { cover: chapter.cover as unknown as NonNullable<SnapshotChapter['cover']> } : {}),
      ...(chapter.background ? { background: chapter.background } : {}),
      blocks: chapter.blocks.map((block) => ({
        ...(translations ? { translationId: block.id } : {}),
        ...(['exercise', 'continue', 'reaction'].includes(block.type) ? { id: block.id } : {}),
        metricId: block.id,
        type: block.type, schemaVersion: block.schemaVersion, content: block.content, title: block.title, hidden: block.hidden,
        ...(block.settings ? { settings: longreadBlockSettingsSchema.parse(block.settings) } : {}),
      })),
    }));
  }

  async publishCheck(ref: DocRef, organizationId: string) {
    await this.longreads.ensureEnabled(organizationId);
    const document = await this.prisma.longreadDocument.findFirst({ where: documentScope(ref, organizationId), select: { id: true, settings: true, longreadId: true } });
    if (!document) throw new NotFoundException('Longread not found');
    const lessonId = (await placementLessons(this.prisma, organizationId, document.id, refLessonId(ref)))[0]?.lessonId ?? refLessonId(ref);
    const settings = readSettings(document.settings);
    const captured = await captureExerciseQuestions(this.prisma, { lessonId, longreadId: document.longreadId }, organizationId, await this.draftSnapshot(this.prisma, document.id, settings.translations));
    const snapshot = captured.chapters;
    const reasons = [...captured.reasons, ...checkPublishable(snapshot, settings), ...await checkLongreadFiles(this.prisma, document.id, { settings: document.settings, chapters: snapshot }, true)];
    return { ok: reasons.length === 0, reasons, warnings: accessibilityWarnings(snapshot, settings.cover),
      ...(settings.translations ? { incompleteLanguages: incompleteLongreadLanguages(settings.translations, snapshot, settings.cover) } : {}) };
  }

  /** Publish or republish: cuts an immutable version from the draft and makes it the one learners open. */
  async publish(ref: DocRef, organizationId: string, draftRevision: number, actorId: string | null) {
    return countOutcome(longreadEvents, 'published', () => this.publishObserved(ref, organizationId, draftRevision, actorId));
  }

  private async publishObserved(ref: DocRef, organizationId: string, draftRevision: number, actorId: string | null) {
    await this.longreads.ensureEnabled(organizationId);

    const result = await this.prisma.$transaction(async (tx) => {
      const found = await tx.longreadDocument.findFirst({ where: documentScope(ref, organizationId), select: { id: true } });
      if (!found) throw new NotFoundException('Longread not found');
      await this.lockDocument(tx, found.id);
      const document = await tx.longreadDocument.findUniqueOrThrow({ where: { id: found.id } });
      const places = await placementLessons(tx, organizationId, document.id, refLessonId(ref));
      const lessonId = places[0]?.lessonId ?? refLessonId(ref);

      if (document.draftRevision !== draftRevision) {
        throw new ConflictException({ message: 'Longread was changed by someone else', currentRevision: document.draftRevision });
      }
      const latest = await tx.longreadRevision.findFirst({ where: { documentId: document.id }, orderBy: { number: 'desc' } });

      const settings = readSettings(document.settings);
      const captured = await captureExerciseQuestions(tx, { lessonId, longreadId: document.longreadId }, organizationId, await this.draftSnapshot(tx, document.id, settings.translations));
      const snapshot = captured.chapters;
      const reasons = [...captured.reasons, ...checkPublishable(snapshot, settings), ...await checkLongreadFiles(tx, document.id, { settings, chapters: snapshot }, true)];
      if (reasons.length) throw new UnprocessableEntityException({ message: 'The longread cannot be published', reasons });
      const exercises = visibleExercises(snapshot);
      if (exercises.length) {
        // PR 549: a longread used in no course has exercises too; its placements carry the longread and no course.
        const lesson = lessonId ? await tx.lesson.findUniqueOrThrow({ where: { id: lessonId }, select: { courseId: true } }) : null;
        await tx.assessmentPlacement.createMany({
          data: exercises.map((block) => ({
            assessmentId: block.question.assessment.id, organizationId, courseId: lesson?.courseId ?? null,
            lessonId, longreadId: document.longreadId, longreadBlockId: block.id, locationKey: `block:${block.id}`,
          })),
          skipDuplicates: true,
        });
      }
      let revision;
      let republished = false;
      if (latest && latest.sourceDraftRevision === document.draftRevision && stableJson(latest.snapshot) === stableJson(snapshot)) {
        // The draft did not change since the latest version: switching it back on creates no duplicate.
        if (document.publishedRevisionId === latest.id) throw new ConflictException('The draft has no changes since the published version');
        revision = latest;
      } else {
        const number = document.lastRevisionNumber + 1;
        revision = await tx.longreadRevision.create({
          data: {
            organizationId,
            documentId: document.id,
            number,
            schemaVersion: document.schemaVersion,
            sourceDraftRevision: document.draftRevision,
            settings,
            snapshot: snapshot as unknown as Prisma.InputJsonValue,
            createdById: actorId,
          },
        });
        await tx.longreadDocument.update({ where: { id: document.id }, data: { lastRevisionNumber: number } });
        republished = document.publishedRevisionId !== null;
      }

      // A version published by hand replaces a planned one.
      await tx.longreadDocument.update({ where: { id: document.id }, data: { publishedRevisionId: revision.id, publishAt: null, publishById: null } });
      // Every course that shows this longread now offers the new version.
      const shown = [...new Set([...places.map((place) => place.lessonId), ...(lessonId ? [lessonId] : [])])];
      if (shown.length) await tx.lesson.updateMany({ where: { id: { in: shown }, organizationId }, data: { status: 'published' } });
      return { version: revision.number, publishedAt: revision.createdAt, republished, warnings: accessibilityWarnings(snapshot, settings.cover),
      ...(settings.translations ? { incompleteLanguages: incompleteLongreadLanguages(settings.translations, snapshot, settings.cover) } : {}) };
    });

    await this.auditLog.record({
      organizationId,
      actorId,
      action: 'longread.published',
      ...auditTarget(ref),
      summary: `Published longread version ${result.version}`,
      metadata: { version: result.version, republished: result.republished },
    });
    return { version: result.version, publishedAt: result.publishedAt, warnings: result.warnings, ...(result.incompleteLanguages ? { incompleteLanguages: result.incompleteLanguages } : {}) };
  }

  /** New openings stop at once; versions, learners' pinned versions and their results stay. */
  async unpublish(ref: DocRef, organizationId: string, actorId: string | null) {
    await this.longreads.ensureEnabled(organizationId);
    await this.prisma.$transaction(async (tx) => {
      const found = await tx.longreadDocument.findFirst({ where: documentScope(ref, organizationId), select: { id: true } });
      if (!found) throw new NotFoundException('Longread not found');
      await this.lockDocument(tx, found.id);
      await tx.longreadDocument.update({ where: { id: found.id }, data: { publishedRevisionId: null, publishAt: null, publishById: null } });
      const places = await placementLessons(tx, organizationId, found.id, refLessonId(ref));
      const shown = [...new Set([...places.map((place) => place.lessonId), ...(refLessonId(ref) ? [refLessonId(ref)!] : [])])];
      if (shown.length) await tx.lesson.updateMany({ where: { id: { in: shown }, organizationId }, data: { status: 'draft' } });
    });
    await this.auditLog.record({
      organizationId,
      actorId,
      action: 'longread.unpublished',
      ...auditTarget(ref),
      summary: 'Unpublished longread',
    });
  }

  async listVersions(ref: DocRef, organizationId: string) {
    await this.longreads.ensureEnabled(organizationId);
    const document = await this.prisma.longreadDocument.findFirst({
      where: documentScope(ref, organizationId),
      select: {
        draftRevision: true,
        publishedRevisionId: true,
        revisions: {
          orderBy: { number: 'desc' },
          select: { id: true, number: true, createdAt: true, sourceDraftRevision: true, createdBy: { select: { id: true, firstName: true, lastName: true } } },
        },
      },
    });
    if (!document) throw new NotFoundException('Longread not found');
    return {
      draftRevision: document.draftRevision,
      versions: document.revisions.map((revision) => ({
        number: revision.number,
        createdAt: revision.createdAt,
        author: revision.createdBy ? { id: revision.createdBy.id, name: `${revision.createdBy.firstName} ${revision.createdBy.lastName}`.trim() } : null,
        published: revision.id === document.publishedRevisionId,
      })),
    };
  }

  /** Replaces the draft with a copy of an old version; the version itself, and every other one, is left untouched. */
  async restoreVersion(ref: DocRef, organizationId: string, number: number, draftRevision: number, actorId: string | null) {
    await this.longreads.ensureEnabled(organizationId);
    await this.prisma.$transaction(async (tx) => {
      const found = await tx.longreadDocument.findFirst({ where: documentScope(ref, organizationId), select: { id: true } });
      if (!found) throw new NotFoundException('Longread not found');
      await this.lockDocument(tx, found.id);
      const lessonId = (await placementLessons(tx, organizationId, found.id, refLessonId(ref)))[0]?.lessonId ?? refLessonId(ref);

      const revision = await tx.longreadRevision.findUnique({ where: { documentId_number: { documentId: found.id, number } } });
      if (!revision) throw new NotFoundException('Version not found');

      const swapped = await tx.longreadDocument.updateMany({
        where: { id: found.id, draftRevision },
        data: { draftRevision: { increment: 1 }, settings: revision.settings as Prisma.InputJsonValue },
      });
      if (swapped.count === 0) {
        const current = await tx.longreadDocument.findUnique({ where: { id: found.id }, select: { draftRevision: true } });
        throw new ConflictException({ message: 'Longread was changed by someone else', currentRevision: current?.draftRevision ?? null });
      }

      const { editorLeases } = await tx.longreadDocument.findUniqueOrThrow({ where: { id: found.id }, select: { editorLeases: true } });
      assertNoForeignLeases(editorLeases, actorId);
      await tx.longreadChapter.deleteMany({ where: { documentId: found.id } });
      const settings = readSettings(revision.settings);
      const translatedBlockIds = new Map<string, string>();
      const restoredQuestions = new Map<string, string>(), restoredAssessments = new Map<string, string>();
      const lesson = lessonId ? await tx.lesson.findUniqueOrThrow({ where: { id: lessonId, organizationId }, select: { courseId: true } }) : null;
      const document = await tx.longreadDocument.findUniqueOrThrow({ where: { id: found.id }, select: { longreadId: true } });
      for (const [chapterIndex, chapter] of asSnapshot(revision.snapshot).entries()) {
        const created = await tx.longreadChapter.create({
          data: { organizationId, documentId: found.id, order: chapterIndex, title: chapter.title, anchor: chapter.anchor, hidden: chapter.hidden, ...(chapter.cover ? { cover: chapter.cover } : {}), ...(chapter.background ? { background: chapter.background } : {}) },
          select: { id: true },
        });
        for (const [blockIndex, block] of chapter.blocks.entries()) {
          let content = block.content as Prisma.InputJsonObject;
          if (block.type === 'exercise' && block.question) {
            const frozen = frozenAssessmentQuestionSchema.parse(block.question);
            let questionId = restoredQuestions.get(frozen.id);
            if (!questionId) {
              let assessmentId = restoredAssessments.get(frozen.assessment.id);
              if (!assessmentId) {
                const assessment = await tx.assessment.create({ data: { organizationId, courseId: lesson?.courseId ?? null, lessonId, longreadId: document.longreadId,
                  title: frozen.assessment.title, createdBy: actorId, isLongreadExercise: true, slug: `longread-restored-${randomUUID()}`, passingScore: frozen.assessment.passingScore,
                  maxAttempts: frozen.assessment.maxAttempts, availableAfterCourseCompletion: false, status: 'draft' } });
                assessmentId = assessment.id; restoredAssessments.set(frozen.assessment.id, assessmentId);
              }
              const question = await tx.assessmentQuestion.create({ data: { organizationId, assessmentId, type: frozen.type,
                title: frozen.title, text: frozen.text, imageUrl: frozen.imageUrl, material: frozen.material, points: frozen.points, order: frozen.order,
                scoringMode: frozen.scoringMode, definition: frozen.definition ?? Prisma.DbNull } });
              await tx.assessmentAnswerOption.createMany({ data: frozen.options.map((option) => ({ text: option.text, imageUrl: option.imageUrl, material: option.material, isCorrect: option.isCorrect, order: option.order, questionId: question.id, organizationId })) });
              questionId = question.id; restoredQuestions.set(frozen.id, questionId);
            }
            content = { ...content, questionId };
          }
          const restored = await tx.longreadBlock.create({
            data: {
              organizationId,
              chapterId: created.id,
              order: blockIndex,
              type: block.type,
              schemaVersion: block.schemaVersion,
              content,
              settings: block.settings,
              title: block.title ?? null,
              hidden: block.hidden ?? false,
            },
            select: { id: true },
          });
          if (block.translationId) translatedBlockIds.set(block.translationId, restored.id);
        }
      }
      if (settings.translations) await tx.longreadDocument.update({ where: { id: found.id }, data: {
        settings: { ...settings, translations: remapLongreadTranslations(settings.translations, translatedBlockIds) },
      } });
    });
    await this.auditLog.record({
      organizationId,
      actorId,
      action: 'longread.version_restored',
      ...auditTarget(ref),
      summary: `Restored longread version ${number} into the draft`,
      metadata: { version: number },
    });
    return this.longreads.getDraft(ref, organizationId);
  }

  /**
   * What a learner opens: the version the learner already started, otherwise the latest published one (which then becomes
   * the learner's pinned version). The draft is never returned here. Every refusal is the same 404.
   */
  async readPublished(lessonId: string, organizationId: string, userId: string, translationSource = false) {
    if (!(await this.longreads.isEnabled(organizationId))) throw new NotFoundException('Not found');
    const lesson = await this.prisma.lesson.findFirst({
      where: { id: lessonId, organizationId, deletedAt: null, status: 'published', type: 'longread' },
      select: { id: true, courseId: true },
    });
    const document = lesson
      ? await this.prisma.longreadDocument.findFirst({ where: { organizationId, OR: [{ lessonId }, { longread: { placements: { some: { lessonId, deletedAt: null } } } }] }, include: { publishedRevision: true } })
      : null;
    if (!lesson || !document?.publishedRevision) throw new NotFoundException('Longread not found');

    let revision = document.publishedRevision;
    const progress = await this.prisma.progress.findFirst({
      where: { courseId: lesson.courseId, lessonId, userId, organizationId },
      select: { id: true, deletedAt: true, longreadRevision: true },
    });
    if (progress?.longreadRevision) {
      revision = progress.longreadRevision;
    } else if (!progress) {
      // PR 548: what the person already read on their own comes along (unless the placement says "read again here").
      const carried = await this.carriedReading(lessonId, document.longreadId, organizationId, userId);
      if (carried?.longreadRevision) revision = carried.longreadRevision;
      try {
        await this.prisma.progress.create({
          data: {
            organizationId, courseId: lesson.courseId, lessonId, userId, status: 'in_progress', longreadRevisionId: revision.id,
            ...(carried ? { longreadReadingState: carried.longreadReadingState as Prisma.InputJsonValue } : {}),
          },
        });
      } catch (error) {
        // A concurrent first open created the row; the unique key makes that the winner.
        if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')) throw error;
      }
    } else if (!progress.deletedAt) {
      await this.prisma.progress.updateMany({ where: { id: progress.id, longreadRevisionId: null }, data: { longreadRevisionId: revision.id } });
    }
    const pinned = await this.prisma.progress.findFirst({
      where: { courseId: lesson.courseId, lessonId, userId, organizationId },
      select: { longreadRevision: true },
    });
    if (pinned?.longreadRevision) revision = pinned.longreadRevision;

    return this.publishedView(revision, userId, lessonId, translationSource);
  }

  /** The standalone place (no course): its own reading row pins the version the person started on. */
  async readPublishedStandalone(longreadId: string, organizationId: string, userId: string, translationSource = false) {
    if (!(await this.longreads.isEnabled(organizationId))) throw new NotFoundException('Not found');
    const document = await this.prisma.longreadDocument.findFirst({
      where: { longreadId, organizationId, longread: { deletedAt: null } }, include: { publishedRevision: true },
    });
    if (!document?.publishedRevision) throw new NotFoundException('Longread not found');
    let revision = document.publishedRevision;
    const existing = await this.prisma.longreadReading.findUnique({ where: { longreadId_userId: { longreadId, userId } }, select: { id: true, longreadRevision: true } });
    if (existing?.longreadRevision) revision = existing.longreadRevision;
    else if (!existing) {
      try {
        await this.prisma.longreadReading.create({ data: { organizationId, longreadId, userId, status: 'in_progress', longreadRevisionId: revision.id } });
      } catch (error) {
        if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')) throw error;
      }
    } else await this.prisma.longreadReading.updateMany({ where: { id: existing.id, longreadRevisionId: null }, data: { longreadRevisionId: revision.id } });
    const pinned = await this.prisma.longreadReading.findUnique({ where: { longreadId_userId: { longreadId, userId } }, select: { longreadRevision: true } });
    if (pinned?.longreadRevision) revision = pinned.longreadRevision;
    return this.publishedView(revision, userId, null, translationSource);
  }

  /** The reading a person did on their own, offered to the course that now uses the same longread. */
  private async carriedReading(lessonId: string, longreadId: string | null, organizationId: string, userId: string) {
    if (!longreadId) return null;
    const placement = await this.prisma.longreadPlacement.findFirst({ where: { lessonId, longreadId, organizationId, deletedAt: null }, select: { readAgain: true, createdAt: true } });
    if (!placement || placement.readAgain) return null;
    const reading = await this.prisma.longreadReading.findUnique({ where: { longreadId_userId: { longreadId, userId } }, select: { createdAt: true, longreadReadingState: true, longreadRevision: true } });
    // Only what was read before the longread came into the course; reading it alone afterwards is a different place.
    return reading && reading.createdAt < placement.createdAt ? reading : null;
  }

  private publishedView(revision: LongreadRevision, userId: string, lessonId: string | null, translationSource: boolean) {
    const settings = readSettings(revision.settings);
    delete settings.languageVersions;
    if (!translationSource) delete settings.translations;
    return {
      lessonId,
      version: revision.number,
      publishedAt: revision.createdAt,
      schemaVersion: revision.schemaVersion,
      settings,
      chapters: asSnapshot(revision.snapshot)
        .filter((chapter) => !chapter.hidden)
        .map((chapter) => ({
          title: chapter.title,
          anchor: chapter.anchor,
          ...(chapter.cover ? { cover: chapter.cover } : {}),
          ...(chapter.background ? { background: chapter.background } : {}),
          blocks: chapter.blocks.map((block, index) => ({ ...(translationSource ? { metricId: metricBlockId(chapter.anchor, index, block) } : {}), ...(translationSource && block.translationId ? { translationId: block.translationId } : {}), ...(block.id ? { id: block.id } : {}), type: block.type, schemaVersion: block.schemaVersion, content: block.content, title: block.title, hidden: block.hidden, ...(block.settings ? { settings: block.settings } : {}), ...(block.type === 'exercise' && block.question ? { question: publicExerciseQuestion(block.question, `${revision.id}:${userId}:${block.id}`) } : {}) })),
        })),
    };
  }
}
