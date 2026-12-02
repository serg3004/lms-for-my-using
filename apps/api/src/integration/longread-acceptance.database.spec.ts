/// <reference types="jest" />

import { randomUUID } from 'node:crypto';
import { NotFoundException, UnprocessableEntityException } from '@nestjs/common';

import { PrismaService } from '../database/prisma.service.js';
import type { CurrentUser } from '../modules/auth/public.js';
import type { BackgroundJobsService } from '../modules/background-jobs/public.js';
import { CourseAccessPolicy } from '../modules/course-access/public.js';
import { LibraryFoldersService, type LibraryActor } from '../modules/library-folders/library-folders.service.js';
import { LongreadInteractionsService } from '../modules/longreads/longread-interactions.service.js';
import { LongreadAnalyticsService } from '../modules/longreads/longread-analytics.service.js';
import { LongreadAssignmentsService } from '../modules/longreads/longread-assignments.service.js';
import { LongreadEntityService } from '../modules/longreads/longread-entity.service.js';
import { LongreadReaderService } from '../modules/longreads/longread-reader.service.js';
import { LongreadVersionsService } from '../modules/longreads/longread-versions.service.js';
import { LongreadsService } from '../modules/longreads/longreads.service.js';
import { assertSafeTestDatabase } from './database-test-safety.js';

/**
 * PR 554: the acceptance of the standalone longread (gaps 123–128) as one chain against a real database: a longread is made
 * outside a course and filed in a folder, plugged into a course, given to people, read on its own and in the course, and
 * counted in the analytics; then the same data is asked for by every role and by another organization, and the reading
 * that existed in the course before is shown to be untouched.
 */
