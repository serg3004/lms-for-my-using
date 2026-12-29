import { randomUUID } from 'node:crypto';
import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';

import { PrismaService } from '../../database/prisma.service.js';
import { CourseAccessPolicy, type CourseScopedUser } from '../course-access/public.js';
import { collectFileIds, UploadService } from '../upload/public.js';
import { LongreadEntityService } from './longread-entity.service.js';
import { withFreshIds } from './longread-template-content.js';

const MAX_SAVED_BLOCKS = 200;

type SavedContent = { type: string; schemaVersion: number; title: string | null; content: Prisma.JsonObject; settings?: Prisma.JsonObject };
type SavedFile = { id: string; fileName: string; mimeType: string; sizeBytes: number; key: string };

/** The reason travels in `details`, which the editor reads to say what is wrong. */
const refusal = (code: 'BAD_REQUEST' | 'CONFLICT', reason: string, message: string) => ({ message, error: { code, message, details: [{ code: reason, message }] } });

/** A test belongs to one longread, so a block that holds one cannot be carried elsewhere. */
const holdsTest = (value: unknown): boolean => Array.isArray(value) ? value.some(holdsTest)
  : Boolean(value) && typeof value === 'object' && ((value as { type?: unknown }).type === 'exercise' || Object.values(value as object).some(holdsTest));

function withFiles<T>(value: T, ids: Map<string, string>): T {
  const walk = (item: unknown): unknown => {
    if (Array.isArray(item)) return item.map(walk);
    if (!item || typeof item !== 'object') return item;
    return Object.fromEntries(Object.entries(item).map(([key, child]) => [key, key === 'fileId' && typeof child === 'string' ? ids.get(child.toLowerCase()) ?? child : walk(child)]));
  };
  return walk(value) as T;
}

/** Own blocks and sections an author keeps for other longreads, shared by the authors of the organization. */
@Injectable()
export class LongreadSavedBlocksService {
  private readonly logger = new Logger(LongreadSavedBlocksService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly entities: LongreadEntityService,
    private readonly policy: CourseAccessPolicy,
    private readonly storage: UploadService,
  ) {}

