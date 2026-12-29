import { localizeLongread, longreadLanguageSchema, longreadLanguages, type LongreadLanguage } from '@lms/shared/longread-translations';
import { learningHistorySchema, type VersionLearning } from '@lms/shared/longread-progress';
import { Prisma } from '@prisma/client';
import { certifyReading } from '../../common/longread-certificate.js';
import { raisedSnapshot } from '../../common/attempt-grants.js';
import { completionState, completionView, chapterAccessible } from './longread-completion.js';
import { captureExerciseQuestions, publicExerciseQuestion } from './longread-exercise-snapshot.js';
import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, Optional, UnprocessableEntityException } from '@nestjs/common';
import { isLearnerOnly, isOrgWideGrant, type CurrentUser } from '../auth/public.js';
import { RemediationRecheckService } from '../checklists/public.js';
import { LearningTargetResolverService } from '../learning-targets/public.js';
import { PrismaService } from '../../database/prisma.service.js';
import { countOutcome, longreadEvents } from '../../common/observability/metrics.js';
import { LongreadsService } from './longreads.service.js';
import { LongreadVersionsService } from './longread-versions.service.js';
import { mergeReadingPosition, readerView, readingState, validHeading, visibleReaderChapters, type ReaderSnapshot } from './longread-reader.js';
import type { LongreadPositionInput, LongreadPreviewState } from './longreads.schemas.js';
/** `check`: the preview acts as a reader, from the state the preview window keeps. */
export type PreviewCheck = { state: LongreadPreviewState; action?: 'continue' | 'complete'; blockId?: string; chapter?: string };
import { documentWhere, type DocRef } from './longread-document-ref.js';

type ReaderActor = Pick<CurrentUser, 'id' | 'organizationId' | 'roles'> & Partial<Pick<CurrentUser, 'locale'>>;
/** Where a person reads: through a course lesson (a string is a lesson id) or on their own, without a course. */
export type ReadPlace = string | { lessonId: string } | { longreadId: string };
const standaloneOf = (place: ReadPlace) => (typeof place === 'object' && 'longreadId' in place ? place.longreadId : null);
const lessonOf = (place: ReadPlace) => (typeof place === 'string' ? place : 'lessonId' in place ? place.lessonId : '');

@Injectable()
export class LongreadReaderService {
  constructor(private readonly prisma: PrismaService, private readonly versions: LongreadVersionsService, private readonly drafts: LongreadsService, private readonly learningTargets: LearningTargetResolverService = new LearningTargetResolverService(prisma), @Optional() private readonly rechecks?: RemediationRecheckService) {}

  /**
   * Who may read: in a course, the person the course is open to; on its own, the person it was given to or who opened its link. Everyone else
   * gets "not found". Returns the place as one id (the lesson of a course, or the longread read on its own), the way the reader's own marks keep it.
   */
  async assertReadable(place: ReadPlace, actor: ReaderActor): Promise<{ place: string; longreadId: string | null; lessonId: string }> {
    const { organizationId, id: userId } = actor;
    const longreadId = standaloneOf(place), lessonId = lessonOf(place);
    if (longreadId) {
      const longread = await this.prisma.longread.findFirst({ where: { id: longreadId, organizationId, deletedAt: null }, select: { id: true } });
      if (!longread) throw new NotFoundException('Longread not found');
      // PR 552: a learner reads a longread outside a course only when it is given to them or they opened its current link.
      if (isLearnerOnly(actor.roles) && !isOrgWideGrant(actor)) {
        const [assignment, link] = await Promise.all([
          this.prisma.longreadAssignment.findFirst({ where: { longreadId, organizationId, userId }, select: { userId: true } }),
          this.prisma.longreadLinkAccess.findFirst({ where: { longreadId, organizationId, userId }, select: { userId: true } }),
        ]);
        if (!assignment && !link) throw new NotFoundException('Longread not found');
      }
      return { place: longreadId, longreadId, lessonId: '' };
    }
    const lesson = await this.prisma.lesson.findFirst({ where: { id: lessonId, organizationId, deletedAt: null, type: 'longread', course: { deletedAt: null } }, select: { courseId: true, course: { select: { status: true, selfEnrollmentEnabled: true } } } });
    if (!lesson) throw new NotFoundException('Longread not found');
    if (isLearnerOnly(actor.roles) && !isOrgWideGrant(actor)) {
      const resolution = await this.learningTargets.resolveForUser(organizationId, userId, lesson.courseId, { course: lesson.course });
      if (lesson.course.status !== 'published' || !resolution.isEntitled) throw new NotFoundException('Longread not found');
    }
    return { place: lessonId, longreadId: null, lessonId };
  }

