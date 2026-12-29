import { createHash, randomUUID } from 'node:crypto';

import { learningHistorySchema } from '@lms/shared/longread-progress';
import { ConflictException, ForbiddenException, Injectable, NotFoundException, type OnModuleInit } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { z } from 'zod';

import { PrismaService } from '../../database/prisma.service.js';
import { isOrgWideGrant, type CurrentUser } from '../auth/public.js';
import { BackgroundJobsService } from '../background-jobs/public.js';
import { CourseAccessPolicy } from '../course-access/public.js';
import { isManagerTeamScoped, ManagerTeamScope } from '../manager-team-scope/public.js';
import { LongreadEntityService } from './longread-entity.service.js';
import type { feedbackChapter, feedbackInput, feedbackListQuery, interactionBatch } from './longread-interactions.schemas.js';
import { visibleMetricBlocks, type MetricBlock } from './longread-metric-block.js';
import { LongreadReaderService, type ReadPlace } from './longread-reader.service.js';

const dayMs = 86_400_000;
const retentionDays = 365;
const sessionDays = 30;
const idleMs = 30 * 60_000;
const pageSize = 25;
const job = 'longreads.interactions-cleanup';
const ownFeedback = { id: true, rating: true, question: true, reply: true } as const;
const eventTypes: Record<string, string[]> = {
  clicked: ['accordion', 'tabs', 'exercise', 'gallery', 'beforeafter', 'linkpreview', 'video', 'embed', 'audio'],
  flipped: ['flashcards'],
  marker: ['markedimage'],
  step: ['stepsimage', 'continue', 'dialogue', 'image', 'scenario'],
  animation: ['animation', 'image', 'character'],
};
const interactiveTypes = new Set(Object.values(eventTypes).flat());

export function isMetricInteractive(block: MetricBlock) {
  if (block.type === 'image') return Boolean((block.content as { motion?: unknown } | null)?.motion);
  return interactiveTypes.has(block.type);
}

@Injectable()
export class LongreadInteractionsService implements OnModuleInit {
  private readonly teams = new ManagerTeamScope();

  constructor(
    private readonly prisma: PrismaService,
    private readonly reader: LongreadReaderService,
    private readonly entities: LongreadEntityService,
    private readonly courses: CourseAccessPolicy,
    private readonly jobs: BackgroundJobsService,
  ) {}

  onModuleInit() {
    this.jobs.registerHandler(job, async () => { await this.cleanup(); });
    this.jobs.registerRecurring(job, {}, { schedulerId: 'longread-interactions-cleanup-v1', everyMs: dayMs, attempts: 3, backoffMs: 1000 });
  }

  async cleanup(now = new Date()) {
    const cutoff = new Date(now.getTime() - retentionDays * dayMs);
    await this.prisma.$transaction([
      this.prisma.longreadInteractionTotal.deleteMany({ where: { day: { lt: cutoff } } }),
      this.prisma.longreadInteractionSession.deleteMany({ where: { updatedAt: { lt: new Date(now.getTime() - sessionDays * dayMs) } } }),
      this.prisma.$executeRaw`
        WITH expired AS (
          DELETE FROM longread_chapter_feedback WHERE updated_at < ${cutoff}
          RETURNING question_notice, reply_notice
        )
        DELETE FROM notifications n USING expired f WHERE n.id IN (f.question_notice, f.reply_notice)
      `,
      this.prisma.$executeRaw`
        DELETE FROM notifications n WHERE n.created_at < ${cutoff}
          AND n.type IN ('longread_feedback_question', 'longread_feedback_reply')
          AND NOT EXISTS (
            SELECT 1 FROM longread_chapter_feedback f WHERE n.id IN (f.question_notice, f.reply_notice)
          )
      `,
    ]);
  }