describe('standalone longread acceptance — database (PR 554)', () => {
  let prisma: PrismaService, drafts: LongreadsService, versions: LongreadVersionsService, reader: LongreadReaderService;
  let entities: LongreadEntityService, assignments: LongreadAssignmentsService, analytics: LongreadAnalyticsService, folders: LibraryFoldersService;
  let org: string, otherOrg: string, course: string;
  let admin: CurrentUser, author: CurrentUser, otherInstructor: CurrentUser, manager: CurrentUser, ann: CurrentUser, bob: CurrentUser, outsider: CurrentUser, foreignAdmin: CurrentUser, foreignLearner: CurrentUser;
  const due = new Date('2030-01-02T10:00:00.000Z');
  const settings = { readingOrder: 'free' as const, requiredChapters: 0, direction: 'ltr' as const, allowCopy: true, tableOfContents: 'expanded' as const };

  async function user(roles: CurrentUser['roles'], lastName: string, organizationId = org): Promise<CurrentUser> {
    const person = await prisma.user.create({ data: { organizationId, email: `${randomUUID()}@example.invalid`, passwordHash: 'unused', firstName: 'Ac', lastName } });
    await prisma.membership.createMany({ data: roles.map((role) => ({ organizationId, userId: person.id, role })) });
    return { ...person, roles };
  }
  async function publish(id: string, organizationId = org, by = admin.id) {
    const draft = await drafts.getDraft({ longreadId: id }, organizationId);
    const saved = await drafts.saveDraft({ longreadId: id }, organizationId, { revision: draft.revision, settings, chapters: [{ id: draft.chapters[0]!.id, title: 'Only', hidden: false, blocks: [{ type: 'paragraph', schemaVersion: 1, content: { runs: [{ text: 'Body' }] } }] }] } as never);
    await versions.publish({ longreadId: id }, organizationId, saved.revision, by);
  }
  async function finish(place: Parameters<LongreadReaderService['read']>[0], actor: CurrentUser) {
    const view = await reader.read(place, actor);
    await reader.complete(place, actor, { version: view.version!, chapter: view.navigation.chapter });
  }

  beforeAll(async () => {
    assertSafeTestDatabase(process.env.DATABASE_URL, { allowExternalHost: process.env.ALLOW_EXTERNAL_TEST_DATABASE === 'true' });
    prisma = new PrismaService(); await prisma.$connect();
    drafts = new LongreadsService(prisma); versions = new LongreadVersionsService(prisma, drafts); reader = new LongreadReaderService(prisma, versions, drafts);
    const policy = new CourseAccessPolicy(prisma);
    entities = new LongreadEntityService(prisma, drafts, policy); folders = new LibraryFoldersService(prisma);
    const jobs = { registerHandler: () => undefined, registerRecurring: () => undefined } as unknown as BackgroundJobsService;
    assignments = new LongreadAssignmentsService(prisma, jobs, entities, drafts);
    analytics = new LongreadAnalyticsService(prisma, assignments, policy, new LongreadInteractionsService(prisma, reader, entities, policy, jobs));
  });
  afterAll(async () => { await prisma.$disconnect(); });
  beforeEach(async () => {
    org = (await prisma.organization.create({ data: { name: 'Acceptance', slug: `la-${randomUUID()}`, longreadEnabled: true } })).id;
    otherOrg = (await prisma.organization.create({ data: { name: 'Other', slug: `lo-${randomUUID()}`, longreadEnabled: true } })).id;
    admin = await user(['admin'], 'Admin'); author = await user(['instructor'], 'Author'); otherInstructor = await user(['instructor'], 'Other'); manager = await user(['manager'], 'Manager');
    ann = await user(['learner'], 'Ann'); bob = await user(['learner'], 'Bob'); outsider = await user(['learner'], 'Outsider');
    foreignAdmin = await user(['admin'], 'ForeignAdmin', otherOrg); foreignLearner = await user(['learner'], 'ForeignLearner', otherOrg);
    const group = await prisma.group.create({ data: { organizationId: org, name: 'Team', slug: `g-${randomUUID()}` } });
    for (const person of [ann, bob]) await prisma.groupMember.create({ data: { organizationId: org, groupId: group.id, userId: person.id } });
    await prisma.managerGroup.create({ data: { organizationId: org, groupId: group.id, managerId: manager.id } });
    course = (await prisma.course.create({ data: { organizationId: org, title: 'Onboarding', slug: `c-${randomUUID()}`, status: 'published' } })).id;
    for (const person of [ann, bob]) await prisma.assignment.create({ data: { organizationId: org, courseId: course, userId: person.id } });
  });
  afterEach(async () => {
    for (const where of [{ organizationId: org }, { organizationId: otherOrg }]) {
      await prisma.notification.deleteMany({ where }); await prisma.longreadAssignment.deleteMany({ where }); await prisma.longreadLinkAccess.deleteMany({ where });
      await prisma.longreadReading.deleteMany({ where }); await prisma.progress.deleteMany({ where }); await prisma.longreadPlacement.deleteMany({ where });
      await prisma.longreadDocument.updateMany({ where, data: { publishedRevisionId: null } }); await prisma.longreadRevision.deleteMany({ where });
      await prisma.longreadBlock.deleteMany({ where }); await prisma.longreadChapter.deleteMany({ where }); await prisma.longreadDocument.deleteMany({ where });
      await prisma.lesson.deleteMany({ where }); await prisma.assignment.deleteMany({ where }); await prisma.courseInstructor.deleteMany({ where }); await prisma.course.deleteMany({ where });
      await prisma.longread.deleteMany({ where }); await prisma.auditLog.deleteMany({ where });
      await prisma.libraryFolder.updateMany({ where, data: { parentId: null } }); await prisma.libraryFolder.deleteMany({ where });
      await prisma.managerGroup.deleteMany({ where }); await prisma.groupMember.deleteMany({ where }); await prisma.group.deleteMany({ where });
      await prisma.membership.deleteMany({ where }); await prisma.user.deleteMany({ where });
    }
    await prisma.organization.deleteMany({ where: { id: { in: [org, otherOrg] } } });
  });

  it('runs the whole chain: a folder, a longread outside a course, a course, people, reading in two places, analytics', async () => {
    // 123, 126: created without a course, filed in a folder, found in the list.
    const actor: LibraryActor = { organizationId: org, id: admin.id, roles: ['admin'] };
    const folder = await folders.create(actor, { scope: 'longread', name: 'Training' });
    const { id } = await entities.create(admin, 'Safety', folder.id);
    expect((await entities.list(admin)).items).toEqual([expect.objectContaining({ id, title: 'Safety', folderId: folder.id, courses: [] })]);
    await publish(id);

    // 123: one longread is plugged into a course and Ann reads it there first (the existing course reading).
    await entities.attach(id, admin, { courseId: course, required: true, readAgain: false });
    const lesson = await entities.lessonInCourse(id, course, org);
    await finish(lesson, ann);
    const before = await prisma.progress.findFirstOrThrow({ where: { organizationId: org, userId: ann.id, courseId: course } });
    expect(before.status).toBe('completed');

    // 127: given to a person and a group; "my materials" shows it; only the given people read it on their own.
    await assignments.assign(id, admin, { target: 'user', targetId: ann.id, dueAt: due });
    const group = await prisma.group.findFirstOrThrow({ where: { organizationId: org } });
    await assignments.assign(id, admin, { target: 'group', targetId: group.id, dueAt: due });
    expect((await assignments.listMine(org, bob.id)).map((item) => [item.title, item.status])).toEqual([['Safety', 'not_started']]);
    await expect(reader.read({ longreadId: id }, outsider)).rejects.toThrow(NotFoundException);

    // 124: on her own Ann starts from nothing; her course reading is not touched by it.
    await finish({ longreadId: id }, ann);
    await finish({ longreadId: id }, bob);
    expect((await assignments.listMine(org, ann.id))[0]!.status).toBe('completed');
    const after = await prisma.progress.findFirstOrThrow({ where: { id: before.id } });
    expect([after.status, after.score, after.completedAt, after.courseId]).toEqual([before.status, before.score, before.completedAt, before.courseId]);

    // 128: the analytics keep the places apart and the total is their sum.
    const all = await analytics.analytics(id, admin, { place: 'all', page: 1, perPage: 25 });
    const places = Object.fromEntries(all.places.map((place) => [place.key, place]));
    expect(places.standalone).toMatchObject({ readers: 2, completed: 2 });
    expect(places[course]).toMatchObject({ readers: 1, completed: 1 });
    expect(all.summary).toMatchObject({ readers: 3, completed: 3 });
    expect(all.summary.readers).toBe(all.places.reduce((total, place) => total + place.readers, 0));

    // 124: taking it out of the course keeps the longread, the reading on its own and Ann's course result.
    const placement = await prisma.longreadPlacement.findFirstOrThrow({ where: { longreadId: id, courseId: course } });
    await entities.detach(id, placement.id, admin);
    expect((await entities.get(id, admin)).placements).toEqual([]);
    expect((await reader.read({ longreadId: id }, ann)).version).toBe(1);
    expect(await prisma.progress.findFirst({ where: { id: before.id } })).toMatchObject({ status: 'completed' });
  });

  it('gives every role only what it may see', async () => {
    const { id } = await entities.create(author, 'Authored');
    await publish(id, org, author.id);
    await assignments.assign(id, author, { target: 'user', targetId: ann.id, dueAt: due });
    await assignments.assign(id, admin, { target: 'user', targetId: outsider.id, dueAt: due });
    // The author and the administrator manage it; another instructor does not even see that it exists.
    await expect(analytics.analytics(id, author, { place: 'all', page: 1, perPage: 25 })).resolves.toMatchObject({ summary: { readers: 2 } });
    await expect(analytics.analytics(id, otherInstructor, { place: 'all', page: 1, perPage: 25 })).rejects.toThrow(NotFoundException);
    await expect(assignments.assign(id, otherInstructor, { target: 'user', targetId: bob.id, dueAt: due })).rejects.toThrow(NotFoundException);
    expect((await entities.list(otherInstructor)).items).toEqual([]);
    // A manager sees their team only, and cannot hand out the link.
    const team = await analytics.analytics(id, manager, { place: 'all', page: 1, perPage: 25 });
    expect(team.readers.items.map((row) => row.userId)).toEqual([ann.id]);
    await expect(assignments.setLink(id, manager, true)).rejects.toThrow();
    // A learner reads only what was given to them.
    await expect(reader.read({ longreadId: id }, bob)).rejects.toThrow(NotFoundException);
    await expect(reader.read({ longreadId: id }, ann)).resolves.toMatchObject({ version: 1 });
  });

  it('shows nothing of one organization to another', async () => {
    const { id } = await entities.create(admin, 'Private');
    await publish(id);
    await assignments.assign(id, admin, { target: 'user', targetId: ann.id, dueAt: due });
    const link = (await assignments.setLink(id, admin, true)).token!;
    expect((await entities.list(foreignAdmin)).items).toEqual([]);
    await expect(entities.get(id, foreignAdmin)).rejects.toThrow(NotFoundException);
    await expect(analytics.analytics(id, foreignAdmin, { place: 'all', page: 1, perPage: 25 })).rejects.toThrow(NotFoundException);
    await expect(assignments.assign(id, foreignAdmin, { target: 'user', targetId: foreignLearner.id, dueAt: due })).rejects.toThrow(NotFoundException);
    await expect(assignments.openLink(id, otherOrg, foreignLearner.id, link)).rejects.toThrow(NotFoundException);
    await expect(reader.read({ longreadId: id }, foreignLearner)).rejects.toThrow(NotFoundException);
    await expect(reader.read({ longreadId: id }, foreignAdmin)).rejects.toThrow(NotFoundException);
    expect(await assignments.listMine(otherOrg, foreignLearner.id)).toEqual([]);
    expect(await assignments.listAssignable(otherOrg)).toEqual([]);
  });
  // PR 555: a button with its own text and colour closes the part after it on the server, whatever the client asks for.
  it('keeps the part after a styled Continue button closed on a direct request to the server', async () => {
    const { id } = await entities.create(admin, 'Gated');
    const draft = await drafts.getDraft({ longreadId: id }, org);
    const paragraph = (text: string) => ({ type: 'paragraph', schemaVersion: 1, content: { runs: [{ text }] } });
    const saved = await drafts.saveDraft({ longreadId: id }, org, { revision: draft.revision, settings, chapters: [{ id: draft.chapters[0]!.id, title: 'Only', hidden: false, blocks: [paragraph('Open part'), { type: 'continue', schemaVersion: 1, content: { mode: 'free', minViewSeconds: 3600, label: 'Go on', color: 'danger' } }, paragraph('Closed part')] }] } as never);
    await versions.publish({ longreadId: id }, org, saved.revision, admin.id);
    await assignments.assign(id, admin, { target: 'user', targetId: ann.id, dueAt: due });

    const view = await reader.read({ longreadId: id }, ann);
    const texts = view.chapters[0]!.blocks.map((block) => block.type === 'paragraph' ? (block.content as { runs: { text: string }[] }).runs[0]!.text : block.type);
    expect(texts).toEqual(['Open part', 'continue']);
    const gate = view.chapters[0]!.blocks[1]!;
    expect(gate.content).toMatchObject({ label: 'Go on', color: 'danger' });
    await expect(reader.complete({ longreadId: id }, ann, { version: view.version!, chapter: view.navigation.chapter, blockId: gate.id })).rejects.toThrow(UnprocessableEntityException);
    await expect(reader.complete({ longreadId: id }, ann, { version: view.version!, chapter: view.navigation.chapter })).rejects.toThrow(UnprocessableEntityException);
    const again = await reader.read({ longreadId: id }, ann);
    expect(again.chapters[0]!.blocks).toHaveLength(2);
  });
});
