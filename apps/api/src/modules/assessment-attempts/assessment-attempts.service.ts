import { draftAssessmentAnswerSchema } from '@lms/shared/assessment-question-types';
import { requiresLockedAnswers } from '@lms/shared/assessment-policy';
import { z } from 'zod';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { readAssessmentPolicy } from '../../common/assessment-policy.js';
import { publicAttemptContext } from '../../common/assessment-frozen.js';
import { gradeAssessmentAnswers } from '../../common/assessment-grading.js';
import { assessmentAttempts, countOutcome } from '../../common/observability/metrics.js';
import { LEGACY_LIST_LIMIT } from '../../common/query-limits.js';
import { PrismaService } from '../../database/prisma.service.js';
import { ManagerTeamScope, normalizeActor } from '../manager-team-scope/public.js';
import type { TeamScopeActor } from '../manager-team-scope/public.js';
import { createAssessmentAttemptSchema, type CreateAssessmentAttemptInput } from './assessment-attempts.schemas.js';
import { gameResume } from './assessment-game.js';
import { attemptAnswerSelect, attemptSelect, learnerQuestions, totalPoints, type AttemptRun } from './attempt-data.js';
import { ensureAssessmentIsAvailable, ensureUserExists, getQuestions, loadAssessmentForAttempt, resolvePlacement, type AttemptAssessment } from './attempt-lookups.js';
import { recordInAttempt, type AnswerInput } from './attempt-record.js';
import { attemptScope } from './attempt-scope.js';
import { openDraftAttempt, openTimedAttempt } from './attempt-start.js';
import { submitByPolicy, submitOnce } from './attempt-submit.js';

export { buildAttemptResultNotification } from '../../common/assessment-recording.js';

const learner = ({ userId, organizationId }: { userId: string; organizationId: string }) => ({ id: userId, organizationId, roles: ['learner' as const] });

@Injectable()
export class AssessmentAttemptsService {
  constructor(private readonly prisma: PrismaService, private readonly teamScope: ManagerTeamScope = new ManagerTeamScope()) {}

  async listAttempts(assessmentId: string, actorInput: TeamScopeActor | string, placementId?: string | null) {
    const actor = normalizeActor(actorInput);
    const organizationId = actor.organizationId;
    const assessment = await this.ensureAssessmentExists(assessmentId, organizationId);
    await this.finalizeExpiredAttempts(assessmentId, organizationId, assessment.timeLimitMinutes);

    const attempts = await this.prisma.assessmentAttempt.findMany({
      where: {
        assessmentId,
        placementId,
        ...(placementId === null ? { longreadRevisionId: null } : {}),
        organizationId,
        countsTowardResults: true,
        ...attemptScope(this.teamScope, actor),
        deletedAt: null,
      },
      orderBy: { createdAt: 'desc' },
      take: LEGACY_LIST_LIMIT,
      select: attemptSelect,
    });
    return attempts.map(publicAttemptContext);
  }

  async getAttempt(attemptId: string, actorInput: TeamScopeActor | string) {
    const actor = normalizeActor(actorInput);
    const organizationId = actor.organizationId;
    const attempt = await this.prisma.assessmentAttempt.findFirst({
      where: {
        id: attemptId,
        organizationId,
        countsTowardResults: true,
        ...attemptScope(this.teamScope, actor),
        deletedAt: null,
      },
      select: {
        ...attemptSelect,
        answers: {
          where: { deletedAt: null },
          orderBy: { createdAt: 'asc' },
          select: attemptAnswerSelect,
        },
        assessment: { select: { timeLimitMinutes: true } },
      },
    });

    if (!attempt) {
      throw new NotFoundException('Assessment attempt not found');
    }

    const { assessment, ...stored } = attempt;
    const attemptFields = publicAttemptContext(stored);

    if (attemptFields.status === 'in_progress') {
      const finalized = await this.finalizeExpiredAttempts(attemptFields.assessmentId, organizationId, assessment.timeLimitMinutes, attemptFields.id, attemptFields.maxScore);
      if (finalized) {
        return { ...attemptFields, status: 'completed' as const, passed: false, score: 0, maxScore: finalized.maxScore, percentage: 0, completedAt: finalized.completedAt };
      }
    }

    return attemptFields;
  }

