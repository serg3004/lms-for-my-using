import { BadRequestException, ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { submitExerciseSchema } from '@lms/shared/longread-exercises';
import { assessmentAnswerSchema, type AssessmentAnswer } from '@lms/shared/assessment-question-types';
import { raiseBlockLimits } from '../../common/attempt-grants.js';
import { gradeAssessmentAnswers } from '../../common/assessment-grading.js';
import { recordCompletedAssessment } from '../../common/assessment-recording.js';
import { stableJson } from '../../common/stable-json.js';
import { PrismaService } from '../../database/prisma.service.js';
import type { CurrentUser } from '../auth/public.js';
import { documentWhere, type DocRef } from './longread-document-ref.js';
import { LongreadReaderService, type ReadPlace } from './longread-reader.service.js';
import { LongreadsService } from './longreads.service.js';
import { captureExerciseQuestions, visibleExercises, type ExerciseSnapshotBlock } from './longread-exercise-snapshot.js';
import type { SnapshotChapter } from './longread-publish-check.js';

const componentInclude = { answers: true } as const;
type ComponentAttempt = Prisma.AssessmentAttemptGetPayload<{ include: typeof componentInclude }>;
function answerHash(answer: AssessmentAnswer) {
  const response = answer.response;
  const canonical = { ...answer, ...(answer.selectedOptionIds ? { selectedOptionIds: [...answer.selectedOptionIds].sort() } : {}),
    ...(response?.type === 'matching' ? { response: { ...response, pairs: [...response.pairs].sort((a, b) => a.leftId.localeCompare(b.leftId, 'en')) } } : {}),
    ...(response?.type === 'image_drop' ? { response: { ...response, placements: [...response.placements].sort((a, b) => a.zoneId.localeCompare(b.zoneId, 'en')) } } : {}),
    ...(response?.type === 'card_sort' ? { response: { ...response, placements: [...response.placements].sort((a, b) => a.cardId.localeCompare(b.cardId, 'en')) } } : {}),
    ...(response?.type === 'fill_blank' ? { response: { ...response, blanks: [...response.blanks].sort((a, b) => a.blankId.localeCompare(b.blankId, 'en')) } } : {}) };
  return createHash('sha256').update(stableJson(canonical)).digest('hex');
}
function result(attempt: ComponentAttempt, block: ExerciseSnapshotBlock) {
  const answer = attempt.answers[0];
  const own = answer ? assessmentAnswerSchema.safeParse({ questionId: answer.questionId, selectedOptionId: answer.selectedOptionId ?? undefined, selectedOptionIds: answer.selectedOptionIds ?? undefined, response: answer.response ?? undefined }) : null;
  return { ...(own?.success ? { answer: own.data } : {}), attemptId: attempt.id, attempt: attempt.longreadSequence!, score: attempt.score, maxScore: attempt.maxScore, percentage: attempt.percentage,
    passed: attempt.passed, ...(attempt.status === 'pending_review' ? { pendingReview: true } : {}),
    ...(answer?.reviewComment ? { reviewComment: answer.reviewComment } : {}), isCorrect: answer?.isCorrect ?? false,
    ...(block.content.feedback === 'answers' && !(block.question.definition?.type === 'short_answer' && block.question.definition.manualReview) ? { correctDefinition: block.question.definition, correctOptionIds: block.question.options.filter((option) => option.isCorrect).map((option) => option.id) } : {}) };
}

@Injectable()
export class LongreadExercisesService {
  constructor(private readonly prisma: PrismaService, private readonly reader: LongreadReaderService, private readonly drafts: LongreadsService) {}

  /**
   * Where the person reads (PR 549): a course lesson, or the longread on its own. Attempts, results and the limits on them
   * belong to that place, so the same longread in two courses, or read alone, never mixes them.
   */
  private async context(place: ReadPlace, actor: CurrentUser, version: number) {
    const view = await this.reader.read(place, actor);
    if (view.version !== version) throw new ConflictException('Longread version changed');
    const longreadId = typeof place === 'object' && 'longreadId' in place ? place.longreadId : null;
    const lessonId = longreadId ? null : typeof place === 'string' ? place : (place as { lessonId: string }).lessonId;
    const revision = { organizationId: actor.organizationId, number: version };
    const row = longreadId
      ? await this.prisma.longreadReading.findFirst({ where: { longreadId, userId: actor.id, organizationId: actor.organizationId, longreadRevision: revision }, select: { id: true } })
      : await this.prisma.progress.findFirst({ where: { lessonId: lessonId!, userId: actor.id, organizationId: actor.organizationId, deletedAt: null,
        longreadRevision: { ...revision, document: documentWhere(lessonId!, actor.organizationId) } }, select: { id: true } });
    if (!row) throw new NotFoundException('Longread not found');
    const available = new Set(view.chapters.flatMap((chapter) => chapter.blocks.map((block) => block.id).filter((id): id is string => !!id)));
    return { rowId: row.id, longreadId, lessonId, available };
  }

  private async locked(tx: Prisma.TransactionClient, scope: { rowId: string; longreadId: string | null; lessonId: string | null }, actor: CurrentUser, version: number) {
    let revision, courseId: string | null;
    if (scope.longreadId) {
      await tx.$queryRaw`SELECT id FROM longread_readings WHERE id = ${scope.rowId}::uuid FOR UPDATE`;
      const reading = await tx.longreadReading.findFirst({ where: { id: scope.rowId, longreadId: scope.longreadId, organizationId: actor.organizationId, userId: actor.id, longread: { deletedAt: null } }, include: { longreadRevision: true } });
      if (!reading?.longreadRevision || reading.longreadRevision.number !== version) throw new NotFoundException('Longread not found');
      revision = reading.longreadRevision; courseId = null;
    } else {
      await tx.$queryRaw`SELECT id FROM progress WHERE id = ${scope.rowId}::uuid FOR UPDATE`;
      const progress = await tx.progress.findFirst({ where: { id: scope.rowId, lessonId: scope.lessonId!, organizationId: actor.organizationId, userId: actor.id, deletedAt: null }, include: { longreadRevision: true, lesson: { select: { status: true, deletedAt: true } } } });
      if (!progress?.longreadRevision || progress.longreadRevision.number !== version || progress.lesson?.status !== 'published' || progress.lesson.deletedAt) throw new NotFoundException('Longread not found');
      revision = progress.longreadRevision; courseId = progress.courseId;
    }
    const blocks = visibleExercises(revision.snapshot as unknown as SnapshotChapter[]);
    await raiseBlockLimits(tx, actor.organizationId, actor.id, blocks);
    return { courseId, revision, blocks };
  }

  async states(place: ReadPlace, actor: CurrentUser, version: number) {
    const scope = await this.context(place, actor, version);
    return this.prisma.$transaction(async (tx) => {
      const { courseId, revision, blocks } = await this.locked(tx, scope, actor, version);
      const attempts = await tx.assessmentAttempt.findMany({ where: { organizationId: actor.organizationId, userId: actor.id, courseId, longreadRevisionId: revision.id, deletedAt: null }, include: componentInclude, orderBy: { longreadSequence: 'asc' } });
      const tests = [...new Map(blocks.filter((block) => block.content.mode === 'graded').map((block) => [block.question.assessment.id, block.question.assessment])).values()].map((assessment) => {
        const finals = attempts.filter((attempt) => attempt.assessmentId === assessment.id && attempt.countsTowardResults);
        const graded = blocks.filter((block) => block.content.mode === 'graded' && block.question.assessment.id === assessment.id);
        const answered = new Set(attempts.filter((attempt) => !attempt.countsTowardResults && attempt.status === 'completed').map((attempt) => attempt.longreadBlockId));
        return { ...assessment, attemptsUsed: finals.length, remaining: assessment.maxAttempts === null ? null : Math.max(0, assessment.maxAttempts - finals.length),
          requiredRemaining: graded.filter((block) => block.content.required && !answered.has(block.id)).length,
          latest: finals.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0] ? (() => { const value = finals[0]!; return { attemptId: value.id, score: value.score, maxScore: value.maxScore, percentage: value.percentage, passed: value.passed }; })() : null };
      });
      return { version, exercises: blocks.filter((block) => scope.available.has(block.id)).map((block) => {
        const rows = attempts.filter((attempt) => attempt.longreadBlockId === block.id);
        const last = rows.at(-1);
        return { blockId: block.id, attemptsUsed: rows.length, nextAttempt: rows.length + 1, remaining: Math.max(0, block.content.maxAttempts - rows.length),
          testExhausted: block.content.mode === 'graded' && tests.find((test) => test.id === block.question.assessment.id)?.remaining === 0,
          lastResult: last ? result(last, block) : null };
      }), tests };
    });
  }

  async submit(place: ReadPlace, blockId: string, actor: CurrentUser, raw: unknown) {
    const input = submitExerciseSchema.parse(raw), scope = await this.context(place, actor, input.version);
    if (!scope.available.has(blockId)) throw new NotFoundException('Exercise not found');
    const accepted = await this.prisma.$transaction(async (tx) => {
      const { courseId, revision, blocks } = await this.locked(tx, scope, actor, input.version);
      const block = blocks.find((candidate) => candidate.id === blockId);
      if (!block) throw new NotFoundException('Exercise not found');
      if (input.answer.questionId !== block.question.id) throw new BadRequestException('Question does not belong to exercise');
      const rows = await tx.assessmentAttempt.findMany({ where: { organizationId: actor.organizationId, userId: actor.id, courseId, longreadRevisionId: revision.id, longreadBlockId: block.id, deletedAt: null }, include: componentInclude, orderBy: { longreadSequence: 'asc' } });
      const hash = answerHash(input.answer), replay = rows.find((row) => row.longreadRequestId === input.requestId);
      if (replay) { if (replay.longreadRequestHash !== hash || replay.longreadSequence !== input.expectedAttempt) throw new ConflictException('Request id reused with another answer'); return { acceptedAttemptId: replay.id, acceptedResult: result(replay, block) }; }
      const sameSequence = rows.find((row) => row.longreadSequence === input.expectedAttempt);
      if (sameSequence) { if (sameSequence.longreadRequestHash !== hash) throw new ConflictException('Exercise attempt changed'); return { acceptedAttemptId: sameSequence.id, acceptedResult: result(sameSequence, block) }; }
      if (rows.length >= block.content.maxAttempts) throw new UnprocessableEntityException('Exercise attempts exhausted');
      if (input.expectedAttempt !== rows.length + 1) throw new ConflictException('Exercise attempt changed');
      if (block.content.mode === 'graded' && block.question.assessment.maxAttempts !== null) {
        const finals = await tx.assessmentAttempt.count({ where: { organizationId: actor.organizationId, userId: actor.id, courseId, assessmentId: block.question.assessment.id, longreadRevisionId: revision.id, countsTowardResults: true, deletedAt: null } });
        if (finals >= block.question.assessment.maxAttempts) throw new UnprocessableEntityException('Test attempts exhausted');
      }
      if (rows.some((row) => row.status === 'pending_review')) throw new ConflictException('An answer is awaiting review');
      const graded = gradeAssessmentAnswers([block.question], [input.answer])[0]!;
      const percentage = Math.round(graded.score / block.question.points * 100);
      const assessmentId = block.question.assessment.id;
      const locationKey = `block:${block.id}`;
      const placement = await tx.assessmentPlacement.findUnique({
        where: { assessmentId_locationKey: { assessmentId, locationKey } },
        select: { id: true },
      });
      const id = await recordCompletedAssessment(tx, { organizationId: actor.organizationId, userId: actor.id, assessmentId, placementId: placement?.id, status: 'completed',
        score: graded.score, maxScore: block.question.points, percentage, passed: percentage >= block.content.passingScore, completedAt: new Date(), countsTowardResults: false,
        ...(graded.reviewPending ? { reviewPassingScore: block.content.passingScore } : {}),
        longreadRevisionId: revision.id, longreadBlockId: block.id, longreadSequence: input.expectedAttempt, longreadRequestId: input.requestId, longreadRequestHash: hash,
        longreadMetadata: { lessonId: scope.lessonId, longreadId: scope.longreadId, version: input.version, title: block.question.assessment.title, passingScore: block.question.assessment.passingScore } },
      [{ ...graded, frozenQuestion: { question: block.question, revealAnswers: block.content.feedback === 'answers', blockId: block.id } as unknown as Prisma.InputJsonValue }], courseId, block.question.assessment.title);
      return { acceptedAttemptId: id, acceptedResult: result(await tx.assessmentAttempt.findUniqueOrThrow({ where: { id }, include: componentInclude }), block) };
    });
    return { ...await this.states(place, actor, input.version), ...accepted };
  }

  async finish(place: ReadPlace, actor: CurrentUser, version: number, assessmentId: string) {
    const scope = await this.context(place, actor, version);
    const attemptId = await this.prisma.$transaction(async (tx) => {
      const { courseId, revision, blocks } = await this.locked(tx, scope, actor, version);
      const graded = blocks.filter((block) => block.content.mode === 'graded' && block.question.assessment.id === assessmentId);
      if (!graded.length || !graded.some((block) => scope.available.has(block.id))) throw new NotFoundException('Longread test not found');
      const assessment = graded[0]!.question.assessment;
      const rows = await tx.assessmentAttempt.findMany({ where: { organizationId: actor.organizationId, userId: actor.id, courseId, longreadRevisionId: revision.id, assessmentId, deletedAt: null }, include: componentInclude, orderBy: [{ score: 'desc' }, { createdAt: 'desc' }] });
      if (rows.some((row) => row.status === 'pending_review')) throw new UnprocessableEntityException('Answers are awaiting review');
      const best = graded.map((block) => ({ block, attempt: rows.find((row) => row.longreadBlockId === block.id) }));
      if (best.some(({ block, attempt }) => block.content.required && !attempt)) throw new UnprocessableEntityException('Required exercises must be answered');
      if (!best.some(({ attempt }) => !!attempt)) throw new UnprocessableEntityException('Answer an exercise before finishing');
      const fingerprint = createHash('sha256').update(stableJson(best.map(({ block, attempt }) => [block.id, attempt?.id ?? null]))).digest('hex');
      const previous = rows.find((row) => row.countsTowardResults && row.longreadResultKey === fingerprint);
      if (previous) return previous.id;
      if (assessment.maxAttempts !== null && rows.filter((row) => row.countsTowardResults).length >= assessment.maxAttempts) throw new UnprocessableEntityException('Test attempts exhausted');
      const maxScore = graded.reduce((sum, block) => sum + block.question.points, 0), score = best.reduce((sum, item) => sum + (item.attempt?.score ?? 0), 0);
      if (maxScore > 2147483647) throw new BadRequestException('Test score exceeds storage limit');
      const percentage = Math.round(score / maxScore * 100), passed = percentage >= assessment.passingScore && best.every(({ block, attempt }) => !block.content.required || attempt?.passed);
      const placementId = graded.length === 1 ? best[0]?.attempt?.placementId : undefined;
      return recordCompletedAssessment(tx, { organizationId: actor.organizationId, userId: actor.id, assessmentId, placementId, status: 'completed', score, maxScore, percentage, passed, completedAt: new Date(),
        longreadRevisionId: revision.id, longreadResultKey: fingerprint, longreadMetadata: { lessonId: scope.lessonId, longreadId: scope.longreadId, version, title: assessment.title, passingScore: assessment.passingScore } },
      best.flatMap(({ attempt }) => attempt?.answers.map((answer) => ({ questionId: answer.questionId, selectedOptionId: answer.selectedOptionId,
        selectedOptionIds: answer.selectedOptionIds ?? undefined, response: answer.response ?? undefined, score: answer.score, isCorrect: answer.isCorrect, reviewComment: answer.reviewComment, frozenQuestion: answer.frozenQuestion ?? undefined })) ?? []), courseId, assessment.title);
    });
    return { attemptId, state: await this.states(place, actor, version) };
  }

  async preview(ref: DocRef, blockId: string, organizationId: string, draftRevision: number, answer: AssessmentAnswer) {
    const draft = await this.drafts.getDraft(ref, organizationId);
    if (draft.revision !== draftRevision) throw new ConflictException('Preview draft changed');
    const captured = await captureExerciseQuestions(this.prisma, { lessonId: draft.lessonId, longreadId: draft.longreadId ?? null }, organizationId, draft.chapters);
    const block = visibleExercises(captured.chapters).find((item) => item.id === blockId);
    if (!block) throw new NotFoundException('Exercise not found');
    const graded = gradeAssessmentAnswers([block.question], [answer])[0]!;
    const percentage = Math.round(graded.score / block.question.points * 100);
    return { answer, preview: true, ...(graded.reviewPending ? { pendingReview: true } : {}), score: graded.score, maxScore: block.question.points, percentage, isCorrect: graded.isCorrect, passed: percentage >= block.content.passingScore,
      ...(block.content.feedback === 'answers' && !(block.question.definition?.type === 'short_answer' && block.question.definition.manualReview) ? { correctDefinition: block.question.definition, correctOptionIds: block.question.options.filter((option) => option.isCorrect).map((option) => option.id) } : {}) };
  }
}
