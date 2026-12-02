/// <reference types="jest" />

import { randomUUID } from 'node:crypto';
import { ForbiddenException, NotFoundException } from '@nestjs/common';

import { PrismaService } from '../database/prisma.service.js';
import type { CurrentUser } from '../modules/auth/public.js';
import type { BackgroundJobsService } from '../modules/background-jobs/public.js';
import { CourseAccessPolicy } from '../modules/course-access/public.js';
import { LongreadAccessService } from '../modules/longreads/longread-access.service.js';
import { LongreadAssignmentsService } from '../modules/longreads/longread-assignments.service.js';
import { LongreadEntityService } from '../modules/longreads/longread-entity.service.js';
import { LongreadReaderService } from '../modules/longreads/longread-reader.service.js';
import { LongreadVersionsService } from '../modules/longreads/longread-versions.service.js';
import { LongreadsService } from '../modules/longreads/longreads.service.js';
import { assertSafeTestDatabase } from './database-test-safety.js';

// PR 552 acceptance criteria, verified against real Postgres:
// - a longread is given to a person, a group or a department with a due date; only the people it is given to (or who opened
//   its link) read it on their own; a manager reaches only their team;
// - the link opens the longread for a signed-in person, and a renewed or revoked link stops working;
// - "my materials" shows the due date and the reading status; a reminder is sent once and not to people who finished.
describe('longread assignments, link and reminders (PR 552) — database', () => {
  let prisma: PrismaService, drafts: LongreadsService, versions: LongreadVersionsService, reader: LongreadReaderService, entities: LongreadEntityService, assignments: LongreadAssignmentsService;
  let access: LongreadAccessService;
  let org: string, admin: CurrentUser, author: CurrentUser, outsider: CurrentUser, manager: CurrentUser, learner: CurrentUser, teamMate: CurrentUser, stranger: CurrentUser;
  const due = '2030-01-02T10:00:00.000Z', hourBefore = new Date('2030-01-02T09:00:00.000Z');

  async function user(roles: CurrentUser['roles']): Promise<CurrentUser> {
    const person = await prisma.user.create({ data: { organizationId: org, email: `${randomUUID()}@example.invalid`, passwordHash: 'unused', firstName: 'As', lastName: 'Sign' } });
    await prisma.membership.createMany({ data: roles.map((role) => ({ organizationId: org, userId: person.id, role })) });
    return { ...person, roles };
  }
  const settings = { readingOrder: 'free' as const, requiredChapters: 0, direction: 'ltr' as const, allowCopy: true, tableOfContents: 'expanded' as const };
  async function published(title: string, creator: CurrentUser = admin) {
    const { id } = await entities.create(creator, title);
    const draft = await drafts.getDraft({ longreadId: id }, org);
    const saved = await drafts.saveDraft({ longreadId: id }, org, { revision: draft.revision, settings, chapters: [{ id: draft.chapters[0]!.id, title: 'Only', hidden: false, blocks: [{ type: 'paragraph', schemaVersion: 1, content: { runs: [{ text: 'Body' }] } }] }] }, admin.id);
    await versions.publish({ longreadId: id }, org, saved.revision, admin.id);
    return id;
  }
  const byUser = { target: 'user' as const, dueAt: new Date(due) };

  beforeAll(async () => {
    assertSafeTestDatabase(process.env.DATABASE_URL, { allowExternalHost: process.env.ALLOW_EXTERNAL_TEST_DATABASE === 'true' });
    prisma = new PrismaService(); await prisma.$connect();
    drafts = new LongreadsService(prisma); versions = new LongreadVersionsService(prisma, drafts); reader = new LongreadReaderService(prisma, versions, drafts);
    entities = new LongreadEntityService(prisma, drafts, new CourseAccessPolicy(prisma));
    const jobs = { registerHandler: () => undefined, registerRecurring: () => undefined } as unknown as BackgroundJobsService;
    assignments = new LongreadAssignmentsService(prisma, jobs, entities, drafts);
    access = new LongreadAccessService(prisma, jobs, assignments, drafts);
  });
  afterAll(async () => { await prisma.$disconnect(); });
  beforeEach(async () => {
    org = (await prisma.organization.create({ data: { name: 'Assign', slug: `assign-${randomUUID()}`, longreadEnabled: true } })).id;
    admin = await user(['admin']); author = await user(['instructor']); outsider = await user(['instructor']); manager = await user(['manager']);
    learner = await user(['learner']); teamMate = await user(['learner']); stranger = await user(['learner']);
    const group = await prisma.group.create({ data: { organizationId: org, name: 'Team', slug: `g-${randomUUID()}` } });
    for (const person of [learner, teamMate]) await prisma.groupMember.create({ data: { organizationId: org, groupId: group.id, userId: person.id } });
    await prisma.managerGroup.create({ data: { organizationId: org, groupId: group.id, managerId: manager.id } });
  });
  afterEach(async () => {
    const where = { organizationId: org };
    await prisma.notification.deleteMany({ where }); await prisma.longreadAssignment.deleteMany({ where }); await prisma.longreadLinkAccess.deleteMany({ where });
    await prisma.longreadReading.deleteMany({ where });
    await prisma.longreadDocument.updateMany({ where, data: { publishedRevisionId: null } }); await prisma.longreadRevision.deleteMany({ where });
    await prisma.longreadBlock.deleteMany({ where }); await prisma.longreadChapter.deleteMany({ where }); await prisma.longreadDocument.deleteMany({ where });
    await prisma.longread.deleteMany({ where }); await prisma.auditLog.deleteMany({ where });
    await prisma.managerGroup.deleteMany({ where }); await prisma.groupMember.deleteMany({ where }); await prisma.group.deleteMany({ where });
    await prisma.libraryFolder.deleteMany({ where: { ...where, parentId: { not: null } } });
    await prisma.libraryFolder.deleteMany({ where });
    await prisma.departmentManager.deleteMany({ where });
    await prisma.departmentMembership.deleteMany({ where }); await prisma.department.deleteMany({ where });
    await prisma.membership.deleteMany({ where }); await prisma.user.deleteMany({ where }); await prisma.organization.delete({ where: { id: org } });
  });

  it('gives a longread to a person, a group and a department, and only they read it on their own', async () => {
    const id = await published('Safety');
    await expect(reader.read({ longreadId: id }, learner)).rejects.toThrow(NotFoundException);

    await expect(assignments.assign(id, admin, { ...byUser, targetId: learner.id })).resolves.toEqual({ assigned: 1, changed: 1 });
    await expect(assignments.assign(id, admin, { ...byUser, targetId: learner.id })).resolves.toEqual({ assigned: 1, changed: 0 });
    expect((await reader.read({ longreadId: id }, learner)).version).toBe(1);
    await expect(reader.read({ longreadId: id }, stranger)).rejects.toThrow(NotFoundException);
    expect(await prisma.notification.findMany({ where: { userId: learner.id } })).toEqual([expect.objectContaining({ type: 'longread_assigned', link: `/learn/longreads/${id}`, data: expect.objectContaining({ longreadTitle: 'Safety' }) })]);

    const group = await prisma.group.findFirstOrThrow({ where: { organizationId: org } });
    await expect(assignments.assign(id, admin, { target: 'group', targetId: group.id, dueAt: new Date(due) })).resolves.toEqual({ assigned: 2, changed: 1 });
    const department = await prisma.department.create({ data: { organizationId: org, name: 'Dept' } });
    await prisma.departmentMembership.create({ data: { organizationId: org, departmentId: department.id, userId: stranger.id, isPrimary: true, effectiveFrom: new Date('2020-01-01T00:00:00Z') } });
    await expect(assignments.assign(id, admin, { target: 'department', targetId: department.id, dueAt: new Date(due) })).resolves.toEqual({ assigned: 1, changed: 1 });
    expect((await reader.read({ longreadId: id }, stranger)).version).toBe(1);
  });

  it('does not give away a longread that is not published, and keeps assignment to its author and the administrator', async () => {
    const draft = (await entities.create(admin, 'Draft only')).id;
    await expect(assignments.assign(draft, admin, { ...byUser, targetId: learner.id })).rejects.toThrow(NotFoundException);
    const id = await published('Mine');
    await expect(assignments.assign(id, outsider, { ...byUser, targetId: learner.id })).rejects.toThrow(NotFoundException);
    const own = await published('Authored', author);
    await expect(assignments.assign(own, author, { ...byUser, targetId: learner.id })).resolves.toEqual({ assigned: 1, changed: 1 });
    await expect(assignments.setLink(own, author, true)).resolves.toEqual({ token: expect.any(String) });
    await expect(assignments.setLink(id, outsider, true)).rejects.toThrow(NotFoundException);
    await expect(assignments.assign(id, admin, { ...byUser, targetId: randomUUID() })).rejects.toThrow(NotFoundException);
  });

  it('lets a manager give a longread to their own team only and keeps the link out of their reach', async () => {
    const id = await published('Team');
    await expect(assignments.assign(id, manager, { ...byUser, targetId: teamMate.id })).resolves.toEqual({ assigned: 1, changed: 1 });
    await expect(assignments.assign(id, manager, { ...byUser, targetId: stranger.id })).rejects.toThrow(NotFoundException);
    await assignments.assign(id, admin, { ...byUser, targetId: stranger.id });
    expect((await assignments.listAssigned(id, manager)).items.map((row) => row.userId)).toEqual([teamMate.id]);
    expect((await assignments.listAssigned(id, admin)).items.map((row) => row.userId).sort()).toEqual([stranger.id, teamMate.id].sort());
    await expect(assignments.setLink(id, manager, true)).rejects.toThrow(ForbiddenException);
  });

  it('opens a longread by link for a signed-in person, and a renewed or revoked link stops working', async () => {
    const id = await published('Link');
    const first = (await assignments.setLink(id, admin, true)).token!;
    await expect(assignments.openLink(id, org, learner.id, 'x'.repeat(43))).rejects.toThrow(NotFoundException);
    await expect(reader.read({ longreadId: id }, learner)).rejects.toThrow(NotFoundException);
    await expect(assignments.access(id, learner)).rejects.toThrow(NotFoundException);
    await expect(assignments.openLink(id, org, learner.id, first)).resolves.toEqual({ allowed: true, title: 'Link' });
    await expect(assignments.access(id, learner)).resolves.toEqual({ allowed: true, title: 'Link' });
    await expect(assignments.access(id, admin)).resolves.toEqual({ allowed: true, title: 'Link' });
    expect(await assignments.listAssignable(org)).toEqual([{ id, title: 'Link' }]);
    expect((await reader.read({ longreadId: id }, learner)).version).toBe(1);
    expect((await assignments.listAssigned(id, admin)).linkEnabled).toBe(true);

    const second = (await assignments.setLink(id, admin, true)).token!;
    expect(second).not.toBe(first);
    await expect(reader.read({ longreadId: id }, learner)).rejects.toThrow(NotFoundException);
    await expect(assignments.openLink(id, org, teamMate.id, first)).rejects.toThrow(NotFoundException);
    await expect(assignments.openLink(id, org, teamMate.id, second)).resolves.toEqual({ allowed: true, title: 'Link' });

    await expect(assignments.setLink(id, admin, false)).resolves.toEqual({ token: null });
    await expect(reader.read({ longreadId: id }, teamMate)).rejects.toThrow(NotFoundException);
    await expect(assignments.openLink(id, org, teamMate.id, second)).rejects.toThrow(NotFoundException);
    expect((await assignments.listAssigned(id, admin)).linkEnabled).toBe(false);
  });

  it('shows my materials with the due date and status, and reminds once, not people who finished', async () => {
    const id = await published('Mine list');
    await assignments.assign(id, admin, { ...byUser, targetId: learner.id }); await assignments.assign(id, admin, { ...byUser, targetId: teamMate.id });
    expect(await assignments.listMine(org, learner.id)).toEqual([{ longreadId: id, title: 'Mine list', dueAt: new Date(due), source: 'manual', status: 'not_started' }]);
    const view = await reader.read({ longreadId: id }, learner);
    expect((await assignments.listMine(org, learner.id))[0]).toMatchObject({ status: 'in_progress' });
    await reader.complete({ longreadId: id }, learner, { version: view.version!, chapter: view.navigation.chapter });
    expect((await assignments.listMine(org, learner.id))[0]).toMatchObject({ status: 'completed' });
    expect((await assignments.listAssigned(id, admin)).items.find((row) => row.userId === learner.id)).toMatchObject({ status: 'completed' });

    await prisma.notification.deleteMany({ where: { organizationId: org } });
    await assignments.remind(new Date('2029-12-30T00:00:00.000Z'));
    expect(await prisma.notification.count({ where: { organizationId: org } })).toBe(0);
    await assignments.remind(hourBefore); await assignments.remind(hourBefore);
    expect(await prisma.notification.findMany({ where: { organizationId: org } })).toEqual([expect.objectContaining({ userId: teamMate.id, type: 'longread_due_soon' })]);
    expect(await assignments.listMine(org, stranger.id)).toEqual([]);
  });

  it('assigns on department entry and role acquisition, with one deadline, journal entry and notification per recipient', async () => {
    const longreadId = await published('Onboarding');
    const department = await prisma.department.create({ data: { organizationId: org, name: 'Onboarding' } });
    const rule = await access.createRule(longreadId, admin, { target: 'department', targetId: department.id, dueDays: 7 });
    const role = await access.createRule(longreadId, admin, { target: 'role', targetId: 'mentor', dueDays: 3 });
    await access.applyRules();
    expect(await prisma.longreadAssignment.count({ where: { longreadId } })).toBe(0);

    await prisma.departmentMembership.createMany({ data: [learner, teamMate].map(({ id }) => ({
      organizationId: org, departmentId: department.id, userId: id, isPrimary: true,
    })) });
    await prisma.longreadReading.create({ data: { organizationId: org, longreadId, userId: teamMate.id, status: 'completed' } });
    await prisma.membership.create({ data: { organizationId: org, userId: stranger.id, role: 'mentor' } });
    await Promise.all([access.applyRules(), access.applyRules()]);

    const departmentRun = await access.history(longreadId, rule.id, admin, 1);
    expect(departmentRun.items).toEqual([expect.objectContaining({ userId: learner.id })]);
    const assignedAt = departmentRun.items[0]!.assignedAt;
    const deadline = new Date(assignedAt.getTime() + 7 * 86_400_000);
    expect(await assignments.listMine(org, learner.id)).toEqual([
      expect.objectContaining({ longreadId, dueAt: deadline, source: 'rule' }),
    ]);
    expect((await access.history(longreadId, role.id, admin, 1)).items).toEqual([expect.objectContaining({ userId: stranger.id })]);
    expect(await prisma.longreadAssignment.count({ where: { longreadId } })).toBe(2);
    expect(await prisma.notification.count({ where: { organizationId: org, type: 'longread_assigned' } })).toBe(2);
    expect(await prisma.longreadReading.findUnique({
      where: { longreadId_userId: { longreadId, userId: teamMate.id } }, select: { status: true },
    })).toEqual({ status: 'completed' });
  });

  it('allows managers to use their departments and groups and only assigns within their current team', async () => {
    const longreadId = await published('Team onboarding');
    const owned = await prisma.department.create({ data: { organizationId: org, name: 'Own' } });
    const foreign = await prisma.department.create({ data: { organizationId: org, parentId: owned.id, name: 'Separate team' } });
    await prisma.departmentManager.create({
      data: { organizationId: org, departmentId: owned.id, userId: manager.id, type: 'DIRECT', isPrimary: true },
    });
    await prisma.departmentMembership.create({ data: { organizationId: org, departmentId: owned.id, userId: stranger.id, isPrimary: true } });
    await expect(access.createRule(longreadId, manager, { target: 'department', targetId: foreign.id, dueDays: 10 })).rejects.toThrow(ForbiddenException);
    await expect(access.createRule(longreadId, author, { target: 'department', targetId: owned.id, dueDays: 10 })).rejects.toThrow(ForbiddenException);
    await expect(access.settings(longreadId, { ...admin, organizationId: randomUUID() })).rejects.toThrow();
    await access.createRule(longreadId, manager, { target: 'department', targetId: owned.id, dueDays: 10 });
    const group = await prisma.group.findFirstOrThrow({ where: { organizationId: org } });
    const groupRule = await access.createRule(longreadId, manager, { target: 'group', targetId: group.id, dueDays: 3 });
    await access.setRuleEnabled(longreadId, groupRule.id, manager, false);
    await access.applyRules();
    expect(await assignments.listMine(org, learner.id)).toEqual([]);
    expect(await assignments.listMine(org, stranger.id)).toHaveLength(1);

    await access.setRuleEnabled(longreadId, groupRule.id, manager, true);
    await access.applyRules();
    expect(await assignments.listMine(org, learner.id)).toEqual([expect.objectContaining({ source: 'rule' })]);
    expect(await assignments.listMine(org, outsider.id)).toEqual([]);
  });

  it('lists and enrolls only when every folder in the path is accessible, including after a stale listing', async () => {
    const longreadId = await published('Catalog safety');
    const parent = await prisma.libraryFolder.create({
      data: { organizationId: org, name: 'Private', scope: 'longread', createdBy: admin.id, visibleToStaff: false },
    });
    const child = await prisma.libraryFolder.create({
      data: { organizationId: org, parentId: parent.id, name: 'Shared', scope: 'longread', visibleToStaff: true },
    });
    await prisma.longread.update({ where: { id: longreadId }, data: { folderId: child.id } });
    const settings = { catalogListed: true, catalogDescription: 'Safety before work', catalogCoverUrl: 'https://example.invalid/cover.png', catalogDueDays: 30 };
    await expect(access.updateCatalog(longreadId, manager, settings)).rejects.toThrow(ForbiddenException);
    await access.updateCatalog(longreadId, admin, settings);
    expect(await access.catalog(learner)).toEqual([]);
    await expect(access.enroll(longreadId, learner)).rejects.toThrow(NotFoundException);

    await prisma.libraryFolder.update({ where: { id: parent.id }, data: { sharedUserIds: [learner.id] } });
    expect(await access.catalog(learner)).toEqual([expect.objectContaining({ id: longreadId, catalogDescription: settings.catalogDescription, catalogCoverUrl: settings.catalogCoverUrl })]);
    await prisma.libraryFolder.update({ where: { id: parent.id }, data: { sharedUserIds: [] } });
    await expect(access.enroll(longreadId, learner)).rejects.toThrow(NotFoundException);

    await prisma.libraryFolder.update({ where: { id: parent.id }, data: { accessRoles: ['learner'] } });
    await Promise.all([access.enroll(longreadId, learner), access.enroll(longreadId, learner)]);
    expect(await assignments.listMine(org, learner.id)).toEqual([expect.objectContaining({ longreadId, source: 'catalog' })]);
    expect(await access.catalog(learner)).toEqual([]);
    expect(await prisma.notification.count({ where: { organizationId: org, userId: learner.id, type: 'longread_assigned' } })).toBe(1);
    expect((await reader.read({ longreadId }, learner)).version).toBe(1);
  });
});
