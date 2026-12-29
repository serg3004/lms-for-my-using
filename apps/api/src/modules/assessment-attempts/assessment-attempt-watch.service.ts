import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';

import { readAssessmentPolicy } from '../../common/assessment-policy.js';
import { PrismaService } from '../../database/prisma.service.js';

/** Stage 28.11: what is watched while a test goes on — the time of the question on screen and leaving the page. */
@Injectable()
export class AssessmentAttemptWatchService {
  constructor(private readonly prisma: PrismaService) {}

  private async running(attemptId: string, userId: string, organizationId: string) {
    const attempt = await this.prisma.assessmentAttempt.findFirst({
      where: { id: attemptId, userId, organizationId, status: 'in_progress', deletedAt: null },
      select: { id: true, questionStartedAt: true, assessment: { select: { policy: true } } },
    });
    if (!attempt) throw new NotFoundException('Assessment attempt not found');
    return { ...attempt, policy: readAssessmentPolicy(attempt.assessment.policy) };
  }

  /** The time of a question starts when it is first shown; opening it again (a reload) does not give the time back. */
  async openQuestion(attemptId: string, userId: string, organizationId: string, now = new Date()) {
    const attempt = await this.running(attemptId, userId, organizationId);
    const seconds = attempt.policy.questionSeconds;
    if (!seconds) throw new BadRequestException('This assessment has no time per question');
    if (!attempt.questionStartedAt) {
      await this.prisma.assessmentAttempt.updateMany({ where: { id: attempt.id, organizationId, status: 'in_progress', questionStartedAt: null }, data: { questionStartedAt: now } });
    }
    const startedAt = attempt.questionStartedAt ?? (await this.running(attemptId, userId, organizationId)).questionStartedAt ?? now;
    return { secondsLeft: Math.max(0, Math.ceil(seconds - (now.getTime() - startedAt.getTime()) / 1000)) };
  }

  /** One return to the page: how long the employee was away. Kept only for a test that says it records this. */
  async pageLeft(attemptId: string, userId: string, organizationId: string, awaySeconds: number) {
    const attempt = await this.running(attemptId, userId, organizationId);
    if (!attempt.policy.trackPageLeaves) return { recorded: false };
    await this.prisma.assessmentAttempt.updateMany({
      where: { id: attempt.id, organizationId, status: 'in_progress' },
      data: { pageLeaves: { increment: 1 }, awaySeconds: { increment: awaySeconds } },
    });
    return { recorded: true };
  }
}