  /**
   * A timed attempt nobody ever submitted stays "in_progress" forever unless something notices it
   * expired — there's no separate scheduler in this app (background-jobs requires Redis, which
   * isn't guaranteed to be configured), so expiry is checked lazily on every read that surfaces
   * attempts for an assessment: listAttempts, getAttempt (and transitively startAttempt's resume
   * path, which calls getAttempt). Score is 0 since an abandoned attempt never recorded answers —
   * matches the late-submission behavior in createAttempt, which also forces passed: false.
   */
  private async finalizeExpiredAttempts(assessmentId: string, organizationId: string, timeLimitMinutes: number | null, attemptId?: string, savedMaxScore = 0): Promise<{ maxScore: number; completedAt: Date } | null> {
    if (!timeLimitMinutes) return null;

    const cutoff = new Date(Date.now() - timeLimitMinutes * 60_000);
    const where = { assessmentId, organizationId, ...(attemptId ? { id: attemptId } : {}), longreadRevisionId: null, status: 'in_progress' as const, deletedAt: null, startedAt: { lte: cutoff } };
    const expiredCount = await this.prisma.assessmentAttempt.count({ where });
    if (!expiredCount) return null;

    const completedAt = new Date();
    const data = { status: 'completed' as const, passed: false, score: 0, percentage: 0, completedAt };
    if (attemptId && savedMaxScore > 0) {
      await this.prisma.assessmentAttempt.updateMany({ where, data });
      return { maxScore: savedMaxScore, completedAt };
    }

    const legacyWhere = { ...where, maxScore: 0 };
    let maxScore = 0;
    if (attemptId || await this.prisma.assessmentAttempt.count({ where: legacyWhere })) {
      maxScore = totalPoints(await getQuestions(this.prisma, assessmentId, organizationId));
      await this.prisma.assessmentAttempt.updateMany({ where: legacyWhere, data: { ...data, maxScore } });
    }
    if (!attemptId) await this.prisma.assessmentAttempt.updateMany({ where, data });

    return { maxScore, completedAt };
  }

  /**
   * Untimed assessments (timeLimitMinutes null — the common case, unchanged): grade and create the
   * completed attempt in one call, exactly as before startAttempt existed.
   *
   * Timed assessments: requires an existing in_progress attempt from startAttempt. Late submission
   * (now - startedAt >= timeLimitMinutes) still grades and records the answers, but forces
   * passed: false regardless of score — the attempt is spent, not silently rejected.
   */
  async createAttempt(assessmentId: string, userId: string, organizationId: string, input: CreateAssessmentAttemptInput) {
    return countOutcome(assessmentAttempts, 'completed', () => this.createAttemptObserved(assessmentId, userId, organizationId, input));
  }

  private async createAttemptObserved(assessmentId: string, userId: string, organizationId: string, input: CreateAssessmentAttemptInput) {
    input = createAssessmentAttemptSchema.parse(input);
    const assessment = await loadAssessmentForAttempt(this.prisma, assessmentId, organizationId);
    const run = await this.prepareRun(assessment, userId, organizationId, input.placementId);
    const submit = assessment.policy || assessment.bankSampleSize || input.attemptId ? submitByPolicy : submitOnce;
    const attemptId = await this.prisma.$transaction((tx) => submit(tx, run, input));
    return this.getAttempt(attemptId, learner(run));
  }

  /** The place of the attempt, checked to be open to this person. */
  private async prepareRun(assessment: AttemptAssessment, userId: string, organizationId: string, placementId?: string | null): Promise<AttemptRun> {
    const location = await resolvePlacement(this.prisma, assessment, organizationId, placementId);
    await ensureUserExists(this.prisma, userId, organizationId);
    const run = { assessmentId: assessment.id, userId, organizationId, location };
    await ensureAssessmentIsAvailable(this.prisma, run, assessment.availableAfterCourseCompletion);
    return run;
  }

  async recordAnswer(assessmentId: string, userId: string, organizationId: string, input: AnswerInput, placementId?: string | null) {
    const assessment = await loadAssessmentForAttempt(this.prisma, assessmentId, organizationId);
    const location = await resolvePlacement(this.prisma, assessment, organizationId, placementId);
    const run = { assessmentId, userId, organizationId, location };
    await ensureAssessmentIsAvailable(this.prisma, run, assessment.availableAfterCourseCompletion);
    return this.prisma.$transaction((tx) => recordInAttempt(tx, run, input));
  }

