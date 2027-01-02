import type { EffectiveAssessmentResult } from '@lms/shared/assessment-policy';
import { assessmentAttemptOrder, completedAssessmentAttempts, effectiveAssessmentResult, readAssessmentPolicy, grantedFor } from '../../common/assessment-policy.js';
import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';

import { observeReport } from '../../common/observability/metrics.js';
import { PrismaService } from '../../database/prisma.service.js';
import type { UserRole } from '../auth/public.js';
import { isOrgWideGrant } from '../auth/public.js';
import { assessmentAnalyticsCards, assessmentAnalyticsPeriod, assessmentAnalyticsSelect, summarizeAssessment, type AssessmentAnalyticsAnswer, type AssessmentAnalyticsQuery } from './assessment-analytics.js';
import { attemptScope } from './attempt-scope.js';
import { attemptResultDetailSelect, attemptResultSummarySelect, resultAssessment, toAttemptResult } from './attempt-result-view.js';
import { attemptTotals } from './attempt-totals.js';
import { ManagerTeamScope, isManagerTeamScoped, normalizeActor } from '../manager-team-scope/public.js';
import type { TeamScopeActor } from '../manager-team-scope/public.js';

const privilegedResultRoles: UserRole[] = ['admin', 'manager', 'instructor'];

const personPlace = (attempt: { userId: string; placementId: string | null }) => `${attempt.userId}:${attempt.placementId ?? ''}`;

type Taken = Parameters<typeof effectiveAssessmentResult>[1][number] & {
  userId: string; placementId: string | null; longreadRevisionId: string | null; status: string; assessment: { policy: unknown; passingScore: number };
};

/** With several attempts allowed the policy says which one counts, for each person at each place. */
function effectiveByPerson(attempts: Taken[]) {
  const groups = new Map<string, Taken[]>();
  for (const attempt of attempts) {
    if (attempt.longreadRevisionId || attempt.status !== 'completed' || !readAssessmentPolicy(attempt.assessment.policy).attemptPolicy) continue;
    const group = groups.get(personPlace(attempt)) ?? [];
    group.push(attempt);
    groups.set(personPlace(attempt), group);
  }
  const effective = new Map<string, EffectiveAssessmentResult>();
  for (const [key, group] of groups) {
    const first = group[0]!;
    const policy = readAssessmentPolicy(first.assessment.policy).attemptPolicy;
    const result = policy && effectiveAssessmentResult(policy, group, first.assessment.passingScore);
    if (result) effective.set(key, result);
  }
  return effective;
}

@Injectable()
export class AssessmentResultsService {
  constructor(private readonly prisma: PrismaService, private readonly teamScope: ManagerTeamScope = new ManagerTeamScope()) {}

