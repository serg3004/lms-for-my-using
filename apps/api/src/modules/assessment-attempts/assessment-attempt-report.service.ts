import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';

import { readAssessmentPolicy } from '../../common/assessment-policy.js';
import { extraAttempts } from '../../common/attempt-grants.js';
import { observeReport } from '../../common/observability/metrics.js';
import { PrismaService } from '../../database/prisma.service.js';
import type { TeamScopeActor } from '../manager-team-scope/public.js';
import { buildReportQuestions, type ReportQuestion } from './assessment-attempt-report.js';
import { renderAttemptReportPdf, type AttemptReportLocale } from './assessment-attempt-report-pdf.js';

export type AttemptReport = {
  attempt: {
    id: string; status: string; passed: boolean; score: number; maxScore: number; percentage: number;
    startedAt: Date; completedAt: Date | null; durationSeconds: number | null;
    correct: number; total: number; passingScore: number; number: number; of: number;
    /** Stage 28.11: returns to the page during the test; null when the test does not record them. */
    leaves: { count: number; seconds: number } | null;
  };
  assessment: { id: string; title: string };
  employee: { id: string; name: string; email: string; department: string | null };
  organization: { name: string };
  /** How multiple-answer questions were scored in this attempt. */
  scoring: 'all_or_nothing' | 'partial';
  /** True when the test was edited after the attempt, so the current test differs from what the employee saw. */
  changedSince: boolean;
  /** Stage 28.10: the attempt limit of the test and what was added for this person; null when the test has no limit. */
  limit: { maxAttempts: number; extraAttempts: number } | null;
  questions: ReportQuestion[];
};

const reportSelect = {
  id: true, assessmentId: true, placementId: true, userId: true, status: true, passed: true, score: true, maxScore: true, percentage: true,
  startedAt: true, completedAt: true, createdAt: true, pageLeaves: true, awaySeconds: true,
  organization: { select: { name: true } },
  user: { select: { id: true, email: true, firstName: true, lastName: true } },
  assessment: { select: { id: true, title: true, passingScore: true, policy: true, bankSampleSize: true, maxAttempts: true } },
  answers: {
    where: { deletedAt: null },
    select: {
      questionId: true, selectedOptionId: true, selectedOptionIds: true, response: true, frozenQuestion: true,
      reviewPending: true, reviewComment: true, isCorrect: true, score: true,
      question: {
        select: {
          id: true, type: true, title: true, text: true, points: true, order: true, definition: true, updatedAt: true, deletedAt: true,
          options: { select: { id: true, text: true, isCorrect: true, order: true, updatedAt: true, deletedAt: true } },
        },
      },
    },
  },
} satisfies Prisma.AssessmentAttemptSelect;

type StoredAttempt = Prisma.AssessmentAttemptGetPayload<{ select: typeof reportSelect }>;

/** True when a question the employee saw was edited or removed, or the test got a new one. */
function changedAfter(attempt: StoredAttempt, current: { id: string }[]) {
  const finished = attempt.completedAt ?? attempt.createdAt;
  const seen = new Set(attempt.answers.map((answer) => answer.questionId));
  // A bank test draws a different set of questions each time, so a question that was not drawn is not a change.
  return attempt.answers.some(({ question }) => question.deletedAt !== null || question.updatedAt > finished
    || question.options.some((option) => option.deletedAt !== null || option.updatedAt > finished))
    || (!attempt.assessment.bankSampleSize && current.some(({ id }) => !seen.has(id)));
}

/** The result settings frozen with the answers win over the current policy of the test. */
function scoringOf(attempt: StoredAttempt, policy: ReturnType<typeof readAssessmentPolicy>): AttemptReport['scoring'] {
  const saved = attempt.answers.map((answer) => (answer.frozenQuestion as { resultSettings?: { policy?: unknown } } | null)?.resultSettings?.policy).find((value) => value !== undefined);
  return readAssessmentPolicy(saved === undefined ? policy : saved).multipleAnswerScoring === 'partial' ? 'partial' : 'all_or_nothing';
}

function attemptFacts(attempt: StoredAttempt, questions: ReportQuestion[], history: { id: string }[]): AttemptReport['attempt'] {
  return {
    id: attempt.id, status: attempt.status, passed: attempt.passed, score: attempt.score, maxScore: attempt.maxScore, percentage: attempt.percentage,
    startedAt: attempt.startedAt, completedAt: attempt.completedAt,
    durationSeconds: attempt.completedAt ? Math.max(0, Math.round((attempt.completedAt.getTime() - attempt.startedAt.getTime()) / 1000)) : null,
    correct: questions.filter((question) => question.status === 'correct').length, total: questions.length,
    passingScore: attempt.assessment.passingScore, leaves: pageLeaves(readAssessmentPolicy(attempt.assessment.policy), attempt),
    number: Math.max(1, history.findIndex(({ id }) => id === attempt.id) + 1), of: Math.max(1, history.length),
  };
}

