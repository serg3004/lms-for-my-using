import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { FileHandle } from 'node:fs/promises';
import { exerciseContentSchema } from '@lms/shared/longread-exercises';
import { assessmentImageTypes } from '@lms/shared/longread-media';

import { PrismaService } from '../../database/prisma.service.js';
import { AuditLogService } from '../audit-log/public.js';
import type { CurrentUser } from '../auth/public.js';
import { MAX_BUFFERED_UPLOAD_SIZE_BYTES, UploadService, validateLongreadObject } from '../upload/public.js';
import { placementLessons } from './longread-document-ref.js';
import { captureExerciseQuestions } from './longread-exercise-snapshot.js';
import { copyDocumentContent, exchangeFileIds, mapQuestionImages, validateExchangeContent } from './longread-exchange-content.js';
import {
  exchangeContentSchema, exchangeError, exchangeHeader, validateExchangeManifest, readExchangeFile, writeExchangeFile,
  type ExchangeContent, type ExchangeFile, type ExchangeManifest, type ReadExchangeFile,
} from './longread-exchange-format.js';
import { checkLongreadFiles } from './longread-file-references.js';
import { LongreadsService } from './longreads.service.js';

const codeLifetimeMs = 24 * 60 * 60 * 1000;
const codeHash = (code: string) => createHash('sha256').update(code).digest('hex');
type Actor = Pick<CurrentUser, 'id' | 'organizationId'>;
type Source = { longreadId: string; organizationId: string; ownerId: string };
type CodeClaim = Source & { tokenHash: string };
type StagedFile = ExchangeFile & { newId: string; key: string };

const questionSelect = {
  id: true, type: true, title: true, text: true, imageUrl: true, material: true, order: true,
  points: true, scoringMode: true, definition: true, correctFeedback: true, incorrectFeedback: true, topic: true,
  options: {
    where: { deletedAt: null }, orderBy: [{ order: 'asc' }, { id: 'asc' }],
    select: { id: true, text: true, imageUrl: true, material: true, isCorrect: true, order: true },
  },
} as const satisfies Prisma.AssessmentQuestionSelect;

@Injectable()
export class LongreadExchangeService {
  private readonly logger = new Logger(LongreadExchangeService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly drafts: LongreadsService,
    private readonly storage: UploadService,
    private readonly audit: AuditLogService,
  ) {}

  private ownedWhere(source: Source): Prisma.LongreadWhereInput {
    return { id: source.longreadId, organizationId: source.organizationId, createdBy: source.ownerId, deletedAt: null };
  }

  async issueCode(longreadId: string, actor: Actor) {
    await this.drafts.ensureEnabled(actor.organizationId);
    const source = { longreadId, organizationId: actor.organizationId, ownerId: actor.id };
    if (!await this.prisma.longread.findFirst({ where: this.ownedWhere(source), select: { id: true } })) {
      throw new NotFoundException('Longread not found');
    }
    const code = randomBytes(24).toString('base64url');
    const expiresAt = new Date(Date.now() + codeLifetimeMs);
    const data = { tokenHash: codeHash(code), expiresAt };
    await this.prisma.longreadExchangeCode.upsert({ where: { longreadId }, create: { longreadId, ...data }, update: data });
    return { code, expiresAt };
  }

  async exportTo(longreadId: string, actor: Actor, path: string) {
    const { manifest, readFile } = await this.source({ longreadId, organizationId: actor.organizationId, ownerId: actor.id });
    return writeExchangeFile(path, manifest, readFile);
  }

  async importFile(file: FileHandle, actor: Actor) {
    await this.drafts.ensureEnabled(actor.organizationId);
    return readExchangeFile(file, (manifest, readFile) => this.createCopy(manifest, readFile, actor));
  }

