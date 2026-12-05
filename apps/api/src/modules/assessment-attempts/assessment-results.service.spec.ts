import { jest } from '@jest/globals';
import { ForbiddenException } from '@nestjs/common';

import { PrismaService } from '../../database/prisma.service.js';
import { assessmentAnalyticsQuery } from './assessment-analytics.js';
import { AssessmentResultsService } from './assessment-results.service.js';

const organizationId = '11111111-1111-1111-1111-111111111111';
const assessmentId = '22222222-2222-2222-2222-222222222222';
const attemptId = '33333333-3333-3333-3333-333333333333';
const userId = '44444444-4444-4444-4444-444444444444';
const otherUserId = '55555555-5555-5555-5555-555555555555';
const now = new Date('2026-05-26T00:00:00.000Z');

function createAttempt(userIdOverride = userId, showCorrectAnswers = false) {
  return {
    id: attemptId,
    organizationId,
    assessmentId,
    userId: userIdOverride,
    status: 'completed',
    score: 8,
    maxScore: 10,
    percentage: 80,
    passed: true,
    startedAt: now,
    completedAt: now,
    createdAt: now,
    updatedAt: now,
    assessment: {
      id: assessmentId,
      title: 'Final test',
      slug: 'final-test',
      passingScore: 70,
      showCorrectAnswers,
    },
    user: {
      id: userIdOverride,
      email: 'learner@example.com',
      firstName: 'Learner',
      lastName: 'User',
    },
    answers: [
      {
        id: '66666666-6666-6666-6666-666666666666',
        questionId: '77777777-7777-7777-7777-777777777777',
        selectedOptionId: '88888888-8888-8888-8888-888888888888',
        selectedOptionIds: null,
        isCorrect: true,
        score: 1,
        createdAt: now,
        updatedAt: now,
        question: {
          id: '77777777-7777-7777-7777-777777777777',
          title: 'Question',
          type: 'single_choice',
          points: 1,
          order: 1,
          options: [{ id: '88888888-8888-8888-8888-888888888888', text: 'Answer', imageUrl: null }],
        },
        selectedOption: {
          id: '88888888-8888-8888-8888-888888888888',
          text: 'Answer',
          imageUrl: null,
        },
      },
    ],
  };
}

