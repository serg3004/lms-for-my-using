import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';

import { PrismaService } from '../../database/prisma.service.js';
import type { CurrentUser } from '../auth/public.js';
import { childGroups, type SnapshotBlock } from './longread-publish-check.js';
import { LongreadReaderService, type ReadPlace } from './longread-reader.service.js';

type Block = Omit<SnapshotBlock, 'question'>;
type Content = { emojis?: string[] };
type BlockReactions = { counts: Record<string, number>; mine: string | null };

/** The «reaction» blocks of the published longread, also the ones inside tabs, columns and sections. */
const reactionBlocks = (blocks: Block[]): Block[] => blocks.filter((block) => !block.hidden)
  .flatMap((block) => [...(block.type === 'reaction' && block.id ? [block] : []), ...reactionBlocks(childGroups(block).flat())]);

@Injectable()
export class LongreadReactionsService {
  constructor(private readonly prisma: PrismaService, private readonly reader: LongreadReaderService) {}

  /** Who may read the longread may react; the published version says which blocks and emoji exist. */
  private async resolve(target: ReadPlace, actor: CurrentUser) {
    const snapshot = await this.reader.snapshot(target, actor);
    const lessonId = typeof target === 'string' ? target : 'lessonId' in target ? target.lessonId : null;
    const placement = lessonId ? await this.prisma.longreadPlacement.findFirst({
      where: { organizationId: actor.organizationId, lessonId, deletedAt: null, longread: { deletedAt: null } },
      select: { courseId: true, longreadId: true },
    }) : null;
    const longreadId = placement?.longreadId ?? (typeof target === 'object' && 'longreadId' in target ? target.longreadId : null);
    if (!longreadId) throw new NotFoundException('Longread not found');
    const blocks = snapshot.chapters.flatMap((chapter) => reactionBlocks(chapter.blocks as Block[]));
    return { longreadId, place: placement?.courseId ?? 'standalone', blocks };
  }

  private async totals(longreadId: string, place: string, userId: string, blockIds: string[]) {
    const where = { longreadId, place, blockId: { in: blockIds } };
    const [counted, own] = await Promise.all([
      this.prisma.longreadReaction.groupBy({ by: ['blockId', 'emoji'], where, _count: { _all: true } }),
      this.prisma.longreadReaction.findMany({ where: { ...where, userId }, select: { blockId: true, emoji: true } }),
    ]);
    const result: Record<string, BlockReactions> = Object.fromEntries(blockIds.map((id) => [id, { counts: {}, mine: null }]));
    for (const row of counted) result[row.blockId]!.counts[row.emoji] = row._count._all;
    for (const row of own) result[row.blockId]!.mine = row.emoji;
    return result;
  }

  async list(target: ReadPlace, actor: CurrentUser) {
    const { longreadId, place, blocks } = await this.resolve(target, actor);
    return this.totals(longreadId, place, actor.id, blocks.map((block) => block.id!));
  }

  /** One emoji per person per block: a new one replaces the old, `null` takes it back. */
  async react(target: ReadPlace, actor: CurrentUser, blockId: string, emoji: string | null) {
    const { longreadId, place, blocks } = await this.resolve(target, actor);
    const block = blocks.find((item) => item.id === blockId);
    if (!block) throw new NotFoundException('Reaction block not found');
    const key = { longreadId, place, blockId, userId: actor.id };
    if (emoji === null) {
      await this.prisma.longreadReaction.deleteMany({ where: key });
    } else {
      if (!(block.content as Content).emojis?.includes(emoji)) throw new BadRequestException('This emoji is not offered here');
      await this.prisma.longreadReaction.upsert({ where: { longreadId_place_blockId_userId: key }, create: { ...key, emoji }, update: { emoji } });
    }
    return (await this.totals(longreadId, place, actor.id, [blockId]))[blockId]!;
  }
}