  async list(user: CourseScopedUser) {
    const rows = await this.prisma.longreadSavedBlock.findMany({
      where: { organizationId: user.organizationId }, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], take: MAX_SAVED_BLOCKS,
      select: { id: true, name: true, block: true, authorId: true, createdAt: true, author: { select: { firstName: true, lastName: true } } },
    });
    const moderator = !this.policy.isInstructorScoped(user);
    return rows.map(({ block, author, authorId, ...row }) => ({
      ...row,
      type: (block as SavedContent).type,
      author: [author?.firstName, author?.lastName].filter(Boolean).join(' '),
      canDelete: moderator || authorId === user.id,
    }));
  }

  private async removeObjects(keys: string[]) {
    for (const key of keys) {
      try { await this.storage.deleteObject(key); } catch (error) { this.logger.error('Could not remove a saved block file', error); }
    }
  }

  /** The files the block shows, all of them uploaded, checked and stored. */
  private async readyFiles(organizationId: string, documentId: string, ids: string[]) {
    const found = ids.length ? await this.prisma.courseMaterial.findMany({
      where: { id: { in: ids }, organizationId, longreadDocumentId: documentId, deletedAt: null, status: 'active', scanStatus: 'available' },
      select: { id: true, fileName: true, mimeType: true, sizeBytes: true, objectKey: true },
    }) : [];
    if (found.length !== ids.length || found.some((file) => !file.objectKey)) throw new BadRequestException(refusal('BAD_REQUEST', 'longread_saved_block_file', 'A file of this block is not ready yet'));
    return found;
  }

  /** Keeps a block of the draft with its own copies of the files, so later changes of the source do not reach it. */
  async save(user: CourseScopedUser, longreadId: string, input: { blockId: string; name: string }) {
    await this.entities.assertAuthor(longreadId, user);
    const { organizationId } = user;
    if (await this.prisma.longreadSavedBlock.count({ where: { organizationId } }) >= MAX_SAVED_BLOCKS) {
      throw new ConflictException(refusal('CONFLICT', 'longread_saved_blocks_limit', 'Too many saved blocks'));
    }
    const block = await this.prisma.longreadBlock.findFirst({
      where: { id: input.blockId, organizationId, chapter: { document: { longreadId } } },
      select: { type: true, schemaVersion: true, title: true, content: true, settings: true, chapter: { select: { documentId: true } } },
    });
    if (!block) throw new NotFoundException('Block not found');
    if (block.type === 'exercise' || holdsTest(block.content)) throw new BadRequestException(refusal('BAD_REQUEST', 'longread_saved_block_test', 'A block with a test cannot be saved'));
    const stored = block.content as Prisma.JsonObject;
    const saved: SavedContent = {
      type: block.type, schemaVersion: block.schemaVersion, title: block.title,
      content: block.type === 'continue' && stored['mode'] !== 'free' ? { ...stored, mode: 'free' } : stored,
      ...(block.settings ? { settings: block.settings as Prisma.JsonObject } : {}),
    };
    const found = await this.readyFiles(organizationId, block.chapter.documentId, [...collectFileIds(saved)]);
    const id = randomUUID();
    const files: SavedFile[] = [];
    try {
      for (const file of found) {
        const key = await this.storage.copyObject(file.objectKey!, `saved-blocks/organizations/${organizationId}/${id}/${file.id}`);
        files.push({ id: file.id, fileName: file.fileName ?? 'file', mimeType: file.mimeType ?? '', sizeBytes: file.sizeBytes ?? 0, key });
      }
      await this.prisma.longreadSavedBlock.create({ data: { id, organizationId, authorId: user.id, name: input.name, block: saved, files } });
    } catch (error) {
      await this.removeObjects(files.map((file) => file.key));
      throw error;
    }
    return { id };
  }

  /** The block ready to be put into another longread: its files are copied there and every inner id is new. */
  async use(user: CourseScopedUser, longreadId: string, id: string) {
    await this.entities.assertAuthor(longreadId, user);
    const { organizationId } = user;
    const row = await this.prisma.longreadSavedBlock.findFirst({ where: { id, organizationId }, select: { block: true, files: true } });
    const document = row && await this.prisma.longreadDocument.findFirst({ where: { longreadId, organizationId }, select: { id: true } });
    if (!row || !document) throw new NotFoundException('Saved block not found');
    const files = row.files as SavedFile[];
    const ids = new Map<string, string>();
    const copied: string[] = [];
    try {
      const materials: Prisma.CourseMaterialCreateManyInput[] = [];
      for (const file of files) {
        const materialId = randomUUID();
        const objectKey = await this.storage.copyObject(file.key, this.storage.createMaterialObjectKey(organizationId, materialId));
        copied.push(objectKey);
        ids.set(file.id.toLowerCase(), materialId);
        materials.push({
          id: materialId, organizationId, longreadDocumentId: document.id, title: file.fileName, slug: `longread-${materialId}`, kind: 'file',
          fileName: file.fileName, mimeType: file.mimeType, sizeBytes: file.sizeBytes, objectKey, scanStatus: 'available', scannedAt: new Date(),
        });
      }
      if (materials.length) await this.prisma.courseMaterial.createMany({ data: materials });
    } catch (error) {
      await this.removeObjects(copied);
      throw error;
    }
    const saved = row.block as SavedContent;
    return {
      type: saved.type, schemaVersion: saved.schemaVersion, title: saved.title,
      content: withFreshIds(withFiles(saved.content, ids), randomUUID),
      ...(saved.settings ? { settings: withFiles(saved.settings, ids) } : {}),
    };
  }

  async delete(user: CourseScopedUser, id: string) {
    const row = await this.prisma.longreadSavedBlock.findFirst({ where: { id, organizationId: user.organizationId }, select: { authorId: true, files: true } });
    if (!row) throw new NotFoundException('Saved block not found');
    if (row.authorId !== user.id && this.policy.isInstructorScoped(user)) throw new ForbiddenException('Only the author may delete this block');
    await this.prisma.longreadSavedBlock.deleteMany({ where: { id, organizationId: user.organizationId } });
    await this.removeObjects((row.files as SavedFile[]).map((file) => file.key));
    return this.list(user);
  }
}