  private async context(target: ReadPlace, actor: CurrentUser, input: z.output<typeof feedbackChapter>) {
    const snapshot = await this.reader.snapshot(target, actor);
    const chapter = snapshot.chapters.find((item) => item.anchor === input.chapter);
    if (!chapter || snapshot.version !== input.version) throw new NotFoundException('Longread chapter not found');
    const { id: userId, organizationId } = actor;
    const lessonId = typeof target === 'string' ? target : 'lessonId' in target ? target.lessonId : null;
    const placement = lessonId ? await this.prisma.longreadPlacement.findFirst({
      where: { organizationId, lessonId, deletedAt: null, longread: { deletedAt: null } },
      select: { courseId: true, longreadId: true },
    }) : null;
    const longreadId = placement?.longreadId ?? (typeof target === 'object' && 'longreadId' in target ? target.longreadId : null);
    if (!longreadId) throw new NotFoundException('Longread not found');
    const place = placement?.courseId ?? 'standalone';
    const state = lessonId
      ? await this.prisma.progress.findFirst({ where: { organizationId, lessonId, userId, deletedAt: null }, select: { longreadReadingState: true, status: true } })
      : await this.prisma.longreadReading.findFirst({ where: { organizationId, longreadId, userId }, select: { longreadReadingState: true, status: true } });
    const history = learningHistorySchema.safeParse((state?.longreadReadingState as { learning?: unknown } | null)?.learning);
    if (!history.success || !history.data[String(input.version)]?.chapters[input.chapter]?.enteredAt) {
      throw new NotFoundException('Longread chapter not found');
    }
    return { longreadId, place, chapter, lessonId, completed: state?.status === 'completed' };
  }

  async record(target: ReadPlace, actor: CurrentUser, input: z.output<typeof interactionBatch>) {
    const { longreadId, place, chapter, completed } = await this.context(target, actor, input);
    const blocks = new Map(visibleMetricBlocks(chapter).map((block) => [block.metricId ?? block.id, block]));
    const validEvents = input.events.filter(({ blockId, event }) => {
      const block = blocks.get(blockId);
      return block && (event === 'opened' || (isMetricInteractive(block) && eventTypes[event]?.includes(block.type)));
    });
    const groups = await this.prisma.groupMember.findMany({
      where: { userId: actor.id, organizationId: actor.organizationId, deletedAt: null, group: { status: 'active', deletedAt: null } },
      select: { groupId: true }, orderBy: { groupId: 'asc' },
    });
    const groupIds = groups.map(({ groupId }) => groupId);
    const groupsKey = createHash('sha256').update(groupIds.join(',')).digest('hex');
    const language = input.language ?? '';
    const now = new Date();
    const day = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const lastBlock = input.lastBlock && blocks.has(input.lastBlock) ? input.lastBlock : null;
    const totals = new Map<string, { blockId: string; event: string; count: number }>();
    for (const event of validEvents) {
      const key = `${event.blockId}:${event.event}`;
      totals.set(key, { ...event, count: Math.min(100, (totals.get(key)?.count ?? 0) + event.count) });
    }
    if (input.seconds) totals.set('seconds', { blockId: '', event: 'seconds', count: input.seconds });

    // Acquire shared counter row locks in the same order for concurrent batches.
    const ordered = [...totals].sort(([first], [second]) => first.localeCompare(second));
    await this.prisma.$transaction(async (tx) => {
      const changed = await tx.$executeRaw`
        INSERT INTO longread_interaction_sessions
          (longread_id, place, token, sequence, group_ids, language, chapter, block_id, completed, updated_at)
        VALUES (${longreadId}::uuid, ${place}, ${input.token}::uuid, ${input.sequence},
          ${`{${groupIds.join(',')}}`}::uuid[], ${language}, ${chapter.anchor}, ${lastBlock}::uuid, ${completed}, ${now})
        ON CONFLICT (longread_id, place, token) DO UPDATE SET
          sequence = EXCLUDED.sequence, group_ids = EXCLUDED.group_ids, language = EXCLUDED.language,
          chapter = EXCLUDED.chapter, block_id = EXCLUDED.block_id, completed = EXCLUDED.completed, updated_at = EXCLUDED.updated_at
        WHERE longread_interaction_sessions.sequence < EXCLUDED.sequence
      `;
      if (!changed || !totals.size) return;
      await tx.$executeRaw`
        INSERT INTO longread_interaction_totals (longread_id, place, day, groups_key, group_ids, language, chapter, block_id, event, total)
        VALUES ${Prisma.join(ordered.map(([, { blockId, event, count }]) => Prisma.sql`
          (${longreadId}::uuid, ${place}, ${day}::date, ${groupsKey}, ${`{${groupIds.join(',')}}`}::uuid[], ${language}, ${chapter.anchor}, ${blockId}, ${event}, ${count})
        `))}
        ON CONFLICT (longread_id, place, day, groups_key, language, chapter, block_id, event)
        DO UPDATE SET total = longread_interaction_totals.total + EXCLUDED.total
      `;
    });
  }

