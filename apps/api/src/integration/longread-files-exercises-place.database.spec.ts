/// <reference types="jest" />

import { randomUUID } from 'node:crypto';

import { NotFoundException } from '@nestjs/common';
import { exerciseContentSchema, writeLongreadQuestionSchema } from '@lms/shared/longread-exercises';

import { PrismaService } from '../database/prisma.service.js';
import type { CurrentUser } from '../modules/auth/public.js';
import { CourseAccessPolicy } from '../modules/course-access/public.js';
import { LongreadEntityService } from '../modules/longreads/longread-entity.service.js';
import { LongreadExercisesService } from '../modules/longreads/longread-exercises.service.js';
import { LongreadFileCleanupService } from '../modules/longreads/longread-file-cleanup.service.js';
import { LongreadFilesService } from '../modules/longreads/longread-files.service.js';
import { LongreadQuestionBankService } from '../modules/longreads/longread-question-bank.service.js';
import { LongreadReaderService } from '../modules/longreads/longread-reader.service.js';
import { LongreadVersionsService } from '../modules/longreads/longread-versions.service.js';
import type { SaveLongreadInput } from '../modules/longreads/longreads.schemas.js';
import { LongreadsService } from '../modules/longreads/longreads.service.js';
import { assertSafeTestDatabase } from './database-test-safety.js';

