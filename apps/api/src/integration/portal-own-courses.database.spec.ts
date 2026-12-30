/// <reference types="jest" />
import { randomUUID } from 'node:crypto';
import { NotFoundException } from '@nestjs/common';

import { PrismaService } from '../database/prisma.service.js';
import { OpenMaterialsService } from '../modules/course-materials/open-materials.service.js';
import { MyCoursesService } from '../modules/courses/my-courses.service.js';
import { assertSafeTestDatabase } from './database-test-safety.js';

/** Plan 28.12 against a real database: «Мои курсы» are only the person's, «Материалы» are every file except the closed ones. */
describe('portal: own courses and open materials — database (plan 28.12)', () => {
  const prisma = new PrismaService();
  const myCourses = new MyCoursesService(prisma);
  const materials = new OpenMaterialsService(prisma);
  let org: string, other: string, ann: { id: string; organizationId: string; roles: string[] };

  async function organization() {
    return (await prisma.organization.create({ data: { name: 'Portal Org', slug: `portal-${randomUUID()}` } })).id;
  }
  async function course(title: string, organizationId = org, status: 'draft' | 'published' = 'published') {
    return (await prisma.course.create({ data: { organizationId, title, slug: `c-${randomUUID()}`, status } })).id;
  }
  async function file(title: string, extra: { organizationId?: string; folderId?: string; courseId?: string; status?: 'active' | 'archived' } = {}) {
    const organizationId = extra.organizationId ?? org;
    return (await prisma.courseMaterial.create({ data: { organizationId, title, slug: `m-${randomUUID()}`, kind: 'file', fileName: `${title}.pdf`, objectKey: `test/${randomUUID()}`, scanStatus: 'available', ...extra } })).id;
  }

  beforeAll(async () => {
    assertSafeTestDatabase(process.env.DATABASE_URL, { allowExternalHost: process.env.ALLOW_EXTERNAL_TEST_DATABASE === 'true' });
    await prisma.$connect();
  });
  afterAll(() => prisma.$disconnect());
  beforeEach(async () => {
    org = await organization();
    other = await organization();
    const user = await prisma.user.create({ data: { organizationId: org, email: `${randomUUID()}@example.test`, firstName: 'Ann', lastName: 'Portal', passwordHash: 'unused', status: 'active' } });
    ann = { id: user.id, organizationId: org, roles: ['learner'] };
  });
  afterEach(async () => {
    const where = { organizationId: { in: [org, other] } };
    await prisma.courseMaterial.deleteMany({ where });
    await prisma.libraryFolder.deleteMany({ where });
    await prisma.assignment.deleteMany({ where });
    await prisma.groupMember.deleteMany({ where });
    await prisma.group.deleteMany({ where });
    await prisma.departmentMembership.deleteMany({ where });
    await prisma.department.deleteMany({ where: { ...where, parentId: { not: null } } });
    await prisma.department.deleteMany({ where });
    await prisma.course.deleteMany({ where });
    await prisma.user.deleteMany({ where });
    await prisma.organization.deleteMany({ where: { id: { in: [org, other] } } });
  });

  it('lists the courses given to the person, to their group or a department above, and nothing else', async () => {
    const own = await course('Own');
    await prisma.assignment.create({ data: { organizationId: org, courseId: own, userId: ann.id } });
    const group = await prisma.group.create({ data: { organizationId: org, name: 'Crew', slug: `crew-${randomUUID()}` } });
    await prisma.groupMember.create({ data: { organizationId: org, groupId: group.id, userId: ann.id } });
    await prisma.assignment.create({ data: { organizationId: org, courseId: await course('Group'), groupId: group.id } });
    const top = await prisma.department.create({ data: { organizationId: org, name: 'Top' } });
    const team = await prisma.department.create({ data: { organizationId: org, name: 'Team', parentId: top.id } });
    await prisma.departmentMembership.create({ data: { organizationId: org, departmentId: team.id, userId: ann.id } });
    await prisma.assignment.create({ data: { organizationId: org, courseId: await course('From above'), departmentId: top.id, includeDescendants: true } });
    await prisma.assignment.create({ data: { organizationId: org, courseId: await course('Above only'), departmentId: top.id } });
    await prisma.assignment.create({ data: { organizationId: org, courseId: await course('Draft', org, 'draft'), userId: ann.id } });
    await course('Somebody else’s');
    await course('Another company', other);

    const found = await myCourses.list(ann, 1, 100);
    expect(found.items.map((item) => item.title).sort()).toEqual(['From above', 'Group', 'Own']);
    expect(found.total).toBe(3);
  });

  it('shows library files except archived ones, closed folders, unpublished courses and other companies', async () => {
    const closed = await prisma.libraryFolder.create({ data: { organizationId: org, scope: 'material', name: 'Closed', visibleToStaff: false } });
    await file('Free');
    const hidden = await file('In a closed folder', { folderId: closed.id });
    await file('Archived', { status: 'archived' });
    await file('Of a draft', { courseId: await course('Draft', org, 'draft') });
    const narrowed = await course('Narrowed');
    await file('Of a narrowed course', { courseId: narrowed });
    const foreign = await file('Another company', { organizationId: other });

    expect((await materials.list(ann, [narrowed])).map((item) => item.title)).toEqual(['Free']);
    await expect(materials.find(hidden, ann, [])).rejects.toBeInstanceOf(NotFoundException);
    await expect(materials.find(foreign, ann, [])).rejects.toBeInstanceOf(NotFoundException);
  });
});
