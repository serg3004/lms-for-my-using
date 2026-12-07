import { BadRequestException, ConflictException, Injectable, NotFoundException, StreamableFile } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { longreadLanguageSchema } from '@lms/shared/longread-translations';
import { PrismaService } from '../../database/prisma.service.js';
import { CourseMaterialsService, MaterialMalwareScanService, MaterialMultipartUploadService } from '../course-materials/public.js';
import { UploadService, collectFileIds, isLongreadImage, isLongreadAudio, isLongreadVideo, isLongreadFont, validateBufferedLongreadFile, repairUploadedFileName, validateLongreadFileMetadata } from '../upload/public.js';
import type { CurrentUser } from '../auth/public.js';
import { LongreadsService } from './longreads.service.js';
import { documentWhere, placementLessons, refLessonId, type DocRef } from './longread-document-ref.js';
import { LongreadReaderService, type ReadPlace } from './longread-reader.service.js';
import { isAnimatedLongreadImage } from './longread-image-animation.js';

export const createLongreadFilesSchema = z.object({ files: z.array(z.object({ fileName: z.string().min(1).max(255), mimeType: z.string().min(1), sizeBytes: z.number().int().positive() }).strict()).min(1).max(20) }).strict();
export const offlineFileQuerySchema = z.object({
  version: z.coerce.number().int().positive(),
  chapter: z.string().regex(/^[A-Za-z0-9_-]{1,120}$/),
  language: longreadLanguageSchema.optional(),
}).strict();
const descriptor = { id: true, fileName: true, mimeType: true, sizeBytes: true, scanStatus: true, scanReason: true } as const;