  async metrics(longreadId: string, actor: Pick<CurrentUser, 'id' | 'organizationId' | 'roles'>, places: string[], language?: string) {
    const groupIds = isManagerTeamScoped(actor)
      ? (await this.prisma.group.findMany({ where: this.teams.group(actor), select: { id: true } })).map(({ id }) => id)
      : undefined;
    if (groupIds?.length === 0) return { totals: [], exits: [] };
    const where = { longreadId, place: { in: places }, language, ...(groupIds && { groupIds: { hasSome: groupIds } }) };
    const [totals, exits] = await Promise.all([
      this.prisma.longreadInteractionTotal.groupBy({ by: ['chapter', 'blockId', 'event'], where, _sum: { total: true } }),
      this.prisma.longreadInteractionSession.groupBy({
        by: ['chapter', 'blockId'], where: {
          ...where, blockId: { not: null }, completed: false,
          updatedAt: { lt: new Date(Date.now() - idleMs), gte: new Date(Date.now() - sessionDays * dayMs) },
        }, _count: { _all: true },
      }),
    ]);
    return { totals, exits };
  }

  async mine(target: ReadPlace, actor: CurrentUser, input: z.output<typeof feedbackChapter>) {
    const { longreadId, place, chapter } = await this.context(target, actor, input);
    return this.prisma.longreadChapterFeedback.findUnique({
      where: { longreadId_place_chapter_userId: { longreadId, place, chapter: chapter.anchor, userId: actor.id } }, select: ownFeedback,
    });
  }

  async saveFeedback(target: ReadPlace, actor: CurrentUser, input: z.output<typeof feedbackInput>) {
    const { longreadId, place, chapter } = await this.context(target, actor, input);
    const key = { longreadId, place, chapter: chapter.anchor, userId: actor.id };
    return this.prisma.$transaction(async (tx) => {
      const row = await tx.longreadChapterFeedback.upsert({
        where: { longreadId_place_chapter_userId: key },
        create: { ...key, rating: input.rating, language: input.language ?? '' },
        update: { rating: input.rating, language: input.language ?? '' },
        select: ownFeedback,
      });
      if (!input.question || row.question === input.question) return row;
      if (row.question) throw new ConflictException('A question has already been sent');
      const longread = await tx.longread.findUniqueOrThrow({
        where: { id: longreadId }, select: { title: true, creator: { select: { id: true, status: true, deletedAt: true, memberships: { where: { organizationId: actor.organizationId }, select: { role: true } } } } },
      });
      const creator = longread.creator;
      const roles = creator?.memberships.map(({ role }) => role) ?? [];
      const author = creator?.deletedAt === null && creator.status === 'active' && roles.some((role) => role === 'admin' || role === 'instructor')
        ? creator
        : await tx.user.findFirst({
          where: { organizationId: actor.organizationId, status: 'active', deletedAt: null, memberships: { some: { organizationId: actor.organizationId, role: 'admin' } } },
          orderBy: { id: 'asc' }, select: { id: true },
        });
      const authorArea = author?.id === creator?.id && !roles.includes('admin') ? 'instructor' : 'admin';
      const notificationId = author ? randomUUID() : null;
      if (notificationId && author) await tx.notification.create({
        data: {
          id: notificationId, organizationId: actor.organizationId, userId: author.id, type: 'longread_feedback_question',
          data: { longreadTitle: longread.title, question: input.question },
          link: `/${authorArea}/longreads/${longreadId}/analytics#feedback`,
        },
      });
      return tx.longreadChapterFeedback.update({ where: { id: row.id }, data: { question: input.question, questionNotice: notificationId }, select: ownFeedback });
    });
  }

