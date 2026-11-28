/// <reference types="jest" />
import { randomUUID } from 'node:crypto';
import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { AssessmentAttemptReportService } from '../modules/assessment-attempts/assessment-attempt-report.service.js';
import { AssessmentCoEditingService } from '../modules/assessments/assessment-co-editing.service.js';
import { assertSafeTestDatabase } from './database-test-safety.js';

describe('attempt report — database (PR 571)', () => {
  const prisma = new PrismaService(), reports = new AssessmentAttemptReportService(prisma), creators = new AssessmentCoEditingService(prisma);
  let databaseReady = false;
  let org: string, otherOrg: string, courseId: string, testId: string, courseTestId: string, attemptId: string, courseAttemptId: string, questionId: string, optionIds: string[];
  type Person = { id: string; organizationId: string; roles: string[] };
  let admin: Person, creator: Person, instructor: Person, outsider: Person, manager: Person, ann: Person, foreignAdmin: Person;
  async function person(organizationId: string, role: 'admin' | 'instructor' | 'learner' | 'manager', name: string): Promise<Person> {
    const user = await prisma.user.create({ data: { organizationId, email: `${randomUUID()}@example.test`, firstName: name, lastName: 'Report', passwordHash: 'unused' } });
    await prisma.membership.create({ data: { organizationId, userId: user.id, role } });
    return { id: user.id, organizationId, roles: [role] };
  }
  beforeAll(async () => {
    assertSafeTestDatabase(process.env.DATABASE_URL, { allowExternalHost: process.env.ALLOW_EXTERNAL_TEST_DATABASE === 'true' });
    await prisma.$connect(); databaseReady = true;
  });
  afterAll(() => prisma.$disconnect());
  beforeEach(async () => {
    org = (await prisma.organization.create({ data: { name: 'Report Org', slug: `report-${randomUUID()}` } })).id;
    otherOrg = (await prisma.organization.create({ data: { name: 'Other Org', slug: `report-other-${randomUUID()}` } })).id;
    admin = await person(org, 'admin', 'Admin'); creator = await person(org, 'instructor', 'Creator'); instructor = await person(org, 'instructor', 'Teacher');
    outsider = await person(org, 'instructor', 'Outsider'); manager = await person(org, 'manager', 'Manager'); ann = await person(org, 'learner', 'Ann');
    foreignAdmin = await person(otherOrg, 'admin', 'Foreign');
    courseId = (await prisma.course.create({ data: { organizationId: org, title: 'Course', slug: `course-${randomUUID()}` } })).id;
    await prisma.courseInstructor.create({ data: { courseId, instructorId: instructor.id, organizationId: org } });
    testId = (await prisma.assessment.create({ data: { organizationId: org, title: 'Safety', slug: `safety-${randomUUID()}`, status: 'published', createdBy: creator.id } })).id;
    courseTestId = (await prisma.assessment.create({ data: { organizationId: org, courseId, title: 'Course test', slug: `course-test-${randomUUID()}`, status: 'published' } })).id;
    questionId = (await prisma.assessmentQuestion.create({ data: { organizationId: org, assessmentId: testId, type: 'multiple_choice', title: 'Pick', points: 2, order: 0 } })).id;
    optionIds = [];
    for (const [order, [text, isCorrect]] of ([['Right', true], ['Wrong', false]] as const).entries()) {
      optionIds.push((await prisma.assessmentAnswerOption.create({ data: { organizationId: org, questionId, text, isCorrect, order } })).id);
    }
    // Finished after the test was written, so the test counts as unchanged until a test below edits it.
    const started = new Date(Date.now() + 60_000), done = new Date(started.getTime() + 15 * 60_000);
    attemptId = (await prisma.assessmentAttempt.create({ data: { organizationId: org, assessmentId: testId, userId: ann.id, status: 'completed', score: 0, maxScore: 2, percentage: 0, passed: false, startedAt: started, completedAt: done } })).id;
    await prisma.assessmentAttemptAnswer.create({ data: { organizationId: org, attemptId, questionId, selectedOptionIds: [optionIds[1]!], isCorrect: false, score: 0 } });
    courseAttemptId = (await prisma.assessmentAttempt.create({ data: { organizationId: org, assessmentId: courseTestId, courseId, userId: ann.id, status: 'completed', score: 1, maxScore: 1, percentage: 100, passed: true, startedAt: started, completedAt: done } })).id;
  });
  afterEach(async () => {
    if (!databaseReady || !org) return;
    for (const organizationId of [org, otherOrg]) {
      await prisma.assessmentAttemptAnswer.deleteMany({ where: { organizationId } });
      await prisma.assessmentAttempt.deleteMany({ where: { organizationId } });
      await prisma.assessmentAnswerOption.deleteMany({ where: { organizationId } });
      await prisma.assessmentQuestion.deleteMany({ where: { organizationId } });
      await prisma.assessment.deleteMany({ where: { organizationId } });
      await prisma.courseInstructor.deleteMany({ where: { organizationId } });
      await prisma.course.deleteMany({ where: { organizationId } });
      await prisma.membership.deleteMany({ where: { organizationId } });
      await prisma.user.deleteMany({ where: { organizationId } });
      await prisma.organization.deleteMany({ where: { id: organizationId } });
    }
  });

  it('gives the administrator and the creator of the test the report with the numbers of the attempt', async () => {
    for (const actor of [admin, creator]) {
      const report = await reports.report(attemptId, actor);
      expect(report).toMatchObject({
        attempt: { id: attemptId, score: 0, maxScore: 2, percentage: 0, passed: false, correct: 0, total: 1, durationSeconds: 900, number: 1, of: 1 },
        assessment: { title: 'Safety' }, employee: { name: 'Report Ann' }, organization: { name: 'Report Org' }, scoring: 'all_or_nothing', changedSince: false,
      });
      expect(report.questions[0]!.options).toEqual([
        { id: optionIds[0], text: 'Right', correct: true, selected: false }, { id: optionIds[1], text: 'Wrong', correct: false, selected: true },
      ]);
    }
  });

  it('gives the instructors of the course of a test the report, and nobody else', async () => {
    await expect(reports.report(courseAttemptId, instructor)).resolves.toMatchObject({ attempt: { id: courseAttemptId } });
    for (const actor of [outsider, manager, ann]) await expect(reports.report(courseAttemptId, actor)).rejects.toBeInstanceOf(NotFoundException);
    for (const actor of [instructor, outsider, manager, ann]) await expect(reports.report(attemptId, actor)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('hides the attempt from another organization, an unfinished attempt and a survey', async () => {
    await expect(reports.report(attemptId, foreignAdmin)).rejects.toBeInstanceOf(NotFoundException);
    const open = await prisma.assessmentAttempt.create({ data: { organizationId: org, assessmentId: testId, userId: ann.id, status: 'in_progress', startedAt: new Date() } });
    await expect(reports.report(open.id, admin)).rejects.toBeInstanceOf(NotFoundException);
    await prisma.assessment.update({ where: { id: testId }, data: { mode: 'survey' } });
    await expect(reports.report(attemptId, admin)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('marks a test edited after the attempt', async () => {
    await prisma.assessmentAttempt.update({ where: { id: attemptId }, data: { completedAt: new Date(Date.now() - 60_000) } });
    await prisma.assessmentQuestion.update({ where: { id: questionId }, data: { title: 'Pick (edited)' } });
    expect(await reports.report(attemptId, admin)).toMatchObject({ changedSince: true });
  });

  it('counts the attempts of the same employee in the same test', async () => {
    const later = await prisma.assessmentAttempt.create({ data: { organizationId: org, assessmentId: testId, userId: ann.id, status: 'completed', score: 2, maxScore: 2, percentage: 100, passed: true, startedAt: new Date(), completedAt: new Date() } });
    expect(await reports.report(later.id, admin)).toMatchObject({ attempt: { number: 2, of: 2 } });
    expect(await reports.report(attemptId, admin)).toMatchObject({ attempt: { number: 1, of: 2 } });
  });

  it('lets only the administrator name the creator of an older test, and the new creator then reads the report', async () => {
    await prisma.assessment.update({ where: { id: testId }, data: { createdBy: null } });
    expect(await creators.getCreator(testId, admin)).toEqual({ creator: null });
    await expect(reports.report(attemptId, outsider)).rejects.toBeInstanceOf(NotFoundException);
    await expect(creators.setCreator(testId, outsider, { userId: outsider.id })).rejects.toBeInstanceOf(ForbiddenException);
    await expect(creators.getCreator(testId, creator)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(creators.setCreator(testId, admin, { userId: ann.id })).rejects.toBeInstanceOf(NotFoundException);
    await expect(creators.setCreator(testId, admin, { userId: foreignAdmin.id })).rejects.toBeInstanceOf(NotFoundException);
    await expect(creators.setCreator(testId, foreignAdmin, { userId: null })).rejects.toBeInstanceOf(NotFoundException);
    expect(await creators.setCreator(testId, admin, { userId: outsider.id })).toEqual({ creator: { id: outsider.id, name: 'Report Outsider' } });
    await expect(reports.report(attemptId, outsider)).resolves.toMatchObject({ attempt: { id: attemptId } });
    expect(await creators.setCreator(testId, admin, { userId: null })).toEqual({ creator: null });
    await expect(reports.report(attemptId, outsider)).rejects.toBeInstanceOf(NotFoundException);
  });
});
