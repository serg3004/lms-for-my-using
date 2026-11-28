import { ConflictException, Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { cleanFeedbackAnswers, feedbackAnswersInputSchema, type FeedbackAnswers } from '@lms/shared/feedback-form';

import { PrismaService } from '../../database/prisma.service.js';
import { readAssessmentFeedback, readFeedbackForm } from '../assessments/public.js';
import { ManagerTeamScope, type TeamScopeActor } from '../manager-team-scope/public.js';
import { buildFeedbackReport, type FeedbackReport } from './assessment-feedback-report.js';
import { attemptScope } from './attempt-scope.js';

/** The report reads at most this many forms, newest first; the answers of a larger team are read by period. */
const MAX_RESPONSES = 5000;

type Actor = { id: string; organizationId: string };

/**
 * PR 544: the answers to the feedback form of a test. They belong to the attempt and the employee (the form is not
 * anonymous, the owner's decision) and never reach the score, the pass rate or the certificate.
 */
@Injectable()
export class AssessmentFeedbackResponsesService {
  private readonly teamScope = new ManagerTeamScope();

  constructor(private readonly prisma: PrismaService) {}

  /** What the employee is shown after the test: the form, and whether they already answered it. */
  async forAttempt(attemptId: string, actor: Actor) {
    const attempt = await this.ownAttempt(attemptId, actor);
    const form = readAssessmentFeedback(attempt.assessment.feedback);
    if (!form.enabled || attempt.assessment.mode === 'survey' || attempt.status === 'in_progress') return { enabled: false as const };
    const { title, thanks, required, questions } = form;
    return { enabled: true as const, submitted: Boolean(attempt.feedbackResponse), form: { title, thanks, required, questions } };
  }

  async submit(attemptId: string, actor: Actor, body: unknown) {
    const attempt = await this.ownAttempt(attemptId, actor);
    const form = readAssessmentFeedback(attempt.assessment.feedback);
    if (!form.enabled || attempt.assessment.mode === 'survey' || attempt.status === 'in_progress') throw new BadRequestException('There is no feedback form for this attempt');
    if (attempt.feedbackResponse) throw new ConflictException('The feedback form was already sent');
    const { answers } = feedbackAnswersInputSchema.parse(body);
    const clean = cleanFeedbackAnswers(form, answers as FeedbackAnswers);
    if (!clean) throw new BadRequestException('The answers do not fit the form');
    const { title, thanks, required, questions } = form;
    try {
      await this.prisma.assessmentFeedbackResponse.create({
        data: {
          organizationId: actor.organizationId, assessmentId: attempt.assessmentId, attemptId, userId: actor.id,
          answers: clean as Prisma.InputJsonValue, form: { title, thanks, required, questions } as Prisma.InputJsonValue,
        },
      });
    } catch (error) {
      if ((error as { code?: string }).code === 'P2002') throw new ConflictException('The feedback form was already sent');
      throw error;
    }
    return { submitted: true };
  }

  async report(assessmentId: string, actor: TeamScopeActor): Promise<FeedbackReport & { assessment: { id: string; title: string }; enabled: boolean }> {
    const { organizationId } = actor;
    const assessment = await this.prisma.assessment.findFirst({
      where: { id: assessmentId, organizationId, deletedAt: null }, select: { id: true, title: true, feedback: true },
    });
    if (!assessment) throw new NotFoundException('Assessment not found');
    const form = readAssessmentFeedback(assessment.feedback);
    const rows = await this.prisma.assessmentFeedbackResponse.findMany({
      where: { assessmentId, organizationId, attempt: { deletedAt: null, ...attemptScope(this.teamScope, actor) } },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      take: MAX_RESPONSES,
      select: {
        attemptId: true, userId: true, createdAt: true, answers: true, form: true,
        user: { select: { firstName: true, lastName: true } },
      },
    });
    const memberships = rows.length ? await this.prisma.departmentMembership.findMany({
      where: { organizationId, userId: { in: [...new Set(rows.map((row) => row.userId))] }, effectiveTo: null, isPrimary: true },
      select: { userId: true, department: { select: { name: true } } },
    }) : [];
    const department = new Map(memberships.map((membership) => [membership.userId, membership.department.name] as const));
    const report = buildFeedbackReport(form.questions, rows.map((row) => ({
      attemptId: row.attemptId, userId: row.userId, name: `${row.user.lastName} ${row.user.firstName}`.trim(),
      department: department.get(row.userId) ?? null, createdAt: row.createdAt,
      answers: (row.answers ?? {}) as FeedbackAnswers, questions: readFeedbackForm(row.form).questions,
    })));
    return { ...report, assessment: { id: assessment.id, title: assessment.title }, enabled: form.enabled };
  }

  private async ownAttempt(attemptId: string, actor: Actor) {
    const attempt = await this.prisma.assessmentAttempt.findFirst({
      where: { id: attemptId, organizationId: actor.organizationId, userId: actor.id, deletedAt: null },
      select: {
        id: true, status: true, assessmentId: true,
        assessment: { select: { mode: true, feedback: true } },
        feedbackResponse: { select: { id: true } },
      },
    });
    if (!attempt) throw new NotFoundException('Attempt not found');
    return attempt;
  }
}