  private async authorWhere(longreadId: string, actor: CurrentUser, place: string, language?: string): Promise<Prisma.LongreadChapterFeedbackWhereInput> {
    if (!actor.roles.includes('admin') && !actor.roles.includes('instructor') && !isOrgWideGrant(actor)) throw new ForbiddenException();
    await this.entities.assertAuthor(longreadId, actor);
    const course = this.courses.courseWhere(actor);
    const placements = place === 'standalone' ? [] : await this.prisma.longreadPlacement.findMany({
      where: { longreadId, organizationId: actor.organizationId, deletedAt: null, lesson: { deletedAt: null }, course, ...(place !== 'all' && { courseId: place }) },
      select: { courseId: true },
    });
    const places = placements.map(({ courseId }) => courseId);
    if (place === 'all' || place === 'standalone') places.push('standalone');
    return { longreadId, place: { in: places }, language, user: { deletedAt: null, ...this.teams.user(actor) } };
  }

  async feedback(longreadId: string, actor: CurrentUser, query: z.output<typeof feedbackListQuery>) {
    const where = await this.authorWhere(longreadId, actor, query.place, query.language);
    const [items, total] = await Promise.all([
      this.prisma.longreadChapterFeedback.findMany({
        where, orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }], skip: (query.page - 1) * pageSize, take: pageSize,
        select: { ...ownFeedback, chapter: true, place: true, user: { select: { firstName: true, lastName: true } } },
      }),
      this.prisma.longreadChapterFeedback.count({ where }),
    ]);
    return { items, total, perPage: pageSize, page: query.page };
  }

  async reply(longreadId: string, id: string, actor: CurrentUser, reply: string) {
    const where = await this.authorWhere(longreadId, actor, 'all');
    return this.prisma.$transaction(async (tx) => {
      const item = await tx.longreadChapterFeedback.findFirst({
        where: { ...where, id, question: { not: null } }, include: { longread: { select: { title: true } } },
      });
      if (!item) throw new NotFoundException('Longread question not found');
      const notificationId = randomUUID();
      const changed = await tx.longreadChapterFeedback.updateMany({ where: { id, reply: null }, data: { reply, replyNotice: notificationId } });
      if (!changed.count) {
        const current = await tx.longreadChapterFeedback.findUniqueOrThrow({ where: { id }, select: { reply: true } });
        if (current.reply === reply) return;
        throw new ConflictException('The author has already replied');
      }
      const placement = item.place === 'standalone' ? null : await tx.longreadPlacement.findFirst({
        where: { longreadId, courseId: item.place, deletedAt: null }, select: { lessonId: true },
      });
      const href = placement ? `/learn/lessons/${placement.lessonId}` : `/learn/longreads/${longreadId}`;
      await tx.notification.create({
        data: {
          id: notificationId, organizationId: actor.organizationId, userId: item.userId, type: 'longread_feedback_reply',
          data: { longreadTitle: item.longread.title, reply }, link: `${href}?feedback=1#chapter=${encodeURIComponent(item.chapter)}`,
        },
      });
    });
  }
}
