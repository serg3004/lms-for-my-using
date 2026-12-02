/// <reference types="jest" />

import { randomUUID } from 'node:crypto';

import { ConflictException, NotFoundException } from '@nestjs/common';

import { PrismaService } from '../database/prisma.service.js';
import type { CurrentUser } from '../modules/auth/public.js';
import { CourseAccessPolicy } from '../modules/course-access/public.js';
import { LongreadEntityService } from '../modules/longreads/longread-entity.service.js';
import { LongreadReaderService } from '../modules/longreads/longread-reader.service.js';
import { LongreadVersionsService } from '../modules/longreads/longread-versions.service.js';
import { LongreadsService } from '../modules/longreads/longreads.service.js';
import { assertSafeTestDatabase } from './database-test-safety.js';

// PR 547 acceptance criteria, verified against real Postgres:
// - a longread without a course is created, edited, published and previewed;
// - one longread in two courses: an edit and a publish are seen in both, a learner reads it in each;
// - taking it out of a course keeps the longread, the other course and what learners did;
// - only the administrator, the creator and the instructors of a course it is used in edit it; others get "not found";
// - the old lesson routes see the same document, also from the second course.
describe('longread entity routes (PR 547) — database', () => {
  let prisma: PrismaService, drafts: LongreadsService, versions: LongreadVersionsService, reader: LongreadReaderService, entities: LongreadEntityService;
  let org: string, otherOrg: string, courseA: string, courseB: string;
  let admin: CurrentUser, teacherA: CurrentUser, teacherB: CurrentUser, learner: CurrentUser, foreignAdmin: CurrentUser;

  async function user(roles: CurrentUser['roles'], organizationId = org): Promise<CurrentUser> {
    const person = await prisma.user.create({ data: { organizationId, email: `${randomUUID()}@example.invalid`, passwordHash: 'unused', firstName: 'Le', lastName: 'Api' } });
    await prisma.membership.createMany({ data: roles.map((role) => ({ organizationId, userId: person.id, role })) });
    return { ...person, roles };
  }
  const paragraph = (text: string) => ({ type: 'paragraph', schemaVersion: 1, content: { runs: [{ text }] } });
  const settings = { readingOrder: 'free' as const, requiredChapters: 0, direction: 'ltr' as const, allowCopy: true, tableOfContents: 'expanded' as const };
  async function write(longreadId: string, text: string, actor = admin) {
    const draft = await drafts.getDraft({ longreadId }, org);
    return drafts.saveDraft({ longreadId }, org, { revision: draft.revision, settings, chapters: [{ id: draft.chapters[0]!.id, title: 'Only', hidden: false, blocks: [paragraph(text)] }] }, actor.id);
  }
  const text = (document: { chapters: { blocks: { content: unknown }[] }[] }) => JSON.stringify(document.chapters[0]!.blocks[0]!.content);

  beforeAll(async () => {
    assertSafeTestDatabase(process.env.DATABASE_URL, { allowExternalHost: process.env.ALLOW_EXTERNAL_TEST_DATABASE === 'true' });
    prisma = new PrismaService(); await prisma.$connect();
    drafts = new LongreadsService(prisma); versions = new LongreadVersionsService(prisma, drafts); reader = new LongreadReaderService(prisma, versions, drafts);
    entities = new LongreadEntityService(prisma, drafts, new CourseAccessPolicy(prisma));
  });
  afterAll(async () => { await prisma.$disconnect(); });
  beforeEach(async () => {
    org = (await prisma.organization.create({ data: { name: 'Entity', slug: `entity-${randomUUID()}`, longreadEnabled: true } })).id;
    otherOrg = (await prisma.organization.create({ data: { name: 'Other entity', slug: `entity-other-${randomUUID()}`, longreadEnabled: true } })).id;
    admin = await user(['admin']); teacherA = await user(['instructor']); teacherB = await user(['instructor']); learner = await user(['learner']); foreignAdmin = await user(['admin'], otherOrg);
    const course = async (title: string) => (await prisma.course.create({ data: { organizationId: org, title, slug: `c-${randomUUID()}`, status: 'published' } })).id;
    courseA = await course('Course A'); courseB = await course('Course B');
    await prisma.courseInstructor.create({ data: { organizationId: org, courseId: courseA, instructorId: teacherA.id } });
    await prisma.courseInstructor.create({ data: { organizationId: org, courseId: courseB, instructorId: teacherB.id } });
    await prisma.assignment.createMany({ data: [courseA, courseB].map((courseId) => ({ organizationId: org, courseId, userId: learner.id })) });
  });
  afterEach(async () => {
    for (const organizationId of [org, otherOrg]) {
      const where = { organizationId };
      await prisma.auditLog.deleteMany({ where }); await prisma.progress.deleteMany({ where });
      await prisma.longreadDocument.updateMany({ where, data: { publishedRevisionId: null } }); await prisma.longreadRevision.deleteMany({ where });
      await prisma.longreadBlock.deleteMany({ where }); await prisma.longreadChapter.deleteMany({ where }); await prisma.longreadDocument.deleteMany({ where });
      await prisma.lesson.deleteMany({ where }); await prisma.assignment.deleteMany({ where }); await prisma.courseInstructor.deleteMany({ where }); await prisma.course.deleteMany({ where });
      await prisma.membership.deleteMany({ where }); await prisma.user.deleteMany({ where }); await prisma.organization.delete({ where: { id: organizationId } });
    }
  });

  it('PR 557: the default theme starts new longreads, refuses a custom font or a pale accent, and a broken stored value is ignored', async () => {
    expect(await entities.defaultTheme(org)).toBeNull();
    const theme = { accent: '#1565C0', headingFont: { kind: 'preset' as const, preset: 'serif' as const }, bodyFont: { kind: 'preset' as const, preset: 'system' as const } };
    await expect(entities.saveDefaultTheme(admin, { ...theme, accent: '#FFEB3B' })).rejects.toThrow();
    await expect(entities.saveDefaultTheme(admin, { ...theme, bodyFont: { kind: 'custom', fileId: randomUUID(), name: 'Own', rightsConfirmed: true } })).rejects.toThrow();
    await expect(entities.saveDefaultTheme(admin, { ...theme, extra: 1 })).rejects.toThrow();
    expect(await entities.saveDefaultTheme(admin, theme)).toEqual({ theme });
    expect(await prisma.auditLog.count({ where: { organizationId: org, action: 'longread.default_theme_changed' } })).toBe(1);
    const created = await entities.create(admin, 'Themed');
    expect((await drafts.getDraft({ longreadId: created.id }, org)).settings.theme).toEqual(theme);
    expect(await entities.defaultTheme(otherOrg)).toBeNull();
    await prisma.organization.update({ where: { id: org }, data: { longreadDefaultTheme: { accent: 'red', css: 'x' } } });
    expect(await entities.defaultTheme(org)).toBeNull();
    const plain = await entities.create(admin, 'Plain');
    expect((await drafts.getDraft({ longreadId: plain.id }, org)).settings.theme).toBeUndefined();
  });
  it('enforces editing leases, eligibility and draft revisions across authors', async () => {
    const { id } = await entities.create(teacherA, 'Collaborative draft');
    const ref = { longreadId: id };
    await expect(entities.assertAuthor(id, teacherB)).rejects.toBeInstanceOf(NotFoundException);
    await expect(entities.inviteCollaborator(id, teacherA, learner.id)).rejects.toBeInstanceOf(NotFoundException);
    expect((await entities.collaborators(id, teacherA, '')).candidates.map((person) => person.id)).not.toContain(learner.id);
    await entities.inviteCollaborator(id, teacherA, teacherB.id);
    await expect(entities.assertAuthor(id, teacherB)).resolves.toMatchObject({ id });

    const initial = await drafts.getDraft(ref, org);
    const first = await drafts.saveDraft(ref, org, {
      revision: initial.revision, chapters: [{ id: initial.chapters[0]!.id, title: 'Chapter', hidden: false, blocks: [paragraph('A'), paragraph('B')] }],
    }, teacherA.id);
    const chapter = first.chapters[0]!;
    const target = { kind: 'block' as const, id: chapter.blocks[0]!.id };
    const sessionId = randomUUID(), otherSession = randomUUID();
    await entities.editorPresence(id, teacherA, { sessionId, target });
    expect((await entities.editorPresence(id, teacherB, { sessionId: otherSession, target })).locks).toEqual([
      expect.objectContaining({ ...target, name: 'Api Le' }),
    ]);

    const save = (revision: number, a: string, b: string, actor: CurrentUser) => drafts.saveDraft(ref, org, {
      revision, chapters: [{ id: chapter.id, title: chapter.title, hidden: chapter.hidden,
        blocks: [a, b].map((value, index) => ({ ...paragraph(value), id: chapter.blocks[index]!.id })),
      }],
    }, actor.id);
    await expect(save(first.revision, 'Forbidden', 'B', teacherB)).rejects.toBeInstanceOf(ConflictException);
    const second = await save(first.revision, 'A', 'Second author', teacherB);
    await expect(save(first.revision, 'First author', 'B', teacherA)).rejects.toBeInstanceOf(ConflictException);
    const third = await save(second.revision, 'First author', 'Second author', teacherA);
    expect(third.chapters[0]!.blocks.map((block) => block.content)).toMatchObject([
      { runs: [{ text: 'First author' }] }, { runs: [{ text: 'Second author' }] },
    ]);
    expect((await entities.collaborators(id, teacherB, '')).history).toHaveLength(3);

    const document = await prisma.longreadDocument.findUniqueOrThrow({ where: { longreadId: id } });
    await prisma.longreadDocument.update({ where: { id: document.id }, data: {
      editorLeases: { [sessionId]: { ...target, sessionId, userId: teacherA.id, name: 'Api Le', expiresAt: Date.now() - 1 } },
    } });
    expect((await entities.editorPresence(id, teacherB, { sessionId: otherSession, target })).locks).toEqual([]);
    await entities.editorPresence(id, teacherB, { sessionId: otherSession, target: null });
    expect((await entities.editorPresence(id, teacherA, { sessionId, target: null })).locks).toEqual([]);
  });

  it('creates a longread without a course, edits, previews, publishes and unpublishes it', async () => {
    const created = await entities.create(admin, 'Safety basics');
    expect(await entities.get(created.id, admin)).toMatchObject({ title: 'Safety basics', published: false, placements: [], otherCourses: 0, createdBy: admin.id });
    const saved = await write(created.id, 'Wear a helmet');
    expect(saved).toMatchObject({ lessonId: null, longreadId: created.id });
    expect(text(saved)).toContain('Wear a helmet');
    expect(await versions.publishCheck({ longreadId: created.id }, org)).toEqual({ ok: true, reasons: [], warnings: [] });
    expect(JSON.stringify(await reader.preview({ longreadId: created.id }, org))).toContain('Wear a helmet');
    expect(await versions.publish({ longreadId: created.id }, org, saved.revision, admin.id)).toMatchObject({ version: 1 });
    expect((await entities.get(created.id, admin)).published).toBe(true);
    expect((await versions.listVersions({ longreadId: created.id }, org)).versions).toEqual([expect.objectContaining({ number: 1, published: true })]);
    await versions.unpublish({ longreadId: created.id }, org, admin.id);
    expect((await entities.get(created.id, admin)).published).toBe(false);
  });

  it('shows one longread in two courses: an edit and a publish are seen in both, learners read it in each', async () => {
    const { id } = await entities.create(admin, 'Shared');
    const first = await write(id, 'Version one');
    await versions.publish({ longreadId: id }, org, first.revision, admin.id);
    await entities.attach(id, admin, { courseId: courseA, required: true });
    const both = await entities.attach(id, admin, { courseId: courseB, required: false });
    expect(both.placements.map(({ courseTitle, required, status }) => [courseTitle, required, status])).toEqual([['Course A', true, 'published'], ['Course B', false, 'published']]);
    await expect(entities.attach(id, admin, { courseId: courseA, required: true })).rejects.toThrow(ConflictException);

    const lessonA = await entities.lessonInCourse(id, courseA, org), lessonB = await entities.lessonInCourse(id, courseB, org);
    expect(lessonA).not.toBe(lessonB);
    expect(JSON.stringify(await reader.read(lessonA, learner))).toContain('Version one');
    expect(JSON.stringify(await reader.read(lessonB, learner))).toContain('Version one');

    const second = await write(id, 'Version two');
    expect(text(await drafts.getDraft(lessonA, org))).toContain('Version two');
    expect(text(await drafts.getDraft(lessonB, org))).toContain('Version two');
    expect(await drafts.getDraft(lessonB, org)).toMatchObject({ lessonId: lessonB, longreadId: id });
    await versions.publish({ longreadId: id }, org, second.revision, admin.id);
    const otherUser = await user(['admin']);
    expect(JSON.stringify(await reader.read(lessonA, otherUser))).toContain('Version two');
    expect(JSON.stringify(await reader.read(lessonB, otherUser))).toContain('Version two');

    await versions.unpublish(lessonB, org, admin.id);
    expect(await prisma.lesson.findMany({ where: { id: { in: [lessonA, lessonB] } }, select: { status: true } })).toEqual([{ status: 'draft' }, { status: 'draft' }]);
  });

  it('takes the longread out of a course without losing the longread, the other course or learner progress', async () => {
    const { id } = await entities.create(admin, 'Detach me');
    const saved = await write(id, 'Content');
    await versions.publish({ longreadId: id }, org, saved.revision, admin.id);
    const attached = await entities.attach(id, admin, { courseId: courseA, required: true });
    await entities.attach(id, admin, { courseId: courseB, required: true });
    const lessonA = await entities.lessonInCourse(id, courseA, org);
    await reader.read(lessonA, learner);
    const progress = await prisma.progress.findFirstOrThrow({ where: { lessonId: lessonA, userId: learner.id } });

    const after = await entities.detach(id, attached.placements.find(({ courseId }) => courseId === courseA)!.id, admin);
    expect(after.placements.map(({ courseId }) => courseId)).toEqual([courseB]);
    expect(await prisma.longread.findUniqueOrThrow({ where: { id } })).toMatchObject({ deletedAt: null });
    expect(await prisma.progress.findUniqueOrThrow({ where: { id: progress.id } })).toMatchObject({ deletedAt: null, userId: learner.id });
    expect((await prisma.lesson.findUniqueOrThrow({ where: { id: lessonA } })).deletedAt).not.toBeNull();
    await expect(entities.lessonInCourse(id, courseA, org)).rejects.toThrow(NotFoundException);
    expect(JSON.stringify(await reader.read(await entities.lessonInCourse(id, courseB, org), learner))).toContain('Content');
    // The course can use it again later.
    expect((await entities.attach(id, admin, { courseId: courseA, required: true })).placements).toHaveLength(2);
  });

  it('lets only the administrator, the creator and instructors of its courses edit it', async () => {
    const mine = await entities.create(teacherA, 'Teacher made');
    await expect(entities.assertAuthor(mine.id, teacherA)).resolves.toBeTruthy();
    await expect(entities.assertAuthor(mine.id, teacherB)).rejects.toThrow(NotFoundException);
    await expect(entities.assertAuthor(mine.id, admin)).resolves.toBeTruthy();
    await expect(entities.assertAuthor(mine.id, foreignAdmin)).rejects.toThrow(NotFoundException);
    await expect(entities.attach(mine.id, teacherA, { courseId: courseB, required: true })).rejects.toThrow(NotFoundException);

    const shared = await entities.create(admin, 'Admin made');
    await expect(entities.assertAuthor(shared.id, teacherA)).rejects.toThrow(NotFoundException);
    await entities.attach(shared.id, admin, { courseId: courseA, required: true });
    await expect(entities.assertAuthor(shared.id, teacherA)).resolves.toBeTruthy();
    await expect(entities.assertAuthor(shared.id, teacherB)).rejects.toThrow(NotFoundException);
    const seen = await entities.get(shared.id, teacherA);
    expect(seen.placements.map(({ courseTitle }) => courseTitle)).toEqual(['Course A']);
    await entities.attach(shared.id, admin, { courseId: courseB, required: true });
    const hidden = await entities.get(shared.id, teacherA);
    expect(hidden.placements.map(({ courseTitle }) => courseTitle)).toEqual(['Course A']);
    expect(hidden.otherCourses).toBe(1);
    await expect(entities.get(randomUUID(), admin)).rejects.toThrow(NotFoundException);
  });

  it('does not let a learner of the other organization or an unplaced course read it', async () => {
    const { id } = await entities.create(admin, 'Private');
    await expect(entities.lessonInCourse(id, courseA, org)).rejects.toThrow(NotFoundException);
    await entities.attach(id, admin, { courseId: courseA, required: true });
    await expect(entities.lessonInCourse(id, courseA, otherOrg)).rejects.toThrow(NotFoundException);
    await expect(entities.rename(id, foreignAdmin, 'Hacked')).rejects.toThrow(NotFoundException);
    expect((await entities.rename(id, admin, 'Renamed')).title).toBe('Renamed');
  });
});
