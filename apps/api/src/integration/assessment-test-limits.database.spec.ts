/// <reference types="jest" />
import { randomUUID } from 'node:crypto';

import { PrismaService } from '../database/prisma.service.js';
import { AssessmentAttemptWatchService } from '../modules/assessment-attempts/assessment-attempt-watch.service.js';
import { AssessmentAttemptsService } from '../modules/assessment-attempts/assessment-attempts.service.js';
import { AssessmentResultsService } from '../modules/assessment-attempts/assessment-results.service.js';
import { AssessmentQuestionsService } from '../modules/assessment-questions/assessment-questions.service.js';
import { createAssessmentQuestionSchema } from '../modules/assessment-questions/assessment-questions.schemas.js';
import type { CurrentUser } from '../modules/auth/public.js';
import { assertSafeTestDatabase } from './database-test-safety.js';

const picture = JSON.stringify({ kind: 'file', fileId: `${randomUUID()}.png`, caption: '', alt: '' });

describe('new question types and test limits (stage 28.11) — database', () => {
  const prisma = new PrismaService();
  const questions = new AssessmentQuestionsService(prisma);
  const attempts = new AssessmentAttemptsService(prisma);
  const results = new AssessmentResultsService(prisma);
  const watch = new AssessmentAttemptWatchService(prisma);
  let org = '', assessmentId = '';
  let learner: CurrentUser;

  beforeAll(async () => {
    assertSafeTestDatabase(process.env.DATABASE_URL, { allowExternalHost: process.env.ALLOW_EXTERNAL_TEST_DATABASE === 'true' });
    await prisma.$connect();
  });
  afterAll(() => prisma.$disconnect());
  beforeEach(async () => {
    org = (await prisma.organization.create({ data: { name: 'Limits', slug: `limits-${randomUUID()}` } })).id;
    const user = await prisma.user.create({ data: { organizationId: org, email: `${randomUUID()}@example.test`, firstName: 'Test', lastName: 'Limits', passwordHash: 'unused' } });
    await prisma.membership.create({ data: { organizationId: org, userId: user.id, role: 'learner' } });
    learner = { ...user, roles: ['learner'] };
    assessmentId = (await prisma.assessment.create({ data: { organizationId: org, title: 'Limits', slug: `limits-${randomUUID()}`, passingScore: 100, availableAfterCourseCompletion: false,
      policy: { questionSeconds: 60, retakeMistakesOnly: true, trackPageLeaves: true } } })).id;
  });
  afterEach(async () => {
    await prisma.certificate.deleteMany({ where: { organizationId: org } });
    await prisma.notification.deleteMany({ where: { organizationId: org } });
    await prisma.assessmentAttemptAnswer.deleteMany({ where: { organizationId: org } });
    await prisma.assessmentAttempt.deleteMany({ where: { organizationId: org } });
    await prisma.assessmentQuestion.deleteMany({ where: { organizationId: org } });
    await prisma.assessment.deleteMany({ where: { organizationId: org } });
    await prisma.membership.deleteMany({ where: { organizationId: org } });
    await prisma.user.deleteMany({ where: { organizationId: org } });
    await prisma.organization.deleteMany({ where: { id: org } });
  });

  const create = (type: 'hotspot' | 'numeric', definition: unknown, order: number) => questions.createQuestion(assessmentId,
    createAssessmentQuestionSchema.parse({ organizationId: org, type, definition, title: type, points: 5, order }));

  it('grades a place and a number, keeps a timed out answer and asks only the mistake again', async () => {
    const place = await create('hotspot', { type: 'hotspot', background: picture, zones: [{ id: 'z', shape: 'rect', x: 0, y: 0, width: 50, height: 50 }] }, 0);
    const number = await create('numeric', { type: 'numeric', answer: 12, tolerance: 0.5, unit: 'mm' }, 1);
    await prisma.assessment.update({ where: { id: assessmentId }, data: { status: 'published' } });
    const start = () => attempts.startAttempt(assessmentId, learner.id, org);
    const answer = async (attemptId: string, questionId: string, response: { type: 'hotspot'; point: { x: number; y: number } } | { type: 'numeric'; value: number }) => {
      await watch.openQuestion(attemptId, learner.id, org);
      return attempts.recordAnswer(assessmentId, learner.id, org, { attemptId, answer: { questionId, response } });
    };

    const first = await start();
    await expect(watch.pageLeft(first.id, learner.id, org, 12)).resolves.toEqual({ recorded: true });
    await answer(first.id, place.id, { type: 'hotspot', point: { x: 25, y: 25 } });
    await watch.openQuestion(first.id, learner.id, org);
    await prisma.assessmentAttempt.update({ where: { id: first.id }, data: { questionStartedAt: new Date(Date.now() - 120_000) } });
    await expect(attempts.recordAnswer(assessmentId, learner.id, org, { attemptId: first.id, answer: { questionId: number.id, response: { type: 'numeric', value: 12 } } }))
      .resolves.toMatchObject({ answer: { questionId: number.id, timedOut: true } });
    await attempts.createAttempt(assessmentId, learner.id, org, { attemptId: first.id, answers: [{ questionId: number.id, timedOut: true }] });
    const failed = await results.getAttemptResult(first.id, learner);
    expect(failed).toMatchObject({ passed: false, score: 5, maxScore: 10 });
    expect(failed.answers.find((item) => item.questionId === number.id)).toMatchObject({ timedOut: true, isCorrect: false });
    expect(await prisma.assessmentAttempt.findUniqueOrThrow({ where: { id: first.id } })).toMatchObject({ pageLeaves: 1, awaySeconds: 12 });

    const second = await start();
    expect(second).toMatchObject({ carriedCount: 1, questions: [{ id: number.id }] });
    await answer(second.id, number.id, { type: 'numeric', value: 12.4 });
    await attempts.createAttempt(assessmentId, learner.id, org, { attemptId: second.id, answers: [{ questionId: number.id, response: { type: 'numeric', value: 12.4 } }] });
    expect(await results.getAttemptResult(second.id, learner)).toMatchObject({ passed: true, score: 10, maxScore: 10 });
  });
});
