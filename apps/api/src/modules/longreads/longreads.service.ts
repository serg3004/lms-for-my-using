import { isDeepStrictEqual } from 'node:util';
import { activeEditorLeases } from './longread-editor-leases.js';
import { longreadBlockSettingsSchema } from '@lms/shared/longread-theme';
import { checkLongreadFiles } from './longread-file-references.js';
import { documentWhere, placementLessons, refKey, refLessonId, type DocRef } from './longread-document-ref.js';
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';

import { PrismaService } from '../../database/prisma.service.js';
import { AuditLogService } from '../audit-log/public.js';
import { collectContentIds, COMPOSITE_BLOCK_TYPES, imageContentSchema, isKnownBlockType, LONGREAD_SCHEMA_VERSION, validateBlockContent } from './longread-blocks.js';
import {
  MAX_BLOCKS_PER_DOCUMENT,
  MAX_CHAPTERS,
  longreadSettingsSchema,
  type LongreadSettings,
  type SaveLongreadInput,
} from './longreads.schemas.js';

type Tx = Prisma.TransactionClient;

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Autosave fires every few seconds; one audit record per document per this window is enough. */
const AUDIT_THROTTLE_MS = 5 * 60 * 1000;

function newAnchor() {
  return `ch-${randomUUID().slice(0, 8)}`;
}

/** Copies JSON content giving every `id` that looks like a UUID a fresh value, so a copy never shares ids with its source. */
export function remapContentIds(value: unknown, idMap: Map<string, string> = new Map()): unknown {
  if (Array.isArray(value)) return value.map((item) => remapContentIds(item, idMap));
  if (typeof value === 'object' && value !== null) {
    const result: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value)) {
      if (key === 'id' && typeof item === 'string' && UUID_PATTERN.test(item)) {
        if (!idMap.has(item)) idMap.set(item, randomUUID());
        result[key] = idMap.get(item);
      } else {
        result[key] = remapContentIds(item, idMap);
      }
    }
    return result;
  }
  return value;
}