// PR 549 acceptance criteria, verified against real Postgres:
// - a longread used in no course gets files (stored without a course, checked on publishing, cleaned when unused);
// - it gets exercises: the question bank, publishing, answering and the limits work without a course;
// - the same exercise answered in two courses and on its own keeps three separate sets of attempts.
describe('longread files and exercises without a course (PR 549) — database', () => {
  let prisma: PrismaService, drafts: LongreadsService, versions: LongreadVersionsService, reader: LongreadReaderService, entities: LongreadEntityService;
  let exercises: LongreadExercisesService, bank: LongreadQuestionBankService, files: LongreadFilesService;
  let org: string, courseA: string, courseB: string, admin: CurrentUser, staff: CurrentUser;

  async function user(roles: CurrentUser['roles']): Promise<CurrentUser> {
    const person = await prisma.user.create({ data: { organizationId: org, email: `${randomUUID()}@example.invalid`, passwordHash: 'unused', firstName: 'Fi', lastName: 'Ex' } });
    await prisma.membership.createMany({ data: roles.map((role) => ({ organizationId: org, userId: person.id, role })) });
    return { ...person, roles };
  }
  const settings = { readingOrder: 'free' as const, requiredChapters: 0, direction: 'ltr' as const, allowCopy: true, tableOfContents: 'expanded' as const };
  async function write(longreadId: string, blocks: SaveLongreadInput['chapters'][number]['blocks']) {
    const draft = await drafts.getDraft({ longreadId }, org);
    return drafts.saveDraft({ longreadId }, org, { revision: draft.revision, settings, chapters: [{ id: draft.chapters[0]!.id, title: 'Only', hidden: false, blocks }] }, admin.id);
  }

  beforeAll(async () => {
    assertSafeTestDatabase(process.env.DATABASE_URL, { allowExternalHost: process.env.ALLOW_EXTERNAL_TEST_DATABASE === 'true' });
    prisma = new PrismaService(); await prisma.$connect();
    drafts = new LongreadsService(prisma); versions = new LongreadVersionsService(prisma, drafts); reader = new LongreadReaderService(prisma, versions, drafts);
    entities = new LongreadEntityService(prisma, drafts, new CourseAccessPolicy(prisma));
    exercises = new LongreadExercisesService(prisma, reader, drafts); bank = new LongreadQuestionBankService(prisma, drafts);
    // Storage, scanning and multipart upload are not used here: the files are created and marked as scanned directly.
    files = new LongreadFilesService(prisma, drafts, reader, {} as never, {} as never, {} as never, {} as never);
  });
  afterAll(async () => { await prisma.$disconnect(); });
  beforeEach(async () => {
    org = (await prisma.organization.create({ data: { name: 'Files', slug: `files-${randomUUID()}`, longreadEnabled: true } })).id;
    admin = await user(['admin']); staff = await user(['instructor']);
    const course = async (title: string) => (await prisma.course.create({ data: { organizationId: org, title, slug: `c-${randomUUID()}`, status: 'published' } })).id;
    courseA = await course('Course A'); courseB = await course('Course B');
  });
  afterEach(async () => {
    const where = { organizationId: org };
    await prisma.notification.deleteMany({ where }); await prisma.assessmentAttemptAnswer.deleteMany({ where }); await prisma.assessmentAttempt.deleteMany({ where });
    await prisma.assessmentPlacement.deleteMany({ where }); await prisma.longreadReading.deleteMany({ where }); await prisma.auditLog.deleteMany({ where }); await prisma.progress.deleteMany({ where });
    await prisma.courseMaterial.deleteMany({ where });
    await prisma.longreadDocument.updateMany({ where, data: { publishedRevisionId: null } }); await prisma.longreadRevision.deleteMany({ where });
    await prisma.longreadBlock.deleteMany({ where }); await prisma.longreadChapter.deleteMany({ where }); await prisma.longreadDocument.deleteMany({ where });
    await prisma.assessmentAnswerOption.deleteMany({ where }); await prisma.assessmentQuestion.deleteMany({ where }); await prisma.assessment.deleteMany({ where });
    await prisma.lesson.deleteMany({ where }); await prisma.course.deleteMany({ where });
    await prisma.membership.deleteMany({ where }); await prisma.user.deleteMany({ where }); await prisma.organization.delete({ where: { id: org } });
  });

  it('stores files of a longread without a course, checks them on publishing and cleans the unused ones', async () => {
    const { id } = await entities.create(admin, 'Pictures');
    const [file, unused] = await files.create({ longreadId: id }, org, { files: [{ fileName: 'a.png', mimeType: 'image/png', sizeBytes: 100 }, { fileName: 'b.png', mimeType: 'image/png', sizeBytes: 100 }] });
    const row = await prisma.courseMaterial.findUniqueOrThrow({ where: { id: file!.id } });
    expect(row).toMatchObject({ courseId: null, lessonId: null, longreadDocumentId: expect.any(String) });
    const settings = { background: 'accent', backgroundOpacity: 70, width: 'narrow' } as const;
    const saved = await write(id, [{ type: 'image', schemaVersion: 1, settings, content: { fileId: file!.id, alt: '', caption: '', width: 100, align: 'center' } }]);
    expect(saved.chapters[0]!.blocks[0]!.settings).toEqual(settings);
    // Not uploaded and scanned yet: publishing is refused.
    expect((await versions.publishCheck({ longreadId: id }, org)).ok).toBe(false);
    await prisma.courseMaterial.update({ where: { id: file!.id }, data: { scanStatus: 'available', objectKey: `test/${file!.id}` } });
    const warnings = [{ code: 'missing_image_description', chapter: saved.chapters[0]!.title, chapterIndex: 0, blockIndex: 0 }];
    expect(await versions.publishCheck({ longreadId: id }, org)).toEqual({ ok: true, reasons: [], warnings });
    expect(await versions.publish({ longreadId: id }, org, saved.revision, admin.id)).toMatchObject({ warnings });
    expect(await files.get({ longreadId: id }, file!.id, org)).toMatchObject({ id: file!.id, fileName: 'a.png', scanStatus: 'available' });
    // A file of another longread is not found through this one.
    const other = await entities.create(admin, 'Other');
    await expect(files.get({ longreadId: other.id }, file!.id, org)).rejects.toThrow(NotFoundException);

    // Unused files go after the retention period; the one the draft and the versions use stays.
    const later = new Date(Date.now() + 90 * 86_400_000);
    const result = await new LongreadFileCleanupService(prisma).cleanup(false, later);
    expect(result.deleted).toEqual([unused!.id]);
    expect(await prisma.courseMaterial.count({ where: { id: file!.id } })).toBe(1);
  });

  it('gives a longread without a course its own exercises, and keeps attempts apart by place', async () => {
    const { id } = await entities.create(admin, 'Quiz');
    const first = await drafts.getDraft({ longreadId: id }, org);
    const created = await bank.save({ longreadId: id }, org, first.revision, writeLongreadQuestionSchema.parse({ type: 'single_choice', title: 'Q', options: [{ text: 'Good', isCorrect: true }, { text: 'Bad', isCorrect: false }], assessmentMaxAttempts: 5 }), admin.id);
    const papers = await bank.list({ longreadId: id }, org);
    expect(papers).toHaveLength(1);
    expect(await prisma.assessment.findUniqueOrThrow({ where: { id: papers[0]!.id } })).toMatchObject({ longreadId: id, courseId: null, lessonId: null, isLongreadExercise: true });
    const question = papers[0]!.questions.find((item) => item.id === created.questionId)!;
    const saved = await write(id, [{ type: 'exercise', schemaVersion: 1, content: exerciseContentSchema.parse({ questionId: question.id, weight: 1, mode: 'practice', feedback: 'result', maxAttempts: 3 }) }]);
    const blockId = saved.chapters[0]!.blocks[0]!.id;
    await versions.publish({ longreadId: id }, org, saved.revision, admin.id);
    expect(await prisma.assessmentPlacement.findFirstOrThrow({ where: { longreadBlockId: blockId } })).toMatchObject({ longreadId: id, courseId: null, lessonId: null });

    const answer = { questionId: question.id, selectedOptionId: question.options[0]!.id };
    const answerIn = (place: Parameters<LongreadExercisesService['submit']>[0]) => exercises.submit(place, blockId, staff, { version: 1, expectedAttempt: 1, requestId: randomUUID(), answer });
    const alone = await answerIn({ longreadId: id });
    expect(alone.exercises[0]).toMatchObject({ attemptsUsed: 1, lastResult: expect.objectContaining({ passed: true }) });
    expect(await prisma.assessmentAttempt.findUniqueOrThrow({ where: { id: alone.acceptedAttemptId } })).toMatchObject({ courseId: null, countsTowardResults: false });

    // The same longread in two courses: each place starts with no attempts and counts its own.
    await entities.attach(id, admin, { courseId: courseA, required: true, readAgain: false });
    await entities.attach(id, admin, { courseId: courseB, required: true, readAgain: false });
    const lessonA = await entities.lessonInCourse(id, courseA, org), lessonB = await entities.lessonInCourse(id, courseB, org);
    expect((await exercises.states(lessonA, staff, 1)).exercises[0]).toMatchObject({ attemptsUsed: 0 });
    const inB = await answerIn(lessonB);
    expect(inB.exercises[0]).toMatchObject({ attemptsUsed: 1 });
    expect(await prisma.assessmentAttempt.findUniqueOrThrow({ where: { id: inB.acceptedAttemptId } })).toMatchObject({ courseId: courseB });
    expect((await exercises.states(lessonA, staff, 1)).exercises[0]).toMatchObject({ attemptsUsed: 0 });
    expect((await exercises.states({ longreadId: id }, staff, 1)).exercises[0]).toMatchObject({ attemptsUsed: 1 });

    // The author's preview works without a course too.
    const draft = await drafts.getDraft({ longreadId: id }, org);
    expect(await exercises.preview({ longreadId: id }, blockId, org, draft.revision, answer)).toMatchObject({ preview: true, passed: true });
  });
});
