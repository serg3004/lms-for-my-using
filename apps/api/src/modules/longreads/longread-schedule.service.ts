import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';

import { PrismaService } from '../../database/prisma.service.js';
import { AuditLogService } from '../audit-log/public.js';
import { hasPermission, loadEffectivePermissions } from '../auth/public.js';
import type { CourseScopedUser } from '../course-access/public.js';
import { LongreadEntityService } from './longread-entity.service.js';
import { LongreadVersionsService } from './longread-versions.service.js';

const MAX_DUE_PER_RUN = 20;
const MAX_DELAY_MS = 366 * 24 * 60 * 60 * 1_000;

type Due = { id: string; organizationId: string; longreadId: string | null; draftRevision: number; publishAt: Date | null; publishById: string | null };

/** Publishing a longread at a chosen time: the draft as it is at that moment, on behalf of who planned it. */
@Injectable()
export class LongreadScheduleService {
  private readonly logger = new Logger(LongreadScheduleService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly entities: LongreadEntityService,
    private readonly versions: LongreadVersionsService,
    private readonly auditLog: AuditLogService = new AuditLogService(prisma),
  ) {}

  private async document(longreadId: string, user: CourseScopedUser) {
    await this.entities.assertAuthor(longreadId, user);
    const document = await this.prisma.longreadDocument.findFirst({ where: { longreadId, organizationId: user.organizationId }, select: { id: true, publishAt: true } });
    if (!document) throw new NotFoundException('Longread not found');
    return document;
  }

  async get(longreadId: string, user: CourseScopedUser) {
    const { publishAt } = await this.document(longreadId, user);
    return { publishAt };
  }

  /** Answers with what would stop publishing today, so the author can fix it before the time comes. */
  async set(longreadId: string, user: CourseScopedUser, publishAt: Date, now = new Date()) {
    const document = await this.document(longreadId, user);
    if (publishAt <= now || publishAt.getTime() - now.getTime() > MAX_DELAY_MS) throw new BadRequestException('Choose a time within the coming year');
    await this.prisma.longreadDocument.update({ where: { id: document.id }, data: { publishAt, publishById: user.id } });
    await this.auditLog.record({
      organizationId: user.organizationId, actorId: user.id, action: 'longread.publish_scheduled', targetType: 'longread', targetId: longreadId,
      summary: 'Planned the publishing of a longread', metadata: { publishAt: publishAt.toISOString() },
    });
    const { reasons } = await this.versions.publishCheck({ longreadId }, user.organizationId);
    return { publishAt, reasons };
  }

  async cancel(longreadId: string, user: CourseScopedUser) {
    const document = await this.document(longreadId, user);
    await this.prisma.longreadDocument.update({ where: { id: document.id }, data: { publishAt: null, publishById: null } });
    return { publishAt: null };
  }

  /** Called by the worker process. Returns how many planned publications were carried out. */
  async runDue(now = new Date()): Promise<number> {
    const due = await this.prisma.longreadDocument.findMany({
      where: { publishAt: { lte: now } }, orderBy: { publishAt: 'asc' }, take: MAX_DUE_PER_RUN,
      select: { id: true, organizationId: true, longreadId: true, draftRevision: true, publishAt: true, publishById: true },
    });
    let done = 0;
    for (const row of due) {
      try { if (await this.publish(row)) done += 1; } catch (error) { this.logger.warn('A planned publication failed', error); }
    }
    return done;
  }

  private async publish(row: Due): Promise<boolean> {
    // Only the process that clears the plan carries it out.
    const claimed = await this.prisma.longreadDocument.updateMany({ where: { id: row.id, publishAt: row.publishAt }, data: { publishAt: null, publishById: null } });
    if (!claimed.count || !row.longreadId || !row.publishById) return false;
    const longreadId = row.longreadId;
    const [longread, publisher] = await Promise.all([
      this.prisma.longread.findFirst({ where: { id: longreadId, organizationId: row.organizationId, deletedAt: null, archivedAt: null }, select: { title: true } }),
      this.prisma.user.findFirst({
        where: { id: row.publishById, organizationId: row.organizationId, status: 'active', deletedAt: null },
        select: { id: true, memberships: { where: { organizationId: row.organizationId }, select: { role: true } } },
      }),
    ]);
    if (!longread || !publisher) return false;
    const roles = publisher.memberships.map(({ role }) => role);
    const actor: CourseScopedUser = { id: publisher.id, organizationId: row.organizationId, roles };
    let published = false;
    try {
      // The right to publish is checked again: it may have been taken away since the time was chosen.
      if (!hasPermission(await loadEffectivePermissions(this.prisma, row.organizationId, actor.id), 'longread.edit')) throw new NotFoundException('No longer an author');
      await this.entities.assertAuthor(longreadId, actor);
      await this.versions.publish({ longreadId }, row.organizationId, row.draftRevision, actor.id);
      published = true;
    } catch (error) {
      if (error instanceof ConflictException) {
        const response = error.getResponse();
        // Somebody is editing right now: try again on the next run.
        if (typeof response === 'object' && 'currentRevision' in response) {
          await this.prisma.longreadDocument.updateMany({ where: { id: row.id, publishAt: null }, data: { publishAt: row.publishAt, publishById: row.publishById } });
          return false;
        }
        // Nothing changed since the published version, so there is nothing left to do.
        published = true;
      } else this.logger.warn(`Planned publication of longread ${longreadId} was refused`, error);
    }
    await this.prisma.notification.create({ data: {
      organizationId: row.organizationId, userId: actor.id, type: published ? 'longread_schedule_published' : 'longread_schedule_failed',
      data: { longreadTitle: longread.title }, link: `/${roles.includes('admin') ? 'admin' : 'instructor'}/longreads/${longreadId}`,
    } });
    return published;
  }
}
