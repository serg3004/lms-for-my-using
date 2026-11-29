/// <reference types="jest" />

import { randomUUID } from 'node:crypto';

import { NotFoundException } from '@nestjs/common';

import { PrismaService } from '../database/prisma.service.js';
import type { CurrentUser } from '../modules/auth/public.js';
import { CourseAccessPolicy } from '../modules/course-access/public.js';
import { LongreadEntityService } from '../modules/longreads/longread-entity.service.js';
import { LongreadProgressService } from '../modules/longreads/longread-progress.service.js';
import { LongreadReaderService } from '../modules/longreads/longread-reader.service.js';
import { LongreadVersionsService } from '../modules/longreads/longread-versions.service.js';
import { LongreadsService } from '../modules/longreads/longreads.service.js';
import { assertSafeTestDatabase } from './database-test-safety.js';

// PR 548 acceptance criteria, verified against real Postgres:
// - reading in a course and reading on one's own are two places: finishing one does not finish the other;
// - what was read on one's own before the longread came into a course comes along (unless "read again" is set);
// - "make them read it again" resets one place, keeps the replaced result in the history, notifies, and a manager
//   reaches only their own team.
describe('longread progress by place (PR 548) — database', () => {
  let prisma: PrismaService, drafts: LongreadsService, versions: LongreadVersionsService, reader: LongreadReaderService, entities: LongreadEntityService, progress: LongreadProgressService;
  let org: string, courseA: string, courseB: string;
  let admin: CurrentUser, staff: CurrentUser, learner: CurrentUser, otherLearner: CurrentUser, manager: CurrentUser;

  async function user(roles: CurrentUser['roles']): Promise<CurrentUser> {
    const person = await prisma.user.create({ data: { organizationId: org, email: `${randomUUID()}@example.invalid`, passwordHash: 'unused', firstName: 'Pl', lastName: 'Ace' } });
    await prisma.membership.createMany({ data: roles.map((role) => ({ organizationId: org, userId: person.id, role })) });
    return { ...person, roles };
  }
  const settings = { readingOrder: 'free' as const, requiredChapters: 0, direction: 'ltr' as const, allowCopy: true, tableOfContents: 'expanded' as const };
  async function publish(longreadId: string, text: string) {
    const draft = await drafts.getDraft({ longreadId }, org);
    const saved = await drafts.saveDraft({ longreadId }, org, { revision: draft.revision, settings, chapters: [{ id: draft.chapters[0]!.id, title: 'Only', hidden: false, blocks: [{ type: 'paragraph', schemaVersion: 1, content: { runs: [{ text }] } }] }] }, admin.id);
    return versions.publish({ longreadId }, org, saved.revision, admin.id);
  }
  /** Opens the place and finishes its only chapter. */
  async function finish(place: Parameters<LongreadReaderService['read']>[0], actor: CurrentUser) {
    const view = await reader.read(place, actor);
    return reader.complete(place, actor, { version: view.version!, chapter: view.navigation.chapter });
  }
  const lessonRow = (lessonId: string, userId: string) => prisma.progress.findFirstOrThrow({ where: { lessonId, userId } });
  const readingRow = (longreadId: string, userId: string) => prisma.longreadReading.findFirstOrThrow({ where: { longreadId, userId } });

  beforeAll(async () => {
    assertSafeTestDatabase(process.env.DATABASE_URL, { allowExternalHost: process.env.ALLOW_EXTERNAL_TEST_DATABASE === 'true' });
    prisma = new PrismaService(); await prisma.$connect();
    drafts = new LongreadsService(prisma); versions = new LongreadVersionsService(prisma, drafts); reader = new LongreadReaderService(prisma, versions, drafts);
    entities = new LongreadEntityService(prisma, drafts, new CourseAccessPolicy(prisma)); progress = new LongreadProgressService(prisma, entities);
  });
  afterAll(async () => { await prisma.$disconnect(); });
  beforeEach(async () => {
    org = (await prisma.organization.create({ data: { name: 'Place', slug: `place-${randomUUID()}`, longreadEnabled: true } })).id;
    admin = await user(['admin']); staff = await user(['instructor']); learner = await user(['learner']); otherLearner = await user(['learner']); manager = await user(['manager']);
    const course = async (title: string) => (await prisma.course.create({ data: { organizationId: org, title, slug: `c-${randomUUID()}`, status: 'published' } })).id;
    courseA = await course('Course A'); courseB = await course('Course B');
    for (const courseId of [courseA, courseB]) for (const person of [learner, otherLearner]) await prisma.assignment.create({ data: { organizationId: org, courseId, userId: person.id } });
  });
  afterEach(async () => {
    const where = { organizationId: org };
    await prisma.notification.deleteMany({ where }); await prisma.auditLog.deleteMany({ where }); await prisma.longreadProgressReset.deleteMany({ where });
    await prisma.longreadReading.deleteMany({ where }); await prisma.progress.deleteMany({ where });
    await prisma.longreadDocument.updateMany({ where, data: { publishedRevisionId: null } }); await prisma.longreadRevision.deleteMany({ where });
    await prisma.longreadBlock.deleteMany({ where }); await prisma.longreadChapter.deleteMany({ where }); await prisma.longreadDocument.deleteMany({ where });
    await prisma.lesson.deleteMany({ where }); await prisma.assignment.deleteMany({ where }); await prisma.course.deleteMany({ where });
    await prisma.managerGroup.deleteMany({ where }); await prisma.groupMember.deleteMany({ where }); await prisma.group.deleteMany({ where });
    await prisma.membership.deleteMany({ where }); await prisma.user.deleteMany({ where }); await prisma.organization.delete({ where: { id: org } });
  });

  it('keeps reading in a course and reading on one\'s own apart', async () => {
    const { id } = await entities.create(admin, 'Two places');
    await publish(id, 'Content');
    await entities.attach(id, admin, { courseId: courseA, required: true, readAgain: false });
    const lessonA = await entities.lessonInCourse(id, courseA, org);

    expect((await finish({ longreadId: id }, staff)).completion.completed).toBe(true);
    expect(await readingRow(id, staff.id)).toMatchObject({ status: 'completed', score: 100 });
    // Read on its own after it is in the course: the course does not count it.
    await reader.read(lessonA, staff);
    expect(await lessonRow(lessonA, staff.id)).toMatchObject({ status: 'in_progress', completedAt: null });

    await finish(lessonA, staff);
    expect(await lessonRow(lessonA, staff.id)).toMatchObject({ status: 'completed', score: 100 });
    // A learner who was not given the longread (PR 552: by assignment or link) cannot read it on their own.
    await expect(reader.read({ longreadId: id }, learner)).rejects.toThrow(NotFoundException);
    expect(await prisma.longreadReading.count({ where: { userId: learner.id } })).toBe(0);
  });

  it('carries what was read on one\'s own into a course that adds the longread later, unless it says "read again"', async () => {
    const { id } = await entities.create(admin, 'Carry over');
    await publish(id, 'Content');
    await finish({ longreadId: id }, staff);
    await entities.attach(id, admin, { courseId: courseA, required: true, readAgain: false });
    await entities.attach(id, admin, { courseId: courseB, required: true, readAgain: true });

    const lessonA = await entities.lessonInCourse(id, courseA, org), lessonB = await entities.lessonInCourse(id, courseB, org);
    expect((await reader.read(lessonA, staff)).completion.completed).toBe(true);
    expect(await lessonRow(lessonA, staff.id)).toMatchObject({ status: 'completed' });
    expect((await reader.read(lessonB, staff)).completion.completed).toBe(false);
    expect(await lessonRow(lessonB, staff.id)).toMatchObject({ status: 'in_progress' });
  });

  it('makes people read again in one place only, keeps the replaced result and notifies them', async () => {
    const { id } = await entities.create(admin, 'Again');
    await publish(id, 'First');
    await entities.attach(id, admin, { courseId: courseA, required: true, readAgain: false });
    const lessonA = await entities.lessonInCourse(id, courseA, org);
    await finish(lessonA, learner); await finish({ longreadId: id }, staff);
    await publish(id, 'Second');

    expect(await progress.reset(id, admin, { courseId: courseA, userIds: [learner.id, randomUUID()], groupIds: [], departmentIds: [], includeDescendants: false })).toEqual({ reset: 1, skipped: 1 });
    expect(await lessonRow(lessonA, learner.id)).toMatchObject({ status: 'in_progress', score: null, completedAt: null, longreadRevisionId: null, longreadReadingState: {} });
    expect(await prisma.longreadProgressReset.findMany({ where: { userId: learner.id } })).toEqual([expect.objectContaining({ courseId: courseA, resetBy: admin.id, previous: expect.objectContaining({ status: 'completed', score: 100, version: 1 }) })]);
    expect(await prisma.notification.findMany({ where: { userId: learner.id } })).toEqual([expect.objectContaining({ type: 'longread_reset', link: `/learn/lessons/${lessonA}`, data: { longreadId: id, longreadTitle: 'Again' } })]);
    expect(await readingRow(id, staff.id)).toMatchObject({ status: 'completed' });
    // They start again, on the latest published version.
    const again = await reader.read(lessonA, learner);
    expect(again).toMatchObject({ version: 2, completion: expect.objectContaining({ completed: false }) });
    expect(JSON.stringify(again.chapters)).toContain('Second');

    // The standalone place is reset on its own.
    await progress.reset(id, admin, { userIds: [staff.id], groupIds: [], departmentIds: [], includeDescendants: false });
    expect(await readingRow(id, staff.id)).toMatchObject({ status: 'in_progress', longreadRevisionId: null });
    expect(await prisma.longreadProgressReset.count({ where: { userId: staff.id, courseId: null } })).toBe(1);
    expect(await prisma.notification.findFirstOrThrow({ where: { userId: staff.id } })).toMatchObject({ link: `/learn/longreads/${id}` });
  });

  it('lets a manager reset only their own team, and a group resets all its members', async () => {
    const { id } = await entities.create(admin, 'Team');
    await publish(id, 'Content');
    await entities.attach(id, admin, { courseId: courseA, required: true, readAgain: false });
    const lessonA = await entities.lessonInCourse(id, courseA, org);
    await finish(lessonA, learner); await finish(lessonA, otherLearner);
    const group = await prisma.group.create({ data: { organizationId: org, name: 'Team', slug: `g-${randomUUID()}` } });
    await prisma.groupMember.create({ data: { organizationId: org, groupId: group.id, userId: learner.id } });
    await prisma.managerGroup.create({ data: { organizationId: org, groupId: group.id, managerId: manager.id } });

    expect(await progress.reset(id, manager, { courseId: courseA, userIds: [learner.id, otherLearner.id], groupIds: [], departmentIds: [], includeDescendants: false })).toEqual({ reset: 1, skipped: 1 });
    expect(await lessonRow(lessonA, learner.id)).toMatchObject({ status: 'in_progress' });
    expect(await lessonRow(lessonA, otherLearner.id)).toMatchObject({ status: 'completed' });

    await finish(lessonA, learner);
    await prisma.groupMember.create({ data: { organizationId: org, groupId: group.id, userId: otherLearner.id } });
    expect(await progress.reset(id, admin, { courseId: courseA, userIds: [], groupIds: [group.id], departmentIds: [], includeDescendants: false })).toEqual({ reset: 2, skipped: 0 });
    expect(await prisma.longreadProgressReset.count({ where: { longreadId: id } })).toBe(3);
  });
});