  async snapshot(place: ReadPlace, actor: ReaderActor): Promise<ReaderSnapshot> {
    const { organizationId, id: userId } = actor;
    const where = await this.assertReadable(place, actor);
    const published = where.longreadId
      ? await this.versions.readPublishedStandalone(where.longreadId, organizationId, userId, true)
      : await this.versions.readPublished(where.lessonId, organizationId, userId, true);
    return { ...published, chapters: visibleReaderChapters(published.chapters) };
  }

  async read(lessonId: ReadPlace, actor: ReaderActor, chapter?: string, language?: LongreadLanguage) {
    return countOutcome(longreadEvents, 'chapter_opened', () => this.visit(lessonId, actor, { chapter, language }));
  }

  async position(lessonId: ReadPlace, actor: ReaderActor, input: LongreadPositionInput) {
    if (input.offline && input.offline.userId !== actor.id) throw new ForbiddenException();
    return this.visit(lessonId, actor, { ...input, ...(input.offline?.complete && { action: 'complete' }) });
  }

  async complete(lessonId: ReadPlace, actor: ReaderActor, input: { version: number; chapter: string; blockId?: string; language?: LongreadLanguage }) {
    return countOutcome(longreadEvents, 'chapter_completed', () => this.visit(lessonId, actor, { ...input, action: input.blockId ? 'continue' : 'complete' }));
  }

  private async visit(...[place, actor, input]: Parameters<LongreadReaderService['record']>) {
    const view = await this.record(place, actor, input);
    // Plan 28.11 (1): a lesson given after a mistake has been read, so the repeat can be offered.
    const longreadId = standaloneOf(place);
    if (longreadId && view.completion.completed) await this.rechecks?.onRead(actor.organizationId, actor.id, longreadId);
    return view;
  }

