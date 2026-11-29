/// <reference types="jest" />

import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { PrismaService } from '../database/prisma.service.js';
import { LessonsService } from '../modules/lessons/lessons.service.js';
import { LongreadsService } from '../modules/longreads/longreads.service.js';
import { assertSafeTestDatabase } from './database-test-safety.js';

// PR 546 acceptance criteria, verified against real Postgres:
// - a new longread lesson gets its own longread, document link and placement in the course;
// - renaming, reordering and deleting the lesson is followed by the longread and the placement (transitional layer);
// - the migration moves legacy longreads without changing ids of documents, versions or the published version, is
//   repeatable, and gives a repeated slug a distinct one;
// - the old lesson-based reading still opens the moved longread.
const migrationSql = readFileSync(join(process.cwd(), 'prisma/migrations/20261129140000_longread_entity/migration.sql'), 'utf8');
const backfill = migrationSql.slice(migrationSql.indexOf('-- Move every existing longread')).split(/;\s*\n\s*\n/).map((part) => part.replace(/^--.*\n/gm, '').trim().replace(/;$/, '')).filter(Boolean);

describe('longread as an entity (PR 546) — database', () => {
  let prisma: PrismaService;
  let lessons: LessonsService;
  let longreads: LongreadsService;
  let organizationId: string;
  let courseId: string;
  let secondCourseId: string;
  let userId: string;

  beforeAll(async () => {
    assertSafeTestDatabase(process.env.DATABASE_URL, { allowExternalHost: process.env.ALLOW_EXTERNAL_TEST_DATABASE === 'true' });
    prisma = new PrismaService();
    await prisma.$connect();
    longreads = new LongreadsService(prisma);
    lessons = new LessonsService(prisma, undefined, longreads);
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  beforeEach(async () => {
    const runId = randomUUID();
    organizationId = (await prisma.organization.create({ data: { name: `LE ${runId}`, slug: `le-${runId}`, longreadEnabled: true } })).id;
    userId = (await prisma.user.create({
      data: { organizationId, email: `le-${runId}@example.test`, passwordHash: 'not-used', firstName: 'Le', lastName: 'User' },
    })).id;
    courseId = (await prisma.course.create({ data: { organizationId, title: 'Course', slug: `course-${runId}` } })).id;
    secondCourseId = (await prisma.course.create({ data: { organizationId, title: 'Course 2', slug: `course2-${runId}` } })).id;
  });

  afterEach(async () => {
    await prisma.auditLog.deleteMany({ where: { organizationId } });
    await prisma.user.deleteMany({ where: { organizationId } });
    await prisma.organization.deleteMany({ where: { id: organizationId } });
  });

  const create = (course: string, slug: string, order = 0) =>
    lessons.createLesson({ organizationId, courseId: course, title: `Title ${slug}`, slug, type: 'longread', order, status: 'draft' }, userId);
  const runBackfill = async () => { for (const statement of backfill) await prisma.$executeRawUnsafe(statement); };

  it('gives a new longread lesson its own longread, document link and placement', async () => {
    const lesson = await create(courseId, 'intro', 3);
    const document = await prisma.longreadDocument.findUniqueOrThrow({ where: { lessonId: lesson.id }, include: { longread: { include: { placements: true } } } });
    expect(document.longread).toMatchObject({ organizationId, title: 'Title intro', slug: 'intro', deletedAt: null });
    expect(document.longread!.placements).toEqual([expect.objectContaining({ courseId, lessonId: lesson.id, order: 3, required: true, deletedAt: null })]);
  });

  it('gives the same lesson slug in another course a distinct longread slug', async () => {
    const first = await create(courseId, 'same');
    const second = await create(secondCourseId, 'same');
    const slugs = await prisma.longread.findMany({ where: { organizationId }, select: { slug: true }, orderBy: { slug: 'asc' } });
    expect(new Set(slugs.map(({ slug }) => slug)).size).toBe(2);
    expect(slugs.map(({ slug }) => slug)).toContain('same');
    expect(slugs.map(({ slug }) => slug)).toContain(`same-${second.id.slice(0, 8)}`);
    expect(first.id).not.toBe(second.id);
  });

  it('follows the lesson when it is renamed, reordered and deleted', async () => {
    const a = await create(courseId, 'a', 0);
    const b = await create(courseId, 'b', 1);
    await lessons.updateLesson(a.id, organizationId, { title: 'Renamed' }, userId);
    await lessons.reorderLessons(courseId, organizationId, [b.id, a.id]);
    const placementA = await prisma.longreadPlacement.findUniqueOrThrow({ where: { lessonId: a.id }, include: { longread: true } });
    const placementB = await prisma.longreadPlacement.findUniqueOrThrow({ where: { lessonId: b.id } });
    expect(placementA.longread.title).toBe('Renamed');
    expect([placementB.order, placementA.order]).toEqual([0, 1]);
    await lessons.deleteLesson(a.id, organizationId, userId);
    const deleted = await prisma.longreadPlacement.findUniqueOrThrow({ where: { lessonId: a.id }, include: { longread: true } });
    expect(deleted.deletedAt).not.toBeNull();
    expect(deleted.longread.deletedAt).not.toBeNull();
    expect((await prisma.longreadPlacement.findUniqueOrThrow({ where: { lessonId: b.id } })).deletedAt).toBeNull();
  });

  it('does not touch a lesson that is not a longread', async () => {
    const text = await lessons.createLesson({ organizationId, courseId, title: 'Text', slug: 'text', type: 'text', order: 0, status: 'draft' }, userId);
    await lessons.updateLesson(text.id, organizationId, { title: 'Text 2' }, userId);
    await lessons.reorderLessons(courseId, organizationId, [text.id]);
    expect(await prisma.longread.count({ where: { organizationId } })).toBe(0);
    expect(await prisma.longreadPlacement.count({ where: { organizationId } })).toBe(0);
  });

  it('moves legacy longreads in the migration: same ids, repeatable, distinct slugs, deleted ones stay deleted', async () => {
    const legacy = async (course: string, slug: string, order: number, deletedAt: Date | null = null) => {
      const lesson = await prisma.lesson.create({ data: { organizationId, courseId: course, title: `Legacy ${slug}`, slug, type: 'longread', order, deletedAt } });
      const document = await prisma.longreadDocument.create({ data: { organizationId, lessonId: lesson.id, settings: {} } });
      await prisma.longreadChapter.create({ data: { organizationId, documentId: document.id, order: 0, title: 'Chapter', anchor: `a-${randomUUID().slice(0, 8)}` } });
      return { lesson, document };
    };
    const one = await legacy(courseId, 'legacy', 4);
    const two = await legacy(secondCourseId, 'legacy', 1);
    const gone = await legacy(courseId, `gone-${randomUUID().slice(0, 6)}`, 2, new Date('2026-11-01T00:00:00Z'));
    const before = await prisma.longreadChapter.findMany({ where: { organizationId }, select: { id: true, documentId: true }, orderBy: { id: 'asc' } });

    await runBackfill();
    await runBackfill();

    const longreadRows = await prisma.longread.findMany({ where: { organizationId } });
    expect(longreadRows).toHaveLength(3);
    expect(new Set(longreadRows.map(({ slug }) => slug)).size).toBe(3);
    for (const { document, lesson } of [one, two, gone]) {
      const moved = await prisma.longreadDocument.findUniqueOrThrow({ where: { id: document.id } });
      expect(moved).toMatchObject({ id: document.id, lessonId: lesson.id, longreadId: document.id });
      const placement = await prisma.longreadPlacement.findUniqueOrThrow({ where: { lessonId: lesson.id } });
      expect(placement).toMatchObject({ longreadId: document.id, courseId: lesson.courseId, order: lesson.order, required: true });
    }
    expect(await prisma.longreadPlacement.count({ where: { organizationId } })).toBe(3);
    expect((await prisma.longread.findUniqueOrThrow({ where: { id: gone.document.id } })).deletedAt).not.toBeNull();
    expect((await prisma.longreadPlacement.findUniqueOrThrow({ where: { lessonId: gone.lesson.id } })).deletedAt).not.toBeNull();
    expect((await prisma.longread.findUniqueOrThrow({ where: { id: one.document.id } })).slug).toBe('legacy');
    expect(await prisma.longreadChapter.findMany({ where: { organizationId }, select: { id: true, documentId: true }, orderBy: { id: 'asc' } })).toEqual(before);
  });

  it('still opens a moved longread through its lesson (old routes)', async () => {
    const lesson = await prisma.lesson.create({ data: { organizationId, courseId, title: 'Old', slug: 'old', type: 'longread', order: 0 } });
    const document = await prisma.longreadDocument.create({ data: { organizationId, lessonId: lesson.id, settings: {} } });
    await prisma.longreadChapter.create({ data: { organizationId, documentId: document.id, order: 0, title: 'Глава 1', anchor: 'g1' } });
    await runBackfill();
    const draft = await longreads.getDraft(lesson.id, organizationId);
    expect(draft.lessonId).toBe(lesson.id);
    expect(draft.chapters).toHaveLength(1);
  });
});