@Injectable()
export class LongreadFilesService {
  private readonly imageAnimation = new Map<string, Promise<boolean>>();
  constructor(private readonly prisma: PrismaService, private readonly drafts: LongreadsService, private readonly reader: LongreadReaderService,
    private readonly storage: UploadService, private readonly materials: CourseMaterialsService, private readonly scanner: MaterialMalwareScanService, private readonly multipart: MaterialMultipartUploadService) {}
  /** The files belong to the document. A course lesson is only recorded on them when there is one (PR 549: not for a longread in no course). */
  private async document(ref: DocRef, organizationId: string) {
    await this.drafts.ensureEnabled(organizationId);
    const doc = await this.prisma.longreadDocument.findFirst({ where: documentWhere(ref, organizationId), select: { id: true } });
    if (!doc) throw new NotFoundException('Longread not found');
    const anchor = (await placementLessons(this.prisma, organizationId, doc.id, refLessonId(ref)))[0];
    return { id: doc.id, lesson: anchor ? { id: anchor.lessonId, courseId: anchor.courseId } : null };
  }
  private async owned(ref: DocRef, fileId: string, organizationId: string) {
    const doc = await this.document(ref, organizationId);
    const file = await this.prisma.courseMaterial.findFirst({ where: { id: fileId, organizationId, longreadDocumentId: doc.id, deletedAt: null } });
    if (!file) throw new NotFoundException('Longread file not found'); return file;
  }
  async create(ref: DocRef, organizationId: string, input: z.infer<typeof createLongreadFilesSchema>) {
    input.files.forEach((file) => validateLongreadFileMetadata(file.fileName, file.mimeType, file.sizeBytes));
    const doc = await this.document(ref, organizationId);
    return this.prisma.$transaction(input.files.map((file) => this.prisma.courseMaterial.create({ data: { ...file, organizationId, courseId: doc.lesson?.courseId ?? null, lessonId: doc.lesson?.id ?? null, longreadDocumentId: doc.id, title: file.fileName, slug: `longread-${randomUUID()}`, kind: 'file', status: 'active' }, select: descriptor })));
  }
  /** PR 635: "choose from uploaded": the pictures of this longread that passed the check, newest first (no files of other longreads). */
  async listImages(ref: DocRef, organizationId: string) {
    const doc = await this.document(ref, organizationId);
    return this.prisma.courseMaterial.findMany({
      where: { organizationId, longreadDocumentId: doc.id, deletedAt: null, status: 'active', scanStatus: 'available', mimeType: { startsWith: 'image/' } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 60, select: descriptor,
    });
  }
  async get(ref: DocRef, fileId: string, organizationId: string) {
    const file = await this.owned(ref, fileId, organizationId);
    return { id: file.id, fileName: file.fileName, mimeType: file.mimeType, sizeBytes: file.sizeBytes, scanStatus: file.scanStatus, scanReason: file.scanReason };
  }
  private async reserve(ref: DocRef, fileId: string, organizationId: string) {
    const file = await this.owned(ref, fileId, organizationId);
    return this.prisma.$transaction(async (tx) => {
      // The same lock as save/publish/cleanup: a newly reserved upload must not be collected as an old orphan.
      await tx.$queryRaw`SELECT id FROM longread_documents WHERE id = ${file.longreadDocumentId}::uuid FOR UPDATE`;
      const reserved = await tx.courseMaterial.updateMany({ where: { id: file.id, scanStatus: null, objectKey: null, quarantineKey: null }, data: { scanStatus: 'pending', scanExpiresAt: new Date(Date.now() + 24 * 3600_000) } });
      if (reserved.count !== 1) throw new ConflictException('Files are immutable; upload a new file to replace this one');
      return file;
    });
  }
  async upload(ref: DocRef, fileId: string, organizationId: string, file: Express.Multer.File) {
    const expected = await this.owned(ref, fileId, organizationId);
    file.originalname = repairUploadedFileName(file.originalname);
    validateBufferedLongreadFile(file);
    if (expected.fileName !== file.originalname || expected.mimeType !== file.mimetype || expected.sizeBytes !== file.size) throw new BadRequestException('Uploaded file differs from declared metadata');
    await this.reserve(ref, fileId, organizationId);
    try {
      const result = await this.storage.uploadMaterialFile(file, organizationId, fileId);
      await this.materials.attachUploadedFile(fileId, organizationId, result); await this.scanner.dispatch(fileId);
    } catch (error) { await this.prisma.courseMaterial.updateMany({ where: { id: fileId, scanStatus: 'pending', quarantineKey: null }, data: { scanStatus: 'rejected', scanReason: 'upload_failed' } }); throw error; }
    return this.get(ref, fileId, organizationId);
  }
  async initiate(ref: DocRef, fileId: string, organizationId: string) {
    const file = await this.reserve(ref, fileId, organizationId);
    try { return await this.multipart.initiate(fileId, organizationId, { fileName: file.fileName!, mimeType: file.mimeType!, sizeBytes: file.sizeBytes! }); }
    catch (error) { await this.prisma.courseMaterial.updateMany({ where: { id: fileId, scanStatus: 'pending', quarantineKey: null }, data: { scanStatus: 'rejected', scanReason: 'upload_failed' } }); throw error; }
  }
  async complete(ref: DocRef, fileId: string, organizationId: string, uploadId: string, input: { parts: { partNumber: number; etag: string }[] }) {
    await this.owned(ref, fileId, organizationId); await this.multipart.complete(fileId, organizationId, uploadId, input);
    return this.get(ref, fileId, organizationId);
  }
  async abort(ref: DocRef, fileId: string, organizationId: string, uploadId: string) {
    await this.owned(ref, fileId, organizationId);
    const result = await this.multipart.abort(fileId, organizationId, uploadId);
    await this.prisma.courseMaterial.updateMany({ where: { id: fileId, scanStatus: 'pending', quarantineKey: null }, data: { scanStatus: 'rejected', scanReason: 'upload_aborted', scanExpiresAt: null } });
    return result;
  }
  /**
   * An author removes an uploaded file that nothing uses: a picture they no longer want, a file stuck in the check, a failed upload.
   * A file used by a saved version stays (409): the reader of that version still needs it. The page being edited may still point to it:
   * the editor drops that link right after the delete, so a stuck or unwanted upload can always be removed.
   */
  async remove(ref: DocRef, fileId: string, organizationId: string) {
    const file = await this.owned(ref, fileId, organizationId);
    const keys = [file.quarantineKey, file.objectKey].filter((key): key is string => Boolean(key));
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM longread_documents WHERE id = ${file.longreadDocumentId}::uuid FOR UPDATE`;
      const doc = await tx.longreadDocument.findUnique({ where: { id: file.longreadDocumentId! }, include: { chapters: { include: { blocks: { select: { content: true } } } }, revisions: { select: { settings: true, snapshot: true } } } });
      if (doc && collectFileIds({ ...doc, chapters: [] }).has(file.id)) throw new ConflictException('The file is used by the longread; it is part of a saved version');
      await tx.courseMaterial.deleteMany({ where: { id: file.id, organizationId, longreadDocumentId: file.longreadDocumentId } });
    });
    await Promise.all(keys.map((key) => this.storage.deleteObject(key).catch(() => undefined)));
    return { id: file.id };
  }
  async url(ref: DocRef, fileId: string, actor: CurrentUser, preview: boolean, version?: number, place: ReadPlace = typeof ref === 'string' ? ref : ref) {
    const file = await this.owned(ref, fileId, actor.organizationId);
    let allowPrint = false;
    if (!preview) {
      const view = await this.reader.read(place, actor);
      if (version !== undefined && version !== view.version || !collectFileIds(view).has(file.id)) throw new NotFoundException('Longread file not found');
      allowPrint = view.settings.allowPrint;
    }
    if (file.status !== 'active' || file.scanStatus !== 'available' || !file.objectKey) throw new NotFoundException('Longread file not found');
    const configuredTtl = Number(process.env['S3_PRESIGNED_TTL_SECONDS'] ?? 300);
    const expiresIn = Number.isFinite(configuredTtl) ? Math.min(300, Math.max(1, Math.floor(configuredTtl))) : 300;
    const inline = isLongreadImage(file.mimeType ?? '') || isLongreadAudio(file.mimeType ?? '') || isLongreadVideo(file.mimeType ?? '') || isLongreadFont(file.mimeType ?? '');
    const [url, animated] = await Promise.all([
      inline ? this.storage.getInlinePresignedUrl(file.objectKey, file.mimeType!, expiresIn) : this.storage.getPresignedUrl(file.objectKey, file.fileName!, expiresIn),
      allowPrint && isLongreadImage(file.mimeType ?? '') ? this.animatedImage(file.objectKey, file.mimeType, file.sizeBytes ?? 0) : undefined,
    ]);
    return { url, expiresIn, fileName: file.fileName, mimeType: file.mimeType, sizeBytes: file.sizeBytes, ...(animated === undefined ? {} : { animated }) };
  }

  async offlineContent(ref: DocRef, fileId: string, actor: CurrentUser, query: z.infer<typeof offlineFileQuerySchema>, place: ReadPlace = ref) {
    const file = await this.owned(ref, fileId, actor.organizationId);
    const { mimeType, sizeBytes, objectKey } = file;
    if (file.status !== 'active' || file.scanStatus !== 'available' || !objectKey || !sizeBytes || !mimeType
      || !(isLongreadImage(mimeType) || isLongreadAudio(mimeType) || isLongreadVideo(mimeType) || isLongreadFont(mimeType) || mimeType === 'application/json')) {
      throw new NotFoundException('Longread file not found');
    }
    const view = await this.reader.read(place, actor, query.chapter, query.language);
    const chapter = view.chapters.find((item) => item.anchor === query.chapter);
    if (view.version !== query.version || !collectFileIds([chapter, view.settings]).has(file.id)) throw new NotFoundException('Longread file not found');
    const stream = await this.storage.getObjectStream(objectKey, sizeBytes);
    return new StreamableFile(stream, { type: mimeType, length: sizeBytes, disposition: 'attachment' });
  }

  private animatedImage(key: string, mime: string | null, size: number) {
    const cached = this.imageAnimation.get(key);
    if (cached) return cached;
    if (this.imageAnimation.size >= 256) this.imageAnimation.delete(this.imageAnimation.keys().next().value!);
    const pending = isAnimatedLongreadImage(mime, size, (start, end) => this.storage.getObjectRange(key, start, end)).catch(() => {
      if (this.imageAnimation.get(key) === pending) this.imageAnimation.delete(key);
      return true;
    });
    this.imageAnimation.set(key, pending);
    return pending;
  }
}
