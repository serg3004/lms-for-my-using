import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { Remediation } from '@prisma/client';

import { limitReached } from '../../common/attempt-grants.js';
import { REMEDIAL_DUE_DAYS } from '../../common/remediation.js';
import { PrismaService } from '../../database/prisma.service.js';
import { ChecklistsService } from './checklists.service.js';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Plan 28.11 (1): when every lesson of a mistake has been read, the test is opened again or the check is repeated. */
@Injectable()
export class RemediationRecheckService {
  private readonly logger = new Logger(RemediationRecheckService.name);

  constructor(private readonly prisma: PrismaService, private readonly checklists: ChecklistsService) {}

  async onRead(organizationId: string, userId: string, longreadId: string, now = new Date()) {
    const open = await this.prisma.remediation.findMany({ where: { organizationId, userId, longreadId, readAt: null } });
    if (open.length === 0) return;
    await this.prisma.remediation.updateMany({ where: { organizationId, id: { in: open.map((row) => row.id) } }, data: { readAt: now } });
    for (const sourceId of new Set(open.map((row) => row.sourceId))) {
      try {
        await this.recheck(organizationId, sourceId, now);
      } catch (error) {
        // Reading must not fail because the repeat could not be opened; the lesson stays open and it is tried on the next visit.
        this.logger.error(`Could not open the repeat of ${sourceId}`, error instanceof Error ? error.stack : String(error));
        await this.prisma.remediation.updateMany({ where: { organizationId, sourceId, longreadId }, data: { readAt: null, recheckedAt: null } });
      }
    }
  }

  private async recheck(organizationId: string, sourceId: string, now: Date) {
    const rows = await this.prisma.remediation.findMany({ where: { organizationId, sourceId } });
    const first = rows[0];
    if (!first?.recheck || rows.some((row) => !row.readAt)) return;
    // Claimed once: two lessons finished at the same moment must not repeat the check twice.
    const claim = await this.prisma.remediation.updateMany({ where: { organizationId, sourceId, recheckedAt: null }, data: { recheckedAt: now } });
    if (claim.count === 0) return;
    if (first.assessmentId) await this.retest(first, first.assessmentId);
    else if (first.checklistId) await this.recheckSheet(first, first.checklistId, now);
  }

  private async retest({ organizationId, userId, sourceId }: Remediation, assessmentId: string) {
    const test = await this.prisma.assessment.findFirst({
      where: { id: assessmentId, organizationId, status: 'published', deletedAt: null },
      select: { title: true, maxAttempts: true, createdBy: true },
    });
    const source = await this.prisma.assessmentAttempt.findFirst({ where: { id: sourceId, organizationId }, select: { placementId: true, startedAt: true } });
    if (!test || !source) return;
    const scope = { organizationId, assessmentId, userId, placementId: source.placementId, longreadRevisionId: null, deletedAt: null, countsTowardResults: true };
    // Already passed on another try: there is nothing to repeat.
    if (await this.prisma.assessmentAttempt.count({ where: { ...scope, passed: true, startedAt: { gte: source.startedAt } } })) return;
    if (test.maxAttempts) {
      const used = await this.prisma.assessmentAttempt.count({ where: scope });
      if (await limitReached(this.prisma, used, test.maxAttempts, { organizationId, assessmentId, userId })) {
        await this.prisma.assessmentAttemptGrant.create({ data: { organizationId, assessmentId, userId, grantedBy: test.createdBy ?? userId } });
      }
    }
    await this.notify(organizationId, userId, 'remedial_recheck', `/learn/assessments/${assessmentId}`, { title: test.title });
  }

  private async recheckSheet({ organizationId, userId, sourceId }: Remediation, checklistId: string, now: Date) {
    const [instance, session] = await Promise.all([
      this.prisma.checklistInstance.findFirst({
        where: { id: sourceId, organizationId },
        select: { assignedBy: true, checklist: { select: { title: true, createdBy: true, remedialDueDays: true } } },
      }),
      this.prisma.checklistSession.findFirst({ where: { instanceId: sourceId, organizationId }, select: { observerId: true } }),
    ]);
    if (!instance) return;
    const title = instance.checklist.title;
    // A check led by an observer is repeated by the observer: only they can fill it.
    if (session) {
      await this.notify(organizationId, session.observerId, 'remedial_recheck_observer', '/instructor/checklists/sessions', { title });
      return;
    }
    const dueAt = new Date(now.getTime() + (instance.checklist.remedialDueDays ?? REMEDIAL_DUE_DAYS) * DAY_MS);
    const assignedBy = instance.assignedBy ?? instance.checklist.createdBy ?? userId;
    try {
      await this.checklists.assignChecklist(checklistId, organizationId, { userId, dueAt: dueAt.toISOString() }, assignedBy);
    } catch (error) {
      // Already assigned again, or the sheet or the person is gone: nothing to add.
      if (error instanceof BadRequestException || error instanceof NotFoundException) return;
      throw error;
    }
    await this.notify(organizationId, userId, 'remedial_recheck', '/learn/checklists', { title });
  }

  private async notify(organizationId: string, userId: string, type: string, link: string, data: Record<string, string>) {
    await this.prisma.notification.create({ data: { organizationId, userId, type, link, data } });
  }
}
