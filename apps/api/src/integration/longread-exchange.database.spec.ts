/// <reference types="jest" />

import { randomUUID } from 'node:crypto';
import { mkdtemp, open, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { jest } from '@jest/globals';

import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../modules/audit-log/public.js';
import { LongreadExchangeService } from '../modules/longreads/longread-exchange.service.js';
import { LongreadsService } from '../modules/longreads/longreads.service.js';
import { LongreadVersionsService } from '../modules/longreads/longread-versions.service.js';
import { saveLongreadSchema } from '../modules/longreads/longreads.schemas.js';
import { LessonsService } from '../modules/lessons/lessons.service.js';
import { UploadService } from '../modules/upload/public.js';
import { assertSafeTestDatabase } from './database-test-safety.js';

describe('longread exchange — database', () => {
  const gif = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64');
  const lottie = Buffer.from(JSON.stringify({ v: '5.10.0', fr: 24, w: 32, h: 32, ip: 0, op: 24, layers: [] }));
  const objects = new Map<string, Buffer>();
  const organizations: string[] = [];
  let directory: string;
  let prisma: PrismaService;
  let drafts: LongreadsService;
  let exchange: LongreadExchangeService;
  let storage: UploadService;

  async function actor(organizationId?: string) {
    if (!organizationId) {
      const org = await prisma.organization.create({ data: { name: 'Exchange test', slug: `exchange-${randomUUID()}`, longreadEnabled: true } });
      organizationId = org.id;
      organizations.push(org.id);
    }
    return prisma.user.create({ data: {
      organizationId, email: `exchange-${randomUUID()}@example.invalid`, passwordHash: 'unused', firstName: 'Longread', lastName: 'Author',
    } });
  }

  async function importFrom(path: string, receiver: Awaited<ReturnType<typeof actor>>) {
    const file = await open(path, 'r');
    try {
      return await exchange.importFile(file, receiver);
    } finally {
      await file.close();
    }
  }

  async function fixture() {
    const owner = await actor();
    const receiver = await actor();
    const { organizationId } = owner;
    const course = await prisma.course.create({ data: { organizationId, title: 'Exchange', slug: `exchange-${randomUUID()}` } });
    const lesson = await new LessonsService(prisma).createLesson({ organizationId, courseId: course.id, title: 'Safety', slug: 'safety', status: 'draft', type: 'longread', order: 1 }, owner.id);
    const initial = await drafts.getDraft(lesson.id, organizationId);
    const id = initial.longreadId!;
    const document = await prisma.longreadDocument.findUniqueOrThrow({ where: { longreadId: id } });
    async function material(fileName: string, mimeType: string, bytes: Buffer) {
      const fileId = randomUUID();
      const objectKey = storage.createMaterialObjectKey(organizationId, fileId);
      objects.set(objectKey, bytes);
      await prisma.courseMaterial.create({ data: {
        id: fileId, longreadDocumentId: document.id, organizationId, title: fileName, fileName, mimeType,
        sizeBytes: bytes.length, slug: fileId, objectKey, scanStatus: 'available',
      } });
      return fileId;
    }
    const coverId = await material('cover.gif', 'image/gif', gif);
    const animationId = await material('animation.json', 'application/json', lottie);
    const questionImageId = `${randomUUID()}.gif`;
    objects.set(`organizations/${organizationId}/assessment-images/${questionImageId}`, gif);
    const assessment = await prisma.assessment.create({
      data: { organizationId, longreadId: id, title: 'Review', slug: 'review', isLongreadExercise: true, passingScore: 80,
        questions: { create: {
          organizationId, title: 'Pick an answer', material: JSON.stringify({ kind: 'file', fileId: questionImageId }),
          options: { create: [{ organizationId, text: 'Yes', isCorrect: true }, { organizationId, text: 'No', order: 1 }] },
        } } },
      include: { questions: { include: { options: true } } },
    });
    const question = assessment.questions[0]!;
    const chapter = initial.chapters[0]!;
    const saved = await drafts.saveDraft({ longreadId: id }, organizationId, saveLongreadSchema.parse({
      revision: initial.revision,
      settings: {
        allowPrint: true, allowCopy: false, grading: { mode: 'test', assessmentId: assessment.id }, cover: { fileId: coverId },
        theme: { accent: '#1565C0' },
        languageVersions: { kk: { title: 'Қауіпсіздік', chapters: [{ title: 'Бөлім', anchor: chapter.anchor,
          blocks: [{ type: 'lottie', content: { fileId: animationId, loop: true } }] }] } },
      },
      chapters: [{
        id: chapter.id, title: 'Chapter', background: '#FFFFFF', blocks: [
          { type: 'paragraph', content: { runs: [{ text: 'Original', href: `#${chapter.anchor}` }], align: 'center' } },
          { type: 'exercise', content: { questionId: question.id, mode: 'graded', weight: 5 } },
          { type: 'image', content: { fileId: coverId, width: 70 } },
        ],
      }],
    }), owner.id);
    return { owner, receiver, source: { id, draft: saved }, assessment, question, coverId, animationId, questionImageId };
  }

  beforeAll(async () => {
    assertSafeTestDatabase(process.env.DATABASE_URL);
    prisma = new PrismaService();
    await prisma.$connect();
    storage = new UploadService();
    jest.spyOn(storage, 'getObjectBytes').mockImplementation(async (key) => objects.get(key) ?? null);
    jest.spyOn(storage, 'getObjectSize').mockImplementation(async (key) => objects.get(key)?.length);
    jest.spyOn(storage, 'putVerifiedExchangeObject').mockImplementation(async (key, _type, bytes) => { objects.set(key, bytes); });
    jest.spyOn(storage, 'deleteObject').mockImplementation(async (key) => { objects.delete(key); });
    const audit = new AuditLogService(prisma);
    drafts = new LongreadsService(prisma, audit);
    exchange = new LongreadExchangeService(prisma, drafts, storage, audit);
    directory = await mkdtemp(join(tmpdir(), 'longread-exchange-test-'));
  });

  afterAll(async () => {
    try {
      if (organizations.length) {
        const where = { organizationId: { in: organizations } };
        await prisma.longreadDocument.updateMany({ where, data: { publishedRevisionId: null } });
        await prisma.user.deleteMany({ where });
        await prisma.organization.deleteMany({ where: { id: { in: organizations } } });
      }
      if (directory) await rm(directory, { recursive: true, force: true });
    } finally {
      await prisma?.$disconnect();
    }
  });

  it('imports an independent draft with localized content, animation, theme, attachments and exercises', async () => {
    const { owner, receiver, source, assessment, question, coverId, animationId, questionImageId } = await fixture();
    const path = join(directory, 'draft.longread');
    await exchange.exportTo(source.id, owner, path);
    const imported = await importFrom(path, receiver);
    const draft = await drafts.getDraft({ longreadId: imported.id }, receiver.organizationId);
    expect(draft.createdBy).toBe(receiver.id);
    expect(draft.chapters[0]).toMatchObject({ title: 'Chapter', anchor: source.draft.chapters[0]!.anchor, background: '#FFFFFF' });
    expect(draft.chapters[0]!.id).not.toBe(source.draft.chapters[0]!.id);
    expect(draft.chapters[0]!.blocks[0]).toMatchObject({ content: source.draft.chapters[0]!.blocks[0]!.content });
    expect(draft.chapters[0]!.blocks[0]!.id).not.toBe(source.draft.chapters[0]!.blocks[0]!.id);
    expect(draft.settings).toMatchObject({ allowPrint: true, allowCopy: false, theme: source.draft.settings.theme });
    expect(draft.settings.cover!.fileId).not.toBe(coverId);
    expect(draft.chapters[0]!.blocks[2]!.content).toMatchObject({ fileId: draft.settings.cover!.fileId, width: 70 });
    const translated = draft.settings.languageVersions!.kk!;
    expect(translated.title).toBe('Қауіпсіздік');
    expect(translated.chapters[0]!.blocks[0]!.content).toMatchObject({ loop: true });
    const copiedFiles = await prisma.courseMaterial.findMany({ where: { longreadDocument: { longreadId: imported.id } } });
    expect(copiedFiles).toHaveLength(2);
    const animation = copiedFiles.find((file) => file.fileName === 'animation.json')!;
    expect(animation.id).not.toBe(animationId);
    expect(translated.chapters[0]!.blocks[0]!.content).toMatchObject({ fileId: animation.id });
    expect(objects.get(animation.objectKey!)).toEqual(lottie);

    const test = await prisma.assessment.findFirstOrThrow({ where: { longreadId: imported.id }, include: { questions: { include: { options: true } } } });
    expect(test.passingScore).toBe(80);
    expect(test.id).not.toBe(assessment.id);
    expect(draft.settings.grading?.assessmentId).toBe(test.id);
    const copyQuestion = test.questions[0]!;
    expect(copyQuestion.id).not.toBe(question.id);
    expect(draft.chapters[0]!.blocks[1]!.content).toMatchObject({ questionId: copyQuestion.id, weight: 5 });
    expect(copyQuestion.options.find((option) => option.isCorrect)?.id).not.toBe(question.options.find((option) => option.isCorrect)?.id);
    const copiedImage = JSON.parse(copyQuestion.material!).fileId;
    expect(copiedImage).not.toBe(questionImageId);
    expect(objects.get(`organizations/${receiver.organizationId}/assessment-images/${copiedImage}`)).toEqual(gif);

    const versions = new LongreadVersionsService(prisma, drafts);
    expect(await versions.publish({ longreadId: imported.id }, receiver.organizationId, draft.revision, receiver.id)).toMatchObject({ version: 1 });
    await prisma.longreadBlock.update({ where: { id: draft.chapters[0]!.blocks[0]!.id }, data: { content: { runs: [{ text: 'Edited copy' }] } } });
    expect(await drafts.getDraft({ longreadId: source.id }, owner.organizationId)).toEqual(source.draft);
  });

  it('rejects non-owner exports and malformed or modified files', async () => {
    const { owner, receiver, source } = await fixture();
    const colleague = await actor(owner.organizationId);
    const valid = join(directory, 'valid.longread');
    const invalid = join(directory, 'invalid.longread');
    await expect(exchange.issueCode(source.id, colleague)).rejects.toThrow('Longread not found');
    await expect(exchange.exportTo(source.id, receiver, valid)).rejects.toThrow('Longread not found');
    await writeFile(invalid, 'This is unrelated to longread exchange');
    await expect(importFrom(invalid, receiver)).rejects.toThrow('damaged');
    await exchange.exportTo(source.id, owner, valid);
    const bytes = await readFile(valid);
    bytes[bytes.length - 33] = bytes[bytes.length - 33]! ^ 1;
    await writeFile(invalid, bytes);
    await expect(importFrom(invalid, receiver)).rejects.toThrow('changed');
    expect(await prisma.longread.count({ where: { organizationId: receiver.organizationId } })).toBe(0);
  });

  it('rolls back a failed redemption and lets exactly one concurrent redemption consume the code', async () => {
    const { owner, receiver, source } = await fixture();
    const expired = await exchange.issueCode(source.id, owner);
    await prisma.longreadExchangeCode.update({ where: { longreadId: source.id }, data: { expiresAt: new Date(0) } });
    await expect(exchange.redeemCode(expired.code, receiver)).rejects.toThrow('expired');
    const { code } = await exchange.issueCode(source.id, owner);
    const before = await prisma.longread.findUniqueOrThrow({ where: { id: source.id } });
    jest.mocked(storage.putVerifiedExchangeObject).mockRejectedValueOnce(new Error('Storage unavailable'));
    await expect(exchange.redeemCode(code, receiver)).rejects.toThrow('Storage unavailable');
    const results = await Promise.allSettled([exchange.redeemCode(code, receiver), exchange.redeemCode(code, receiver)]);
    const successes = results.filter((result) => result.status === 'fulfilled');
    expect(successes).toHaveLength(1);
    expect(await prisma.longread.count({ where: { organizationId: receiver.organizationId } })).toBe(1);
    expect([...objects.keys()].filter((key) => key.startsWith(`organizations/${receiver.organizationId}/`))).toHaveLength(3);
    expect(await prisma.longread.findUniqueOrThrow({ where: { id: source.id } })).toEqual(before);
    await expect(exchange.redeemCode(code, receiver)).rejects.toThrow('already used');
  });
});