  /**
   * Dry-run grading for the assessment author (admin/instructor): reuses the exact same grading
   * shared gradeAssessmentAnswers logic as createAttempt, so the preview
   * can never diverge from how a real submission would be scored — but it writes nothing to the
   * database (no AssessmentAttempt row, no maxAttempts consumed, no certificate). Works for
   * draft assessments too, since previewing before publishing is the point.
   */
  async previewAttempt(assessmentId: string, organizationId: string, input: CreateAssessmentAttemptInput) {
    input = createAssessmentAttemptSchema.parse(input);
    const assessment = await this.prisma.assessment.findFirst({
      where: { id: assessmentId, organizationId, deletedAt: null },
      select: { id: true, passingScore: true, mode: true, policy: true },
    });

    if (!assessment) {
      throw new NotFoundException('Assessment not found');
    }

    const questions = await getQuestions(this.prisma, assessmentId, organizationId);
    const gradedAnswers = gradeAssessmentAnswers(questions, input.answers, assessment.mode === 'survey', readAssessmentPolicy(assessment.policy).multipleAnswerScoring === 'partial');
    const maxScore = totalPoints(questions);
    const score = gradedAnswers.reduce((sum, answer) => sum + answer.score, 0);
    const percentage = maxScore > 0 ? Math.round((score / maxScore) * 100) : 0;
    const passed = assessment.mode !== 'survey' && percentage >= assessment.passingScore;

    return { score, maxScore, percentage, passed, answers: gradedAnswers };
  }

  /**
   * Records the server-trusted start time for a timed assessment. Idempotent — resuming just
   * returns the existing in_progress attempt rather than restarting the clock. Untimed assessments
   * (the default) don't use this at all; submit directly via createAttempt.
   */
  async startAttempt(assessmentId: string, userId: string, organizationId: string, placementId?: string | null, options: { draft?: boolean; resumeId?: string } = {}) {
    return countOutcome(assessmentAttempts, 'started', () => this.startAttemptObserved(assessmentId, userId, organizationId, placementId, options));
  }

  private async startAttemptObserved(assessmentId: string, userId: string, organizationId: string, placementId?: string | null, { draft = false, resumeId }: { draft?: boolean; resumeId?: string } = {}) {
    const assessment = await loadAssessmentForAttempt(this.prisma, assessmentId, organizationId);

    if (!draft && !assessment.bankSampleSize && !assessment.timeLimitMinutes && !requiresLockedAnswers(readAssessmentPolicy(assessment.policy))) {
      throw new BadRequestException('This assessment has no time limit — submit answers directly');
    }

    const run = await this.prepareRun(assessment, userId, organizationId, placementId);
    if (resumeId) return this.resumeAttempt(run, resumeId);
    if (draft || assessment.policy || assessment.bankSampleSize) return this.startDraft(run, assessment, draft);
    const attemptId = await this.prisma.$transaction((tx) => openTimedAttempt(tx, run, assessment));
    return this.getAttempt(attemptId, learner(run));
  }

  private async resumeAttempt(run: AttemptRun, resumeId: string) {
    const { assessmentId, userId, organizationId, location } = run;
    const existing = await this.prisma.assessmentAttempt.findFirst({ where: {
      id: resumeId, assessmentId, userId, organizationId, placementId: location.placementId,
      longreadRevisionId: null, deletedAt: null,
    }, select: { id: true } });
    if (!existing) throw new NotFoundException('Assessment attempt not found');
    return this.getAttempt(existing.id, learner(run));
  }

  private async startDraft(run: AttemptRun, assessment: AttemptAssessment, draft: boolean) {
    const { assessmentId, userId, organizationId } = run;
    if (!draft) await this.finalizeExpiredAttempts(assessmentId, organizationId, assessment.timeLimitMinutes);
    const active = await this.prisma.$transaction((tx) => openDraftAttempt(tx, run));
    const attempt = await this.getAttempt(active.id, learner(run));
    // 27.11: answers the reviewer sent back stay as soft-deleted rows with their comment; show them on the reopened attempt.
    const returnedRows = await this.prisma.assessmentAttemptAnswer.findMany({
      where: { attemptId: active.id, organizationId, deletedAt: { not: null }, reviewedBy: { not: null }, reviewComment: { not: null }, reviewPending: false },
      orderBy: { updatedAt: 'desc' }, take: 5, select: { questionId: true, reviewComment: true },
    });
    return {
      ...attempt,
      lockedAnswers: z.array(draftAssessmentAnswerSchema).parse(active.lockedAnswers ?? []),
      ...gameResume(assessment.policy, active.bankQuestionSnapshot, active.lockedAnswers),
      ...(returnedRows.length ? { returned: returnedRows.map((row) => ({ questionId: row.questionId, comment: row.reviewComment ?? '' })) } : {}),
      ...(active.bankQuestionSnapshot ? learnerQuestions(active, assessmentId, organizationId, userId, assessment.randomizeOrder) : {}),
    };
  }

  private async ensureAssessmentExists(assessmentId: string, organizationId: string) {
    const assessment = await this.prisma.assessment.findFirst({
      where: {
        id: assessmentId,
        organizationId,
        deletedAt: null,
      },
      select: { id: true, timeLimitMinutes: true, bankSampleSize: true },
    });

    if (!assessment) {
      throw new NotFoundException('Assessment not found');
    }

    return assessment;
  }
}
