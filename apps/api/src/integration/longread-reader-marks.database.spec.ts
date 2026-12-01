/// <reference types="jest" />

import { randomUUID } from 'node:crypto';

import { ConflictException, NotFoundException } from '@nestjs/common';

import { PrismaService } from '../database/prisma.service.js';
import type { CurrentUser } from '../modules/auth/public.js';
import { CourseAccessPolicy } from '../modules/course-access/public.js';
import { LongreadEntityService } from '../modules/longreads/longread-entity.service.js';
import { LongreadMarksService } from '../modules/longreads/longread-marks.service.js';
import { LongreadProgressService } from '../modules/longreads/longread-progress.service.js';
import { LongreadReaderService } from '../modules/longreads/longread-reader.service.js';
import { LongreadVersionsService } from '../modules/longreads/longread-versions.service.js';
import { LongreadsService } from '../modules/longreads/longreads.service.js';
import { assertSafeTestDatabase } from './database-test-safety.js';

// PR 593 acceptance criteria, verified against real Postgres:
// - a reader's marks are private: nobody else, an administrator and a manager included, gets them back;
// - marks follow the place (a course lesson or reading alone) and survive "make them read it again";
// - a person who may not read the longread cannot mark it;
// - a longread used in a course is not deleted, a free one is hidden everywhere.
describe('longread reader marks and deleting (PR 593) — database', () => {
  let prisma: PrismaService, drafts: LongreadsService, versions: LongreadVersionsService, reader: LongreadReaderService, entities: LongreadEntityService, marks: LongreadMarksService, progress: LongreadProgressService;
  let org: string, course: string;
  let admin: CurrentUser, manager: CurrentUser, learner: CurrentUser, other: CurrentUser, outsider: CurrentUser;
  const block = randomUUID(), second = randomUUID();

  async function user(roles: CurrentUser['roles']): Promise<CurrentUser> {
    const person = await prisma.user.create({ data: { organizationId: org, email: `${randomUUID()}@example.invalid`, passwordHash: 'unused', firstName: 'Mark', lastName: 'Reader' } });
    await prisma.membership.createMany({ data: roles.map((role) => ({ organizationId: org, userId: person.id, role })) });
    return { ...person, roles };
  }
  const settings = { readingOrder: 'free' as const, requiredChapters: 0, direction: 'ltr' as const, allowCopy: true, tableOfContents: 'expanded' as const };
  async function publish(longreadId: string) {
    const draft = await drafts.getDraft({ longreadId }, org);
    const saved = await drafts.saveDraft({ longreadId }, org, { revision: draft.revision, settings, chapters: [{ id: draft.chapters[0]!.id, title: 'Only', hidden: false, blocks: [{ type: 'paragraph', schemaVersion: 1, content: { runs: [{ text: 'Text' }] } }] }] }, admin.id);
    return versions.publish({ longreadId }, org, saved.revision, admin.id);
  }
  /** A longread given to the learner to read on its own. */
  async function given(): Promise<string> {
    const { id } = await entities.create(admin, 'Marks');
    await publish(id);
    await prisma.longreadAssignment.create({ data: { longreadId: id, organizationId: org, userId: learner.id, dueAt: new Date(Date.now() + 86_400_000) } });
    return id;
  }

  beforeAll(async () => {
    assertSafeTestDatabase(process.env.DATABASE_URL, { allowExternalHost: process.env.ALLOW_EXTERNAL_TEST_DATABASE === 'true' });
    prisma = new PrismaService(); await prisma.$connect();
    drafts = new LongreadsService(prisma); versions = new LongreadVersionsService(prisma, drafts); reader = new LongreadReaderService(prisma, versions, drafts);
    entities = new LongreadEntityService(prisma, drafts, new CourseAccessPolicy(prisma)); progress = new LongreadProgressService(prisma, entities); marks = new LongreadMarksService(prisma, reader);
  });
  afterAll(async () => { await prisma.$disconnect(); });
  beforeEach(async () => {
    org = (await prisma.organization.create({ data: { name: 'Marks', slug: `marks-${randomUUID()}`, longreadEnabled: true } })).id;
    admin = await user(['admin']); manager = await user(['manager']); learner = await user(['learner']); other = await user(['learner']); outsider = await user(['learner']);
    course = (await prisma.course.create({ data: { organizationId: org, title: 'Course', slug: `c-${randomUUID()}`, status: 'published' } })).id;
    for (const person of [learner, other]) await prisma.assignment.create({ data: { organizationId: org, courseId: course, userId: person.id } });
  });
  afterEach(async () => {
    const where = { organizationId: org };
    await prisma.longreadReaderMark.deleteMany({ where }); await prisma.notification.deleteMany({ where }); await prisma.auditLog.deleteMany({ where }); await prisma.longreadProgressReset.deleteMany({ where });
    await prisma.longreadAssignment.deleteMany({ where }); await prisma.longreadReading.deleteMany({ where }); await prisma.progress.deleteMany({ where });
    await prisma.longreadDocument.updateMany({ where, data: { publishedRevisionId: null } }); await prisma.longreadRevision.deleteMany({ where });
    await prisma.longreadBlock.deleteMany({ where }); await prisma.longreadChapter.deleteMany({ where }); await prisma.longreadDocument.deleteMany({ where });
    await prisma.lesson.deleteMany({ where }); await prisma.assignment.deleteMany({ where }); await prisma.course.deleteMany({ where });
    await prisma.longreadPlacement.deleteMany({ where }); await prisma.longread.deleteMany({ where });
    await prisma.membership.deleteMany({ where }); await prisma.user.deleteMany({ where }); await prisma.organization.delete({ where: { id: org } });
  });

  it('keeps bookmarks, notes and highlights private to their author', async () => {
    const id = await given(); const place = { longreadId: id };
    await prisma.longreadAssignment.create({ data: { longreadId: id, organizationId: org, userId: other.id, dueAt: new Date(Date.now() + 86_400_000) } });
    expect(await marks.save(place, learner, block, { bookmarked: true, note: '  Мой вопрос  ', color: 'green' })).toMatchObject({ blockId: block, bookmarked: true, note: 'Мой вопрос', color: 'green' });
    expect(await marks.list(place, learner)).toHaveLength(1);
    expect(await marks.list(place, other)).toEqual([]);
    expect(await marks.list(place, admin)).toEqual([]);
    expect(await marks.list(place, manager)).toEqual([]);
    // Another person's save or delete on the same block touches only their own mark.
    await marks.save(place, other, block, { color: 'pink' });
    await marks.remove(place, other, block);
    expect(await marks.list(place, learner)).toHaveLength(1);
  });

  it('changes what is given, leaves the rest and deletes a mark with nothing left', async () => {
    const id = await given(); const place = { longreadId: id };
    await marks.save(place, learner, block, { bookmarked: true, note: 'Заметка' });
    expect(await marks.save(place, learner, block, { color: 'blue' })).toMatchObject({ bookmarked: true, note: 'Заметка', color: 'blue' });
    expect(await marks.save(place, learner, block, { note: null, color: null })).toMatchObject({ bookmarked: true, note: null, color: null });
    expect(await marks.save(place, learner, block, { bookmarked: false })).toBeNull();
    expect(await marks.list(place, learner)).toEqual([]);
    expect(await marks.save(place, learner, second, { note: '   ' })).toBeNull();
  });

  it('keeps marks apart by place and refuses a person who may not read the longread', async () => {
    const id = await given();
    await entities.attach(id, admin, { courseId: course, required: true, readAgain: false });
    const lesson = await entities.lessonInCourse(id, course, org);
    await marks.save({ longreadId: id }, learner, block, { bookmarked: true });
    expect(await marks.list(lesson, learner)).toEqual([]);
    await marks.save(lesson, learner, block, { note: 'В курсе' });
    expect(await marks.list({ longreadId: id }, learner)).toMatchObject([{ bookmarked: true, note: null }]);
    expect(await marks.list(lesson, learner)).toMatchObject([{ bookmarked: false, note: 'В курсе' }]);
    await expect(marks.list({ longreadId: id }, outsider)).rejects.toBeInstanceOf(NotFoundException);
    await expect(marks.save({ longreadId: id }, outsider, block, { bookmarked: true })).rejects.toBeInstanceOf(NotFoundException);
  });

  it('keeps marks when the progress is reset', async () => {
    const id = await given(); const place = { longreadId: id };
    await reader.read(place, learner);
    await marks.save(place, learner, block, { note: 'Останется' });
    await progress.reset(id, admin, { userIds: [learner.id], groupIds: [], departmentIds: [], includeDescendants: false });
    expect(await marks.list(place, learner)).toMatchObject([{ note: 'Останется' }]);
  });

  it('limits the number of marks of a person in a place', async () => {
    const id = await given(); const place = { longreadId: id };
    await prisma.longreadReaderMark.createMany({ data: Array.from({ length: 300 }, () => ({ organizationId: org, userId: learner.id, place: id, blockId: randomUUID(), bookmarked: true })) });
    await expect(marks.save(place, learner, block, { bookmarked: true })).rejects.toBeInstanceOf(ConflictException);
    // An existing mark can still be changed.
    const existing = (await prisma.longreadReaderMark.findFirstOrThrow({ where: { userId: learner.id } })).blockId;
    expect(await marks.save(place, learner, existing, { note: 'Ещё' })).toMatchObject({ note: 'Ещё' });
  });

  it('deletes a longread that is in no course and refuses one that is used', async () => {
    const { id } = await entities.create(admin, 'To delete');
    await entities.attach(id, admin, { courseId: course, required: true, readAgain: false });
    await expect(entities.remove(id, admin)).rejects.toBeInstanceOf(ConflictException);
    const placement = (await entities.get(id, admin)).placements[0]!;
    await entities.detach(id, placement.id, admin);
    expect(await entities.remove(id, admin)).toEqual({ id });
    expect((await entities.list(admin)).items.map((item: { id: string }) => item.id)).not.toContain(id);
    await expect(entities.get(id, admin)).rejects.toBeInstanceOf(NotFoundException);
    expect(await prisma.longread.findUniqueOrThrow({ where: { id } })).toMatchObject({ deletedAt: expect.any(Date) });
  });
});
