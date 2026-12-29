import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { PrismaService } from '../../database/prisma.service.js';
import { rolePolicies } from '../auth/public.js';
import { resolveBulkRecipients } from './checklist-bulk-recipients.js';
import { isScheduleDue, localMoment, nextRunDate, type ScheduleRule } from './checklist-schedule-time.js';
import type { SaveChecklistScheduleInput } from './checklist-schedule.schemas.js';
import { ChecklistsService } from './checklists.service.js';
import type { BulkAssignChecklistInput } from './checklists.schemas.js';

type Row = Prisma.ChecklistScheduleGetPayload<Record<string, never>>;
type Targets = BulkAssignChecklistInput['targets'];
const HOUR_MS = 60 * 60 * 1000;

/** Plan 28.11 (7): a checklist assigns itself on its days, to the same people, with a term. */
@Injectable()
export class ChecklistSchedulesService {
  private readonly logger = new Logger(ChecklistSchedulesService.name);

  constructor(private readonly prisma: PrismaService, private readonly checklists: ChecklistsService) {}

  async get(organizationId: string, checklistId: string, now = new Date()) {
    const row = await this.prisma.checklistSchedule.findFirst({ where: { organizationId, checklistId } });
    return { schedule: row ? await this.present(row, now) : null };
  }

  async save(organizationId: string, checklistId: string, input: SaveChecklistScheduleInput, actor: { id: string; roles: string[] }, now = new Date()) {
    // Refused right here, not silently on the day of the run: people of this organization, and a manager's own groups.
    await resolveBulkRecipients(this.prisma, organizationId, input.targets, actor.id, actor.roles);
    const existing = await this.prisma.checklistSchedule.findFirst({ where: { organizationId, checklistId }, select: { lastRunOn: true } });
    const local = localMoment(now, input.timezone);
    // A time that has already passed today waits for the next day instead of firing at once.
    const lastRunOn = existing?.lastRunOn === local.date || local.time >= input.time ? local.date : existing?.lastRunOn ?? null;
    const data = { ...input, targets: input.targets as Prisma.InputJsonValue, createdById: actor.id, lastRunOn, lastFailed: false };
    const row = await this.prisma.checklistSchedule.upsert({
      where: { checklistId }, create: { ...data, organizationId, checklistId }, update: data,
    });
    return { schedule: await this.present(row, now) };
  }

  async remove(organizationId: string, checklistId: string) {
    await this.prisma.checklistSchedule.deleteMany({ where: { organizationId, checklistId } });
  }

  /** Every schedule whose day and time have come. Safe on several servers: a day is claimed once. */
  async runDue(now = new Date()) {
    const rows = await this.prisma.checklistSchedule.findMany({
      where: { active: true, checklist: { status: 'published', deletedAt: null } }, orderBy: { id: 'asc' },
    });
    let created = 0;
    for (const row of rows) {
      if (!isScheduleDue(row as ScheduleRule, now)) continue;
      const today = localMoment(now, row.timezone).date;
      const claimed = await this.prisma.checklistSchedule.updateMany({
        where: { id: row.id, organizationId: row.organizationId, OR: [{ lastRunOn: null }, { lastRunOn: { not: today } }] },
        data: { lastRunOn: today, lastRunAt: now },
      });
      if (claimed.count === 1) created += await this.run(row, now);
    }
    return created;
  }

  private async run(row: Row, now: Date) {
    const where = { id: row.id, organizationId: row.organizationId };
    try {
      const author = await this.prisma.user.findFirst({
        where: { id: row.createdById, organizationId: row.organizationId, status: 'active', deletedAt: null }, select: { id: true },
      });
      const memberships = author ? await this.prisma.membership.findMany({ where: { userId: author.id, organizationId: row.organizationId }, select: { role: true } }) : [];
      const roles = memberships.map((membership) => membership.role as string);
      if (!roles.some((role) => (rolePolicies.checklistInstancesCreate as readonly string[]).includes(role))) {
        throw new Error('The author of the schedule may no longer assign checklists');
      }
      const startedAt = new Date();
      const result = await this.checklists.bulkAssignChecklist(row.checklistId, row.organizationId, {
        targets: await this.stillHere(row.organizationId, row.targets as unknown as Targets),
        dueAt: new Date(now.getTime() + row.dueHours * HOUR_MS).toISOString(),
      }, row.createdById, roles);
      if (result.created > 0) await this.notify(row, startedAt);
      await this.prisma.checklistSchedule.updateMany({ where, data: { lastCreated: result.created, lastFailed: false } });
      return result.created;
    } catch (error) {
      this.logger.warn(`Schedule ${row.id} did not run: ${error instanceof Error ? error.message : String(error)}`);
      await this.prisma.checklistSchedule.updateMany({ where, data: { lastCreated: 0, lastFailed: true } });
      return 0;
    }
  }

  /** People and groups that left since the schedule was saved are passed over, not a reason to assign to nobody. */
  private async stillHere(organizationId: string, targets: Targets) {
    const ids = (type: 'user' | 'group') => targets.flatMap((target) => (target.type === type ? [target.id] : []));
    const live = { organizationId, deletedAt: null, status: 'active' as const };
    const [users, groups] = await Promise.all([
      this.prisma.user.findMany({ where: { ...live, id: { in: ids('user') } }, select: { id: true } }),
      this.prisma.group.findMany({ where: { ...live, id: { in: ids('group') } }, select: { id: true } }),
    ]);
    const found = new Set([...users, ...groups].map((entry) => entry.id));
    return targets.filter((target) => target.type === 'manager_team' || found.has(target.id));
  }

  private async notify(row: Row, since: Date) {
    const instances = await this.prisma.checklistInstance.findMany({
      where: { organizationId: row.organizationId, checklistId: row.checklistId, assignedBy: row.createdById, createdAt: { gte: since }, deletedAt: null },
      select: { userId: true, checklist: { select: { title: true } } },
    });
    await this.prisma.notification.createMany({ data: instances.map((instance) => ({
      organizationId: row.organizationId, userId: instance.userId, type: 'checklist_scheduled', link: '/learn/checklists',
      data: { checklistTitle: instance.checklist.title },
    })) });
  }

  /** With the names of who it assigns to: the screen shows people, not ids. */
  private async present(row: Row, now: Date) {
    const targets = row.targets as unknown as Targets;
    const ids = (type: 'user' | 'group') => targets.flatMap((target) => (target.type === type ? [target.id] : []));
    const [users, groups] = await Promise.all([
      this.prisma.user.findMany({ where: { organizationId: row.organizationId, id: { in: ids('user') } }, select: { id: true, firstName: true, lastName: true } }),
      this.prisma.group.findMany({ where: { organizationId: row.organizationId, id: { in: ids('group') } }, select: { id: true, name: true } }),
    ]);
    const names = new Map([...users.map((user) => [user.id, `${user.firstName} ${user.lastName}`.trim()] as const), ...groups.map((group) => [group.id, group.name] as const)]);
    return {
      active: row.active, frequency: row.frequency as 'weekly' | 'monthly', weekdays: row.weekdays, monthDay: row.monthDay,
      time: row.time, timezone: row.timezone, dueHours: row.dueHours,
      targets: targets.map((target) => (target.type === 'manager_team' ? target : { ...target, name: names.get(target.id) ?? null })),
      lastRunAt: row.lastRunAt, lastCreated: row.lastCreated, lastFailed: row.lastFailed,
      nextRunOn: row.active ? nextRunDate(row as ScheduleRule, now) : null,
    };
  }
}