@Injectable()
export class LongreadsService {
  private readonly lastAudit = new Map<string, number>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService = new AuditLogService(prisma),
  ) {}

  /** Longread lessons can be created and opened only in organizations where the admin switched the feature on. */
  async isEnabled(organizationId: string, db: Pick<PrismaService, 'organization'> | Tx = this.prisma) {
    const org = await db.organization.findFirst({ where: { id: organizationId }, select: { longreadEnabled: true } });
    return org?.longreadEnabled === true;
  }

  async ensureEnabled(organizationId: string, db: Pick<PrismaService, 'organization'> | Tx = this.prisma) {
    if (!(await this.isEnabled(organizationId, db))) throw new NotFoundException('Not found');
  }

  /**
   * Called by the lessons service inside its transaction: every longread lesson starts with one empty chapter.
   * PR 546: it also gets its own longread (the standalone entity) and the placement in the lesson's course.
   */
  async createForLesson(tx: Tx, organizationId: string, lessonId: string, createdBy: string | null = null) {
    await this.ensureEnabled(organizationId, tx);
    const lesson = await tx.lesson.findUniqueOrThrow({ where: { id: lessonId }, select: { title: true, slug: true, courseId: true, order: true } });
    const taken = await tx.longread.findFirst({ where: { organizationId, slug: lesson.slug }, select: { id: true } });
    const longread = await tx.longread.create({
      data: { organizationId, createdBy, title: lesson.title, slug: taken ? `${lesson.slug}-${lessonId.slice(0, 8)}` : lesson.slug },
      select: { id: true },
    });
    const document = await tx.longreadDocument.create({
      data: { organizationId, lessonId, longreadId: longread.id, schemaVersion: LONGREAD_SCHEMA_VERSION, settings: longreadSettingsSchema.parse({}) },
      select: { id: true },
    });
    await tx.longreadPlacement.create({
      data: { organizationId, longreadId: longread.id, courseId: lesson.courseId, lessonId, order: lesson.order },
    });
    await tx.longreadChapter.create({
      data: { organizationId, documentId: document.id, order: 0, title: 'Глава 1', anchor: newAnchor() },
    });
  }

  /**
   * PR 546 transitional layer: the lesson is still where a course edits a longread's title, order and removal, so the
   * longread and its placement follow it. Lessons that are not longreads are skipped.
   */
  async syncFromLessons(organizationId: string, lessonIds: string[]) {
    if (lessonIds.length === 0) return;
    const lessons = await this.prisma.lesson.findMany({
      where: { id: { in: lessonIds }, organizationId, type: 'longread' },
      select: { id: true, title: true, order: true, deletedAt: true },
    });
    for (const lesson of lessons) {
      const placement = await this.prisma.longreadPlacement.findUnique({ where: { lessonId: lesson.id }, select: { longreadId: true } });
      if (!placement) continue;
      await this.prisma.$transaction([
        this.prisma.longreadPlacement.update({ where: { lessonId: lesson.id }, data: { order: lesson.order, deletedAt: lesson.deletedAt }, select: { id: true } }),
        this.prisma.longread.update({ where: { id: placement.longreadId }, data: { title: lesson.title, deletedAt: lesson.deletedAt }, select: { id: true } }),
      ]);
    }
  }

  async getDraft(ref: DocRef, organizationId: string, db: Tx = this.prisma) {
    await this.ensureEnabled(organizationId, db);
    const document = await db.longreadDocument.findFirst({
      where: documentWhere(ref, organizationId),
      include: {
        longread: { select: { createdBy: true } },
        chapters: { orderBy: { order: 'asc' }, include: { blocks: { orderBy: { order: 'asc' } } } },
      },
    });
    if (!document) throw new NotFoundException('Longread not found');
    // The lesson the files and exercises of the document hang on: the one asked for, otherwise the first course it is used in.
    const lessonId = (await placementLessons(db, organizationId, document.id, refLessonId(ref)))[0]?.lessonId ?? refLessonId(ref);

    return {
      lessonId,
      longreadId: document.longreadId,
      createdBy: document.longread?.createdBy ?? null,
      revision: document.draftRevision,
      schemaVersion: document.schemaVersion,
      settings: { ...longreadSettingsSchema.parse({}), ...(document.settings as object) } as LongreadSettings,
      chapters: document.chapters.map((chapter) => ({
        id: chapter.id,
        title: chapter.title,
        anchor: chapter.anchor,
        hidden: chapter.hidden,
        ...(chapter.cover ? { cover: imageContentSchema.parse(chapter.cover) } : {}),
        ...(chapter.background ? { background: chapter.background } : {}),
        blocks: chapter.blocks.map((block) => ({
          id: block.id,
          type: block.type,
          title: block.title,
          hidden: block.hidden,
          schemaVersion: block.schemaVersion,
          known: isKnownBlockType(block.type),
          content: block.content,
          ...(block.settings ? { settings: longreadBlockSettingsSchema.parse(block.settings) } : {}),
        })),
      })),
    };
  }

  async saveDraft(ref: DocRef, organizationId: string, input: SaveLongreadInput, actorId: string | null) {
    await this.ensureEnabled(organizationId);

    const blockCount = input.chapters.reduce((sum, chapter) => sum + chapter.blocks.length, 0);
    if (blockCount > MAX_BLOCKS_PER_DOCUMENT) throw new BadRequestException(`A longread can hold at most ${MAX_BLOCKS_PER_DOCUMENT} blocks`);

    // Validate every block before touching the database.
    const validated = input.chapters.map((chapter) =>
      chapter.blocks.map((block) => {
        const result = validateBlockContent(block.type, block.content, block.id);
        if (!result.ok) throw new BadRequestException(result.message);
        return result.content;
      }),
    );

    // Every id in the draft (blocks, tabs, columns, nested blocks) is unique: a copy that kept ids would make edits ambiguous.
    const seenIds = new Set<string>();
    for (const chapter of input.chapters) {
      for (const block of chapter.blocks) {
        const nested = (COMPOSITE_BLOCK_TYPES as readonly string[]).includes(block.type) ? collectContentIds(block.content) : [];
        for (const id of [...(block.id ? [block.id] : []), ...nested]) {
          if (seenIds.has(id)) throw new BadRequestException(`Duplicate block id ${id}`);
          seenIds.add(id);
        }
      }
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const document = await tx.longreadDocument.findFirst({
        where: documentWhere(ref, organizationId),
        select: { id: true, draftRevision: true, longreadId: true },
      });
      if (!document) throw new NotFoundException('Longread not found');

      // Atomic compare-and-swap: of two concurrent saves of the same revision only one updates the row.
      const swapped = await tx.longreadDocument.updateMany({
        where: { id: document.id, draftRevision: input.revision },
        data: {
          draftRevision: { increment: 1 },
          ...(input.settings ? { settings: input.settings } : {}),
        },
      });
      if (swapped.count === 0) {
        const current = await tx.longreadDocument.findUnique({ where: { id: document.id }, select: { draftRevision: true } });
        throw new ConflictException({ message: 'Longread was changed by someone else', currentRevision: current?.draftRevision ?? null });
      }

      const locked = await tx.longreadDocument.findUniqueOrThrow({ where: { id: document.id }, select: { editorLeases: true } });
      for (const lease of activeEditorLeases(locked.editorLeases)) {
        if (lease.userId === actorId) continue;
        if (lease.kind === 'chapter') {
          const current = await tx.longreadChapter.findFirst({ where: { id: lease.id, documentId: document.id } });
          if (!current) continue;
          const index = input.chapters.findIndex(({ id }) => id === lease.id);
          const next = input.chapters[index];
          if (next && index === current.order && next.title === current.title && next.hidden === current.hidden
            && (next.cover === undefined || isDeepStrictEqual(next.cover, current.cover))
            && (next.background === undefined || next.background === current.background)) continue;
        } else {
          const current = await tx.longreadBlock.findFirst({ where: { id: lease.id, chapter: { documentId: document.id } } });
          if (!current) continue;
          const chapterIndex = input.chapters.findIndex(({ blocks }) => blocks.some(({ id }) => id === lease.id));
          const chapter = input.chapters[chapterIndex];
          const index = chapter?.blocks.findIndex(({ id }) => id === lease.id) ?? -1;
          const next = chapter?.blocks[index];
          if (next && chapter?.id === current.chapterId && index === current.order
            && next.type === current.type && next.schemaVersion === current.schemaVersion
            && (next.title === undefined || next.title === current.title)
            && (next.hidden === undefined || next.hidden === current.hidden)
            && (next.settings === undefined || isDeepStrictEqual(next.settings, current.settings))
            && isDeepStrictEqual(validated[chapterIndex]?.[index], current.content)) continue;
        }
        throw new ConflictException('Longread content is being edited');
      }

      await checkLongreadFiles(tx, document.id, input);

      const existingChapters = await tx.longreadChapter.findMany({ where: { documentId: document.id }, select: { id: true, anchor: true } });
      const existingBlocks = await tx.longreadBlock.findMany({ where: { organizationId, chapter: { documentId: document.id } }, select: { id: true } });
      const chapterAnchors = new Map(existingChapters.map((chapter) => [chapter.id, chapter.anchor]));
      const blockIds = new Set(existingBlocks.map((block) => block.id));

      const keepChapterIds = new Set<string>();
      const keepBlockIds = new Set<string>();
      for (const chapter of input.chapters) {
        if (chapter.id) {
          if (!chapterAnchors.has(chapter.id)) throw new BadRequestException('Chapter does not belong to this longread');
          if (keepChapterIds.has(chapter.id)) throw new BadRequestException('Duplicate chapter id');
          keepChapterIds.add(chapter.id);
        }
        for (const block of chapter.blocks) {
          if (!block.id) continue;
          if (!blockIds.has(block.id)) throw new BadRequestException('Block does not belong to this longread');
          if (keepBlockIds.has(block.id)) throw new BadRequestException('Duplicate block id');
          keepBlockIds.add(block.id);
        }
      }

      // Blocks go first: a block can move between chapters, so drop what is gone before chapters are removed.
      const dropBlocks = [...blockIds].filter((id) => !keepBlockIds.has(id));
      if (dropBlocks.length) await tx.longreadBlock.deleteMany({ where: { id: { in: dropBlocks }, organizationId } });
      const dropChapters = [...chapterAnchors.keys()].filter((id) => !keepChapterIds.has(id));


      for (const [chapterIndex, chapter] of input.chapters.entries()) {
        let chapterId = chapter.id;
        if (chapterId) {
          await tx.longreadChapter.update({ where: { id: chapterId }, data: { order: chapterIndex, title: chapter.title, hidden: chapter.hidden, ...(chapter.cover !== undefined ? { cover: chapter.cover ?? Prisma.JsonNull } : {}), ...(chapter.background !== undefined ? { background: chapter.background } : {}) } });
        } else {
          const created = await tx.longreadChapter.create({
            data: { organizationId, documentId: document.id, order: chapterIndex, title: chapter.title, hidden: chapter.hidden, anchor: newAnchor(), ...(chapter.cover ? { cover: chapter.cover } : {}), ...(chapter.background ? { background: chapter.background } : {}) },
            select: { id: true },
          });
          chapterId = created.id;
        }
        for (const [blockIndex, block] of chapter.blocks.entries()) {
          const content = validated[chapterIndex]![blockIndex]! as Prisma.InputJsonObject;
          if (block.id) {
            await tx.longreadBlock.update({
              where: { id: block.id },
              data: { chapterId, order: blockIndex, type: block.type, schemaVersion: block.schemaVersion, content,
                ...(block.settings !== undefined ? { settings: block.settings } : {}),
                ...(block.title !== undefined ? { title: block.title } : {}), ...(block.hidden !== undefined ? { hidden: block.hidden } : {}) },
            });
          } else {
            await tx.longreadBlock.create({
              data: { organizationId, chapterId, order: blockIndex, type: block.type, schemaVersion: block.schemaVersion, content, settings: block.settings, title: block.title ?? null, hidden: block.hidden ?? false },
            });
          }
        }
      }
      // Move retained blocks before deleting chapters, whose deletion cascades to their remaining blocks.
      if (dropChapters.length) await tx.longreadChapter.deleteMany({ where: { id: { in: dropChapters }, documentId: document.id } });
      if (document.longreadId) {
        await tx.auditLog.create({ data: {
          organizationId, actorId, action: 'longread.updated', targetType: 'longread', targetId: document.longreadId,
          summary: 'Updated longread draft', metadata: { revision: input.revision + 1, operation: 'saved', chapters: input.chapters.length, blocks: blockCount },
        } });
      }
      return this.getDraft(ref, organizationId, tx);
    });

    if (!result.longreadId) await this.recordUpdated(ref, organizationId, actorId, result.revision, input.chapters.length, blockCount);
    return result;
  }

  /** Deep copy of a chapter (blocks and nested ids included) placed right after the original. */
  async duplicateChapter(ref: DocRef, chapterId: string, organizationId: string, revision: number, actorId: string | null) {
    await this.ensureEnabled(organizationId);

    await this.prisma.$transaction(async (tx) => {
      const document = await tx.longreadDocument.findFirst({
        where: documentWhere(ref, organizationId),
        select: { id: true },
      });
      if (!document) throw new NotFoundException('Longread not found');

      const source = await tx.longreadChapter.findFirst({
        where: { id: chapterId, documentId: document.id },
        include: { blocks: { orderBy: { order: 'asc' } } },
      });
      if (!source) throw new NotFoundException('Chapter not found');

      const chapterCount = await tx.longreadChapter.count({ where: { documentId: document.id } });
      if (chapterCount >= MAX_CHAPTERS) throw new BadRequestException(`A longread can hold at most ${MAX_CHAPTERS} chapters`);

      const swapped = await tx.longreadDocument.updateMany({
        where: { id: document.id, draftRevision: revision },
        data: { draftRevision: { increment: 1 } },
      });
      if (swapped.count === 0) {
        const current = await tx.longreadDocument.findUnique({ where: { id: document.id }, select: { draftRevision: true } });
        throw new ConflictException({ message: 'Longread was changed by someone else', currentRevision: current?.draftRevision ?? null });
      }

      const { editorLeases } = await tx.longreadDocument.findUniqueOrThrow({ where: { id: document.id }, select: { editorLeases: true } });
      const lockedChapterIds = activeEditorLeases(editorLeases).filter(({ kind, userId }) => kind === 'chapter' && userId !== actorId).map(({ id }) => id);
      if (lockedChapterIds.length && await tx.longreadChapter.count({ where: { id: { in: lockedChapterIds }, documentId: document.id, order: { gt: source.order } } })) {
        throw new ConflictException('Longread content is being edited');
      }
      await tx.longreadChapter.updateMany({ where: { documentId: document.id, order: { gt: source.order } }, data: { order: { increment: 1 } } });
      const copy = await tx.longreadChapter.create({
        data: {
          organizationId,
          documentId: document.id,
          order: source.order + 1,
          title: `${source.title} (копия)`.slice(0, 200),
          hidden: source.hidden,
          ...(source.cover ? { cover: source.cover } : {}),
          ...(source.background ? { background: source.background } : {}),
          anchor: newAnchor(),
        },
        select: { id: true },
      });
      for (const block of source.blocks) {
        await tx.longreadBlock.create({
          data: {
            organizationId,
            chapterId: copy.id,
            order: block.order,
            type: block.type,
            title: block.title,
            hidden: block.hidden,
            schemaVersion: block.schemaVersion,
            ...(block.settings ? { settings: block.settings } : {}),
            content: remapContentIds(block.content) as Prisma.InputJsonObject,
          },
        });
      }
    });

    this.lastAudit.delete(refKey(ref));
    await this.recordUpdated(ref, organizationId, actorId, revision + 1, null, null, 'chapter_duplicated');
    return this.getDraft(ref, organizationId);
  }

  private async recordUpdated(
    ref: DocRef,
    organizationId: string,
    actorId: string | null,
    revision: number,
    chapters: number | null,
    blocks: number | null,
    operation = 'saved',
  ) {
    const now = Date.now();
    const key = refKey(ref);
    const last = this.lastAudit.get(key);
    if (last !== undefined && now - last < AUDIT_THROTTLE_MS) return;
    this.lastAudit.set(key, now);
    await this.auditLog.record({
      organizationId,
      actorId,
      action: 'longread.updated',
      targetType: typeof ref !== 'string' && 'longreadId' in ref ? 'longread' : 'lesson',
      targetId: typeof ref !== 'string' && 'longreadId' in ref ? ref.longreadId : refLessonId(ref)!,
      summary: 'Updated longread draft',
      metadata: { revision, operation, ...(chapters !== null ? { chapters, blocks } : {}) },
    });
  }
}
