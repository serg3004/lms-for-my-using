import { MAX_MARK_NOTE_LENGTH, MAX_READER_MARKS, type LongreadMark, type LongreadMarkInput } from '@lms/shared/longread-progress';
import { ConflictException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { countOutcome, longreadEvents } from '../../common/observability/metrics.js';
import { PrismaService } from '../../database/prisma.service.js';
import type { CurrentUser } from '../auth/public.js';
import { LongreadReaderService, type ReadPlace } from './longread-reader.service.js';

type MarkActor = Pick<CurrentUser, 'id' | 'organizationId' | 'roles'>;
const view = (row: { blockId: string; bookmarked: boolean; color: string | null; note: string | null; updatedAt: Date }): LongreadMark => ({
  blockId: row.blockId, bookmarked: row.bookmarked, color: row.color as LongreadMark['color'], note: row.note, updatedAt: row.updatedAt.toISOString(),
});

/**
 * PR 593: the reader's own bookmarks, notes and highlights. Every query is keyed by the signed-in person, so no route can return another person's
 * marks, whatever their role (a manager and an administrator included). They live in their own table and a progress reset never touches them.
 * The person must be allowed to read the longread in that place; the block id is only a key, so a block that is later removed leaves a mark that
 * is simply not shown.
 */
@Injectable()
export class LongreadMarksService {
  constructor(private readonly prisma: PrismaService, private readonly reader: LongreadReaderService) {}

  async list(place: ReadPlace, actor: MarkActor): Promise<LongreadMark[]> {
    const where = await this.reader.assertReadable(place, actor);
    const rows = await this.prisma.longreadReaderMark.findMany({
      where: { organizationId: actor.organizationId, userId: actor.id, place: where.place }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], take: MAX_READER_MARKS,
    });
    return rows.map(view);
  }

  /** Changes what is given and leaves the rest; a mark with nothing left on it is removed. Returns the mark, or null when it is gone. */
  async save(place: ReadPlace, actor: MarkActor, blockId: string, input: LongreadMarkInput): Promise<LongreadMark | null> {
    return countOutcome(longreadEvents, 'mark_saved', () => this.saveObserved(place, actor, blockId, input));
  }

  private async saveObserved(place: ReadPlace, actor: MarkActor, blockId: string, input: LongreadMarkInput): Promise<LongreadMark | null> {
    const where = await this.reader.assertReadable(place, actor);
    const key = { userId_place_blockId: { userId: actor.id, place: where.place, blockId } };
    const run = () => this.prisma.$transaction(async (tx) => {
      const current = await tx.longreadReaderMark.findUnique({ where: key });
      const next = {
        bookmarked: input.bookmarked ?? current?.bookmarked ?? false,
        color: input.color === undefined ? current?.color ?? null : input.color,
        note: input.note === undefined ? current?.note ?? null : input.note?.trim().slice(0, MAX_MARK_NOTE_LENGTH) || null,
      };
      if (!next.bookmarked && !next.color && !next.note) {
        if (current) await tx.longreadReaderMark.delete({ where: key });
        return null;
      }
      if (!current) {
        const count = await tx.longreadReaderMark.count({ where: { userId: actor.id, place: where.place } });
        if (count >= MAX_READER_MARKS) throw new ConflictException('Too many marks in this longread');
        return view(await tx.longreadReaderMark.create({ data: { organizationId: actor.organizationId, userId: actor.id, place: where.place, blockId, ...next } }));
      }
      return view(await tx.longreadReaderMark.update({ where: key, data: next }));
    });
    try { return await run(); } catch (error) {
      // Two quick taps created the same mark at once: the second one simply changes it.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') return run();
      throw error;
    }
  }

  async remove(place: ReadPlace, actor: MarkActor, blockId: string): Promise<void> {
    const where = await this.reader.assertReadable(place, actor);
    await this.prisma.longreadReaderMark.deleteMany({ where: { userId: actor.id, organizationId: actor.organizationId, place: where.place, blockId } });
  }
}