/** Null when the test does not record leaving the page and nothing was recorded. */
const pageLeaves = (policy: { trackPageLeaves?: boolean }, attempt: { pageLeaves: number; awaySeconds: number }) =>
  policy.trackPageLeaves || attempt.pageLeaves ? { count: attempt.pageLeaves, seconds: attempt.awaySeconds } : null;

const fullName = ({ firstName, lastName }: { firstName: string; lastName: string }) => `${lastName} ${firstName}`.trim();

/**
 * PR 571: the report of one attempt of an employee, on screen and as a PDF. Only the organization administrator, the creator of
 * the test and the instructors of the test's course may read it; a manager and the employee are not among them (the owner's
 * decision of 2026-11-23). Anyone else gets "not found", so a direct link tells nothing about the attempt.
 */
@Injectable()
export class AssessmentAttemptReportService {
  constructor(private readonly prisma: PrismaService) {}

  /** The attempts this person may open a report of. */
  private visibleWhere(attemptId: string, actor: TeamScopeActor) {
    const { organizationId } = actor;
    return {
      id: attemptId, organizationId, deletedAt: null, status: { in: ['completed' as const, 'pending_review' as const] },
      assessment: { organizationId, deletedAt: null, mode: 'graded' as const },
      ...(actor.roles.includes('admin') ? {} : { OR: [
        { assessment: { createdBy: actor.id } },
        { course: { organizationId, deletedAt: null, instructors: { some: { instructorId: actor.id, organizationId, deletedAt: null } } } },
      ] }),
    };
  }

  /** Stage 28.10: one more attempt of this test for the person of this report, above the limit of the test. */
  async grantExtraAttempt(attemptId: string, actor: TeamScopeActor) {
    const { organizationId } = actor;
    const attempt = await this.prisma.assessmentAttempt.findFirst({
      where: this.visibleWhere(attemptId, actor),
      select: { userId: true, assessmentId: true, user: { select: { email: true } }, assessment: { select: { title: true, maxAttempts: true } } },
    });
    if (!attempt) throw new NotFoundException('Assessment attempt not found');
    if (!attempt.assessment.maxAttempts) throw new BadRequestException('This test has no attempt limit');
    await this.prisma.$transaction([
      this.prisma.assessmentAttemptGrant.create({ data: { organizationId, assessmentId: attempt.assessmentId, userId: attempt.userId, grantedBy: actor.id } }),
      this.prisma.auditLog.create({ data: {
        organizationId, actorId: actor.id, action: 'assessment.attempt_granted', targetType: 'assessment', targetId: attempt.assessmentId,
        summary: `${attempt.user.email} got one more attempt of the test ${attempt.assessment.title}`,
      } }),
    ]);
    return { maxAttempts: attempt.assessment.maxAttempts, extraAttempts: await extraAttempts(this.prisma, organizationId, attempt.assessmentId, attempt.userId) };
  }

  async report(attemptId: string, actor: TeamScopeActor): Promise<AttemptReport> {
    const { organizationId } = actor;
    const attempt = await this.prisma.assessmentAttempt.findFirst({
      where: this.visibleWhere(attemptId, actor),
      select: reportSelect,
    });
    if (!attempt) throw new NotFoundException('Assessment attempt not found');

    const [department, history, current] = await this.around(attempt, organizationId);
    const questions = buildReportQuestions(attempt.answers);

    return {
      attempt: attemptFacts(attempt, questions, history),
      assessment: { id: attempt.assessment.id, title: attempt.assessment.title },
      employee: { id: attempt.user.id, name: fullName(attempt.user), email: attempt.user.email, department: department?.department.name ?? null },
      organization: { name: attempt.organization.name },
      scoring: scoringOf(attempt, readAssessmentPolicy(attempt.assessment.policy)),
      changedSince: changedAfter(attempt, current),
      limit: attempt.assessment.maxAttempts
        ? { maxAttempts: attempt.assessment.maxAttempts, extraAttempts: await extraAttempts(this.prisma, organizationId, attempt.assessmentId, attempt.userId) }
        : null,
      questions,
    };
  }

  /** The department of the employee, their other counted attempts here and the questions the test has now. */
  private around(attempt: StoredAttempt, organizationId: string) {
    return Promise.all([
      this.prisma.departmentMembership.findFirst({
        where: { organizationId, userId: attempt.userId, effectiveTo: null, isPrimary: true }, select: { department: { select: { name: true } } },
      }),
      this.prisma.assessmentAttempt.findMany({
        where: {
          organizationId, assessmentId: attempt.assessmentId, userId: attempt.userId, placementId: attempt.placementId,
          status: { in: ['completed', 'pending_review'] }, countsTowardResults: true, deletedAt: null,
        },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], select: { id: true },
      }),
      this.prisma.assessmentQuestion.findMany({
        where: { assessmentId: attempt.assessmentId, organizationId, deletedAt: null }, select: { id: true },
      }),
    ]);
  }

  async pdf(attemptId: string, actor: TeamScopeActor, locale: AttemptReportLocale) {
    return observeReport('assessment_attempt_pdf', async () => renderAttemptReportPdf(await this.report(attemptId, actor), locale));
  }
}
