import { QuestionBankService } from '../modules/assessment-questions/question-bank.service.js';
/// <reference types="jest" />
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { BadRequestException, ForbiddenException, NotFoundException, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { QuestionDefinition, QuestionResponse, QuestionScoringMode } from '@lms/shared/assessment-question-types';
import { PrismaService } from '../database/prisma.service.js';
import { AssessmentQuestionsService } from '../modules/assessment-questions/assessment-questions.service.js';
import { AssessmentQuestionsController } from '../modules/assessment-questions/assessment-questions.controller.js';
import { createAssessmentQuestionSchema } from '../modules/assessment-questions/assessment-questions.schemas.js';
import { AssessmentAttemptsService } from '../modules/assessment-attempts/assessment-attempts.service.js';
import { AssessmentManualReviewService } from '../modules/assessment-attempts/assessment-manual-review.service.js';
import { ManagerTeamScope } from '../modules/manager-team-scope/public.js';
import { AssessmentResultsService } from '../modules/assessment-attempts/assessment-results.service.js';
import { createAssessmentAttemptSchema, type CreateAssessmentAttemptInput } from '../modules/assessment-attempts/assessment-attempts.schemas.js';
import { assessmentEditorContentSchema, createAssessmentSchema, type SaveAssessmentEditorInput } from '../modules/assessments/assessments.schemas.js';
import { AssessmentsService } from '../modules/assessments/assessments.service.js';
import { EffectivePermissionsLookup, RolesGuard, type CurrentUser, type AuthenticatedRequest } from '../modules/auth/public.js';
import { CourseAccessGuard, CourseAccessPolicy } from '../modules/course-access/public.js';
import { assertSafeTestDatabase } from './database-test-safety.js';

import { StandaloneAssessmentsService } from '../modules/assessments/public.js';
import type { BackgroundJobsService } from '../modules/background-jobs/public.js';

const items = ['a', 'b', 'c', 'd'].map((id) => ({ id, text: `Item ${id}` }));
const definitions: QuestionDefinition[] = [
  { type: 'true_false', correctAnswer: false },
  { type: 'matching', left: items, right: items, correctPairs: items.map(({ id }) => ({ leftId: id, rightId: id })) },
  { type: 'ordering', items, correctOrder: ['c', 'a', 'd', 'b'] },
  { type: 'fill_blank', blanks: [{ id: 'city', acceptedAnswers: ['Алматы', 'Almaty'] }, { id: 'country', acceptedAnswers: ['Қазақстан', 'Kazakhstan'] }], caseSensitive: false, whitespace: 'collapse' },
  { type: 'short_answer', acceptedAnswers: ['Café', 'Coffee'], caseSensitive: false, whitespace: 'trim' },
];
const correctResponses: QuestionResponse[] = [
  { type: 'true_false', value: false },
  { type: 'matching', pairs: items.map(({ id }) => ({ leftId: id, rightId: id })) },
  { type: 'ordering', itemIds: ['c', 'a', 'd', 'b'] },
  { type: 'fill_blank', blanks: [{ blankId: 'country', value: '  қазақстан\n' }, { blankId: 'city', value: 'ALMATY' }] },
  { type: 'short_answer', text: '  CAFE\u0301  ' },
];

describe('seven assessment question types and legacy grading — database', () => {
  const prisma = new PrismaService(), questions = new AssessmentQuestionsService(prisma), attempts = new AssessmentAttemptsService(prisma), results = new AssessmentResultsService(prisma), papers = new AssessmentsService(prisma);
  let databaseReady = false;
  let org: string, foreignOrg: string, courseId: string, assessmentId: string, learner: CurrentUser, instructor: CurrentUser, unassigned: CurrentUser;
  async function person(role: 'learner' | 'instructor' | 'manager', organizationId = org): Promise<CurrentUser> {
    const user = await prisma.user.create({ data: { organizationId, email: `${randomUUID()}@example.test`, firstName: 'Question', lastName: 'Test', passwordHash: 'unused' } });
    await prisma.membership.create({ data: { organizationId, userId: user.id, role } });
    return { ...user, roles: [role] };
  }
  async function publishEdit(edit: (content: SaveAssessmentEditorInput['content']) => void) {
    const editor = await papers.getEditor(assessmentId, org);
    const content = assessmentEditorContentSchema.parse({
      settings: { ...editor.assessment, policy: editor.assessment.policy ?? undefined },
      questions: editor.questions,
    });
    edit(content);
    await papers.saveEditor(assessmentId, org, {
      revision: editor.assessment.updatedAt.toISOString(), action: 'publish', confirmPublished: true, content,
    }, instructor.id);
  }

  async function createDefined(definition: QuestionDefinition, scoringMode: QuestionScoringMode = 'all_or_nothing') {
    return questions.createQuestion(assessmentId, createAssessmentQuestionSchema.parse({ organizationId: org, type: definition.type, definition, title: definition.type, points: 8, scoringMode }));
  }
  async function createChoice(type: 'single_choice' | 'multiple_choice' | 'true_false', scoringMode: QuestionScoringMode = 'all_or_nothing') {
    const question = await questions.createQuestion(assessmentId, createAssessmentQuestionSchema.parse({ organizationId: org, type, title: type, points: 4, scoringMode }));
    const options = [];
    for (let index = 0; index < (type === 'multiple_choice' ? 3 : 2); index++) options.push(await questions.createAnswerOption(question.id, { organizationId: org, text: `Option ${index}`, isCorrect: type === 'multiple_choice' ? index < 2 : index === 0, order: index }));
    return { question, options };
  }
  async function submit(input: CreateAssessmentAttemptInput) { return attempts.createAttempt(assessmentId, learner.id, org, input); }
  async function request(actor: CurrentUser, handler = AssessmentQuestionsController.prototype.createQuestion) {
    const req = { currentUser: actor, params: { assessmentId }, body: { organizationId: actor.organizationId } } as unknown as AuthenticatedRequest;
    const context = { getHandler: () => handler, getClass: () => AssessmentQuestionsController, switchToHttp: () => ({ getRequest: () => req }) } as unknown as ExecutionContext;
    await new RolesGuard(prisma, new Reflector()).canActivate(context);
    await new CourseAccessGuard(new Reflector(), new CourseAccessPolicy(prisma)).canActivate(context);
    return req;
  }
  beforeAll(async () => {
    assertSafeTestDatabase(process.env.DATABASE_URL, { allowExternalHost: process.env.ALLOW_EXTERNAL_TEST_DATABASE === 'true' });
    await prisma.$connect(); databaseReady = true;
  });
  afterAll(() => prisma.$disconnect());
  beforeEach(async () => {
    org = ''; foreignOrg = '';
    org = (await prisma.organization.create({ data: { name: 'Questions', slug: `questions-${randomUUID()}` } })).id;
    foreignOrg = (await prisma.organization.create({ data: { name: 'Other', slug: `other-${randomUUID()}` } })).id;
    learner = await person('learner'); instructor = await person('instructor'); unassigned = await person('instructor');
    courseId = (await prisma.course.create({ data: { organizationId: org, title: 'Course', slug: `course-${randomUUID()}` } })).id;
    await prisma.courseInstructor.create({ data: { organizationId: org, courseId, instructorId: instructor.id } });
    assessmentId = (await prisma.assessment.create({ data: { organizationId: org, courseId, title: 'Seven types', slug: `quiz-${randomUUID()}`, availableAfterCourseCompletion: false, passingScore: 70 } })).id;
  });
  afterEach(async () => {
    if (!databaseReady || !org) return;
    await prisma.certificate.deleteMany({ where: { organizationId: org } });
    await prisma.notification.deleteMany({ where: { organizationId: org } });
    await prisma.assessmentAttemptAnswer.deleteMany({ where: { organizationId: org } });
    await prisma.assessmentAttempt.deleteMany({ where: { organizationId: org } });
    await prisma.assessmentAnswerOption.deleteMany({ where: { organizationId: org } });
    await prisma.assessmentQuestion.deleteMany({ where: { organizationId: org } });
    await prisma.assessment.deleteMany({ where: { organizationId: org } });
    await prisma.courseInstructor.deleteMany({ where: { organizationId: org } });
    await prisma.course.deleteMany({ where: { organizationId: org } });
    await prisma.membership.deleteMany({ where: { organizationId: { in: [org, foreignOrg].filter(Boolean) } } });
    await prisma.user.deleteMany({ where: { organizationId: { in: [org, foreignOrg].filter(Boolean) } } });
    await prisma.organization.deleteMany({ where: { id: { in: [org, foreignOrg].filter(Boolean) } } });
  });

  it('defers course results, scopes the manual review queue and reminds the reviewer once', async () => {
    const reviews = new AssessmentManualReviewService(prisma, new EffectivePermissionsLookup(prisma), new ManagerTeamScope(), {} as BackgroundJobsService);
    const manager = await person('manager');
    const definition = { type: 'short_answer', manualReview: true, whitespace: 'trim', caseSensitive: false } as const;
    const first = await createDefined({ ...definition, acceptedAnswers: [] });
    const second = await createDefined({ ...definition, acceptedAnswers: ['reference'] });
    await prisma.assessment.update({ where: { id: assessmentId }, data: { status: 'published', createdBy: instructor.id, maxAttempts: 1 } });
    const input = { answers: [first, second].map(({ id }) => ({
      questionId: id, response: { type: 'short_answer' as const, text: 'reference' },
    })) };
    const attempt = await submit(input);
    expect(attempt).toMatchObject({ status: 'pending_review', passed: false, percentage: 0 });
    await expect(submit(input)).rejects.toThrow('Assessment attempts limit reached');
    expect(await prisma.certificate.count({ where: { assessmentAttemptId: attempt.id } })).toBe(0);

    const [answer, other] = (await reviews.queue(instructor, { assessment: 'seven' })).answers;
    expect(answer).toMatchObject({ canReview: true, maxScore: 8 });
    expect(await reviews.queue(manager, {})).toMatchObject({ answers: [] });
    await prisma.group.create({ data: {
      organizationId: org, name: 'Team', slug: 'team',
      managers: { create: { organizationId: org, managerId: manager.id } },
      members: { create: { organizationId: org, userId: learner.id } },
    } });
    expect((await reviews.queue(manager, { answerId: answer!.id })).answers).toMatchObject([{ canReview: false }]);
    await expect(reviews.review(manager, answer!.id, { score: 8, comment: '' })).rejects.toThrow(NotFoundException);

    await prisma.organization.update({ where: { id: org }, data: { customRolesEnabled: true } });
    await prisma.customRole.create({ data: {
      organizationId: org, name: 'Review answers',
      permissions: { create: { action: 'assessment.answer.review', scope: 'organization' } },
      assignments: { create: { userId: unassigned.id } },
    } });
    const reviewer = { ...unassigned };
    expect((await reviews.queue(reviewer, { answerId: other!.id })).answers).toMatchObject([{ canReview: true }]);
    await prisma.assessmentAttempt.update({ where: { id: attempt.id }, data: { completedAt: new Date(Date.now() - 49 * 60 * 60 * 1000) } });
    await reviews.remind();
    await reviews.remind();
    expect(await prisma.notification.count({ where: { userId: instructor.id, type: 'assessment_review_due' } })).toBe(1);
    await expect(reviews.review(reviewer, other!.id, { score: 8, comment: 'Reviewed' })).resolves.toEqual({ status: 'pending_review' });
    await expect(reviews.review(instructor, answer!.id, { score: 4, comment: 'Partial' })).resolves.toEqual({ status: 'completed' });
    const final = await results.getAttemptResult(attempt.id, learner);
    expect(final).toMatchObject({ status: 'completed', percentage: 75, passed: true });
    expect(await prisma.certificate.count({ where: { assessmentAttemptId: attempt.id } })).toBe(1);
  });

  it('confirms shared edits and keeps the sampled attempt and its review frozen', async () => {
    const bank = new QuestionBankService(prisma);
    const folder = await bank.createFolder(org, 'Shared questions');
    const content = { title: 'Original', type: 'true_false', definition: { type: 'true_false', correctAnswer: true }, options: [] };
    const entry = await bank.create(org, folder.id, content);
    const batch = await bank.import(org, folder.id, [
      { row: 2, content: { ...content, title: 'Extra' } },
      { row: 3, content: { ...content, title: '' } },
    ]);
    expect(batch).toEqual({ count: 1, errors: [3] });
    expect((await bank.list(org, 'orig', folder.id)).entries.map(({ id }) => id)).toEqual([entry.id]);
    await expect(bank.get(foreignOrg, entry.id)).rejects.toThrow(NotFoundException);

    const linked = await bank.link(org, assessmentId, entry.id);
    const lesson = await prisma.lesson.create({ data: { organizationId: org, courseId, type: 'longread', title: 'Safety guide', slug: 'guide' } });
    const document = await prisma.longreadDocument.create({ data: { organizationId: org, lessonId: lesson.id, lastRevisionNumber: 1 } });
    const blockId = randomUUID();
    const published = await prisma.longreadRevision.create({ data: {
      documentId: document.id, organizationId: org, number: 1, schemaVersion: 1, sourceDraftRevision: 1, settings: {},
      snapshot: [{ blocks: [{ id: blockId, question: {
        ...content, id: linked.id, text: null, imageUrl: null, order: 0, points: 3, scoringMode: 'all_or_nothing',
        assessment: { id: assessmentId, title: 'Seven types', passingScore: 70, maxAttempts: null },
      } }] }],
    } });
    await prisma.longreadDocument.update({ where: { id: document.id }, data: { publishedRevisionId: published.id } });
    await prisma.assessmentPlacement.create({ data: { organizationId: org, assessmentId, courseId, lessonId: lesson.id, longreadBlockId: blockId, locationKey: `block:${blockId}` } });
    await bank.configureSample(org, assessmentId, folder.id, 1);
    await prisma.assessment.update({ where: { id: assessmentId }, data: { status: 'published', showCorrectAnswers: true } });

    const running = await attempts.startAttempt(assessmentId, learner.id, org, null);
    const selected = 'questions' in running ? running.questions : undefined;
    expect(selected).toHaveLength(2);
    expect(JSON.stringify(selected)).not.toContain('correctAnswer');
    const added = await bank.create(org, folder.id, { ...content, title: 'Added after configuration' });
    await expect(prisma.assessmentQuestion.count({
      where: { assessmentId, bankEntryId: added.id, bankSampleCandidate: true, deletedAt: null },
    })).resolves.toBe(1);
    const usage = await bank.usage(org, entry.id);
    expect(usage.assessments.map(({ id }) => id)).toEqual([assessmentId]);
    expect(usage.longreads).toEqual([{ id: lesson.id, title: 'Safety guide' }]);
    await expect(bank.update(org, entry.id, { ...content, title: 'Edited' }, 'wrong')).rejects.toThrow('Review');
    await bank.update(org, entry.id, { ...content, title: 'Edited', definition: { type: 'true_false', correctAnswer: false } }, usage.confirmation);
    const revised = await prisma.longreadDocument.findUniqueOrThrow({ where: { id: document.id }, include: { publishedRevision: true } });
    expect(revised.publishedRevision).toMatchObject({
      number: 2, snapshot: [{ blocks: [{ question: { title: 'Edited', points: 3 } }] }],
    });
    expect((await prisma.longreadRevision.findUniqueOrThrow({ where: { id: published.id } })).snapshot).toEqual(published.snapshot);
    const resumed = await attempts.startAttempt(assessmentId, learner.id, org, null);
    expect(resumed).toMatchObject({ id: running.id, questions: selected });
    const result = await submit({
      attemptId: running.id, placementId: null,
      answers: selected!.map(({ id }) => ({ questionId: id, response: { type: 'true_false', value: true } })),
    });
    expect(result).toMatchObject({ score: 2, maxScore: 2, passed: true });
    const review = await results.getAttemptResult(running.id, learner.id, org);
    expect(review.answers).toEqual(expect.arrayContaining([
      expect.objectContaining({ question: expect.objectContaining({ title: 'Original' }) }),
    ]));
    const next = await attempts.startAttempt(assessmentId, learner.id, org, null);
    expect(next).toMatchObject({ questions: expect.arrayContaining([expect.objectContaining({ title: 'Edited' })]) });
  });

  it('publishes settings and enforces both access boundaries and the retry cooldown', async () => {
    const { question, options } = await createChoice('single_choice');
    const editor = await papers.getEditor(assessmentId, org);
    const { title, description, passingScore, maxAttempts, timeLimitMinutes, availableAfterCourseCompletion,
      passMessage, failMessage, showCorrectAnswers, randomizeOrder } = editor.assessment;
    await papers.saveEditor(assessmentId, org, {
      revision: editor.assessment.updatedAt.toISOString(), action: 'publish', confirmPublished: false,
      content: { settings: { title, description, passingScore, maxAttempts, timeLimitMinutes, availableAfterCourseCompletion,
        passMessage, failMessage, showCorrectAnswers, randomizeOrder, policy: {
          opensAt: new Date(Date.now() + 3600000).toISOString(), cooldownHours: 1,
        } }, questions: editor.questions as Parameters<typeof papers.saveEditor>[2]['content']['questions'] },
    });
    const input = { placementId: null, answers: [{ questionId: question.id, selectedOptionId: options[0].id }] } as const;
    const send = () => submit({ ...input, answers: [...input.answers] });
    await expect(questions.listLearnerQuizQuestions(assessmentId, org, learner.id)).rejects.toThrow('not open yet');
    await expect(send()).rejects.toThrow('not open yet');
    await prisma.assessment.update({ where: { id: assessmentId }, data: { policy: { closesAt: new Date(Date.now() - 60000).toISOString() } } });
    await expect(send()).rejects.toThrow('availability has ended');
    await prisma.assessment.update({ where: { id: assessmentId }, data: { policy: { cooldownHours: 1 } } });
    const concurrent = await Promise.allSettled([send(), send()]);
    expect(concurrent.filter(({ status }) => status === 'fulfilled')).toHaveLength(1);
    expect(concurrent.find(({ status }) => status === 'rejected')).toMatchObject({ reason: { message: 'Assessment retry cooldown is active' } });
    await prisma.assessmentAttempt.updateMany({ where: { assessmentId }, data: { completedAt: new Date(Date.now() - 3600001) } });
    await expect(send()).resolves.toMatchObject({ passed: true });
  });

  it('locks answers in order and reveals only the committed incorrect answer immediately', async () => {
    const first = await createChoice('single_choice');
    const second = await createChoice('single_choice');
    await prisma.assessmentQuestion.update({ where: { id: first.question.id }, data: { incorrectFeedback: 'Review the first question.' } });
    await prisma.assessmentQuestion.update({ where: { id: second.question.id }, data: { order: 1 } });
    await prisma.assessment.update({ where: { id: assessmentId }, data: { status: 'published',
      maxAttempts: 2, policy: { incorrectAnswer: 'immediate', showFeedback: true, preventBacktracking: true, answerVisibility: 'last' },
    } });
    const start = () => attempts.startAttempt(assessmentId, learner.id, org, null);
    const [active, resumed] = await Promise.all([start(), start()]);
    expect(resumed.id).toBe(active.id);
    const wrong = { questionId: first.question.id, selectedOptionId: first.options[1].id };
    const correct = { questionId: second.question.id, selectedOptionId: second.options[0].id };
    const record = (answer: typeof wrong, attemptId = active.id) => attempts.recordAnswer(assessmentId, learner.id, org, { attemptId, answer }, null);
    await expect(record(correct)).rejects.toThrow('current assessment question');
    await expect(record(wrong)).resolves.toMatchObject({
      answer: wrong, isCorrect: false, feedback: 'Review the first question.', correctOptions: [{ id: first.options[0].id }],
    });
    await expect(record({ ...wrong, selectedOptionId: first.options[0].id })).resolves.toMatchObject({ answer: wrong });
    await expect(start()).resolves.toMatchObject({ lockedAnswers: [wrong] });
    await expect(record(correct)).resolves.not.toHaveProperty('correctOptions');
    const submitted = await submit({ placementId: null, attemptId: active.id, answers: [correct, { ...wrong, selectedOptionId: first.options[0].id }] });
    expect(submitted).toMatchObject({ percentage: 50, passed: false });
    const beforeLast = await results.getAttemptResult(submitted.id, learner);
    expect(beforeLast.answers[0]).not.toHaveProperty('correctOptions', expect.anything());
    const next = await start();
    await expect(record(wrong)).rejects.toThrow('no active attempt');
    await record(wrong, next.id);
    await record(correct, next.id);
    await submit({ placementId: null, attemptId: next.id, answers: [wrong, correct] });
    expect((await results.getAttemptResult(submitted.id, learner)).answers.find((answer) => answer.questionId === wrong.questionId))
      .toMatchObject({ feedback: 'Review the first question.', correctOptions: [{ id: first.options[0].id }] });
    await expect(start()).rejects.toThrow('attempts limit');
  });

  it.each([
    ['best', 100, true], ['latest', 0, false], ['average', 50, true],
  ] as const)('uses the %s result policy in review and certificates', async (attemptPolicy, percentage, passed) => {
    const { question, options } = await createChoice('single_choice');
    await prisma.assessment.update({ where: { id: assessmentId }, data: { status: 'published', passingScore: 50, policy: { attemptPolicy } } });
    const first = await submit({ answers: [{ questionId: question.id, selectedOptionId: options[0].id }] });
    const last = await submit({ answers: [{ questionId: question.id, selectedOptionId: options[1].id }] });
    const effectiveResult = { policy: attemptPolicy, attemptId: attemptPolicy === 'best' ? first.id : last.id, percentage, passed };
    expect(await results.getAttemptResult(last.id, learner)).toMatchObject({ effectiveResult });
    expect(await prisma.certificate.findFirst({ where: { organizationId: org, courseId, userId: learner.id } })).toMatchObject({
      assessmentResult: passed ? effectiveResult : { policy: attemptPolicy, attemptId: first.id, percentage: 100, passed: true },
    });
  });

  it('assigns a standalone test through all three targets and scopes attempts and links', async () => {
    const service = new StandaloneAssessmentsService(prisma, {} as BackgroundJobsService);
    const paper = await prisma.assessment.create({
      data: { organizationId: org, title: 'Standalone', slug: 'standalone', status: 'published' },
    });
    const group = await prisma.group.create({ data: { organizationId: org, name: 'Team', slug: 'team' } });
    await prisma.groupMember.create({ data: { organizationId: org, groupId: group.id, userId: learner.id } });
    await prisma.managerGroup.create({ data: { organizationId: org, groupId: group.id, managerId: instructor.id } });
    const parent = await prisma.department.create({ data: { organizationId: org, name: 'Parent' } });
    const child = await prisma.department.create({ data: { organizationId: org, parentId: parent.id, name: 'Child' } });
    await prisma.departmentMembership.create({ data: { organizationId: org, departmentId: child.id, userId: unassigned.id, isPrimary: true } });
    const now = new Date();
    const dueAt = new Date(now.getTime() + 60 * 60_000);
    const assign = (target: 'user' | 'group' | 'department', targetId: string) => service.assign(paper.id, org, { target, targetId, dueAt });
    await expect(service.assertAccess(paper.id, { id: learner.id, organizationId: org })).rejects.toThrow(NotFoundException);
    expect(await assign('group', group.id)).toEqual({ assigned: 1, changed: 1 });
    expect(await assign('user', learner.id)).toEqual({ assigned: 1, changed: 0 });
    expect(await assign('department', parent.id)).toEqual({ assigned: 1, changed: 1 });
    expect(await service.listMine(org, unassigned.id)).toMatchObject([{ assessment: { id: paper.id }, dueAt }]);
    await service.remind(now);
    await service.remind(now);
    expect(await prisma.notification.count({ where: { organizationId: org, type: 'assessment_assigned' } })).toBe(2);
    expect(await prisma.notification.count({ where: { organizationId: org, type: 'assessment_due_soon' } })).toBe(2);
    const { token } = await service.setLink(paper.id, org, true);
    await service.assertAccess(paper.id, { id: learner.id, organizationId: org }, { token: token! });
    await expect(service.assertAccess(paper.id, { id: learner.id, organizationId: foreignOrg }, { token: token! })).rejects.toThrow(NotFoundException);
    await service.setLink(paper.id, org, false);
    await expect(service.assertAccess(paper.id, { id: learner.id, organizationId: org }, { token: token! })).rejects.toThrow(NotFoundException);

    const question = await prisma.assessmentQuestion.create({
      data: { organizationId: org, assessmentId: paper.id, type: 'true_false', title: 'Question', definition: { type: 'true_false', correctAnswer: true } },
    });
    const input = { answers: [{ questionId: question.id, response: { type: 'true_false' as const, value: true } }] };
    const own = await attempts.createAttempt(paper.id, learner.id, org, input);
    await attempts.createAttempt(paper.id, unassigned.id, org, input);
    expect(own).toMatchObject({ passed: true, courseId: null, placementId: null });
    expect(await prisma.progress.count({ where: { organizationId: org } })).toBe(0);
    expect(await prisma.certificate.count({ where: { organizationId: org } })).toBe(0);
    expect(await results.listAssessmentResults(paper.id, { ...instructor, roles: ['manager'] }, null)).toMatchObject([{ id: own.id }]);
  });

  it('lets the author, managers for their team and named roles or employees assign a standalone test (PR 584)', async () => {
    const service = new StandaloneAssessmentsService(prisma, {} as BackgroundJobsService);
    const paper = await prisma.assessment.create({ data: {
      organizationId: org, title: 'Who assigns', slug: randomUUID(), status: 'published', createdBy: instructor.id,
    } });
    const other = await person('instructor');
    const manager = await person('manager');
    const dueAt = new Date(Date.now() + 86_400_000).toISOString();

    await expect(service.assertCanAssign(paper.id, instructor)).resolves.toBeUndefined();
    await expect(service.assertCanAssign(paper.id, other)).rejects.toThrow(ForbiddenException);
    await expect(service.assertCanAssign(paper.id, manager)).resolves.toBeUndefined();
    await expect(service.assertCanAssign(paper.id, manager, true)).rejects.toThrow(ForbiddenException);
    await expect(service.assertCanAssign(paper.id, learner)).rejects.toThrow(ForbiddenException);

    // A manager reaches only their own team: a learner outside every group they lead is not found.
    await expect(service.assign(paper.id, org, { target: 'user', targetId: learner.id, dueAt: new Date(dueAt) }, manager)).rejects.toThrow(NotFoundException);

    await expect(service.setGrants(paper.id, other, { roles: ['instructor'], userIds: [] })).rejects.toThrow(ForbiddenException);
    await expect(service.setGrants(paper.id, instructor, { roles: [], userIds: [learner.id] })).rejects.toThrow(NotFoundException);
    await expect(service.setGrants(paper.id, instructor, { roles: ['manager'], userIds: [other.id] }))
      .resolves.toMatchObject({ roles: ['manager'], users: [{ id: other.id }] });
    await expect(service.assertCanAssign(paper.id, other, true)).resolves.toBeUndefined();
    await expect(service.assertCanAssign(paper.id, manager, true)).resolves.toBeUndefined();
    await expect(service.getGrants(paper.id, other)).rejects.toThrow(ForbiddenException);
  });

  it('pages a large question bank folder fifty at a time (PR 584)', async () => {
    const folder = await prisma.questionBankFolder.create({ data: { organizationId: org, name: `Paging ${randomUUID()}` } });
    await prisma.questionBankEntry.createMany({ data: Array.from({ length: 120 }, (_, index) => ({
      organizationId: org, folderId: folder.id, title: `Entry ${String(index).padStart(3, '0')}`, content: {},
    })) });
    const bank = new QuestionBankService(prisma);
    const first = await bank.list(org, '', folder.id, 1);
    const third = await bank.list(org, '', folder.id, 3);
    expect(first).toMatchObject({ total: 120, page: 1, pageSize: 50 });
    expect(first.entries).toHaveLength(50);
    expect(third.entries.map(({ title }) => title)).toEqual(Array.from({ length: 20 }, (_, index) => `Entry ${String(100 + index).padStart(3, '0')}`));
  });

  it('does not let two parallel starts of a timed test pass the attempts limit (PR 584)', async () => {
    const timed = await prisma.assessment.create({ data: {
      organizationId: org, title: 'Parallel start', slug: randomUUID(), status: 'published', timeLimitMinutes: 10, maxAttempts: 1,
    } });
    await prisma.assessmentQuestion.create({ data: {
      organizationId: org, assessmentId: timed.id, title: 'Q',
      options: { create: [{ organizationId: org, text: 'A', isCorrect: true }, { organizationId: org, text: 'B', isCorrect: false }] },
    } });
    const [first, second] = await Promise.all([
      attempts.startAttempt(timed.id, learner.id, org, null),
      attempts.startAttempt(timed.id, learner.id, org, null),
    ]);
    expect(second.id).toBe(first.id);
    await expect(prisma.assessmentAttempt.count({ where: { assessmentId: timed.id, userId: learner.id } })).resolves.toBe(1);
  });

  it('inherits the organization theme and records completion without a final screen', async () => {
    const theme = { accent: '#ffff00', headingFont: 'georgia' } as const;
    const presentation = { titleScreen: false, finalScreen: 'none' } as const;
    const input = { organizationId: org, courseId, title: 'Themed test', slug: 'themed', presentation,
      availableAfterCourseCompletion: false };
    await papers.setDefaultTheme(org, theme);
    await expect(papers.createAssessment(createAssessmentSchema.parse({ ...input, timeLimitMinutes: 10 })))
      .rejects.toThrow('A timed assessment requires a title screen');
    const assessment = await papers.createAssessment(createAssessmentSchema.parse(input));
    expect(assessment.presentation).toEqual({ ...presentation, theme });
    expect((await papers.getAssessment(assessmentId, org)).presentation).toBeNull();

    assessmentId = assessment.id;
    const { question, options } = await createChoice('single_choice');
    await papers.updateAssessmentStatus(assessmentId, org, 'published');
    const attempt = await submit({ answers: [{ questionId: question.id, selectedOptionId: options[0]!.id }] });
    expect(attempt).toMatchObject({ status: 'completed', passed: true, courseId });
    expect(await prisma.certificate.findFirst({ where: { assessmentAttemptId: attempt.id } }))
      .toMatchObject({ status: 'issued', courseId });
    expect((await results.getAttemptResult(attempt.id, learner)).assessment.presentation).toEqual({ ...presentation, theme });
  });

  it('round-trips all seven types, grades on the server, records answers, report and certificate; author preview writes nothing', async () => {
    const single = await createChoice('single_choice'), multiple = await createChoice('multiple_choice');
    const defined = await Promise.all(definitions.map((definition) => createDefined(definition)));
    const answers = [{ questionId: single.question.id, selectedOptionId: single.options[0]!.id }, { questionId: multiple.question.id, selectedOptionIds: multiple.options.slice(0, 2).map((option) => option.id) }, ...defined.map((question, index) => ({ questionId: question.id, response: correctResponses[index]! }))];
    const input = createAssessmentAttemptSchema.parse({ answers });
    expect((await questions.listQuestions(assessmentId, org)).map((question) => question.type).sort()).toEqual(['single_choice', 'multiple_choice', ...definitions.map((definition) => definition.type)].sort());
    expect(await attempts.previewAttempt(assessmentId, org, input)).toMatchObject({ score: 48, maxScore: 48, percentage: 100, passed: true });
    expect(await prisma.assessmentAttempt.count({ where: { assessmentId } })).toBe(0);
    expect(await prisma.certificate.count({ where: { organizationId: org } })).toBe(0);
    await papers.updateAssessmentStatus(assessmentId, org, 'published');
    const quiz = await questions.listLearnerQuizQuestions(assessmentId, org, learner.id);
    expect(JSON.stringify(quiz)).not.toMatch(/correctPairs|correctOrder|acceptedAnswers|correctAnswer|isCorrect|Café|Қазақстан/);
    const attempt = await submit(input);
    expect(attempt).toMatchObject({ score: 48, maxScore: 48, percentage: 100, passed: true });
    expect(attempt.answers.filter((answer) => answer.response !== null)).toHaveLength(5);
    await expect(prisma.assessmentAttemptAnswer.update({ where: { id: attempt.answers.find((answer) => answer.selectedOptionId)!.id }, data: { response: correctResponses[0] } })).rejects.toThrow('selection_check');
    expect(await prisma.certificate.findFirst({ where: { assessmentAttemptId: attempt.id } })).toMatchObject({ status: 'issued', userId: learner.id, courseId });
    expect(await results.getAssessmentReport(assessmentId, org)).toMatchObject({ attemptsCount: 1, passedCount: 1, averagePercentage: 100 });
    expect(JSON.stringify(await results.getAttemptResult(attempt.id, learner))).not.toMatch(/correctPairs|correctOrder|acceptedAnswers|correctAnswer/);
    await publishEdit(({ settings }) => { settings.showCorrectAnswers = true; });
    expect((await results.getAttemptResult(attempt.id, learner)).answers.filter((answer) => 'correctDefinition' in answer)).toHaveLength(0);
    const wrong: QuestionResponse[] = [{ type: 'true_false', value: true }, { type: 'matching', pairs: items.map(({ id }, index) => ({ leftId: id, rightId: items[(index + 1) % 4]!.id })) }, { type: 'ordering', itemIds: ['b', 'd', 'a', 'c'] }, { type: 'fill_blank', blanks: [{ blankId: 'city', value: '' }, { blankId: 'country', value: 'wrong' }] }, { type: 'short_answer', text: 'Cafe' }];
    const failed = await submit({ answers: [{ questionId: single.question.id, selectedOptionId: single.options[1]!.id }, { questionId: multiple.question.id, selectedOptionIds: [multiple.options[2]!.id] }, ...defined.map((question, index) => ({ questionId: question.id, response: wrong[index]! }))] });
    expect(failed).toMatchObject({ score: 0, maxScore: 48, percentage: 0, passed: false });
    expect(await prisma.certificate.count({ where: { assessmentAttemptId: failed.id } })).toBe(0);
    expect((await results.getAttemptResult(failed.id, learner)).answers.filter((answer) => 'correctDefinition' in answer)).toHaveLength(5);
  });

  it('stores, hides and grades image drop, card sorting and matching with extra answers (PR 539)', async () => {
    const background = JSON.stringify({ kind: 'file', fileId: `${randomUUID()}.png`, caption: '', alt: 'Plan' });
    const drop: QuestionDefinition = { type: 'image_drop', background, objects: [{ id: 'valve', text: 'Valve' }, { id: 'gauge', text: 'Gauge' }, { id: 'spare', text: 'Spare' }],
      zones: [{ id: 'z1', shape: 'rect', x: 5, y: 5, width: 20, height: 20 }, { id: 'z2', shape: 'ellipse', x: 40, y: 40, width: 20, height: 20 }, { id: 'z3', shape: 'rect', x: 70, y: 10, width: 20, height: 20 }],
      correctPairs: [{ zoneId: 'z1', objectId: 'valve' }, { zoneId: 'z2', objectId: 'gauge' }, { zoneId: 'z3', objectId: 'valve' }] };
    const sort: QuestionDefinition = { type: 'card_sort', categories: [{ id: 'safe', text: 'Safe' }, { id: 'unsafe', text: 'Unsafe' }], cards: items.map(({ id, text }) => ({ id, text })),
      correctPlacements: [{ cardId: 'a', categoryId: 'safe' }, { cardId: 'b', categoryId: 'safe' }, { cardId: 'c', categoryId: 'unsafe' }, { cardId: 'd', categoryId: 'unsafe' }] };
    const extra: QuestionDefinition = { type: 'matching', left: items, right: [...items, { id: 'trap', text: 'Trap answer' }], correctPairs: items.map(({ id }) => ({ leftId: id, rightId: id })) };
    const created = await Promise.all([drop, sort, extra].map((definition) => createDefined(definition, 'proportional')));
    await papers.updateAssessmentStatus(assessmentId, org, 'published');
    const quiz = JSON.stringify(await questions.listLearnerQuizQuestions(assessmentId, org, learner.id));
    expect(quiz).toContain('Trap answer');
    expect(quiz).not.toMatch(/correctPairs|correctPlacements/);
    const correct: QuestionResponse[] = [
      { type: 'image_drop', placements: [{ zoneId: 'z3', objectId: 'valve' }, { zoneId: 'z2', objectId: 'gauge' }, { zoneId: 'z1', objectId: 'valve' }] },
      { type: 'card_sort', placements: sort.type === 'card_sort' ? sort.correctPlacements.map((placement) => ({ ...placement })) : [] },
      { type: 'matching', pairs: items.map(({ id }) => ({ leftId: id, rightId: id })) },
    ];
    const attempt = await submit(createAssessmentAttemptSchema.parse({ answers: created.map((question, index) => ({ questionId: question.id, response: correct[index] })) }));
    expect(attempt).toMatchObject({ score: 24, maxScore: 24, percentage: 100, passed: true });
    expect(attempt.answers.map((answer) => (answer.response as { type: string }).type).sort()).toEqual(['card_sort', 'image_drop', 'matching']);
    const wrong: QuestionResponse[] = [
      { type: 'image_drop', placements: [{ zoneId: 'z1', objectId: 'spare' }, { zoneId: 'z2', objectId: 'gauge' }, { zoneId: 'z3', objectId: 'valve' }] },
      { type: 'card_sort', placements: items.map(({ id }) => ({ cardId: id, categoryId: 'safe' })) },
      { type: 'matching', pairs: items.map(({ id }) => ({ leftId: id, rightId: id === 'd' ? 'trap' : id })) },
    ];
    const failed = await submit(createAssessmentAttemptSchema.parse({ answers: created.map((question, index) => ({ questionId: question.id, response: wrong[index] })) }));
    expect(failed).toMatchObject({ score: 5 + 4 + 6, maxScore: 24 });
    await expect(submit(createAssessmentAttemptSchema.parse({ answers: [
      { questionId: created[0]!.id, response: { type: 'image_drop', placements: [{ zoneId: 'z1', objectId: 'valve' }] } },
      { questionId: created[1]!.id, response: correct[1] }, { questionId: created[2]!.id, response: correct[2] },
    ] }))).rejects.toThrow(BadRequestException);
  });

  it.each(['all_or_nothing', 'proportional', 'proportional_with_penalty', 'per_option'] as const)('preserves legacy option-id grades and stored results in %s', async (mode) => {
    const single = await createChoice('single_choice'), boolean = await createChoice('true_false'), multiple = await createChoice('multiple_choice', mode);
    await papers.updateAssessmentStatus(assessmentId, org, 'published');
    const attempt = await submit({ answers: [{ questionId: single.question.id, selectedOptionId: single.options[0]!.id }, { questionId: boolean.question.id, selectedOptionId: boolean.options[1]!.id }, { questionId: multiple.question.id, selectedOptionIds: [multiple.options[0]!.id] }] });
    const expected = { all_or_nothing: 4, proportional: 6, proportional_with_penalty: 6, per_option: 7 }[mode];
    expect(attempt).toMatchObject({ score: expected, maxScore: 12, percentage: Math.round(expected / 12 * 100), passed: false });
    const before = await results.getAttemptResult(attempt.id, learner), report = await results.getAssessmentReport(assessmentId, org);
    await publishEdit(({ questions: current }) => current.push({
      id: randomUUID(), type: definitions[1]!.type, title: 'Added question', text: null, imageUrl: null,
      points: 4, scoringMode: 'all_or_nothing', definition: definitions[1]!, options: [],
    }));
    expect(await results.getAttemptResult(attempt.id, learner)).toEqual(before);
    expect(await results.getAssessmentReport(assessmentId, org)).toEqual(report);
  });

  it('rejects forged, missing, duplicate and foreign structures before writing any attempt', async () => {
    const question = await createDefined(definitions[2]!);
    await papers.updateAssessmentStatus(assessmentId, org, 'published');
    const invalid = [
      [{ questionId: question.id, response: { type: 'ordering', itemIds: ['c', 'a', 'd'] } }],
      [{ questionId: question.id, response: { type: 'ordering', itemIds: ['c', 'a', 'd', 'd'] } }],
      [{ questionId: question.id, response: { type: 'ordering', itemIds: ['c', 'a', 'd', 'foreign'] } }],
      [{ questionId: question.id, response: { type: 'short_answer', text: 'c,a,d,b' } }],
      [{ questionId: question.id, selectedOptionId: randomUUID() }],
      [{ questionId: randomUUID(), response: correctResponses[2] }],
      [{ questionId: question.id, response: correctResponses[2] }, { questionId: question.id, response: correctResponses[2] }],
    ];
    for (const answers of invalid) await expect(submit(createAssessmentAttemptSchema.parse({ answers }))).rejects.toThrow(BadRequestException);
    expect(() => createAssessmentAttemptSchema.parse({ answers: [{ questionId: question.id, response: correctResponses[2], score: 999, isCorrect: true }] })).toThrow();
    expect(await prisma.assessmentAttempt.count({ where: { assessmentId } })).toBe(0);
    expect(await prisma.certificate.count({ where: { organizationId: org } })).toBe(0);
  });

  it.each(['all_or_nothing', 'proportional', 'proportional_with_penalty', 'per_option'] as const)('persists a partial defined answer in %s without an exact-match flag or certificate', async (mode) => {
    const question = await createDefined(definitions[3]!, mode);
    await papers.updateAssessmentStatus(assessmentId, org, 'published');
    const attempt = await submit({ answers: [{ questionId: question.id, response: { type: 'fill_blank', blanks: [{ blankId: 'city', value: 'ALMATY' }, { blankId: 'country', value: 'wrong' }] } }] });
    const expected = { all_or_nothing: 0, proportional: 4, proportional_with_penalty: 0, per_option: 4 }[mode];
    expect(attempt).toMatchObject({ score: expected, maxScore: 8, passed: false });
    expect(attempt.answers[0]).toMatchObject({ isCorrect: false, score: expected, response: { type: 'fill_blank' } });
    expect(await prisma.certificate.count({ where: { organizationId: org } })).toBe(0);
  });

  it('rejects malformed create/update/publish and checks complete effective PATCH state', async () => {
    await expect(questions.createQuestion(assessmentId, createAssessmentQuestionSchema.parse({ organizationId: org, title: 'Mismatched definition', type: 'matching', definition: definitions[2] }))).rejects.toThrow(BadRequestException);
    expect(await prisma.assessmentQuestion.count({ where: { assessmentId } })).toBe(0);
    const question = await createDefined(definitions[2]!);
    await expect(questions.updateQuestion(question.id, org, { type: 'matching' })).rejects.toThrow(BadRequestException);
    await expect(questions.updateQuestion(question.id, org, { definition: null })).rejects.toThrow(BadRequestException);
    expect(await questions.getQuestion(question.id, org)).toMatchObject({ type: 'ordering', definition: definitions[2] });
    await questions.updateQuestion(question.id, org, { title: 'Updated safely' });
    await expect(questions.createAnswerOption(question.id, { organizationId: org, text: 'Forged key', isCorrect: true, order: 0 })).rejects.toThrow(BadRequestException);
    await prisma.assessmentQuestion.update({ where: { id: question.id }, data: { definition: { type: 'ordering', items, correctOrder: ['a', 'a', 'b', 'c'] } } });
    await expect(papers.updateAssessmentStatus(assessmentId, org, 'published')).rejects.toThrow(BadRequestException);
    await expect(papers.updateAssessment(assessmentId, org, { status: 'published' })).rejects.toThrow(BadRequestException);
    expect((await prisma.assessment.findUniqueOrThrow({ where: { id: assessmentId } })).status).toBe('draft');
  });

  it('enforces existing author roles, assigned instructor course scope and tenant scope', async () => {
    await expect(request(learner)).rejects.toThrow(ForbiddenException);
    await expect(request(unassigned)).rejects.toThrow(NotFoundException);
    await request(instructor);
    const question = await createDefined(definitions[4]!);
    await expect(questions.getQuestion(question.id, foreignOrg)).rejects.toThrow(NotFoundException);
    await expect(questions.updateQuestion(question.id, foreignOrg, { title: 'Intrusion' })).rejects.toThrow(NotFoundException);
    await expect(questions.listLearnerQuizQuestions(assessmentId, foreignOrg, learner.id)).rejects.toThrow(NotFoundException);
    await expect(attempts.createAttempt(assessmentId, learner.id, foreignOrg, { answers: [{ questionId: question.id, response: correctResponses[4]! }] })).rejects.toThrow(NotFoundException);
  });

  it('keeps historical options but prevents their CRUD from editing a converted defined question', async () => {
    const legacy = await createChoice('single_choice');
    await questions.updateQuestion(legacy.question.id, org, { type: 'ordering', definition: definitions[2]! });
    expect(await questions.listAnswerOptions(legacy.question.id, org)).toEqual([]);
    await expect(questions.updateAnswerOption(legacy.options[0]!.id, org, { isCorrect: false })).rejects.toThrow(BadRequestException);
    await expect(questions.deleteAnswerOption(legacy.options[0]!.id, org)).rejects.toThrow(BadRequestException);
    expect(await prisma.assessmentAnswerOption.count({ where: { questionId: legacy.question.id, deletedAt: null } })).toBe(2);
  });

  it('applies the actual additive SQL to a legacy schema and preserves every legacy row and enum value', async () => {
    const legacy = await createChoice('single_choice');
    await papers.updateAssessmentStatus(assessmentId, org, 'published');
    const attempt = await submit({ answers: [{ questionId: legacy.question.id, selectedOptionId: legacy.options[0]!.id }] });
    const resultBefore = await results.getAttemptResult(attempt.id, learner), reportBefore = await results.getAssessmentReport(assessmentId, org), certBefore = await prisma.certificate.findFirstOrThrow({ where: { assessmentAttemptId: attempt.id } });
    const schema = `pr388_${randomUUID().replaceAll('-', '')}`;
    // Random identifier is generated here, never derived from input. All changes stay in this disposable schema.
    await prisma.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
    try {
      const before = await prisma.$transaction(async (tx) => {
        await tx.$executeRawUnsafe(`SET LOCAL search_path TO "${schema}", public`);
        await tx.$executeRawUnsafe(`CREATE TYPE "${schema}"."AssessmentQuestionType" AS ENUM ('single_choice', 'multiple_choice', 'true_false')`);
        await tx.$executeRawUnsafe('CREATE TABLE assessment_questions (LIKE public.assessment_questions INCLUDING ALL)');
        await tx.$executeRawUnsafe('CREATE TABLE assessment_attempt_answers (LIKE public.assessment_attempt_answers INCLUDING ALL)');
        await tx.$executeRawUnsafe('ALTER TABLE assessment_questions DROP COLUMN definition');
        await tx.$executeRawUnsafe('ALTER TABLE assessment_attempt_answers DROP COLUMN response');
        await tx.$executeRawUnsafe('ALTER TABLE assessment_attempt_answers ADD CONSTRAINT assessment_attempt_answers_selection_check CHECK ((selected_option_id IS NOT NULL AND selected_option_ids IS NULL) OR (selected_option_id IS NULL AND selected_option_ids IS NOT NULL))');
        await tx.$executeRawUnsafe('ALTER TABLE assessment_questions ALTER COLUMN type DROP DEFAULT');
        await tx.$executeRawUnsafe(`ALTER TABLE assessment_questions ALTER COLUMN type TYPE "${schema}"."AssessmentQuestionType" USING type::text::"${schema}"."AssessmentQuestionType"`);
        await tx.$executeRawUnsafe("ALTER TABLE assessment_questions ALTER COLUMN type SET DEFAULT 'single_choice'");
        await tx.$executeRaw`INSERT INTO assessment_questions (id, organization_id, assessment_id, type, title, points, "order", scoring_mode, created_at, updated_at) SELECT id, organization_id, assessment_id, type::text::"AssessmentQuestionType", title, points, "order", scoring_mode, created_at, updated_at FROM public.assessment_questions WHERE id = ${legacy.question.id}::uuid`;
        await tx.$executeRaw`INSERT INTO assessment_attempt_answers (id, organization_id, attempt_id, question_id, selected_option_id, selected_option_ids, is_correct, score, created_at, updated_at) SELECT id, organization_id, attempt_id, question_id, selected_option_id, selected_option_ids, is_correct, score, created_at, updated_at FROM public.assessment_attempt_answers WHERE attempt_id = ${attempt.id}::uuid`;
        const rows = await tx.$queryRaw`SELECT to_jsonb(q) AS question FROM assessment_questions q`;
        const answers = await tx.$queryRaw`SELECT to_jsonb(a) AS answer FROM assessment_attempt_answers a`;
        const migration = readFileSync(new URL('../../prisma/migrations/20261031130000_add_assessment_question_types/migration.sql', import.meta.url), 'utf8');
        for (const statement of migration.replace(/^--.*$/gm, '').split(';').map((value) => value.trim()).filter(Boolean)) await tx.$executeRawUnsafe(statement);
        expect(await tx.$queryRaw`SELECT to_jsonb(q) - 'definition' AS question FROM assessment_questions q`).toEqual(rows);
        expect(await tx.$queryRaw`SELECT to_jsonb(a) - 'response' AS answer FROM assessment_attempt_answers a`).toEqual(answers);
        return { rows, answers };
      });
      expect(before.rows).toHaveLength(1); expect(before.answers).toHaveLength(1);
      const values = await prisma.$queryRaw<{ enumlabel: string }[]>`SELECT e.enumlabel FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid JOIN pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = ${schema} ORDER BY e.enumsortorder`;
      expect(values.map((row) => row.enumlabel)).toEqual(['single_choice', 'multiple_choice', 'true_false', 'matching', 'ordering', 'fill_blank', 'short_answer']);
      expect(await results.getAttemptResult(attempt.id, learner)).toEqual(resultBefore);
      expect(await results.getAssessmentReport(assessmentId, org)).toEqual(reportBefore);
      expect(await prisma.certificate.findUniqueOrThrow({ where: { id: certBefore.id } })).toEqual(certBefore);
    } finally { await prisma.$executeRawUnsafe(`DROP SCHEMA "${schema}" CASCADE`); }
  });
});
