/// <reference types="jest" />
import { randomUUID } from 'node:crypto';
import { NotFoundException } from '@nestjs/common';
import type { QuestionDefinition } from '@lms/shared/assessment-question-types';
import { PrismaService } from '../database/prisma.service.js';
import { AssessmentQuestionsService } from '../modules/assessment-questions/assessment-questions.service.js';
import { createAssessmentQuestionSchema } from '../modules/assessment-questions/assessment-questions.schemas.js';
import { AssessmentAttemptsService } from '../modules/assessment-attempts/assessment-attempts.service.js';
import { AssessmentManualReviewService } from '../modules/assessment-attempts/assessment-manual-review.service.js';
import { AssessmentResultsService } from '../modules/assessment-attempts/assessment-results.service.js';
import { AssessmentExportsService } from '../modules/assessment-attempts/assessment-exports.service.js';
import { AssessmentAttemptReportService } from '../modules/assessment-attempts/assessment-attempt-report.service.js';
import { AssessmentFeedbackResponsesService } from '../modules/assessment-attempts/assessment-feedback-responses.service.js';
import { assessmentAnalyticsQuery } from '../modules/assessment-attempts/assessment-analytics.js';
import { AssessmentFeedbackService } from '../modules/assessments/assessment-feedback.service.js';
import { AssessmentFoldersService } from '../modules/assessments/assessment-folders.service.js';
import { AssessmentsService } from '../modules/assessments/assessments.service.js';
import { StandaloneAssessmentsService } from '../modules/assessments/public.js';
import { EffectivePermissionsLookup, type CurrentUser } from '../modules/auth/public.js';
import { CourseAccessPolicy } from '../modules/course-access/public.js';
import { ManagerTeamScope } from '../modules/manager-team-scope/public.js';
import type { BackgroundJobsService } from '../modules/background-jobs/public.js';
import { assertSafeTestDatabase } from './database-test-safety.js';

/**
 * PR 536: the acceptance of the "Тесты" module as one chain, against a real database: a folder, a test with every kind of
 * question, a standalone assignment and a course placement, taking, manual review, results, analytics, export, the report of an
 * attempt and the feedback form; and then the same data asked for by every role and by another organization.
 */
