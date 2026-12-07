/// <reference types="jest" />

import { randomUUID } from 'node:crypto';
import { ConflictException, NotFoundException } from '@nestjs/common';
import ExcelJS from 'exceljs';

import { PrismaService } from '../database/prisma.service.js';
import type { CurrentUser } from '../modules/auth/public.js';
import type { BackgroundJobsService } from '../modules/background-jobs/public.js';
import { CourseAccessPolicy } from '../modules/course-access/public.js';
import { LongreadAnalyticsService } from '../modules/longreads/longread-analytics.service.js';
import { LongreadAssignmentsService } from '../modules/longreads/longread-assignments.service.js';
import { LongreadEntityService } from '../modules/longreads/longread-entity.service.js';
import { interactionBatch } from '../modules/longreads/longread-interactions.schemas.js';
import { LongreadInteractionsService } from '../modules/longreads/longread-interactions.service.js';
import { LongreadReaderService } from '../modules/longreads/longread-reader.service.js';
import { LongreadVersionsService } from '../modules/longreads/longread-versions.service.js';
import { LongreadsService } from '../modules/longreads/longreads.service.js';
import { assertSafeTestDatabase } from './database-test-safety.js';

// PR 553 acceptance criteria, verified against real Postgres:
// - the numbers of reading on one's own and of each course are kept apart, and "all places" is their sum;
// - a manager sees only their team, an instructor only a longread they may edit;
// - the exercise results are counted in the place they were answered in; the workbook carries the same numbers.
describe('longread analytics by place (PR 553) — database', () => {
  let prisma: PrismaService, drafts: LongreadsService, versions: LongreadVersionsService, reader: LongreadReaderService, entities: LongreadEntityService, assignments: LongreadAssignmentsService, analytics: LongreadAnalyticsService, interactions: LongreadInteractionsService;
  let org: string, courseA: string, courseB: string, id: string;
  let admin: CurrentUser, staff: CurrentUser, manager: CurrentUser, ann: CurrentUser, bob: CurrentUser, outsider: CurrentUser;
  const due = new Date('2030-01-02T10:00:00.000Z');

  async function user(roles: CurrentUser['roles'], lastName: string): Promise<CurrentUser> {
    const person = await prisma.user.create({ data: { organizationId: org, email: `${randomUUID()}@example.invalid`, passwordHash: 'unused', firstName: 'An', lastName } });
    await prisma.membership.createMany({ data: roles.map((role) => ({ organizationId: org, userId: person.id, role })) });
    return { ...person, roles };
  }
  const settings = { readingOrder: 'free' as const, requiredChapters: 0, direction: 'ltr' as const, allowCopy: true, tableOfContents: 'expanded' as const };
  async function finish(place: Parameters<LongreadReaderService['read']>[0], actor: CurrentUser, complete = true) {
    const view = await reader.read(place, actor);
    if (complete) await reader.complete(place, actor, { version: view.version!, chapter: view.navigation.chapter });
  }

  beforeAll(async () => {
    assertSafeTestDatabase(process.env.DATABASE_URL, { allowExternalHost: process.env.ALLOW_EXTERNAL_TEST_DATABASE === 'true' });
    prisma = new PrismaService(); await prisma.$connect();
    drafts = new LongreadsService(prisma); versions = new LongreadVersionsService(prisma, drafts); reader = new LongreadReaderService(prisma, versions, drafts);
    const policy = new CourseAccessPolicy(prisma);
    entities = new LongreadEntityService(prisma, drafts, policy);
    const jobs = { registerHandler: () => undefined, registerRecurring: () => undefined } as unknown as BackgroundJobsService;
    assignments = new LongreadAssignmentsService(prisma, jobs, entities, drafts);
    interactions = new LongreadInteractionsService(prisma, reader, entities, policy, jobs);
    analytics = new LongreadAnalyticsService(prisma, assignments, policy, interactions);
  });
  afterAll(async () => { await prisma.$disconnect(); });
  beforeEach(async () => {
    org = (await prisma.organization.create({ data: { name: 'Analytics', slug: `an-${randomUUID()}`, longreadEnabled: true } })).id;
    admin = await user(['admin'], 'Admin'); staff = await user(['instructor'], 'Staff'); manager = await user(['manager'], 'Manager');
    ann = await user(['learner'], 'Ann'); bob = await user(['learner'], 'Bob'); outsider = await user(['learner'], 'Outsider');
    const group = await prisma.group.create({ data: { organizationId: org, name: 'Team', slug: `g-${randomUUID()}` } });
    for (const person of [ann, bob]) await prisma.groupMember.create({ data: { organizationId: org, groupId: group.id, userId: person.id } });
    await prisma.managerGroup.create({ data: { organizationId: org, groupId: group.id, managerId: manager.id } });
    const course = async (title: string) => (await prisma.course.create({ data: { organizationId: org, title, slug: `c-${randomUUID()}`, status: 'published' } })).id;
    courseA = await course('Course A'); courseB = await course('Course B');
    for (const courseId of [courseA, courseB]) for (const person of [ann, bob, outsider]) await prisma.assignment.create({ data: { organizationId: org, courseId, userId: person.id } });

    id = (await entities.create(admin, 'Safety')).id;
    const draft = await drafts.getDraft({ longreadId: id }, org);
    const saved = await drafts.saveDraft({ longreadId: id }, org, { revision: draft.revision, settings, chapters: [{ id: draft.chapters[0]!.id, title: 'Only', hidden: false, blocks: [{ type: 'paragraph', schemaVersion: 1, content: { runs: [{ text: 'Body' }] } }] }] }, admin.id);
    await versions.publish({ longreadId: id }, org, saved.revision, admin.id);
    await entities.attach(id, admin, { courseId: courseA, required: true, readAgain: false });
    await entities.attach(id, admin, { courseId: courseB, required: true, readAgain: false });
    const lessonA = await entities.lessonInCourse(id, courseA, org);

    for (const person of [ann, bob, outsider]) await assignments.assign(id, admin, { target: 'user', targetId: person.id, dueAt: due });
    await finish({ longreadId: id }, ann);
    await finish(lessonA, ann); await finish(lessonA, bob, false); await finish(lessonA, outsider, false);

    const test = await prisma.assessment.create({ data: { organizationId: org, title: 'Check', slug: `check-${randomUUID()}`, status: 'published', longreadId: id, isLongreadExercise: true } });
    const attempt = (userId: string, courseId: string | null, percentage: number) => prisma.assessmentAttempt.create({ data: {
      organizationId: org, assessmentId: test.id, userId, courseId, status: 'completed', score: percentage, maxScore: 100, percentage, passed: percentage >= 70, startedAt: due, completedAt: due } });
    await attempt(ann.id, null, 100); await attempt(bob.id, courseA, 50); await attempt(outsider.id, courseA, 90);
  });
  afterEach(async () => {
    const where = { organizationId: org };
    await prisma.assessmentAttempt.deleteMany({ where }); await prisma.assessment.deleteMany({ where });
    await prisma.notification.deleteMany({ where }); await prisma.longreadAssignment.deleteMany({ where });
    await prisma.longreadReading.deleteMany({ where }); await prisma.progress.deleteMany({ where }); await prisma.longreadPlacement.deleteMany({ where });
    await prisma.longreadDocument.updateMany({ where, data: { publishedRevisionId: null } }); await prisma.longreadRevision.deleteMany({ where });
    await prisma.longreadBlock.deleteMany({ where }); await prisma.longreadChapter.deleteMany({ where }); await prisma.longreadDocument.deleteMany({ where });
    await prisma.lesson.deleteMany({ where }); await prisma.assignment.deleteMany({ where }); await prisma.course.deleteMany({ where }); await prisma.longread.deleteMany({ where });
    await prisma.auditLog.deleteMany({ where }); await prisma.managerGroup.deleteMany({ where }); await prisma.groupMember.deleteMany({ where }); await prisma.group.deleteMany({ where });
    await prisma.membership.deleteMany({ where }); await prisma.user.deleteMany({ where }); await prisma.organization.delete({ where: { id: org } });
  });

  const sum = (places: { readers: number; completed: number; inProgress: number; notStarted: number }[], key: 'readers' | 'completed' | 'inProgress' | 'notStarted') => places.reduce((total, place) => total + place[key], 0);

  it('keeps reading on one\'s own and in each course apart, and the total is their sum', async () => {
    const all = await analytics.analytics(id, admin, { place: 'all', page: 1, perPage: 25 });
    const byKey = Object.fromEntries(all.places.map((place) => [place.key, place]));
    expect(byKey.standalone).toMatchObject({ kind: 'standalone', readers: 3, completed: 1, inProgress: 0, notStarted: 2, completionPercent: 33 });
    expect(byKey[courseA]).toMatchObject({ kind: 'course', title: 'Course A', readers: 3, completed: 1, inProgress: 2, notStarted: 0 });
    expect(byKey[courseB]).toMatchObject({ readers: 0, completed: 0 });
    for (const key of ['readers', 'completed', 'inProgress', 'notStarted'] as const) expect(all.summary[key]).toBe(sum(all.places, key));
    expect(all.summary).toMatchObject({ readers: 6, completed: 2, inProgress: 2, notStarted: 2 });

    const alone = await analytics.analytics(id, admin, { place: 'standalone', page: 1, perPage: 25 });
    expect(alone.summary).toMatchObject({ readers: 3, completed: 1, notStarted: 2, averageProgress: 33 });
    expect(alone.readers.items.every((row) => row.place === null)).toBe(true);
    const inCourse = await analytics.analytics(id, admin, { place: courseA, page: 1, perPage: 25 });
    expect(inCourse.summary).toMatchObject({ readers: 3, completed: 1, inProgress: 2 });
    expect(inCourse.readers.items.every((row) => row.place?.courseId === courseA)).toBe(true);
    expect(inCourse.chapters).toEqual([expect.objectContaining({ title: 'Only', entered: 3, completed: 1 })]);
    expect(alone.chapters).toEqual([expect.objectContaining({ entered: 1, completed: 1 })]);
  });

  it('counts the exercise results in the place they were answered in', async () => {
    const all = await analytics.analytics(id, admin, { place: 'all', page: 1, perPage: 25 });
    expect(all.exercises).toEqual([expect.objectContaining({ title: 'Check', attempts: 3, people: 3, passed: 2, averagePercent: 80 })]);
    const alone = await analytics.analytics(id, admin, { place: 'standalone', page: 1, perPage: 25 });
    expect(alone.exercises).toEqual([expect.objectContaining({ attempts: 1, passed: 1, averagePercent: 100 })]);
    const inCourse = await analytics.analytics(id, admin, { place: courseA, page: 1, perPage: 25 });
    expect(inCourse.exercises).toEqual([expect.objectContaining({ attempts: 2, passed: 1, averagePercent: 70 })]);
    expect((await analytics.analytics(id, admin, { place: courseB, page: 1, perPage: 25 })).exercises).toEqual([]);
  });

  it('shows a manager only their team and refuses an instructor who may not edit the longread and unknown places', async () => {
    const team = await analytics.analytics(id, manager, { place: 'all', page: 1, perPage: 25 });
    expect(team.summary).toMatchObject({ readers: 4, completed: 2, inProgress: 1, notStarted: 1 });
    expect(team.readers.items.map((row) => row.userId).sort()).toEqual([ann.id, ann.id, bob.id, bob.id].sort());
    expect(team.exercises).toEqual([expect.objectContaining({ attempts: 2, passed: 1 })]);
    await expect(analytics.analytics(id, staff, { place: 'all', page: 1, perPage: 25 })).rejects.toThrow(NotFoundException);
    await expect(analytics.analytics(id, admin, { place: randomUUID(), page: 1, perPage: 25 })).rejects.toThrow(NotFoundException);
  });

  it('aggregates bounded events without personal data and keeps team and place filters', async () => {
    const lesson = await entities.lessonInCourse(id, courseA, org);
    const view = await reader.read(lesson, bob);
    const chapter = view.chapters[0]!, blockId = chapter.blocks[0]!.metricId!;
    const token = randomUUID();
    const input = { version: view.version!, chapter: chapter.anchor, lastBlock: blockId, token, sequence: 1, seconds: 20, language: 'en' as const,
      events: [{ blockId, event: 'opened' as const, count: 1 }, { blockId, event: 'flipped' as const, count: 1 }] };
    expect(interactionBatch.safeParse({ ...input, userId: bob.id }).success).toBe(false);
    expect(interactionBatch.safeParse({ ...input, events: [{ ...input.events[0], answer: 'private' }] }).success).toBe(false);
    await interactions.record(lesson, bob, input);
    await interactions.record(lesson, bob, input);
    await interactions.record(lesson, outsider, { ...input, token: randomUUID(), seconds: 40 });
    await prisma.longreadInteractionSession.updateMany({ where: { longreadId: id }, data: { updatedAt: new Date(Date.now() - 31 * 60_000) } });
    const query = { page: 1, perPage: 25, place: courseA, language: 'en' as const };
    const [team, all, alone] = await Promise.all([
      analytics.analytics(id, manager, query), analytics.analytics(id, admin, query), analytics.analytics(id, admin, { ...query, place: 'standalone' }),
    ]);
    expect(team.engagement.time[0]?.seconds).toBe(20);
    expect(team.engagement.blocks).toEqual([expect.objectContaining({ id: blockId, opened: 1, flipped: 0, left: 1 })]);
    expect(all.engagement.time[0]?.seconds).toBe(60);
    expect(all.engagement.blocks[0]?.left).toBe(2);
    expect(alone.engagement.blocks).toEqual([]);
    const rows = await prisma.longreadInteractionTotal.findMany({ where: { longreadId: id } });
    expect(rows).toHaveLength(4);
    expect(JSON.stringify(rows)).not.toContain(bob.id);
    expect(JSON.stringify(rows)).not.toContain(outsider.id);
  });

  it('delivers a question and reply once, protects the inbox and removes expired messages', async () => {
    const target = { longreadId: id };
    const view = await reader.read(target, ann);
    const chapter = { version: view.version!, chapter: view.navigation.chapter };
    const input = { ...chapter, rating: 'unclear' as const, question: 'Which rule applies here?' };
    const feedback = await interactions.saveFeedback(target, ann, input);
    await interactions.saveFeedback(target, ann, input);
    await reader.read(target, bob);
    expect(await interactions.mine(target, bob, chapter)).toBeNull();
    expect(await interactions.feedback(id, admin, { place: 'standalone', page: 1 })).toMatchObject({ total: 1, items: [{ id: feedback.id }] });
    await expect(interactions.reply(id, feedback.id, outsider, 'Use the second rule')).rejects.toBeDefined();
    await interactions.reply(id, feedback.id, admin, 'Use the second rule');
    await interactions.reply(id, feedback.id, admin, 'Use the second rule');
    await expect(interactions.reply(id, feedback.id, admin, 'Another reply')).rejects.toBeInstanceOf(ConflictException);
    expect(await interactions.mine(target, ann, chapter)).toMatchObject({ reply: 'Use the second rule' });
    const notices = await prisma.notification.findMany({ where: { organizationId: org, type: { in: ['longread_feedback_question', 'longread_feedback_reply'] } } });
    expect(notices).toHaveLength(2);
    expect(notices).toEqual(expect.arrayContaining([
      expect.objectContaining({ userId: admin.id, data: { longreadTitle: 'Safety', question: input.question } }),
      expect.objectContaining({ userId: ann.id, data: { longreadTitle: 'Safety', reply: 'Use the second rule' } }),
    ]));
    await prisma.longreadChapterFeedback.update({ where: { id: feedback.id }, data: { updatedAt: new Date('2020-01-01') } });
    await interactions.cleanup();
    expect(await interactions.mine(target, ann, chapter)).toBeNull();
    expect(await prisma.notification.count({ where: { id: { in: notices.map((notice) => notice.id) } } })).toBe(0);
  });

  it('returns a page and aggregate exit counts with 5000 readers', async () => {
    const target = { longreadId: id };
    const view = await reader.read(target, ann);
    const chapter = view.chapters[0]!, blockId = chapter.blocks[0]!.metricId!;
    await prisma.$executeRaw`
      INSERT INTO users (id, organization_id, email, password_hash, first_name, last_name, created_at, updated_at)
      SELECT gen_random_uuid(), ${org}::uuid, 'pr597-reader-' || n || '@example.invalid', 'unused', 'Reader', n::text, now(), now()
      FROM generate_series(1, 4999) n
    `;
    const original = await prisma.longreadReading.findFirstOrThrow({ where: { longreadId: id, userId: ann.id } });
    await prisma.$executeRaw`
      INSERT INTO longread_readings (id, organization_id, longread_id, user_id, status, created_at, updated_at)
      SELECT gen_random_uuid(), ${org}::uuid, ${id}::uuid, id, 'in_progress', now(), ${original.updatedAt}
      FROM users WHERE organization_id = ${org}::uuid AND email LIKE 'pr597-reader-%'
    `;
    await prisma.$executeRaw`
      INSERT INTO longread_interaction_sessions
        (longread_id, place, token, sequence, group_ids, language, chapter, block_id, completed, updated_at)
      SELECT ${id}::uuid, 'standalone', gen_random_uuid(), 1, '{}', '', ${chapter.anchor}, ${blockId}::uuid, false, now() - interval '1 hour'
      FROM generate_series(1, 5000)
    `;
    const started = performance.now();
    const report = await analytics.analytics(id, admin, { place: 'standalone', page: 1, perPage: 25 });
    expect(report.summary).toMatchObject({ readers: 5002, completed: 1, inProgress: 4999, notStarted: 2 });
    expect(report.readers.items).toHaveLength(25);
    expect(report.engagement.blocks[0]?.left).toBe(5000);
    expect(performance.now() - started).toBeLessThan(3000);
  });

  it('pages the list of readers and exports the same numbers as a workbook', async () => {
    const page = await analytics.analytics(id, admin, { place: 'all', page: 2, perPage: 4 });
    expect(page.readers).toMatchObject({ total: 6, page: 2, perPage: 4 });
    expect(page.readers.items).toHaveLength(2);
    const { file } = await analytics.exportXlsx(id, admin, 'all', 'ru');
    const book = new ExcelJS.Workbook(); await book.xlsx.load(file as never);
    expect(book.worksheets.map((sheet) => sheet.name)).toEqual(['Сводка', 'Главы', 'Упражнения', 'Кто читает', 'Где задерживаются', 'Что открывают', 'Где бросают']);
    expect(book.getWorksheet('Кто читает')!.rowCount).toBe(7);
    const total = book.getWorksheet('Сводка')!.lastRow!.values as unknown[];
    expect(total.slice(1, 5)).toEqual(['Итого', 6, 2, 2]);
    const alone = new ExcelJS.Workbook(); await alone.xlsx.load((await analytics.exportXlsx(id, admin, 'standalone', 'en')).file as never);
    expect(alone.getWorksheet('Readers')!.rowCount).toBe(4);
  });
  it('narrows the list of readers by name and status without touching the numbers above it (PR 641)', async () => {
    const everyone = await analytics.analytics(id, admin, { place: 'all', page: 1, perPage: 25 });
    const named = await analytics.analytics(id, admin, { place: 'all', page: 1, perPage: 25, search: ' BOB ' });
    expect(named.readers.items.length).toBeGreaterThan(0);
    expect(named.readers.items.every((row) => row.userId === bob.id)).toBe(true);
    expect(named.readers.total).toBe(named.readers.items.length);
    expect(named.summary).toEqual(everyone.summary);
    const done = await analytics.analytics(id, admin, { place: 'all', page: 1, perPage: 25, status: 'completed' });
    expect(done.readers.total).toBe(everyone.summary.completed);
    expect(done.readers.items.every((row) => row.status === 'completed')).toBe(true);
    const none = await analytics.analytics(id, admin, { place: 'all', page: 1, perPage: 25, search: 'no-such-person', status: 'completed' });
    expect(none.readers).toMatchObject({ total: 0, items: [] });
    expect(typeof everyone.longread.version).toBe('number');
  });
  // PR 555: graded by a test, the grade is the last final result of that test in the same place.
  it('shows the grade by the chosen test per reader and place, only when the longread is graded', async () => {
    const test = await prisma.assessment.findFirstOrThrow({ where: { organizationId: org, longreadId: id } });
    expect((await analytics.analytics(id, admin, { place: 'all', page: 1, perPage: 25 })).grading).toBeNull();
    await prisma.assessmentAttempt.create({ data: { organizationId: org, assessmentId: test.id, userId: ann.id, courseId: null, status: 'completed', score: 40, maxScore: 100, percentage: 40, passed: false, startedAt: new Date('2020-01-01T00:00:00Z'), completedAt: new Date('2020-01-01T00:00:00Z'), createdAt: new Date('2020-01-01T00:00:00Z') } });
    const revision = (await prisma.longreadDocument.findFirstOrThrow({ where: { organizationId: org, longreadId: id }, select: { publishedRevisionId: true } })).publishedRevisionId!;
    await prisma.longreadRevision.update({ where: { id: revision }, data: { settings: { grading: { mode: 'test', assessmentId: test.id } } } });

    const alone = await analytics.analytics(id, admin, { place: 'standalone', page: 1, perPage: 25 });
    expect(alone.grading).toEqual({ assessmentId: test.id, title: 'Check', graded: 1, passed: 1, averagePercent: 100 });
    expect(Object.fromEntries(alone.readers.items.map((row) => [row.userId, row.grade]))).toEqual({ [ann.id]: { percent: 100, passed: true }, [bob.id]: null, [outsider.id]: null });
    const inCourse = await analytics.analytics(id, admin, { place: courseA, page: 1, perPage: 25 });
    expect(inCourse.grading).toMatchObject({ graded: 2, passed: 1, averagePercent: 70 });
    expect(Object.fromEntries(inCourse.readers.items.map((row) => [row.userId, row.grade?.percent ?? null]))).toEqual({ [ann.id]: null, [bob.id]: 50, [outsider.id]: 90 });

    const { file } = await analytics.exportXlsx(id, admin, 'standalone', 'en');
    const book = new ExcelJS.Workbook(); await book.xlsx.load(file as never);
    const header = book.getWorksheet('Readers')!.getRow(1).values as unknown[];
    expect(header).toContain('Test score, %');
  });

  it('uses profile language by default and keeps reading progress shared across languages', async () => {
    const ref = { longreadId: id };
    const draft = await drafts.getDraft(ref, org);
    const chapter = draft.chapters[0]!;
    const saved = await drafts.saveDraft(ref, org, { revision: draft.revision, chapters: [{ id: chapter.id, title: chapter.title, hidden: chapter.hidden,
      blocks: chapter.blocks.map(({ id, type, schemaVersion, content }) => ({ id, type, schemaVersion, content })) }], settings: {
      ...draft.settings, translations: { primary: 'ru', versions: { en: { [`${chapter.anchor}/title`]: { source: chapter.title, text: 'Translated title' } } } },
    } }, admin.id);
    expect((await versions.publish(ref, org, saved.revision, admin.id)).incompleteLanguages).toEqual([{ language: 'en', missing: 1 }]);

    const english = { ...bob, locale: 'en' };
    const view = await reader.read(ref, english);
    expect(view).toMatchObject({ chapters: [{ title: 'Translated title', blocks: [{ content: { runs: [{ text: 'Body' }] } }] }],
      language: { requested: 'en', fallbackChapters: [chapter.anchor] } });
    const done = await reader.complete(ref, english, { version: view.version!, chapter: chapter.anchor, language: 'en' });
    expect(done.completion.completed).toBe(true);
    const switched = await reader.position(ref, english, { version: view.version!, chapter: chapter.anchor, mode: 'navigate', language: 'kk' });
    expect(switched).toMatchObject({ chapters: [{ title: chapter.title }], completion: { completed: true },
      language: { requested: 'kk', available: ['ru', 'en'], fallbackChapters: [chapter.anchor] } });
    await reader.position(ref, english, {
      version: view.version!, chapter: chapter.anchor, mode: 'navigate', language: 'en',
      offline: { userId: bob.id, occurredAt: 1 },
    });
    expect(await prisma.longreadReading.count({ where: { longreadId: id, userId: bob.id } })).toBe(1);

    const lesson = await entities.lessonInCourse(id, courseB, org);
    const inCourse = await reader.read(lesson, { ...outsider, locale: 'en' });
    expect(inCourse).toMatchObject({ chapters: [{ title: 'Translated title' }], language: { requested: 'en' } });
    const englishReport = await analytics.analytics(id, admin, { place: 'all', page: 1, perPage: 25, language: 'en' });
    expect(englishReport.readers.items).toMatchObject([{ userId: outsider.id, place: { courseId: courseB } }]);
    const russianReport = await analytics.analytics(id, admin, { place: 'standalone', page: 1, perPage: 25, language: 'ru' });
    expect(russianReport.readers.items).toMatchObject([{ userId: bob.id, status: 'completed' }]);
  });
});
