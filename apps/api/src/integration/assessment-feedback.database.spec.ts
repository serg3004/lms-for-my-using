/// <reference types="jest" />
import { randomUUID } from 'node:crypto';
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { AssessmentFeedbackService } from '../modules/assessments/assessment-feedback.service.js';
import { AssessmentFeedbackResponsesService } from '../modules/assessment-attempts/assessment-feedback-responses.service.js';
import { assertSafeTestDatabase } from './database-test-safety.js';

describe('feedback form of a test — database', () => {
  const prisma = new PrismaService(), forms = new AssessmentFeedbackService(prisma), answers = new AssessmentFeedbackResponsesService(prisma);
  let databaseReady = false;
  let org: string, testId: string, attemptId: string, openAttemptId: string;
  type Person = { id: string; organizationId: string; roles: string[] };
  let admin: Person, ann: Person, boris: Person, manager: Person;
  const [rate, comment, pick, opt1, opt2] = [randomUUID(), randomUUID(), randomUUID(), randomUUID(), randomUUID()];
  const body = () => ({
    title: 'About the test', thanks: 'Thank you', required: false,
    questions: [
      { id: rate, type: 'stars', text: 'Rate the test', required: true },
      { id: pick, type: 'choice', text: 'Length', multiple: false, options: [{ id: opt1, text: 'Short' }, { id: opt2, text: 'Long' }] },
      { id: comment, type: 'text', text: 'What to improve?', required: false },
    ],
  });
  const form = () => ({ enabled: true, ...body() });
  async function person(role: 'admin' | 'learner' | 'manager', name: string): Promise<Person> {
    const user = await prisma.user.create({ data: { organizationId: org, email: `${randomUUID()}@example.test`, firstName: name, lastName: 'Feedback', passwordHash: 'unused' } });
    await prisma.membership.create({ data: { organizationId: org, userId: user.id, role } });
    return { id: user.id, organizationId: org, roles: [role] };
  }
  beforeAll(async () => {
    assertSafeTestDatabase(process.env.DATABASE_URL, { allowExternalHost: process.env.ALLOW_EXTERNAL_TEST_DATABASE === 'true' });
    await prisma.$connect(); databaseReady = true;
  });
  afterAll(() => prisma.$disconnect());
  beforeEach(async () => {
    org = (await prisma.organization.create({ data: { name: 'Feedback', slug: `feedback-${randomUUID()}` } })).id;
    admin = await person('admin', 'Admin'); ann = await person('learner', 'Ann'); boris = await person('learner', 'Boris'); manager = await person('manager', 'Manager');
    testId = (await prisma.assessment.create({ data: { organizationId: org, title: 'Safety', slug: `safety-${randomUUID()}`, status: 'published' } })).id;
    const date = new Date('2026-11-20T10:00:00Z');
    attemptId = (await prisma.assessmentAttempt.create({ data: { organizationId: org, assessmentId: testId, userId: ann.id, status: 'completed', score: 7, maxScore: 10, percentage: 70, passed: true, startedAt: date, completedAt: date } })).id;
    openAttemptId = (await prisma.assessmentAttempt.create({ data: { organizationId: org, assessmentId: testId, userId: ann.id, status: 'in_progress', startedAt: date } })).id;
  });
  afterEach(async () => {
    if (!databaseReady || !org) return;
    await prisma.assessmentFeedbackResponse.deleteMany({ where: { organizationId: org } });
    await prisma.assessmentFeedbackTemplate.deleteMany({ where: { organizationId: org } });
    await prisma.assessmentAttempt.deleteMany({ where: { organizationId: org } });
    await prisma.assessment.deleteMany({ where: { organizationId: org } });
    await prisma.membership.deleteMany({ where: { organizationId: org } });
    await prisma.user.deleteMany({ where: { organizationId: org } });
    await prisma.organization.deleteMany({ where: { id: org } });
  });

  it('starts with the form off, saves it per test and hides it from other organizations', async () => {
    expect(await forms.getForm(testId, org)).toMatchObject({ enabled: false, questions: [] });
    await forms.saveForm(testId, org, form());
    expect(await forms.getForm(testId, org)).toMatchObject({ enabled: true, title: 'About the test', questions: expect.arrayContaining([expect.objectContaining({ id: rate })]) });
    await expect(forms.getForm(testId, randomUUID())).rejects.toBeInstanceOf(NotFoundException);
    await expect(forms.saveForm(testId, org, { ...form(), questions: [] })).rejects.toBeInstanceOf(BadRequestException);
    await forms.saveForm(testId, org, { ...form(), enabled: false });
    expect(await answers.forAttempt(attemptId, ann)).toEqual({ enabled: false });
  });

  it('does not give a survey a feedback form', async () => {
    await prisma.assessment.update({ where: { id: testId }, data: { mode: 'survey' } });
    await expect(forms.saveForm(testId, org, form())).rejects.toBeInstanceOf(BadRequestException);
  });

  it('shows the form to the person who finished their own attempt, once', async () => {
    await forms.saveForm(testId, org, form());
    expect(await answers.forAttempt(attemptId, ann)).toMatchObject({ enabled: true, submitted: false, form: { title: 'About the test', thanks: 'Thank you' } });
    expect(await answers.forAttempt(openAttemptId, ann)).toEqual({ enabled: false });
    await expect(answers.forAttempt(attemptId, boris)).rejects.toBeInstanceOf(NotFoundException);
    await expect(answers.submit(attemptId, ann, { answers: { [rate]: 5, [pick]: opt1, [comment]: 'More examples' } })).resolves.toEqual({ submitted: true });
    expect(await answers.forAttempt(attemptId, ann)).toMatchObject({ submitted: true });
    await expect(answers.submit(attemptId, ann, { answers: { [rate]: 4 } })).rejects.toBeInstanceOf(ConflictException);
  });

  it('refuses answers that do not fit, a stranger, an open attempt and a missing required answer', async () => {
    await forms.saveForm(testId, org, form());
    await expect(answers.submit(attemptId, ann, { answers: { [rate]: 9 } })).rejects.toBeInstanceOf(BadRequestException);
    await expect(answers.submit(attemptId, ann, { answers: { [comment]: 'no rating' } })).rejects.toBeInstanceOf(BadRequestException);
    await expect(answers.submit(attemptId, ann, { answers: { [rate]: 3, [randomUUID()]: 1 } })).rejects.toBeInstanceOf(BadRequestException);
    await expect(answers.submit(attemptId, boris, { answers: { [rate]: 3 } })).rejects.toBeInstanceOf(NotFoundException);
    await expect(answers.submit(openAttemptId, ann, { answers: { [rate]: 3 } })).rejects.toBeInstanceOf(BadRequestException);
    expect(await prisma.assessmentFeedbackResponse.count({ where: { organizationId: org } })).toBe(0);
  });

  it('reports the answers with the names, apart from the score of the attempt', async () => {
    await forms.saveForm(testId, org, form());
    await answers.submit(attemptId, ann, { answers: { [rate]: 5, [pick]: opt2, [comment]: 'More examples' } });
    const report = await answers.report(testId, admin);
    expect(report).toMatchObject({ enabled: true, respondents: 1, average: 5, assessment: { id: testId } });
    expect(report.rows).toEqual([expect.objectContaining({ attemptId, name: 'Feedback Ann' })]);
    expect(report.questions.find((question) => question.id === pick)!.options.map(({ label, count }) => [label, count])).toEqual([['Short', 0], ['Long', 1]]);
    expect(report.questions.find((question) => question.id === comment)!.texts).toEqual([{ attemptId, name: 'Feedback Ann', text: 'More examples' }]);
    const attempt = await prisma.assessmentAttempt.findUniqueOrThrow({ where: { id: attemptId } });
    expect([attempt.score, attempt.maxScore, attempt.percentage, attempt.passed]).toEqual([7, 10, 70, true]);
  });

  it('keeps the answers readable after the author changes the form, and shows a manager only their team', async () => {
    await forms.saveForm(testId, org, form());
    await answers.submit(attemptId, ann, { answers: { [rate]: 4, [comment]: 'Old question answer' } });
    await forms.saveForm(testId, org, { ...form(), questions: [form().questions[0]] });
    const report = await answers.report(testId, admin);
    expect(report.questions.map(({ id }) => id)).toEqual([rate, pick, comment]);
    expect(report.questions.at(-1)!.texts).toHaveLength(1);
    expect((await answers.report(testId, manager)).respondents).toBe(0);
    await expect(answers.report(testId, { ...admin, organizationId: randomUUID() })).rejects.toBeInstanceOf(NotFoundException);
  });

  it('keeps templates apart from the tests, copies them with new ids and removes them softly', async () => {
    const template = await forms.createTemplate(org, admin.id, { name: 'Standard', description: 'After any test', form: body() });
    expect((await forms.listTemplates(org)).map(({ name }) => name)).toEqual(['Standard']);
    expect(await forms.listTemplates(randomUUID())).toEqual([]);
    const copy = await forms.copyTemplate(template.id, org, admin.id, 'Standard (copy)');
    expect(copy.form.questions.map(({ id }) => id)).not.toContain(rate);
    expect(copy.form.questions.map(({ text }) => text)).toEqual(template.form.questions.map(({ text }) => text));
    const renamed = await forms.updateTemplate(template.id, org, { name: 'Standard 2', description: '', form: { ...template.form, title: 'Changed' } });
    expect(renamed).toMatchObject({ name: 'Standard 2', form: { title: 'Changed' } });
    await forms.saveForm(testId, org, form());
    await forms.removeTemplate(template.id, org);
    expect((await forms.listTemplates(org)).map(({ name }) => name)).toEqual(['Standard (copy)']);
    expect(await forms.getForm(testId, org)).toMatchObject({ title: 'About the test' });
    await expect(forms.removeTemplate(template.id, org)).rejects.toBeInstanceOf(NotFoundException);
  });
});