  /**
   * PR 637: «Copy» in the library: the same path as export and import (structure, settings, files and tests), so a copy never shares a
   * file or a test with the original. The caller has already checked that the actor may edit the longread.
   */
  async copyOf(longreadId: string, actor: Actor, title: string) {
    await this.drafts.ensureEnabled(actor.organizationId);
    const row = await this.prisma.longread.findFirst({ where: { id: longreadId, organizationId: actor.organizationId, deletedAt: null }, select: { createdBy: true } });
    if (!row?.createdBy) throw new NotFoundException('Longread not found');
    const { manifest, readFile } = await this.source({ longreadId, organizationId: actor.organizationId, ownerId: row.createdBy });
    return this.createCopy({ ...manifest, content: { ...manifest.content, title } }, readFile, actor);
  }

  async redeemCode(code: string, actor: Actor) {
    await this.drafts.ensureEnabled(actor.organizationId);
    if (!/^[A-Za-z0-9_-]{32}$/.test(code)) throw exchangeError('invalidCode');
    const tokenHash = codeHash(code);
    const record = await this.prisma.longreadExchangeCode.findUnique({
      where: { tokenHash, expiresAt: { gt: new Date() }, longread: { deletedAt: null, organization: { longreadEnabled: true } } },
      select: { longreadId: true, longread: { select: { organizationId: true, createdBy: true } } },
    });
    if (!record?.longread.createdBy) throw exchangeError('invalidCode');
    const claim = { longreadId: record.longreadId, organizationId: record.longread.organizationId, ownerId: record.longread.createdBy, tokenHash };
    const { manifest, readFile } = await this.source(claim);
    return this.createCopy(manifest, readFile, actor, claim);
  }

  private async source(source: Source) {
    const { organizationId, longreadId } = source;
    const snapshot = await this.prisma.$transaction(async (tx) => {
      await this.drafts.ensureEnabled(organizationId, tx);
      const row = await tx.longread.findFirst({
        where: this.ownedWhere(source),
        select: { title: true, document: { include: { chapters: { orderBy: { order: 'asc' }, include: { blocks: { orderBy: { order: 'asc' } } } } } } },
      });
      if (!row?.document) throw new NotFoundException('Longread not found');
      const { document } = row;
      const chapters = document.chapters.map(({ id, title, anchor, hidden, cover, background, blocks }) => ({
        id, title, anchor, hidden, cover, background, blocks: blocks.map(({ id, type, schemaVersion, title, hidden, content, settings }) => ({ id, type, schemaVersion, title, hidden, content, ...(settings ? { settings } : {}) })),
      }));
      const lesson = (await placementLessons(tx, organizationId, document.id))[0];
      const lessonId = document.lessonId ?? lesson?.lessonId ?? null;
      const tests = await tx.assessment.findMany({
        where: { organizationId, deletedAt: null, OR: [{ longreadId }, ...(lessonId ? [{ lessonId, longreadId: null, isLongreadExercise: true }] : [])] },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        select: { id: true, title: true, passingScore: true, maxAttempts: true, questions: { where: { deletedAt: null, organizationId }, orderBy: [{ order: 'asc' }, { id: 'asc' }], select: questionSelect } },
      });
      const parsed = exchangeContentSchema.safeParse({ title: row.title, schemaVersion: document.schemaVersion, settings: document.settings, chapters, tests });
      if (!parsed.success) throw exchangeError('invalidContent');
      const content = parsed.data;
      await this.addPlacedQuestions(tx, content, { lessonId, longreadId }, organizationId);

      const { materials, questionImages } = exchangeFileIds(content);
      const files = materials.size ? await tx.courseMaterial.findMany({
        where: { id: { in: [...materials] }, organizationId, longreadDocumentId: document.id, deletedAt: null, status: 'active', scanStatus: 'available' },
        select: { id: true, fileName: true, mimeType: true, sizeBytes: true, objectKey: true },
      }) : [];
      if (files.length !== materials.size) throw exchangeError('fileUnavailable');
      return { content, files, questionImages };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });

    const keys = new Map<string, string>();
    const files: ExchangeFile[] = snapshot.files.map(({ id, fileName, mimeType, sizeBytes, objectKey }) => {
      if (!fileName || !mimeType || !sizeBytes || !objectKey?.startsWith(`organizations/${organizationId}/materials/${id}/`)) throw exchangeError('fileUnavailable');
      keys.set(id, objectKey);
      return { id, kind: 'material', fileName, mimeType, sizeBytes };
    });
    for (const id of snapshot.questionImages) {
      const key = `organizations/${organizationId}/assessment-images/${id}`;
      const sizeBytes = await this.readStored(() => this.storage.getObjectSize(key));
      if (!sizeBytes || sizeBytes > MAX_BUFFERED_UPLOAD_SIZE_BYTES) throw exchangeError('fileUnavailable');
      const extension = id.split('.').at(-1) as keyof typeof assessmentImageTypes;
      files.push({ id, kind: 'questionImage', fileName: id, mimeType: assessmentImageTypes[extension], sizeBytes });
      keys.set(id, key);
    }
    const manifest = validateExchangeManifest({ format: 'lms-longread', version: 1, content: snapshot.content, files });
    validateExchangeContent(manifest);
    exchangeHeader(manifest);
    const readFile: ReadExchangeFile = async (file) => {
      const bytes = await this.readStored(() => this.storage.getObjectBytes(keys.get(file.id)!, file.sizeBytes));
      if (bytes?.length !== file.sizeBytes) throw exchangeError('fileUnavailable');
      return bytes;
    };
    return { manifest, readFile };
  }