  async listAssessmentResults(assessmentId: string, actorInput: TeamScopeActor | string, placementId?: string | null) {
    const actor = normalizeActor(actorInput);
    const organizationId = actor.organizationId;
    const test = await this.ensureAssessmentExists(assessmentId, organizationId);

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
      orderBy: assessmentAttemptOrder,
      select: attemptResultSummarySelect,
    });

    const effective = effectiveByPerson(attempts);
    // PR 571: which rows open the report of the attempt (the administrator, the creator of the test, the instructors of its course).
    const everything = actor.roles.includes('admin') || test.createdBy === actor.id;
    const taughtCourses = everything ? new Set<string>() : await this.taughtCourses(attempts, actor);
    return attempts.map((attempt) => ({
      ...toAttemptResult(attempt, { effectiveResult: attempt.longreadRevisionId ? undefined : effective.get(personPlace(attempt)) }),
      reportAvailable: attempt.status !== 'in_progress' && attempt.assessment.mode !== 'survey' && (everything || (attempt.courseId !== null && taughtCourses.has(attempt.courseId))),
    }));
  }

  private async taughtCourses(attempts: { courseId: string | null }[], { id, organizationId }: { id: string; organizationId: string }) {
    const courseIds = [...new Set(attempts.flatMap(({ courseId }) => courseId ? [courseId] : []))];
    if (!courseIds.length) return new Set<string>();
    const taught = await this.prisma.courseInstructor.findMany({
      where: { organizationId, instructorId: id, deletedAt: null, courseId: { in: courseIds } },
      select: { courseId: true },
    });
    return new Set(taught.map(({ courseId }) => courseId));
  }

  async getAttemptResult(attemptId: string, actorInput: TeamScopeActor | string, legacyOrganizationId?: string) {
    const actor = typeof actorInput === 'string' && legacyOrganizationId
      ? { id: actorInput, organizationId: legacyOrganizationId, roles: [] as UserRole[] }
      : normalizeActor(actorInput);
    const organizationId = actor.organizationId;
    const attempt = await this.prisma.assessmentAttempt.findFirst({
      where: {
        id: attemptId,
        organizationId,
        countsTowardResults: true,
        ...attemptScope(this.teamScope, actor),
        deletedAt: null,
      },
      select: attemptResultDetailSelect,
    });

    if (!attempt) {
      throw new NotFoundException('Assessment attempt not found');
    }

    await this.ensureAttemptResultAccess(attempt.userId, actor.id, organizationId, actor);

    const assessment = resultAssessment(attempt);
    const policy = readAssessmentPolicy(assessment.policy);
    const history = !attempt.longreadRevisionId && (policy.attemptPolicy || policy.answerVisibility === 'last')
      ? await this.prisma.assessmentAttempt.findMany({
        where: completedAssessmentAttempts({ assessmentId: attempt.assessmentId, userId: attempt.userId,
          organizationId, placementId: attempt.placementId, longreadRevisionId: null }),
        orderBy: assessmentAttemptOrder, select: { id: true, percentage: true, passed: true },
      }) : [];
    const effective = policy.attemptPolicy ? effectiveAssessmentResult(policy.attemptPolicy, history, assessment.passingScore) : undefined;
    // PR 632: the result card says which attempt of the employee this is, counted as in the attempt report.
    const sequence = attempt.longreadRevisionId ? [] : await this.prisma.assessmentAttempt.findMany({
      where: { organizationId, assessmentId: attempt.assessmentId, userId: attempt.userId, placementId: attempt.placementId,
        status: { in: ['completed', 'pending_review'] }, countsTowardResults: true, deletedAt: null },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], select: { id: true },
    });
    const position = sequence.findIndex(({ id }) => id === attempt.id);
    return {
      ...toAttemptResult(attempt, { effectiveResult: effective, attemptsUsed: history.length, extra: await grantedFor(this.prisma, organizationId, attempt, assessment.maxAttempts) }),
      ...(position >= 0 ? { attemptNumber: position + 1, attemptsTotal: sequence.length } : {}),
    };
  }

  async getAnalyticsLayout({ id, organizationId }: TeamScopeActor) {
    const layout = await this.prisma.assessmentAnalyticsLayout.findUnique({
      where: { organizationId_userId: { organizationId, userId: id } },
      select: { cards: true },
    });
    return { cards: assessmentAnalyticsCards.safeParse(layout?.cards).data ?? [] };
  }

  async saveAnalyticsLayout({ id, organizationId }: TeamScopeActor, input: unknown) {
    const cards = assessmentAnalyticsCards.parse(input);
    await this.prisma.assessmentAnalyticsLayout.upsert({
      where: { organizationId_userId: { organizationId, userId: id } },
      create: { organizationId, userId: id, cards },
      update: { cards },
    });
    return { cards };
  }

  async getAssessmentAnalytics(assessmentId: string, actor: TeamScopeActor, query: AssessmentAnalyticsQuery, exportView?: 'results' | 'questions' | 'folder') {
    return observeReport('assessment_analytics', () => this.getAssessmentAnalyticsObserved(assessmentId, actor, query, exportView));
  }

  private async getAssessmentAnalyticsObserved(assessmentId: string, actor: TeamScopeActor, query: AssessmentAnalyticsQuery, exportView?: 'results' | 'questions' | 'folder') {
    const { organizationId } = actor;
    const assessment = await this.ensureAssessmentExists(assessmentId, organizationId);
    const [attempts, legacyQuestions] = await Promise.all([
      this.prisma.assessmentAttempt.findMany({
        where: {
          assessmentId, organizationId, status: 'completed', countsTowardResults: true, deletedAt: null,
          ...attemptScope(this.teamScope, actor),
          ...assessmentAnalyticsPeriod(query),
        },
        orderBy: [{ completedAt: 'desc' }, { id: 'asc' }],
        select: {
          ...assessmentAnalyticsSelect,
          user: { select: {
            ...assessmentAnalyticsSelect.user.select,
            groupMemberships: {
              ...assessmentAnalyticsSelect.user.select.groupMemberships,
              where: { organizationId, deletedAt: null, group: { deletedAt: null, ...this.teamScope.group(actor) } },
            },
          } },
        },
      }),
      exportView && exportView !== 'questions' ? [] : this.prisma.assessmentQuestion.findMany({
        where: { assessmentId, organizationId },
        select: { id: true, title: true, text: true, topic: true, options: { select: { id: true, text: true, isCorrect: true } } },
      }),
    ]);
    const summary = await summarizeAssessment(attempts, legacyQuestions, query, (attemptIds) => exportView && exportView !== 'questions' ? Promise.resolve([]) :
      // Use the filtered and authorized attempt IDs. Aggregate repeated answers before transferring snapshots.
      this.prisma.$queryRaw<AssessmentAnalyticsAnswer[]>`
        SELECT answer.question_id AS "questionId", answer.is_correct AS "isCorrect",
          answer.selected_option_id AS "selectedOptionId", answer.selected_option_ids AS "selectedOptionIds",
          answer.frozen_question AS "frozenQuestion", COUNT(*)::integer AS count
        FROM unnest(string_to_array(${attemptIds.join(',')}, ',')::uuid[]) WITH ORDINALITY AS attempt(id, position)
        JOIN assessment_attempt_answers AS answer ON answer.attempt_id = attempt.id
        WHERE answer.organization_id = ${organizationId}::uuid AND answer.deleted_at IS NULL
        GROUP BY answer.question_id, answer.is_correct, answer.selected_option_id, answer.selected_option_ids, answer.frozen_question
        ORDER BY MIN(attempt.position), answer.question_id
      `, Boolean(exportView));
    return { title: assessment.title, folderId: assessment.folderId, ...summary };
  }

  async getAssessmentReport(assessmentId: string, actorInput: TeamScopeActor | string) {
    return observeReport('assessment_report', () => this.getAssessmentReportObserved(assessmentId, actorInput));
  }

  private async getAssessmentReportObserved(assessmentId: string, actorInput: TeamScopeActor | string) {
    const actor = normalizeActor(actorInput);
    const organizationId = actor.organizationId;
    const assessment = await this.ensureAssessmentExists(assessmentId, organizationId);
    const attempts = await this.prisma.assessmentAttempt.findMany({
      where: {
        assessmentId,
        organizationId,
        status: 'completed',
        countsTowardResults: true,
        ...attemptScope(this.teamScope, actor),
        deletedAt: null,
      },
      select: {
        id: true,
        score: true,
        maxScore: true,
        percentage: true,
        passed: true,
        completedAt: true,
        longreadMetadata: true,
      },
    });

    return {
      assessmentId,
      organizationId,
      title: assessment.title,
      passingScore: assessment.passingScore,
      ...attemptTotals(attempts),
    };
  }

  private async ensureAssessmentExists(assessmentId: string, organizationId: string) {
    const assessment = await this.prisma.assessment.findFirst({
      where: {
        id: assessmentId,
        organizationId,
        deletedAt: null,
      },
      select: {
        id: true,
        title: true,
        folderId: true,
        passingScore: true,
        createdBy: true,
      },
    });

    if (!assessment) {
      throw new NotFoundException('Assessment not found');
    }

    return assessment;
  }

  private async ensureAttemptResultAccess(attemptUserId: string, currentUserId: string, organizationId: string, actor: TeamScopeActor) {
    if (attemptUserId === currentUserId) {
      return;
    }
    if (isManagerTeamScoped(actor) || isOrgWideGrant(actor)) return;

    const membership = await this.prisma.membership.findFirst({
      where: {
        userId: currentUserId,
        organizationId,
        role: { in: privilegedResultRoles },
      },
      select: { id: true },
    });

    if (!membership) {
      throw new ForbiddenException('Assessment attempt result is not available for current user');
    }
  }
}