  private async record(place: ReadPlace, actor: ReaderActor, input: { chapter?: string; language?: LongreadLanguage; version?: number; headingIndex?: number | null; scrollFraction?: number; mode?: 'navigate' | 'bookmark'; action?: 'continue' | 'complete'; blockId?: string; offline?: LongreadPositionInput['offline'] }) {
    const snapshot = await raisedSnapshot(this.prisma, actor, await this.snapshot(place, actor));
    const { translations, ...settings } = snapshot.settings;
    const requested = input.language ?? longreadLanguageSchema.safeParse(actor.locale).data ?? translations?.primary;
    const language = translations && requested ? (translations.versions[requested] ? requested : translations.primary) : undefined;
    const longreadId = standaloneOf(place), lessonId = lessonOf(place);
    if (input.version !== undefined && snapshot.version !== input.version) throw new ConflictException('Longread version changed');
    return this.prisma.$transaction(async (tx) => {
      const include = { longreadRevision: { select: { id: true, number: true, documentId: true, document: { select: { longreadId: true } } } } };
      // The two places keep the same row shape; only the table differs, so nothing below knows which one it is.
      const found = longreadId
        ? await tx.longreadReading.findFirst({ where: { longreadId, organizationId: actor.organizationId, userId: actor.id }, select: { id: true } })
        : await tx.progress.findFirst({ where: { lessonId, organizationId: actor.organizationId, userId: actor.id, deletedAt: null }, select: { id: true } });
      if (!found) throw new NotFoundException('Longread not found');
      if (longreadId) await tx.$queryRaw`SELECT id FROM longread_readings WHERE id = ${found.id}::uuid FOR UPDATE`;
      else await tx.$queryRaw`SELECT id FROM progress WHERE id = ${found.id}::uuid FOR UPDATE`;
      const row = longreadId
        ? await tx.longreadReading.findUniqueOrThrow({ where: { id: found.id }, include })
        : await tx.progress.findUniqueOrThrow({ where: { id: found.id }, include });
      if (!row.longreadRevision || row.longreadRevision.number !== snapshot.version) throw new ConflictException('Longread version changed');
      const now = (await tx.$queryRaw<{ now: Date }[]>`SELECT clock_timestamp() AS now`)[0]!.now;
      const occurredAt = input.offline?.occurredAt;
      if (occurredAt !== undefined && occurredAt > now.getTime() + 60_000) throw new BadRequestException('Invalid offline reading time');
      const raw = row.longreadReadingState as { learning?: unknown; language?: LongreadLanguage; resetAt?: number } | null;
      if (occurredAt !== undefined && raw?.resetAt && occurredAt <= raw.resetAt) throw new ConflictException('Longread progress was reset');
      const parsed = learningHistorySchema.safeParse(raw?.learning);
      const history = parsed.success ? parsed.data : {};
      const learning: VersionLearning = history[String(snapshot.version)] ?? { chapters: {} };
      // Preserve completed pre-390 reading records; immutable old versions had no Continue blocks.
      if (!Object.keys(history).length && row.status === 'completed' && !snapshot.chapters.some((c) => c.blocks.some((b) => b.type === 'continue'))) {
        for (const chapter of snapshot.chapters) learning.chapters[chapter.anchor] = { enteredAt: row.createdAt.toISOString(), completedAt: (row.completedAt ?? now).toISOString(), passed: [] };
      }
      const previous = readingState(snapshot, row.longreadReadingState), anchor = input.chapter ?? previous.chapter;
      const index = snapshot.chapters.findIndex((c) => c.anchor === anchor);
      if (index < 0 || !chapterAccessible(snapshot, learning, index)) throw new NotFoundException('Longread chapter not found');
      if (input.mode === 'bookmark' && !input.offline && previous.chapter !== anchor) throw new ConflictException('Reading chapter changed');
      // The record is keyed by the anchor stored in the version, never by the text of the request.
      const key = snapshot.chapters[index]!.anchor;
      if (!learning.chapters[key]) learning.chapters[key] = { enteredAt: now.toISOString(), passed: [] };
      // Exercise results count in the place they were answered in (PR 549): the course, or reading alone.
      const attempts = await tx.assessmentAttempt.findMany({ where: { organizationId: actor.organizationId, userId: actor.id, courseId: longreadId ? null : (row as { courseId: string }).courseId, longreadRevisionId: row.longreadRevision.id, deletedAt: null }, select: { status: true, longreadBlockId: true, assessmentId: true, countsTowardResults: true, answers: { where: { deletedAt: null }, select: { isCorrect: true } } } });
      let completion = await completionState(tx, row.longreadRevision.documentId, snapshot, learning, attempts, now);
      const current = completion.chapters[index]!;
      const saved = learning.chapters[key]!;
      if (input.action === 'continue') {
        const gate = current.gates.find((g) => g.blockId === input.blockId);
        if (!gate) throw new NotFoundException('Continue block not found');
        if (!gate.passed && gate.reasons.length) throw new UnprocessableEntityException({ message: 'Continue is blocked', reasons: gate.reasons });
        if (!saved.passed.includes(gate.blockId)) saved.passed.push(gate.blockId);
      }
      if (input.action === 'complete' && !saved.completedAt) {
        if (current.reasons.length) throw new UnprocessableEntityException({ message: 'Chapter is not complete', reasons: current.reasons });
        saved.completedAt = new Date(Math.max(Date.parse(saved.enteredAt), Math.min(occurredAt ?? now.getTime(), now.getTime()))).toISOString();
      }
      if (input.action) completion = await completionState(tx, row.longreadRevision.documentId, snapshot, learning, attempts, now);
      learning.summary = completion; history[String(snapshot.version)] = learning;
      const state = mergeReadingPosition(previous, index, input.mode && !input.offline?.complete
        ? { chapter: anchor, headingIndex: input.headingIndex, scrollFraction: input.scrollFraction, occurredAt }
        : undefined, now.getTime());
      // The completion policy controls access; the old cursor frontier is only a bookmark.
      const unmasked = readerView({ ...snapshot, settings: { ...snapshot.settings, readingOrder: 'free' } }, state, anchor);
      const view = completionView({ ...unmasked, settings }, completion);
      const shown = view.chapters[index]!;
      if (input.headingIndex !== undefined && !validHeading(shown, input.headingIndex)) throw new BadRequestException('Invalid reading heading');
      const savedLanguage = !input.offline || state.positionAt !== previous.positionAt ? language : raw?.language;
      const data = {
        longreadReadingState: { ...state, learning: history, ...(raw?.resetAt ? { resetAt: raw.resetAt } : {}), ...(savedLanguage ? { language: savedLanguage } : {}) } as unknown as Prisma.InputJsonValue,
        score: completion.percentage,
        status: completion.completed ? 'completed' as const : 'in_progress' as const,
        completedAt: completion.completed ? new Date(Math.max(...completion.chapters.filter((c) => c.required && c.completedAt).map((c) => new Date(c.completedAt!).getTime()))) : null,
      };
      if (longreadId) await tx.longreadReading.update({ where: { id: row.id }, data });
      else await tx.progress.update({ where: { id: row.id }, data });
      await certifyReading(tx, { actor, longreadId, completed: completion.completed, certificate: settings.certificate, state: raw });
      const feedbackEnabled = Boolean(longreadId ?? row.longreadRevision.document.longreadId);
      if (!translations || !requested) return { ...view, feedbackEnabled };
      // Localize the visible projection after the normal version, completion and access rules have run.
      const projected = requested === translations.primary ? null : localizeLongread(translations, requested, view.chapters, settings.cover);
      const chapters = projected?.chapters ?? view.chapters;
      const titles = new Map(chapters.map((chapter) => [chapter.anchor, chapter.title]));
      return {
        ...view,
        feedbackEnabled,
        settings: projected && settings.cover ? { ...settings, cover: projected.cover as typeof settings.cover } : settings,
        chapters: chapters.map((chapter) => ({ ...chapter, blocks: chapter.blocks.map((block) => {
          const publicBlock = { ...block };
          delete publicBlock.translationId;
          return publicBlock;
        }) })),
        completion: { ...completion, chapters: completion.chapters.map((chapter) => ({ ...chapter, title: titles.get(chapter.anchor) ?? chapter.title })) },
        language: {
          primary: translations.primary,
          requested,
          available: longreadLanguages.filter((value) => value === translations.primary || translations.versions[value]),
          fallbackChapters: projected?.fallbackChapters ?? [],
          fallbackCover: projected?.fallbackCover ?? false,
        },
      };
    });
  }