  private async readStored<T>(read: () => Promise<T>) {
    try {
      return await read();
    } catch (error) {
      if (error instanceof Error && ['NoSuchKey', 'NotFound'].includes(error.name)) throw exchangeError('fileUnavailable');
      throw error;
    }
  }

  private async addPlacedQuestions(tx: Prisma.TransactionClient, content: ExchangeContent, scope: Parameters<typeof captureExerciseQuestions>[1], organizationId: string) {
    const known = new Map(content.tests.map((test) => [test.id, test]));
    const questionIds = new Set(content.tests.flatMap((test) => test.questions.map(({ id }) => id)));
    const chapters = [content.chapters, ...Object.values(content.settings.languageVersions ?? {}).map((variant) => variant.chapters)].flat();
    const configured = chapters.map(({ title, anchor, hidden, blocks }) => ({
      title, anchor, hidden, blocks: blocks.filter((block) => {
        if (block.type !== 'exercise') return false;
        const parsed = exerciseContentSchema.safeParse(block.content);
        if (!parsed.success) throw exchangeError('invalidContent');
        return parsed.data.questionId !== null && !questionIds.has(parsed.data.questionId);
      }),
    }));
    const captured = await captureExerciseQuestions(tx, scope, organizationId, configured);
    if (captured.reasons.length) throw exchangeError('invalidContent');
    for (const chapter of captured.chapters) {
      for (const block of chapter.blocks) {
        if (!block.question || questionIds.has(block.question.id)) continue;
        const { assessment, ...question } = block.question;
        let test = known.get(assessment.id);
        if (!test) {
          test = { ...assessment, questions: [] };
          known.set(test.id, test);
          content.tests.push(test);
        }
        test.questions.push(question);
        questionIds.add(question.id);
      }
    }
  }

  private async createCopy(manifest: ExchangeManifest, readFile: ReadExchangeFile, actor: Actor, claim?: CodeClaim) {
    validateExchangeContent(manifest);
    const staged: StagedFile[] = [];
    let created: { id: string; title: string };
    try {
      for (const file of manifest.files) {
        const data = await readFile(file);
        if (data.length !== file.sizeBytes) throw exchangeError('invalidFile');
        try {
          await validateLongreadObject(file, async (start, end) => data.subarray(start, end + 1));
        } catch {
          throw exchangeError('invalidFile');
        }
        const newId = file.kind === 'material' ? randomUUID() : `${randomUUID()}.${file.id.split('.').at(-1)}`;
        const key = file.kind === 'material' ? this.storage.createMaterialObjectKey(actor.organizationId, newId)
          : `organizations/${actor.organizationId}/assessment-images/${newId}`;
        staged.push({ ...file, newId, key });
        await this.storage.putVerifiedExchangeObject(key, file.mimeType, data);
      }
      created = await this.prisma.$transaction(async (tx) => {
        await this.drafts.ensureEnabled(actor.organizationId, tx);
        if (claim) {
          const consumed = await tx.longreadExchangeCode.deleteMany({
            where: { longreadId: claim.longreadId, tokenHash: claim.tokenHash, expiresAt: { gt: new Date() },
              longread: { ...this.ownedWhere(claim), organization: { longreadEnabled: true } } },
          });
          if (consumed.count !== 1) throw exchangeError('invalidCode');
        }
        return this.persistCopy(tx, manifest.content, staged, actor);
      }, { timeout: 30_000 });
    } catch (error) {
      for (const file of staged) {
        try {
          await this.storage.deleteObject(file.key);
        } catch (cleanupError) {
          this.logger.error('Could not remove a staged longread exchange file', cleanupError);
        }
      }
      throw error;
    }
    await this.audit.record({
      organizationId: actor.organizationId, actorId: actor.id, action: 'longread.created', targetType: 'longread',
      targetId: created.id, summary: 'Imported a longread',
    });
    return created;
  }