describe('assessments module acceptance — database (PR 536)', () => {
  const prisma = new PrismaService();
  const papers = new AssessmentsService(prisma), questions = new AssessmentQuestionsService(prisma), attempts = new AssessmentAttemptsService(prisma);
  const results = new AssessmentResultsService(prisma), folders = new AssessmentFoldersService(prisma, papers);
  const reports = new AssessmentAttemptReportService(prisma), feedbackForms = new AssessmentFeedbackService(prisma), feedbackAnswers = new AssessmentFeedbackResponsesService(prisma);
  const exportsService = new AssessmentExportsService(prisma, results, {} as BackgroundJobsService, new CourseAccessPolicy(prisma));
  const standalone = new StandaloneAssessmentsService(prisma, {} as BackgroundJobsService);
  let databaseReady = false;
  let org: string, foreignOrg: string, courseId: string, placementId: string, testId: string;
  let admin: CurrentUser, creator: CurrentUser, otherInstructor: CurrentUser, manager: CurrentUser, ann: CurrentUser, ben: CurrentUser, foreignAdmin: CurrentUser;

  async function person(role: 'admin' | 'learner' | 'instructor' | 'manager', name: string, organizationId = org): Promise<CurrentUser> {
    const user = await prisma.user.create({ data: { organizationId, email: `${randomUUID()}@example.test`, firstName: name, lastName: 'Acceptance', passwordHash: 'unused' } });
    await prisma.membership.create({ data: { organizationId, userId: user.id, role } });
    return { ...user, roles: [role] };
  }
  const items = ['a', 'b', 'c'].map((id) => ({ id, text: `Item ${id}` }));
  const defined: { definition: QuestionDefinition; right: unknown }[] = [
    { definition: { type: 'true_false', correctAnswer: true }, right: { type: 'true_false', value: true } },
    { definition: { type: 'matching', left: items, right: items, correctPairs: items.map(({ id }) => ({ leftId: id, rightId: id })) }, right: { type: 'matching', pairs: items.map(({ id }) => ({ leftId: id, rightId: id })) } },
    { definition: { type: 'ordering', items, correctOrder: ['c', 'a', 'b'] }, right: { type: 'ordering', itemIds: ['c', 'a', 'b'] } },
    { definition: { type: 'fill_blank', blanks: [{ id: 'city', acceptedAnswers: ['Almaty'] }], caseSensitive: false, whitespace: 'trim' }, right: { type: 'fill_blank', blanks: [{ blankId: 'city', value: ' almaty ' }] } },
    { definition: { type: 'short_answer', manualReview: true, acceptedAnswers: [], caseSensitive: false, whitespace: 'trim' }, right: { type: 'short_answer', text: 'My own words' } },
  ];

  beforeAll(async () => {
    assertSafeTestDatabase(process.env.DATABASE_URL, { allowExternalHost: process.env.ALLOW_EXTERNAL_TEST_DATABASE === 'true' });
    await prisma.$connect(); databaseReady = true;
  });
  afterAll(() => prisma.$disconnect());
  beforeEach(async () => {
    org = (await prisma.organization.create({ data: { name: 'Acceptance Org', slug: `acceptance-${randomUUID()}` } })).id;
    foreignOrg = (await prisma.organization.create({ data: { name: 'Foreign Org', slug: `foreign-${randomUUID()}` } })).id;
    admin = await person('admin', 'Admin'); creator = await person('instructor', 'Creator'); otherInstructor = await person('instructor', 'Other');
    manager = await person('manager', 'Manager'); ann = await person('learner', 'Ann'); ben = await person('learner', 'Ben'); foreignAdmin = await person('admin', 'Foreign', foreignOrg);
    await prisma.group.create({ data: { organizationId: org, name: 'Team', slug: 'team',
      managers: { create: { organizationId: org, managerId: manager.id } }, members: { create: { organizationId: org, userId: ann.id } } } });
    courseId = (await prisma.course.create({ data: { organizationId: org, title: 'Course', slug: `course-${randomUUID()}`, status: 'published' } })).id;
    await prisma.courseInstructor.create({ data: { organizationId: org, courseId, instructorId: creator.id } });
    testId = (await prisma.assessment.create({ data: { organizationId: org, title: 'Acceptance test', slug: `acceptance-${randomUUID()}`, status: 'draft', createdBy: creator.id, passingScore: 60, availableAfterCourseCompletion: false } })).id;
    placementId = (await prisma.assessmentPlacement.create({ data: { organizationId: org, assessmentId: testId, courseId, locationKey: `course:${courseId}` } })).id;
  });
  afterEach(async () => {
    if (!databaseReady || !org) return;
    const organizations = { in: [org, foreignOrg] };
    await prisma.assessmentFeedbackResponse.deleteMany({ where: { organizationId: organizations } });
    await prisma.notification.deleteMany({ where: { organizationId: organizations } });
    await prisma.certificate.deleteMany({ where: { organizationId: organizations } });
    await prisma.assessmentAttemptAnswer.deleteMany({ where: { organizationId: organizations } });
    await prisma.assessmentAttempt.deleteMany({ where: { organizationId: organizations } });
    await prisma.assessmentPlacement.deleteMany({ where: { organizationId: organizations } });
    await prisma.assessmentAnswerOption.deleteMany({ where: { organizationId: organizations } });
    await prisma.assessmentQuestion.deleteMany({ where: { organizationId: organizations } });
    await prisma.assessment.deleteMany({ where: { organizationId: organizations } });
    await prisma.assessmentFolder.deleteMany({ where: { organizationId: organizations } });
    await prisma.groupMember.deleteMany({ where: { organizationId: organizations } });
    await prisma.managerGroup.deleteMany({ where: { organizationId: organizations } });
    await prisma.group.deleteMany({ where: { organizationId: organizations } });
    await prisma.courseInstructor.deleteMany({ where: { organizationId: organizations } });
    await prisma.course.deleteMany({ where: { organizationId: organizations } });
    await prisma.membership.deleteMany({ where: { organizationId: organizations } });
    await prisma.user.deleteMany({ where: { organizationId: organizations } });
    await prisma.organization.deleteMany({ where: { id: organizations } });
  });

  it('carries one test from a folder to the report of an attempt with the same numbers everywhere, and hides it from everyone else', async () => {
    // A folder, and the test moved into it.
    const folder = await folders.create(org, admin, { name: 'Safety' });
    await folders.bulk(org, { action: 'move', kind: 'assessment', parentId: folder.id, ids: [testId] }, admin);
    expect((await prisma.assessment.findUniqueOrThrow({ where: { id: testId } })).folderId).toBe(folder.id);

    // Every kind of question: a single choice, a multiple choice (scored by partial score) and the five typed ones, one of them checked by hand.
    const single = await questions.createQuestion(testId, createAssessmentQuestionSchema.parse({ organizationId: org, type: 'single_choice', title: 'Single', points: 4 }));
    const singleOptions = [];
    for (const [order, isCorrect] of [true, false].entries()) singleOptions.push(await questions.createAnswerOption(single.id, { organizationId: org, text: `Single ${order}`, isCorrect, order }));
    const multiple = await questions.createQuestion(testId, createAssessmentQuestionSchema.parse({ organizationId: org, type: 'multiple_choice', title: 'Multiple', points: 4 }));
    const multipleOptions = [];
    for (const [order, isCorrect] of [true, true, false].entries()) multipleOptions.push(await questions.createAnswerOption(multiple.id, { organizationId: org, text: `Multiple ${order}`, isCorrect, order }));
    const typed = [];
    for (const [order, { definition }] of defined.entries()) typed.push(await questions.createQuestion(testId, createAssessmentQuestionSchema.parse({ organizationId: org, type: definition.type, definition, title: definition.type, points: 8, order: order + 2 })));
    const maxScore = 4 + 4 + 8 * defined.length;
    await prisma.assessment.update({ where: { id: testId }, data: { status: 'published', policy: { multipleAnswerScoring: 'partial' } } });

    // Ann takes it as a standalone test (assigned to her), Ben in the course.
    await standalone.assign(testId, org, { target: 'user', targetId: ann.id, dueAt: new Date(Date.now() + 86_400_000) });
    const answers = (pickedMultiple: string[]) => [
      { questionId: single.id, selectedOptionId: singleOptions[0]!.id },
      { questionId: multiple.id, selectedOptionIds: pickedMultiple },
      ...typed.map((question, index) => ({ questionId: question.id, response: defined[index]!.right as never })),
    ];
    const annAttempt = await attempts.createAttempt(testId, ann.id, org, { answers: answers([multipleOptions[0]!.id]), placementId: null });
    expect(annAttempt).toMatchObject({ status: 'pending_review', placementId: null });
    const benAttempt = await attempts.createAttempt(testId, ben.id, org, { answers: answers(multipleOptions.slice(0, 2).map(({ id }) => id)), placementId });
    expect(benAttempt).toMatchObject({ status: 'pending_review', placementId, courseId });

    // Manual review by the creator finishes both attempts.
    const reviews = new AssessmentManualReviewService(prisma, new EffectivePermissionsLookup(prisma), new ManagerTeamScope(), {} as BackgroundJobsService);
    const queue = (await reviews.queue(creator, {})).answers;
    expect(queue).toHaveLength(2);
    // Stage 27.11: the reviewer sends Ann's answer back with a comment; her attempt opens again with her answers as a draft, she is told, and she submits again.
    expect(queue.every((answer) => answer.canReturn === true)).toBe(true);
    const annPending = await prisma.assessmentAttemptAnswer.findFirstOrThrow({ where: { attemptId: annAttempt.id, reviewPending: true, deletedAt: null } });
    await expect(reviews.returnAnswer(creator, annPending.id, { comment: 'Add the steps' })).resolves.toEqual({ status: 'returned' });
    expect(await prisma.assessmentAttempt.findUniqueOrThrow({ where: { id: annAttempt.id } })).toMatchObject({ status: 'in_progress', completedAt: null });
    expect((await reviews.queue(creator, {})).answers).toHaveLength(1);
    expect(await prisma.notification.count({ where: { userId: ann.id, type: 'assessment_returned' } })).toBe(1);
    const reopened = await attempts.startAttempt(testId, ann.id, org, null, { draft: true });
    expect(reopened.lockedAnswers?.length).toBeGreaterThan(0);
    expect(reopened.returned).toEqual([{ questionId: annPending.questionId, comment: 'Add the steps' }]);
    await expect(attempts.createAttempt(testId, ann.id, org, { answers: answers([multipleOptions[0]!.id]), placementId: null, attemptId: annAttempt.id })).resolves.toMatchObject({ id: annAttempt.id, status: 'pending_review' });
    const queueAgain = (await reviews.queue(creator, {})).answers;
    expect(queueAgain).toHaveLength(2);
    for (const answer of queueAgain) await expect(reviews.review(creator, answer.id, { score: 8, comment: 'Good' })).resolves.toEqual({ status: 'completed' });

    // Stage 27.11: the reviewed answers move from the waiting list to the «checked» list with the score and the comment.
    expect((await reviews.queue(creator, {})).answers).toHaveLength(0);
    const checked = (await reviews.queue(creator, { status: 'reviewed' })).answers;
    expect(checked).toHaveLength(2);
    expect(checked[0]).toMatchObject({ state: 'reviewed', score: 8, comment: 'Good', canReview: false });

    // Partial score: one of two right choices gives half of the question (2 of 4); both give all 4; the rest is right.
    const annResult = await results.getAttemptResult(annAttempt.id, ann);
    const benResult = await results.getAttemptResult(benAttempt.id, ben);
    expect(annResult).toMatchObject({ status: 'completed', score: maxScore - 2, maxScore, passed: true });
    expect(benResult).toMatchObject({ status: 'completed', score: maxScore, maxScore, passed: true });

    // Analytics: both attempts counted, by place; a manager sees only their team.
    const query = assessmentAnalyticsQuery.parse({});
    const analytics = await results.getAssessmentAnalytics(testId, admin, query);
    expect(analytics).toMatchObject({ count: 2, passed: 2, places: { standalone: 1, course: 1, longread: 0 } });
    expect(await results.getAssessmentAnalytics(testId, manager, query)).toMatchObject({ count: 1, places: { standalone: 1, course: 0 } });
    expect((analytics as { rows: { id: string; score: number; maxScore: number; percentage: number }[] }).rows.find(({ id }) => id === annAttempt.id))
      .toMatchObject({ score: annResult.score, maxScore, percentage: annResult.percentage });

    // Exports open as real files in both formats.
    for (const [format, magic] of [['pdf', '%PDF-'], ['xlsx', 'PK']] as const) {
      const started = await exportsService.start(testId, admin, { format, view: 'results', locale: 'ru', filters: query });
      expect(Buffer.from((started as { file: Buffer }).file).subarray(0, magic.length).toString()).toBe(magic);
    }

    // The report of Ann's attempt has the numbers of the attempt itself and every question as she saw it.
    const report = await reports.report(annAttempt.id, admin);
    expect(report.attempt).toMatchObject({ score: annResult.score, maxScore, percentage: annResult.percentage, passed: true, total: 7, passingScore: 60 });
    expect(report.scoring).toBe('partial');
    expect(report.questions.map(({ type }) => type)).toEqual(expect.arrayContaining(['single_choice', 'multiple_choice', 'true_false', 'matching', 'ordering', 'fill_blank', 'short_answer']));
    expect(report.questions.find(({ type }) => type === 'multiple_choice')).toMatchObject({ status: 'partial', score: 2 });
    await expect(reports.report(annAttempt.id, creator)).resolves.toMatchObject({ attempt: { id: annAttempt.id } });

    // The feedback form: switched on, answered once by Ann, reported with her name.
    const rate = randomUUID();
    await feedbackForms.saveForm(testId, org, { enabled: true, title: 'About the test', thanks: '', required: false, questions: [{ id: rate, type: 'stars', text: 'Rate', required: true }] });
    await feedbackAnswers.submit(annAttempt.id, ann, { answers: { [rate]: 5 } });
    expect(await feedbackAnswers.report(testId, admin)).toMatchObject({ respondents: 1, average: 5, rows: [{ attemptId: annAttempt.id }] });
    expect(await feedbackAnswers.report(testId, manager)).toMatchObject({ respondents: 1 });

    // Roles: who may read what.
    await expect(reports.report(annAttempt.id, manager)).rejects.toBeInstanceOf(NotFoundException);
    await expect(reports.report(annAttempt.id, ann)).rejects.toBeInstanceOf(NotFoundException);
    await expect(reports.report(annAttempt.id, otherInstructor)).rejects.toBeInstanceOf(NotFoundException);
    await expect(results.getAttemptResult(annAttempt.id, ben)).rejects.toThrow();
    expect(await results.listAssessmentResults(testId, manager, null)).toMatchObject([{ id: annAttempt.id }]);

    // Another organization reaches none of it, whatever its role.
    await expect(results.listAssessmentResults(testId, foreignAdmin)).rejects.toBeInstanceOf(NotFoundException);
    await expect(results.getAssessmentAnalytics(testId, foreignAdmin, query)).rejects.toBeInstanceOf(NotFoundException);
    await expect(results.getAttemptResult(annAttempt.id, foreignAdmin)).rejects.toBeInstanceOf(NotFoundException);
    await expect(reports.report(annAttempt.id, foreignAdmin)).rejects.toBeInstanceOf(NotFoundException);
    await expect(feedbackAnswers.report(testId, foreignAdmin)).rejects.toBeInstanceOf(NotFoundException);
    await expect(exportsService.start(testId, foreignAdmin, { format: 'pdf', view: 'results', locale: 'ru', filters: query })).rejects.toBeInstanceOf(NotFoundException);
    await expect(attempts.createAttempt(testId, foreignAdmin.id, foreignOrg, { answers: [{ questionId: single.id, selectedOptionId: singleOptions[0]!.id }] })).rejects.toBeInstanceOf(NotFoundException);
  });
});
