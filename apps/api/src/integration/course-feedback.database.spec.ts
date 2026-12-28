/// <reference types="jest" />
import { randomUUID } from 'node:crypto';
import { ForbiddenException, NotFoundException } from '@nestjs/common';

import { PrismaService } from '../database/prisma.service.js';
import type { CurrentUser } from '../modules/auth/public.js';
import { CourseAccessPolicy } from '../modules/course-access/public.js';
import { CourseFeedbackService } from '../modules/courses/course-feedback.service.js';
import { assertSafeTestDatabase } from './database-test-safety.js';

/** Stage 28.10 against a real database: marks of a course and questions about a lesson. */
describe('course feedback — database (stage 28.10)', () => {
  const prisma = new PrismaService();
  const service = new CourseFeedbackService(prisma, new CourseAccessPolicy(prisma));
  let org: string, courseId: string, lessonId: string;
  let admin: CurrentUser, teacher: CurrentUser, stranger: CurrentUser, ann: CurrentUser;

  async function person(role: 'admin' | 'instructor' | 'learner', name: string): Promise<CurrentUser> {
    const user = await prisma.user.create({ data: { organizationId: org, email: `${randomUUID()}@example.test`, firstName: name, lastName: 'Feed', passwordHash: 'unused', status: 'active' } });
    await prisma.membership.create({ data: { organizationId: org, userId: user.id, role } });
    return { ...user, roles: [role] };
  }

  beforeAll(async () => {
    assertSafeTestDatabase(process.env.DATABASE_URL, { allowExternalHost: process.env.ALLOW_EXTERNAL_TEST_DATABASE === 'true' });
    await prisma.$connect();
  });
  afterAll(() => prisma.$disconnect());
  beforeEach(async () => {
    org = (await prisma.organization.create({ data: { name: 'Feedback Org', slug: `feed-${randomUUID()}` } })).id;
    admin = await person('admin', 'Admin'); teacher = await person('instructor', 'Teacher'); stranger = await person('instructor', 'Stranger'); ann = await person('learner', 'Ann');
    courseId = (await prisma.course.create({ data: { organizationId: org, title: 'Safety', slug: `c-${randomUUID()}`, status: 'published' } })).id;
    lessonId = (await prisma.lesson.create({ data: { organizationId: org, courseId, title: 'Exits', slug: `l-${randomUUID()}`, order: 1, status: 'published' } })).id;
    await prisma.courseInstructor.create({ data: { organizationId: org, courseId, instructorId: teacher.id } });
  });
  afterEach(async () => {
    await prisma.notification.deleteMany({ where: { organizationId: org } });
    await prisma.progress.deleteMany({ where: { organizationId: org } });
    await prisma.courseInstructor.deleteMany({ where: { organizationId: org } });
    await prisma.lesson.deleteMany({ where: { organizationId: org } });
    await prisma.course.deleteMany({ where: { organizationId: org } });
    await prisma.membership.deleteMany({ where: { organizationId: org } });
    await prisma.user.deleteMany({ where: { organizationId: org } });
    await prisma.organization.deleteMany({ where: { id: org } });
  });

  it('takes a mark from a person who started the course and keeps one per person', async () => {
    await expect(service.rate(courseId, ann, { score: 5, comment: '' })).rejects.toBeInstanceOf(ForbiddenException);
    await prisma.progress.create({ data: { organizationId: org, courseId, lessonId, userId: ann.id, status: 'completed' } });
    await service.rate(courseId, ann, { score: 2, comment: 'Скучно' });
    expect(await service.rate(courseId, ann, { score: 4, comment: '' })).toEqual({ average: 4, count: 1, mine: { score: 4, comment: null }, canRate: true });
    expect(await service.overview(courseId, teacher)).toMatchObject({ average: 4, count: 1, ratings: [{ score: 4, name: 'Feed Ann' }] });
  });

  it('carries a question to the course instructor and the answer back to the learner', async () => {
    const asked = await service.ask(lessonId, ann, 'Где выход?');
    expect(await prisma.notification.findMany({ where: { organizationId: org }, select: { userId: true, type: true, link: true } }))
      .toEqual([{ userId: teacher.id, type: 'lesson_question', link: `/instructor/courses/${courseId}/edit` }]);
    await expect(service.answer(asked.id, ann, 'сам')).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.answer(asked.id, stranger, 'чужой')).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.overview(courseId, stranger)).rejects.toBeInstanceOf(NotFoundException);
    await service.answer(asked.id, admin, 'Слева');
    expect((await service.questions(lessonId, ann)).items).toEqual([expect.objectContaining({ question: 'Где выход?', answer: 'Слева' })]);
    expect(await prisma.notification.count({ where: { organizationId: org, userId: ann.id, type: 'lesson_answer' } })).toBe(1);
  });
});