  private async persistCopy(tx: Prisma.TransactionClient, source: ExchangeContent, files: StagedFile[], actor: Actor) {
    const { organizationId } = actor;
    const longreadId = randomUUID();
    const documentId = randomUUID();
    const ids = new Map(source.tests.flatMap((test) => [test.id, ...test.questions.map((question) => question.id)]).map((id) => [id, randomUUID()]));
    const fileIds = new Map(files.map((file) => [file.id, file.newId]));
    const content = copyDocumentContent(source, fileIds, ids);
    const longread = await tx.longread.create({
      data: { id: longreadId, organizationId, title: content.title, slug: `longread-${longreadId}`, createdBy: actor.id },
      select: { id: true, title: true },
    });
    await tx.longreadDocument.create({ data: {
      id: documentId, organizationId, longreadId, schemaVersion: content.schemaVersion, settings: content.settings,
    } });
    const materials = files.filter((file) => file.kind === 'material');
    if (materials.length) await tx.courseMaterial.createMany({ data: materials.map((file) => ({
      id: file.newId, organizationId, longreadDocumentId: documentId, title: file.fileName, slug: `longread-${file.newId}`, kind: 'file',
      fileName: file.fileName, mimeType: file.mimeType, sizeBytes: file.sizeBytes, objectKey: file.key, scanStatus: 'available', scannedAt: new Date(),
    })) });
    try {
      await checkLongreadFiles(tx, documentId, { settings: content.settings, chapters: content.chapters });
    } catch (error) {
      if (error instanceof Error && error.message === 'File does not belong to this longread or has the wrong type') throw exchangeError('invalidFile');
      throw error;
    }
    await tx.longreadChapter.createMany({ data: content.chapters.map(({ id, title, anchor, hidden, cover, background }, order) => ({
      id, title, anchor, hidden, background, cover: cover ?? Prisma.DbNull, documentId, organizationId, order,
    })) });
    const blocks = content.chapters.flatMap((chapter) => chapter.blocks.map(({ content: value, ...block }, order) => ({
      ...block, content: value as Prisma.InputJsonObject, chapterId: chapter.id, organizationId, order,
    })));
    if (blocks.length) await tx.longreadBlock.createMany({ data: blocks });

    for (const { questions, id, ...test } of content.tests) {
      const assessmentId = ids.get(id)!;
      await tx.assessment.create({ data: {
        ...test, id: assessmentId, organizationId, longreadId, createdBy: actor.id,
        slug: `longread-${assessmentId}`, isLongreadExercise: true, availableAfterCourseCompletion: false,
        questions: { create: questions.map((sourceQuestion) => {
          const { options, definition, id: questionId, ...question } = mapQuestionImages(sourceQuestion, (fileId) => fileIds.get(fileId)!);
          return {
            ...question, id: ids.get(questionId)!, organizationId, definition: definition ?? Prisma.DbNull,
            options: { create: options.map(({ text, imageUrl, material, isCorrect, order }) => ({
              text, imageUrl, material, isCorrect, order, organizationId,
            })) },
          };
        }) },
      }, select: { id: true } });
    }
    return longread;
  }
}
