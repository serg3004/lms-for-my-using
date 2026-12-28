/// <reference types="jest" />
import { randomUUID } from 'node:crypto';
import { NotFoundException } from '@nestjs/common';

import { PrismaService } from '../database/prisma.service.js';
import { CourseEnrollmentService } from '../modules/courses/course-enrollment.service.js';
import { LearningTargetResolverService } from '../modules/learning-targets/public.js';
import { assertSafeTestDatabase } from './database-test-safety.js';

/** Stage 28.10 against a real database: what a learner is offered to enroll into and what enrolling leaves behind. */
describe('self-enrollment — database (stage 28.10)', () => {
  const prisma = new PrismaService();
  const service = new CourseEnrollmentService(prisma, new LearningTargetResolverService(prisma));
  let org: string, ann: { id: string; organizationId: string };

  async function course(title: string, extra: { selfEnrollmentEnabled?: boolean; status?: 'draft' | 'published' } = {}) {
    return (await prisma.course.create({ data: { organizationId: org, title, slug: `c-${randomUUID()}`, status: 'published', selfEnrollmentEnabled: true, ...extra } })).id;
  }

  beforeAll(async () => {
    assertSafeTestDatabase(process.env.DATABASE_URL, { allowExternalHost: process.env.ALLOW_EXTERNAL_TEST_DATABASE === 'true' });
    await prisma.$connect();
  });
  afterAll(() => prisma.$disconnect());
  beforeEach(async () => {
    org = (await prisma.organization.create({ data: { name: 'Enroll Org', slug: `enroll-${randomUUID()}` } })).id;
    const user = await prisma.user.create({ data: { organizationId: org, email: `${randomUUID()}@example.test`, firstName: 'Ann', lastName: 'Enroll', passwordHash: 'unused', status: 'active' } });
    ann = { id: user.id, organizationId: org };
  });
  afterEach(async () => {
    await prisma.auditLog.deleteMany({ where: { organizationId: org } });
    await prisma.assignment.deleteMany({ where: { organizationId: org } });
    await prisma.groupMember.deleteMany({ where: { organizationId: org } });
    await prisma.group.deleteMany({ where: { organizationId: org } });
    await prisma.course.deleteMany({ where: { organizationId: org } });
    await prisma.user.deleteMany({ where: { organizationId: org } });
    await prisma.organization.deleteMany({ where: { id: org } });
  });

  it('offers only published open courses that are not the person’s yet, and enrolls once', async () => {
    const open = await course('Open');
    await course('Closed', { selfEnrollmentEnabled: false });
    await course('Draft', { status: 'draft' });
    const own = await course('Own');
    await prisma.assignment.create({ data: { organizationId: org, courseId: own, userId: ann.id } });
    const viaGroup = await course('Group');
    const group = await prisma.group.create({ data: { organizationId: org, name: 'Crew', slug: `crew-${randomUUID()}` } });
    await prisma.groupMember.create({ data: { organizationId: org, groupId: group.id, userId: ann.id } });
    await prisma.assignment.create({ data: { organizationId: org, courseId: viaGroup, groupId: group.id } });

    expect((await service.catalog(ann)).map((item) => item.title)).toEqual(['Open']);

    await Promise.all([service.enroll(open, ann), service.enroll(open, ann)]);
    const made = await prisma.assignment.findMany({ where: { organizationId: org, courseId: open, userId: ann.id } });
    expect(made).toEqual([expect.objectContaining({ source: 'self', dueAt: null, status: 'assigned' })]);
    expect(await service.catalog(ann)).toEqual([]);
  });

  it('refuses a course that does not allow it', async () => {
    const closed = await course('Closed', { selfEnrollmentEnabled: false });
    await expect(service.enroll(closed, ann)).rejects.toBeInstanceOf(NotFoundException);
    expect(await prisma.assignment.count({ where: { organizationId: org } })).toBe(0);
  });
});