describe('AssessmentResultsService', () => {
  it('reviews the saved question and answer key after the published test changes', async () => {
    const attempt = createAttempt();
    const answer = attempt.answers[0]!;
    const frozenQuestion = {
      revealAnswers: false,
      resultSettings: { showCorrectAnswers: true, passMessage: 'Original message', failMessage: null, policy: null },
      question: {
        ...answer.question, title: 'Original question', text: null, imageUrl: null, definition: null,
        scoringMode: 'all_or_nothing',
        assessment: { id: assessmentId, title: 'Original test', passingScore: 60, maxAttempts: null },
        options: [{ ...answer.selectedOption, text: 'Original answer', order: 0, isCorrect: true }],
      },
    };
    const service = new AssessmentResultsService({
      assessmentAttempt: { findMany: async () => [{ id: attemptId }], findFirst: async () => ({ ...attempt, answers: [{ ...answer, frozenQuestion }] }) },
    } as unknown as PrismaService);

    const result = await service.getAttemptResult(attemptId, { id: userId, organizationId, roles: ['learner'] });

    expect(result).toMatchObject({
      score: 8, percentage: 80, passed: true,
      assessment: { title: 'Original test', passingScore: 60, passMessage: 'Original message' },
      answers: [{
        question: { title: 'Original question' },
        selectedOption: { text: 'Original answer' },
        correctOptions: [{ text: 'Original answer' }],
      }],
    });
  });

  it('splits result attempts by place and calculates analytics within the selected place', async () => {
    const user = { firstName: 'Learner', lastName: 'User', departmentMemberships: [], groupMemberships: [] };
    const base = {
      id: attemptId, userId, user, score: 8, maxScore: 10, percentage: 80, passed: true,
      startedAt: new Date(now.getTime() - 60_000), completedAt: now, createdAt: now,
      courseId: null, placementId: null, longreadRevisionId: null,
      answers: [{ questionId: 'question', isCorrect: true, selectedOptionId: 'right', selectedOptionIds: null, frozenQuestion: null }],
    };
    const wrongOptionId = '77777777-7777-7777-7777-777777777777';
    const attempts = [
      base,
      { ...base, id: 'course-attempt', courseId: 'course', score: 2, percentage: 20, passed: false,
        answers: [{ ...base.answers[0]!, isCorrect: false, selectedOptionId: wrongOptionId, frozenQuestion: {
          revealAnswers: false,
          question: { title: 'Original question', text: null, points: 1,
            options: [{ id: wrongOptionId, text: 'Original distractor', imageUrl: null, isCorrect: false, order: 0 }] },
        } }] },
      { ...base, id: 'longread-attempt', courseId: 'course', longreadRevisionId: 'revision' },
    ];
    const findMany = jest.fn(async () => attempts);
    const loadAnswers = jest.fn(async (_query: TemplateStringsArray, ids: string) =>
      attempts.filter(({ id }) => ids.split(',').includes(id))
        .flatMap(({ answers }) => answers.map((answer) => ({ ...answer, count: 1 }))));
    const service = new AssessmentResultsService({
      $queryRaw: loadAnswers,
      assessment: { findFirst: async () => ({ title: 'Final test' }) },
      assessmentAttempt: { findMany },
      assessmentQuestion: { findMany: async () => [{
        id: 'question', title: 'Question', text: null, options: [{ id: wrongOptionId, text: 'Edited distractor', isCorrect: false }],
      }] },
    } as unknown as PrismaService);
    const actor = { id: userId, organizationId, roles: ['manager' as const] };

    const course = await service.getAssessmentAnalytics(assessmentId, actor, assessmentAnalyticsQuery.parse({ place: 'course' }));
    expect(course).toMatchObject({
      count: 1, passed: 0, average: 20, duration: 60, places: { standalone: 1, course: 1, longread: 1 },
      rows: [{ id: 'course-attempt' }],
      questions: [{ id: 'question', text: 'Original question', total: 1, correct: 0, trap: { text: 'Original distractor', count: 1 } }],
    });
    expect(loadAnswers).toHaveBeenLastCalledWith(expect.anything(), 'course-attempt', organizationId);
    expect(findMany).toHaveBeenLastCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        organizationId, assessmentId, status: 'completed', countsTowardResults: true, deletedAt: null,
        user: { groupMemberships: { some: expect.objectContaining({
          organizationId, group: expect.objectContaining({ managers: { some: expect.objectContaining({ managerId: userId }) } }),
        }) } },
      }),
    }));

    const all = await service.getAssessmentAnalytics(assessmentId, actor, assessmentAnalyticsQuery.parse({}));
    expect(all.count).toBe(Object.values(all.places).reduce((sum, count) => sum + count, 0));
    expect(all).toMatchObject({ count: 3, passed: 2, average: 60 });
  });

  it('returns own attempt result with answer summary', async () => {
    const prisma = {
      assessmentAttempt: {
        findFirst: async () => createAttempt(),
        findMany: async () => [{ id: attemptId }, { id: 'later-attempt' }],
      },
      membership: {
        findFirst: async () => null,
      },
    } as unknown as PrismaService;
    const service = new AssessmentResultsService(prisma);

    await expect(service.getAttemptResult(attemptId, userId, organizationId)).resolves.toMatchObject({
      id: attemptId,
      attemptNumber: 1,
      attemptsTotal: 2,
      userId,
      percentage: 80,
      passed: true,
      answers: [
        {
          questionId: '77777777-7777-7777-7777-777777777777',
          isCorrect: true,
          score: 1,
        },
      ],
    });
  });

  it('hides the correct option unless the assessment opted in to showCorrectAnswers', async () => {
    const prisma = {
      assessmentAttempt: {
        findMany: async () => [],
        findFirst: async () => createAttempt(userId, false),
      },
      membership: {
        findFirst: async () => null,
      },
    } as unknown as PrismaService;
    const service = new AssessmentResultsService(prisma);

    const result = await service.getAttemptResult(attemptId, userId, organizationId);

    expect(result.answers[0].correctOptions).toBeUndefined();
  });

  it('exposes the correct option when the assessment has showCorrectAnswers enabled', async () => {
    const prisma = {
      assessmentAttempt: {
        findMany: async () => [],
        findFirst: async () => createAttempt(userId, true),
      },
      membership: {
        findFirst: async () => null,
      },
    } as unknown as PrismaService;
    const service = new AssessmentResultsService(prisma);

    const result = await service.getAttemptResult(attemptId, userId, organizationId);

    expect(result.answers[0].correctOptions).toEqual([
      { id: '88888888-8888-8888-8888-888888888888', text: 'Answer', imageUrl: null },
    ]);
  });

  it('reviews the saved question after its title and answers change', async () => {
    const attempt = createAttempt(userId, true);
    const [answer] = attempt.answers;
    const frozenQuestion = {
      revealAnswers: false,
      question: {
        ...answer.question,
        title: 'Original title',
        text: null,
        imageUrl: null,
        definition: null,
        scoringMode: 'all_or_nothing',
        assessment: { id: assessmentId, title: 'Final test', passingScore: 70, maxAttempts: null },
        options: [{ ...answer.selectedOption, text: 'Original answer', order: 0, isCorrect: true }],
      },
    };
    const prisma = {
      assessmentAttempt: { findMany: async () => [{ id: attemptId }], findFirst: async () => ({ ...attempt, answers: [{ ...answer, frozenQuestion }] }) },
    } as unknown as PrismaService;
    const service = new AssessmentResultsService(prisma);

    const result = await service.getAttemptResult(attemptId, userId, organizationId);

    expect(result.answers[0]).toMatchObject({
      question: { title: 'Original title' },
      selectedOption: { text: 'Original answer' },
      correctOptions: [{ text: 'Original answer' }],
    });
  });

  it('never exposes either legacy or typed answer keys before completion, even with showCorrectAnswers enabled', async () => {
    const base = createAttempt(userId, true);
    const attempt = {
      ...base, status: 'in_progress',
      answers: base.answers.map((answer) => ({ ...answer, response: { type: 'short_answer', text: 'learner text' }, question: { ...answer.question, type: 'short_answer', definition: { type: 'short_answer', acceptedAnswers: ['secret key'], caseSensitive: true, whitespace: 'exact' } } })),
    };
    const prisma = { assessmentAttempt: { findMany: async () => [], findFirst: async () => attempt } } as unknown as PrismaService;
    const service = new AssessmentResultsService(prisma);
    const pending = await service.getAttemptResult(attemptId, userId, organizationId);
    expect(pending.answers[0]?.correctOptions).toBeUndefined();
    expect(pending.answers[0]?.correctDefinition).toBeUndefined();
    expect(pending.answers[0]?.question.definition).toEqual({ type: 'short_answer', caseSensitive: true, whitespace: 'exact' });
    expect(JSON.stringify(pending)).not.toContain('secret key');
    attempt.status = 'completed';
    expect((await service.getAttemptResult(attemptId, userId, organizationId)).answers[0]?.correctDefinition).toMatchObject({ acceptedAnswers: ['secret key'] });
  });

  it('rejects another learner attempt result without privileged membership', async () => {
    const prisma = {
      assessmentAttempt: {
        findFirst: async () => createAttempt(otherUserId),
      },
      membership: {
        findFirst: async () => null,
      },
    } as unknown as PrismaService;
    const service = new AssessmentResultsService(prisma);

    await expect(service.getAttemptResult(attemptId, userId, organizationId)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('returns aggregate assessment report', async () => {
    const prisma = {
      assessment: {
        findFirst: async () => ({
          id: assessmentId,
          title: 'Final test',
          passingScore: 70,
        }),
      },
      assessmentAttempt: {
        findMany: async () => [
          {
            id: attemptId,
            score: 8,
            maxScore: 10,
            percentage: 80,
            passed: true,
            completedAt: now,
          },
          {
            id: '99999999-9999-9999-9999-999999999999',
            score: 5,
            maxScore: 10,
            percentage: 50,
            passed: false,
            completedAt: now,
          },
        ],
      },
    } as unknown as PrismaService;
    const service = new AssessmentResultsService(prisma);

    await expect(service.getAssessmentReport(assessmentId, organizationId)).resolves.toEqual({
      assessmentId,
      organizationId,
      title: 'Final test',
      passingScore: 70,
      attemptsCount: 2,
      passedCount: 1,
      failedCount: 1,
      averagePercentage: 65,
      highestPercentage: 80,
      lowestPercentage: 50,
    });
  });
});