  /** Author-only draft read: deliberately never calls the published reader/pinning path. */
  async preview(ref: DocRef, organizationId: string, chapterId?: string, check?: PreviewCheck) {
    const draft = await this.drafts.getDraft(ref, organizationId);
    const chapters = draft.chapters.filter((chapter) => !chapter.hidden);
    const selected = chapterId ? chapters.find((chapter) => chapter.id === chapterId) : check?.chapter ? chapters.find((chapter) => chapter.anchor === check.chapter) : chapters[0];
    if (!selected) throw new NotFoundException('Longread chapter not found');
    const captured = await captureExerciseQuestions(this.prisma, { lessonId: draft.lessonId, longreadId: draft.longreadId ?? null }, organizationId, chapters);
    const projected = captured.chapters.map((chapter) => ({ ...chapter, blocks: chapter.blocks.map(({ question, ...block }) => ({ ...block, ...(question ? { question: publicExerciseQuestion(question, `preview:${block.id}`) } : {}) })) }));
    const settings = { ...draft.settings };
    delete settings.translations;
    delete settings.languageVersions;
    const snapshot = { ...draft, settings, version: draft.revision, chapters: visibleReaderChapters(projected as unknown as ReaderSnapshot['chapters']) };
    const view = { ...readerView(snapshot, { version: draft.revision, chapter: selected.anchor, headingIndex: null, maxReached: chapters.length - 1 }, undefined, true), draftRevision: draft.revision };
    if (!check) return view;
    // «Check the conditions»: the preview behaves as a reader would, from the state the preview window keeps (answers, passed «Continue», finished chapters).
    // The window sends the state with every request and gets the new one back; nothing is stored here.
    const document = await this.prisma.longreadDocument.findFirst({ where: documentWhere(ref, organizationId), select: { id: true } });
    if (!document) throw new NotFoundException('Longread not found');
    const now = Date.now(), state: LongreadPreviewState = { entered: { ...check.state.entered }, passed: [...check.state.passed], completed: [...check.state.completed], answers: { ...check.state.answers } };
    const attempts = () => Object.entries(state.answers).map(([blockId, isCorrect]) => ({ status: 'graded', longreadBlockId: blockId, assessmentId: blockId, countsTowardResults: false, answers: [{ isCorrect }] }));
    const learningOf = (): VersionLearning => ({ chapters: Object.fromEntries(snapshot.chapters.map((chapter) => [chapter.anchor, {
      enteredAt: new Date(state.entered[chapter.anchor] ?? now).toISOString(),
      ...(state.completed.includes(chapter.anchor) ? { completedAt: new Date(now).toISOString() } : {}),
      passed: chapter.blocks.flatMap((block) => block.id && state.passed.includes(block.id) ? [block.id] : []),
    }])) });
    let completion = await completionState(this.prisma, document.id, snapshot, learningOf(), attempts(), new Date(now));
    if (check.action) {
      // Same rule as for a reader: the step is accepted only when nothing is left in the way.
      if (check.action === 'continue' && check.blockId) {
        const owner = completion.chapters.find((item, index) => item.accessible && snapshot.chapters[index]!.blocks.some((block) => block.id === check.blockId));
        const gate = owner?.gates.find((item) => item.blockId === check.blockId);
        if (gate && !gate.passed && !gate.reasons.length && !state.passed.includes(check.blockId)) state.passed.push(check.blockId);
      }
      if (check.action === 'complete' && check.chapter) {
        const target = completion.chapters.find((item) => item.anchor === check.chapter);
        if (target?.accessible && !target.completedAt && !target.reasons.length) state.completed.push(check.chapter);
      }
      completion = await completionState(this.prisma, document.id, snapshot, learningOf(), attempts(), new Date(now));
    }
    const gated = completionView(view, completion);
    const open = gated.navigation.allowedAnchors;
    const chapter = open.includes(view.navigation.chapter) ? view.navigation.chapter : open[0] ?? snapshot.chapters[0]!.anchor;
    state.entered[chapter] ??= now;
    const position = snapshot.chapters.findIndex((item) => item.anchor === chapter);
    const next = snapshot.chapters[position + 1]?.anchor;
    return { ...gated, previewState: state, navigation: { ...gated.navigation, chapter, headingIndex: null, previousAnchor: snapshot.chapters[position - 1]?.anchor ?? null, nextAnchor: next && open.includes(next) ? next : null } };
  }
}
