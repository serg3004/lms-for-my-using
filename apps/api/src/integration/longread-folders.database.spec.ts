/// <reference types="jest" />

import { randomUUID } from 'node:crypto';

import { PrismaService } from '../database/prisma.service.js';
import { CourseAccessPolicy } from '../modules/course-access/public.js';
import type { CurrentUser } from '../modules/auth/public.js';
import { LibraryFoldersService, type LibraryActor } from '../modules/library-folders/library-folders.service.js';
import { LongreadEntityService } from '../modules/longreads/longread-entity.service.js';
import { LongreadsService } from '../modules/longreads/longreads.service.js';
import { assertSafeTestDatabase } from './database-test-safety.js';

// PR 550 acceptance criteria, verified against real Postgres:
// - longreads lie in the same folders as the other sections: create, move, delete with the longreads going to the root;
// PR 551 adds to it: the list is filtered, sorted and paged on the server, and a longread is created straight into a folder.
// - the list shows the folder, the published state and the courses of each longread, and an instructor sees only their own.
describe('longread folders (PR 550) — database', () => {
  let prisma: PrismaService, entities: LongreadEntityService, folders: LibraryFoldersService;
  let org: string, admin: CurrentUser, instructor: CurrentUser, actor: LibraryActor;

  async function user(roles: CurrentUser['roles']): Promise<CurrentUser> {
    const person = await prisma.user.create({ data: { organizationId: org, email: `${randomUUID()}@example.invalid`, passwordHash: 'unused', firstName: 'Lf', lastName: 'Ol' } });
    await prisma.membership.createMany({ data: roles.map((role) => ({ organizationId: org, userId: person.id, role })) });
    return { ...person, roles };
  }

  beforeAll(async () => {
    assertSafeTestDatabase(process.env.DATABASE_URL, { allowExternalHost: process.env.ALLOW_EXTERNAL_TEST_DATABASE === 'true' });
    prisma = new PrismaService(); await prisma.$connect();
    entities = new LongreadEntityService(prisma, new LongreadsService(prisma), new CourseAccessPolicy(prisma));
    folders = new LibraryFoldersService(prisma);
  });
  afterAll(async () => { await prisma.$disconnect(); });
  beforeEach(async () => {
    org = (await prisma.organization.create({ data: { name: 'Folders', slug: `lf-${randomUUID()}`, longreadEnabled: true } })).id;
    admin = await user(['admin']); instructor = await user(['instructor']);
    actor = { organizationId: org, id: admin.id, roles: ['admin'] };
  });
  afterEach(async () => {
    const where = { organizationId: org };
    await prisma.auditLog.deleteMany({ where }); await prisma.longreadPlacement.deleteMany({ where });
    await prisma.lesson.deleteMany({ where }); await prisma.courseInstructor.deleteMany({ where }); await prisma.course.deleteMany({ where });
    await prisma.longreadDocument.updateMany({ where, data: { publishedRevisionId: null } }); await prisma.longreadRevision.deleteMany({ where });
    await prisma.longreadChapter.deleteMany({ where }); await prisma.longreadDocument.deleteMany({ where }); await prisma.longread.deleteMany({ where });
    await prisma.libraryFolder.updateMany({ where, data: { parentId: null } }); await prisma.libraryFolder.deleteMany({ where });
    await prisma.membership.deleteMany({ where }); await prisma.user.deleteMany({ where }); await prisma.organization.deleteMany({ where: { id: org } });
  });

  it('files a longread into a folder, counts it, and sends it to the root when the folder is deleted', async () => {
    const first = await entities.create(admin, 'Safety'), second = await entities.create(admin, 'Onboarding');
    const folder = await folders.create(actor, { scope: 'longread', name: 'Training' });
    await expect(folders.bulk(actor, { action: 'move', scope: 'longread', kind: 'item', ids: [first.id], parentId: folder.id })).resolves.toMatchObject({ done: 1 });
    await expect(folders.bulk(actor, { action: 'move', scope: 'longread', kind: 'item', ids: [first.id], parentId: folder.id })).resolves.toMatchObject({ skipped: 1, results: [{ reason: 'already_in_folder' }] });

    const tree = await folders.list(actor, 'longread');
    expect(tree).toMatchObject({ rootItemCount: 1, itemCount: 2, folders: [expect.objectContaining({ id: folder.id, itemCount: 1, totalItemCount: 1 })] });
    expect((await entities.list(admin)).items.map((row) => [row.title, row.folderId])).toEqual([['Onboarding', null], ['Safety', folder.id]]);

    const impact = await folders.deleteImpact(actor, folder.id);
    expect(impact.movedToRoot).toEqual([{ id: first.id, title: 'Safety' }]);
    await expect(folders.bulk(actor, { action: 'delete', scope: 'longread', kind: 'folder', ids: [folder.id] })).resolves.toMatchObject({ done: 1 });
    expect((await entities.list(admin)).items.map((row) => row.folderId)).toEqual([null, null]);
    expect(second.id).toBeTruthy();
  });

  it('keeps the longread folders apart from the folders of other sections and refuses people who do not manage them', async () => {
    const folder = await folders.create(actor, { scope: 'longread', name: 'Mine' });
    await folders.create(actor, { scope: 'course', name: 'Courses only' });
    expect((await folders.list(actor, 'longread')).folders.map((row) => row.name)).toEqual(['Mine']);
    const longread = await entities.create(admin, 'Safety');
    await expect(folders.bulk(actor, { action: 'move', scope: 'course', kind: 'item', ids: [longread.id], parentId: null })).resolves.toMatchObject({ skipped: 1 });
    await expect(folders.list({ organizationId: org, id: instructor.id, roles: ['instructor'] }, 'longread')).rejects.toThrow('Not allowed');
    await expect(folders.create({ organizationId: org, id: instructor.id, roles: ['instructor'] }, { scope: 'longread', name: 'Nope' })).rejects.toThrow('Not allowed');
    expect(folder.id).toBeTruthy();
  });

  it('lists the published state and the courses of a longread, and gives an instructor only their own', async () => {
    const own = await entities.create(instructor, 'Instructor own'), other = await entities.create(admin, 'Admin only'), taught = await entities.create(admin, 'Taught');
    const course = await prisma.course.create({ data: { organizationId: org, title: 'Course A', slug: `c-${randomUUID()}` } });
    await prisma.courseInstructor.create({ data: { organizationId: org, courseId: course.id, instructorId: instructor.id } });
    await entities.attach(taught.id, admin, { courseId: course.id, required: true, readAgain: false });

    const all = (await entities.list(admin)).items;
    expect(all.map((row) => row.title)).toEqual(['Admin only', 'Instructor own', 'Taught']);
    expect(all.find((row) => row.id === taught.id)).toMatchObject({ published: false, courses: [{ id: course.id, title: 'Course A' }] });
    expect(all.find((row) => row.id === other.id)).toMatchObject({ courses: [] });

    expect((await entities.list(instructor)).items.map((row) => row.id).sort()).toEqual([own.id, taught.id].sort());
    await prisma.longread.update({ where: { id: other.id }, data: { deletedAt: new Date() } });
    expect((await entities.list(admin)).items.map((row) => row.id)).not.toContain(other.id);
  });

  it('creates a longread straight into a folder, and only an administrator may choose the folder', async () => {
    const folder = await folders.create(actor, { scope: 'longread', name: 'Training' });
    const created = await entities.create(admin, 'In folder', folder.id);
    expect((await prisma.longread.findUniqueOrThrow({ where: { id: created.id } })).folderId).toBe(folder.id);
    await expect(entities.create(instructor, 'Nope', folder.id)).rejects.toThrow('Not allowed');
    await expect(entities.create(admin, 'Wrong', randomUUID())).rejects.toThrow('Folder not found');
    const other = await folders.create(actor, { scope: 'course', name: 'A course folder' });
    await expect(entities.create(admin, 'Wrong scope', other.id)).rejects.toThrow('Folder not found');
    expect((await entities.create(instructor, 'At the root')).id).toBeTruthy();
  });

  it('filters by search, state, folder and course, sorts, pages, and counts by state in one answer', async () => {
    const folder = await folders.create(actor, { scope: 'longread', name: 'Training' });
    const names = ['Alpha', 'Bravo', 'Charlie', 'Delta', 'Echo'];
    const made = [] as Awaited<ReturnType<typeof entities.create>>[];
    for (const [index, title] of names.entries()) made.push(await entities.create(admin, title, index < 2 ? folder.id : null));
    const document = await prisma.longreadDocument.findUniqueOrThrow({ where: { longreadId: made[1]!.id } });
    const revision = await prisma.longreadRevision.create({ data: { organizationId: org, documentId: document.id, number: 1, sourceDraftRevision: 1, settings: {}, snapshot: [] } });
    await prisma.longreadDocument.update({ where: { id: document.id }, data: { publishedRevisionId: revision.id } });
    const course = await prisma.course.create({ data: { organizationId: org, title: 'Course A', slug: `c-${randomUUID()}` } });
    const otherCourse = await prisma.course.create({ data: { organizationId: org, title: 'Course B', slug: `c-${randomUUID()}` } });
    await entities.attach(made[2]!.id, admin, { courseId: course.id, required: true, readAgain: false });

    const titles = async (query: Parameters<typeof entities.list>[1]) => (await entities.list(admin, query)).items.map((row) => row.title);
    expect(await titles({})).toEqual(names);
    expect(await titles({ search: 'LI' })).toEqual(['Charlie']);
    expect(await titles({ folderId: folder.id })).toEqual(['Alpha', 'Bravo']);
    expect(await titles({ folderId: null })).toEqual(['Charlie', 'Delta', 'Echo']);
    expect(await titles({ status: 'published' })).toEqual(['Bravo']);
    expect(await titles({ status: 'draft', folderId: folder.id })).toEqual(['Alpha']);
    expect(await titles({ courseId: course.id })).toEqual(['Charlie']);
    expect(await titles({ courseId: otherCourse.id })).toEqual([]);
    expect(await titles({ excludeCourseId: course.id })).toEqual(['Alpha', 'Bravo', 'Delta', 'Echo']);
    expect(await titles({ sort: 'title', order: 'desc', perPage: 2 })).toEqual(['Echo', 'Delta']);
    expect(await titles({ sort: 'title', order: 'desc', perPage: 2, page: 3 })).toEqual(['Alpha']);

    const page = await entities.list(admin, { status: 'published', search: 'a', perPage: 1 });
    expect(page).toMatchObject({ total: 1, page: 1, perPage: 1, counts: { all: 4, published: 1, draft: 3 } });
  });
});
