/// <reference types="jest" />

import { randomUUID } from 'node:crypto';

import type { INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';

import type { PrismaService } from '../database/prisma.service.js';
import type { LongreadEntityService } from '../modules/longreads/longread-entity.service.js';
import type { LongreadVersionsService } from '../modules/longreads/longread-versions.service.js';
import type { LongreadsService } from '../modules/longreads/longreads.service.js';
import { assertSafeTestDatabase } from './database-test-safety.js';

// Plan 28.19 (V9 025): one scenario with the real API and two organizations — an employee reads a lesson and its file.
const PASSWORD = 'Invite1!Invite';
type Who = 'admin' | 'learner' | 'foreignAdmin' | 'foreignLearner';
type Row = { id: string };
/** The parts of the answers this scenario looks at; a list answers with an array or with `items`. */
type Answer = Row[] & { id: string; url: string; total: number; items: Row[]; unavailable: string[]; error?: { code: string; details?: { code: string }[] } };

describe('Content access — database', () => {
  let app: INestApplication;
  let baseUrl: string;
  let prisma: PrismaService;
  const run = randomUUID();
  const organizations: string[] = [];
  const headers = {} as Record<Who, Record<string, string>>;
  const ids = {} as Record<string, string>;

  async function call(who: Who, method: string, path: string, body?: unknown, extra: Record<string, string> = {}) {
    const response = await fetch(`${baseUrl}/api/v1${path}`, {
      method,
      headers: { ...headers[who], ...extra, 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await response.text();
    return { status: response.status, body: (text.startsWith('{') || text.startsWith('[') ? JSON.parse(text) : {}) as Answer, text };
  }

  /** What a refusal says, without the parts that differ between any two requests. */
  const refusal = (answer: { status: number; body: Answer }) => ({ status: answer.status, code: answer.body?.error?.code, reason: answer.body?.error?.details?.[0]?.code });
  const unavailable = { status: 404, code: 'NOT_FOUND', reason: 'content_unavailable' };

  async function person(organizationId: string, who: Who, role: 'admin' | 'learner') {
    const { hashPassword } = await import('../modules/auth/passwords.js');
    const email = `${who}-${run}@example.test`.toLowerCase();
    const user = await prisma.user.create({ data: { organizationId, email, passwordHash: await hashPassword(PASSWORD), firstName: who, lastName: 'Тест' } });
    await prisma.membership.create({ data: { organizationId, userId: user.id, role } });
    const response = await fetch(`${baseUrl}/api/v1/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ organizationId, email, password: PASSWORD }) });
    headers[who] = { authorization: `Bearer ${((await response.json()) as { accessToken: string }).accessToken}` };
    return user.id;
  }

  async function content(organizationId: string) {
    const course = async (name: string, status: 'published' | 'draft') => (await prisma.course.create({ data: { organizationId, title: name, slug: `${name}-${run}`, status } })).id;
    const lesson = async (name: string, courseId: string, status: 'published' | 'draft') =>
      (await prisma.lesson.create({ data: { organizationId, courseId, title: name, slug: `${name}-${run}`, status } })).id;
    const material = async (name: string, data: Record<string, unknown>) =>
      (await prisma.courseMaterial.create({ data: { organizationId, title: name, slug: `${name}-${run}`, kind: 'link', fileUrl: `https://example.test/${name}`, ...data } })).id;
    ids.course = await course('open', 'published');
    ids.draftCourse = await course('draft', 'draft');
    ids.narrowed = await course('narrowed', 'published');
    ids.lesson = await lesson('lesson', ids.course, 'published');
    ids.draftLesson = await lesson('draft-lesson', ids.course, 'draft');
    ids.lessonOfDraft = await lesson('lesson-of-draft', ids.draftCourse, 'published');
    ids.narrowedLesson = await lesson('narrowed-lesson', ids.narrowed, 'published');
    ids.file = await material('file', { courseId: ids.course, lessonId: ids.lesson });
    // A stored file: a refusal must come before any temporary link to it is made.
    ids.draftFile = await material('draft-file', { courseId: ids.course, lessonId: ids.draftLesson, kind: 'file', fileUrl: null, objectKey: `test/${run}`, scanStatus: 'available' });
    const folder = await prisma.libraryFolder.create({ data: { organizationId, scope: 'material', name: 'Closed', visibleToStaff: false } });
    ids.closedFolderFile = await material('closed-folder', { folderId: folder.id });
    ids.libraryFile = await material('library', {});
    await prisma.objectAccess.create({ data: { organizationId, targetType: 'course', targetId: ids.narrowed, mode: 'selected' } });
  }

  async function publishLongreads(organizationId: string, adminId: string) {
    const { LongreadsService: Drafts } = await import('../modules/longreads/longreads.service.js');
    const { LongreadVersionsService: Versions } = await import('../modules/longreads/longread-versions.service.js');
    const { LongreadEntityService: Entities } = await import('../modules/longreads/longread-entity.service.js');
    const drafts = app.get<LongreadsService>(Drafts);
    const versions = app.get<LongreadVersionsService>(Versions);
    const settings = { readingOrder: 'free' as const, requiredChapters: 0, direction: 'ltr' as const, allowCopy: true, tableOfContents: 'expanded' as const };
    const publish = async (ref: string | { longreadId: string }) => {
      const draft = await drafts.getDraft(ref, organizationId);
      const chapters = [{ id: draft.chapters[0]!.id, title: 'Only', hidden: false, blocks: [{ type: 'paragraph' as const, schemaVersion: 1 as const, content: { runs: [{ text: 'Body' }] } }] }];
      const saved = await drafts.saveDraft(ref, organizationId, { revision: draft.revision, settings, chapters }, adminId);
      await versions.publish(ref, organizationId, saved.revision, adminId);
    };
    // A longread lesson is made through the API: that is what creates its document.
    const created = await call('admin', 'POST', `/courses/${ids.course}/lessons`, { organizationId, title: 'Longread', slug: `longread-${run}`, type: 'longread' });
    ids.longread = created.body.id;
    await publish(ids.longread);
    ids.standalone = (await app.get<LongreadEntityService>(Entities).create({ id: adminId, organizationId, roles: ['admin'] } as never, 'Alone')).id;
    await publish({ longreadId: ids.standalone });
  }

  beforeAll(async () => {
    assertSafeTestDatabase(process.env.DATABASE_URL, { allowExternalHost: process.env.ALLOW_EXTERNAL_TEST_DATABASE === 'true' });
    process.env.NODE_ENV = 'test';
    process.env.JWT_SECRET = process.env.JWT_SECRET ?? 'database-smoke-jwt-secret-32-characters';
    const { Test } = await import('@nestjs/testing');
    const { AppModule } = await import('../app.module.js');
    const { PrismaService: Prisma } = await import('../database/prisma.service.js');
    const { ApiExceptionFilter } = await import('../common/filters/api-exception.filter.js');
    const testingModule = await Test.createTestingModule({ imports: [AppModule] }).compile();
    const express = testingModule.createNestApplication<NestExpressApplication>({ bodyParser: false });
    express.useBodyParser('json');
    app = express;
    app.setGlobalPrefix('api/v1');
    app.useGlobalFilters(new ApiExceptionFilter());
    await app.listen(0, '127.0.0.1');
    baseUrl = await app.getUrl();
    prisma = app.get(Prisma);
    for (const name of ['home', 'foreign']) {
      organizations.push((await prisma.organization.create({ data: { name: `${name} ${run}`, slug: `${name}-${run}`, longreadEnabled: true } })).id);
    }
    const [home, foreign] = organizations as [string, string];
    const adminId = await person(home, 'admin', 'admin');
    ids.learnerId = await person(home, 'learner', 'learner');
    await person(foreign, 'foreignAdmin', 'admin');
    await person(foreign, 'foreignLearner', 'learner');
    await content(home);
    await publishLongreads(home, adminId);
    await prisma.assignment.create({ data: { organizationId: home, courseId: ids.course!, userId: ids.learnerId! } });
    await prisma.longreadAssignment.create({ data: { organizationId: home, longreadId: ids.standalone!, userId: ids.learnerId!, source: 'manual', dueAt: new Date('2030-01-01T00:00:00Z') } });
  });

  afterAll(async () => {
    try {
      for (const organizationId of organizations) {
        const where = { organizationId };
        await prisma.longreadAssignment.deleteMany({ where });
        await prisma.longreadReading.deleteMany({ where });
        await prisma.progress.deleteMany({ where });
        await prisma.longreadDocument.updateMany({ where, data: { publishedRevisionId: null } });
        await prisma.longreadRevision.deleteMany({ where });
        await prisma.longreadBlock.deleteMany({ where });
        await prisma.longreadChapter.deleteMany({ where });
        await prisma.longreadDocument.deleteMany({ where });
        await prisma.longread.deleteMany({ where });
        await prisma.assignment.deleteMany({ where });
        await prisma.objectAccess.deleteMany({ where });
        await prisma.courseMaterial.deleteMany({ where });
        await prisma.libraryFolder.deleteMany({ where });
        await prisma.lesson.deleteMany({ where });
        await prisma.course.deleteMany({ where });
        await prisma.auditLog.deleteMany({ where });
        await prisma.user.deleteMany({ where });
        await prisma.organization.deleteMany({ where: { id: organizationId } });
      }
    } finally {
      await app?.close();
    }
  });

  const offline = async (who: Who) => (await call(who, 'POST', '/longreads/offline-check', { places: [ids.longread, `longread:${ids.standalone}`] })).body.unavailable;

  it('lets the employee read the published lesson and its file', async () => {
    expect((await call('learner', 'GET', `/lessons/${ids.lesson}`)).status).toBe(200);
    expect((await call('learner', 'GET', `/materials/${ids.file}`)).status).toBe(200);
    expect((await call('learner', 'GET', `/materials/${ids.file}/download`)).body.url).toBe('https://example.test/file');
    expect((await call('learner', 'GET', `/materials/${ids.libraryFile}/download`)).status).toBe(200);
    expect(await offline('learner')).toEqual([]);
  });

  it('refuses drafts, narrowed courses and closed folders by a direct address, all with one answer', async () => {
    const closed = [
      `/lessons/${ids.draftLesson}`, `/lessons/${ids.lessonOfDraft}`, `/lessons/${ids.narrowedLesson}`, `/lessons/${randomUUID()}`,
      `/courses/${ids.draftCourse}/lessons`, `/courses/${ids.draftCourse}/materials`,
      `/materials/${ids.draftFile}`, `/materials/${ids.draftFile}/download`, `/materials/${ids.closedFolderFile}/download`,
    ];
    for (const path of closed) expect({ path, ...refusal(await call('learner', 'GET', path)) }).toEqual({ path, ...unavailable });
  });

  it('leaves drafts and narrowed courses out of lists and their totals', async () => {
    const lessons = await call('learner', 'GET', `/courses/${ids.course}/lessons`);
    expect(lessons.body.map((lesson) => lesson.id).sort()).toEqual([ids.lesson, ids.longread].sort());
    const materials = await call('learner', 'GET', `/courses/${ids.course}/materials`);
    expect(materials.body.map((material) => material.id)).toEqual([ids.file]);
    for (const path of ['/courses', '/courses/summary']) {
      const list = await call('learner', 'GET', path);
      expect({ path, total: list.body.total, ids: list.body.items.map((item) => item.id) }).toEqual({ path, total: 1, ids: [ids.course] });
    }
    const library = await call('learner', 'GET', '/open-materials');
    expect(library.body.map((material) => material.id).sort()).toEqual([ids.file, ids.libraryFile].sort());
  });

  it('gives another organization nothing, and does not say whether the thing exists', async () => {
    const missing = refusal(await call('foreignLearner', 'GET', `/lessons/${randomUUID()}`));
    expect(missing).toEqual(unavailable);
    for (const path of [`/lessons/${ids.lesson}`, `/materials/${ids.file}`, `/materials/${ids.file}/download`, `/courses/${ids.course}/lessons`, `/courses/${ids.course}/materials`]) {
      expect({ path, ...refusal(await call('foreignLearner', 'GET', path)) }).toEqual({ path, ...missing });
      expect((await call('foreignAdmin', 'GET', path)).status).toBe(404);
    }
    expect((await call('foreignLearner', 'GET', '/courses')).body.total).toBe(0);
    expect((await call('foreignLearner', 'GET', '/open-materials')).body).toEqual([]);
    expect(await offline('foreignLearner')).toEqual([ids.longread, `longread:${ids.standalone}`]);
    // Exports: asking for a course or a longread of another organization gives none of its rows.
    const path = `/reports/course-analytics/export?view=course&format=csv&courseId=${ids.course}`;
    const own = await call('admin', 'GET', path);
    const report = await call('foreignAdmin', 'GET', path);
    // The own export names the employee; the foreign one must not.
    expect(own.text).toContain(`learner-${run}@example.test`.toLowerCase());
    expect(report.text).not.toContain(run);
    expect(report.text).not.toContain('Тест');
    expect((await call('foreignAdmin', 'GET', `/longreads/${ids.standalone}/analytics/export`)).status).toBe(404);
  });

  it('keeps staff as they were, and treats staff in the user portal as a reader', async () => {
    expect((await call('admin', 'GET', `/lessons/${ids.draftLesson}`)).status).toBe(200);
    expect(refusal(await call('admin', 'GET', `/lessons/${ids.draftLesson}`, undefined, { 'x-lms-portal': 'learner' }))).toEqual(unavailable);
  });

  it('follows a right that was taken back at once, with the same session, and gives it back', async () => {
    await prisma.course.update({ where: { id: ids.course }, data: { status: 'draft' } });
    expect(refusal(await call('learner', 'GET', `/lessons/${ids.lesson}`))).toEqual(unavailable);
    expect(refusal(await call('learner', 'GET', `/materials/${ids.file}/download`))).toEqual(unavailable);
    expect(await offline('learner')).toEqual([ids.longread]);
    await prisma.course.update({ where: { id: ids.course }, data: { status: 'published' } });
    expect((await call('learner', 'GET', `/lessons/${ids.lesson}`)).status).toBe(200);
  });

  it('keeps the data of a section that is switched off, and gives no right when it is switched on', async () => {
    const [home] = organizations as [string];
    const kept = () => Promise.all([prisma.longreadRevision.count({ where: { organizationId: home } }), prisma.longreadReading.count({ where: { organizationId: home } }), prisma.longreadAssignment.count({ where: { organizationId: home } })]);
    const before = await kept();
    expect((await call('admin', 'PATCH', `/organizations/${home}/features`, { longreadEnabled: false })).status).toBe(200);
    expect((await call('learner', 'GET', `/longreads/${ids.standalone}/published`)).status).toBe(404);
    expect(await kept()).toEqual(before);
    expect((await call('admin', 'PATCH', `/organizations/${home}/features`, { longreadEnabled: true })).status).toBe(200);
    expect((await call('learner', 'GET', `/longreads/${ids.standalone}/published`)).status).toBe(200);
    expect((await call('learner', 'POST', '/longreads', { title: 'Mine' })).status).toBe(403);
  });
});
