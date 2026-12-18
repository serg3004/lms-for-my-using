import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';

import { PrismaService } from '../../database/prisma.service.js';
import { AuditLogService } from '../audit-log/public.js';
import { MAX_EXPORT_ROWS, serializeReportCsv } from '../checklists/public.js';
import type { TeamScopeActor } from '../manager-team-scope/public.js';
import { ProgressReportService } from './progress-report.service.js';
import { REPORT_TEMPLATE_IDS, listTemplates, runTemplate } from './report-catalog.js';
import { nextRunAfter, progressQueryFromConfig, resolvePeriod } from './report-config.js';
import type { ReportLang } from './report-labels.js';
import { reportConfigSchema, type ReportConfig } from './reports.schemas.js';

type Actor = TeamScopeActor & { locale?: string | null };
type Frequency = 'daily' | 'weekly' | 'monthly';
type Cell = string | number;

const HISTORY_LIMIT = 100;

function parseConfig(value: Prisma.JsonValue): ReportConfig {
  return reportConfigSchema.parse(value);
}

/**
 * Stage 27.12: the library of reports of an administrator: ready-made reports and the analysis of progress made on demand,
 * saved under a name, repeated by a timetable, and the history of what was made. The file is never stored: the history
 * keeps what was asked, and "download" makes the report again (so it can never show more than the person may see now).
 */
@Injectable()
export class ReportLibraryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly progress: ProgressReportService,
    private readonly auditLog: AuditLogService = new AuditLogService(prisma),
  ) {}

  templates(lang: ReportLang) {
    return listTemplates(lang);
  }

  /** Makes a report and returns it as a table; nothing is written. */
  async run(actor: Actor, input: { kind: string; config: ReportConfig }, lang: ReportLang, now: Date = new Date()) {
    const { kind, config } = input;
    if (kind === 'progress') return this.progress.table(actor, progressQueryFromConfig(config, now), lang, config.columns);
    if (!REPORT_TEMPLATE_IDS.includes(kind)) throw new BadRequestException('Unknown report');
    const result = await runTemplate({ prisma: this.prisma, progress: this.progress, actor, organizationId: actor.organizationId, config, lang, ...resolvePeriod(config, now) }, kind);
    if (!result) throw new BadRequestException('Unknown report');
    return result;
  }

  /** A download: makes the report, writes it into the history and the audit log, returns the rows for the file. */
  async exportReport(actor: Actor, input: { kind: string; config: ReportConfig; format: 'csv' | 'xlsx' }, lang: ReportLang, trigger: 'manual' | 'schedule' = 'manual', scheduleId?: string, runName?: string) {
    const table = await this.run(actor, input, lang);
    if (table.truncated || table.rows.length > MAX_EXPORT_ROWS) throw new BadRequestException(`The export is limited to ${MAX_EXPORT_ROWS} rows. Narrow the filters.`);
    const rows: Cell[][] = [table.head, ...table.rows];
    await this.prisma.reportRun.create({
      data: {
        organizationId: actor.organizationId, userId: actor.id || null, scheduleId: scheduleId ?? null, name: runName ?? table.title, kind: input.kind,
        config: input.config as Prisma.InputJsonValue, format: input.format, rowCount: table.rows.length, trigger,
      },
    });
    await this.auditLog.record({
      organizationId: actor.organizationId, actorId: actor.id || null, action: 'report.exported', targetType: 'report',
      summary: `Made the report "${input.kind}" (${table.rows.length} rows, ${input.format.toUpperCase()})`,
      metadata: { kind: input.kind, format: input.format, rowCount: table.rows.length, trigger },
    });
    return {
      filename: `report-${input.kind}-${new Date().toISOString().slice(0, 10)}.csv`,
      sheetName: table.title, rows, csv: serializeReportCsv(rows), rowCount: table.rows.length,
    };
  }

  // ---- saved reports (a person sees and changes their own) ----

  async listSaved(actor: Actor) {
    const saved = await this.prisma.savedReport.findMany({ where: { organizationId: actor.organizationId, ownerId: actor.id }, orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }], take: 200 });
    return saved.map((item) => ({ id: item.id, name: item.name, kind: item.kind, config: parseConfig(item.config), updatedAt: item.updatedAt }));
  }

  async createSaved(actor: Actor, input: { name: string; kind: string; config: ReportConfig }) {
    this.assertKind(input.kind);
    const created = await this.prisma.savedReport.create({
      data: { organizationId: actor.organizationId, ownerId: actor.id, name: input.name, kind: input.kind, config: input.config as Prisma.InputJsonValue },
    });
    return { id: created.id, name: created.name, kind: created.kind, config: input.config, updatedAt: created.updatedAt };
  }

  async updateSaved(actor: Actor, id: string, input: { name?: string; config?: ReportConfig }) {
    await this.ownSaved(actor, id);
    const updated = await this.prisma.savedReport.update({
      where: { id },
      data: { ...(input.name ? { name: input.name } : {}), ...(input.config ? { config: input.config as Prisma.InputJsonValue } : {}) },
    });
    return { id: updated.id, name: updated.name, kind: updated.kind, config: parseConfig(updated.config), updatedAt: updated.updatedAt };
  }

  async deleteSaved(actor: Actor, id: string) {
    await this.ownSaved(actor, id);
    await this.prisma.savedReport.delete({ where: { id } });
    return { status: 'deleted' as const };
  }

  // ---- timetables ----

  async listSchedules(actor: Actor) {
    const schedules = await this.prisma.reportSchedule.findMany({ where: { organizationId: actor.organizationId }, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], take: 200 });
    return Promise.all(schedules.map(async (item) => ({ ...(await this.scheduleView(actor.organizationId, item)) })));
  }

  async createSchedule(actor: Actor, input: { name: string; kind: string; config: ReportConfig; frequency: Frequency; format: 'csv' | 'xlsx'; recipientIds: string[]; enabled: boolean }) {
    this.assertKind(input.kind);
    const recipientIds = await this.checkRecipients(actor.organizationId, input.recipientIds);
    const created = await this.prisma.reportSchedule.create({
      data: {
        organizationId: actor.organizationId, ownerId: actor.id, name: input.name, kind: input.kind, config: input.config as Prisma.InputJsonValue,
        frequency: input.frequency, format: input.format, recipientIds, enabled: input.enabled, nextRunAt: nextRunAfter(input.frequency, new Date()),
      },
    });
    await this.auditLog.record({ organizationId: actor.organizationId, actorId: actor.id, action: 'report_schedule.created', targetType: 'report_schedule', targetId: created.id, summary: `Set up the timetable "${input.name}"`, metadata: { kind: input.kind, frequency: input.frequency } });
    return this.scheduleView(actor.organizationId, created);
  }

  async updateSchedule(actor: Actor, id: string, input: { name?: string; config?: ReportConfig; frequency?: Frequency; format?: 'csv' | 'xlsx'; recipientIds?: string[]; enabled?: boolean }) {
    const current = await this.schedule(actor.organizationId, id);
    const frequency = input.frequency ?? (current.frequency as Frequency);
    const recipientIds = input.recipientIds ? await this.checkRecipients(actor.organizationId, input.recipientIds) : undefined;
    const updated = await this.prisma.reportSchedule.update({
      where: { id },
      data: {
        ...(input.name ? { name: input.name } : {}), ...(input.config ? { config: input.config as Prisma.InputJsonValue } : {}),
        ...(input.format ? { format: input.format } : {}), ...(recipientIds ? { recipientIds } : {}),
        ...(input.enabled !== undefined ? { enabled: input.enabled } : {}),
        ...(input.frequency || input.enabled === true ? { frequency, nextRunAt: nextRunAfter(frequency, new Date()) } : {}),
      },
    });
    await this.auditLog.record({ organizationId: actor.organizationId, actorId: actor.id, action: 'report_schedule.updated', targetType: 'report_schedule', targetId: id, summary: `Changed the timetable "${updated.name}"`, metadata: { enabled: updated.enabled, frequency: updated.frequency } });
    return this.scheduleView(actor.organizationId, updated);
  }

  async deleteSchedule(actor: Actor, id: string) {
    const current = await this.schedule(actor.organizationId, id);
    await this.prisma.reportSchedule.delete({ where: { id } });
    await this.auditLog.record({ organizationId: actor.organizationId, actorId: actor.id, action: 'report_schedule.deleted', targetType: 'report_schedule', targetId: id, summary: `Removed the timetable "${current.name}"` });
    return { status: 'deleted' as const };
  }

  /** "Run now": makes the report as the timetable would and tells its recipients. */
  async runScheduleNow(actor: Actor, id: string, lang: ReportLang) {
    const schedule = await this.schedule(actor.organizationId, id);
    const result = await this.execute(actor, schedule, lang, new Date());
    return { status: 'sent' as const, rowCount: result.rowCount };
  }

  /** The worker calls this every hour: runs every enabled timetable whose moment has come. */
  async runDue(now: Date = new Date()): Promise<number> {
    const due = await this.prisma.reportSchedule.findMany({ where: { enabled: true, nextRunAt: { lte: now } }, orderBy: { nextRunAt: 'asc' }, take: 50 });
    let done = 0;
    for (const schedule of due) {
      const isAdmin = await this.prisma.membership.findFirst({ where: { organizationId: schedule.organizationId, userId: schedule.ownerId, role: 'admin', user: { deletedAt: null, status: 'active' } }, select: { id: true } });
      const next = nextRunAfter(schedule.frequency as Frequency, now);
      if (!isAdmin) {
        // The owner is no longer an administrator: the timetable stops instead of running with rights they do not have.
        await this.prisma.reportSchedule.update({ where: { id: schedule.id }, data: { enabled: false } });
        continue;
      }
      try {
        const owner = await this.prisma.user.findUnique({ where: { id: schedule.ownerId }, select: { locale: true } });
        await this.execute({ id: schedule.ownerId, organizationId: schedule.organizationId, roles: ['admin'], locale: owner?.locale }, schedule, reportLangOf(owner?.locale), now);
        done += 1;
      } catch {
        await this.prisma.reportSchedule.update({ where: { id: schedule.id }, data: { nextRunAt: next } });
      }
    }
    return done;
  }

  // ---- history ----

  async history(actor: Actor) {
    const runs = await this.prisma.reportRun.findMany({ where: { organizationId: actor.organizationId }, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], take: HISTORY_LIMIT });
    const userIds = [...new Set(runs.flatMap((run) => (run.userId ? [run.userId] : [])))];
    const users = new Map((await this.prisma.user.findMany({ where: { organizationId: actor.organizationId, id: { in: userIds } }, select: { id: true, firstName: true, lastName: true } })).map((user) => [user.id, [user.lastName, user.firstName].filter(Boolean).join(' ')]));
    return runs.map((run) => ({
      id: run.id, name: run.name, kind: run.kind, config: parseConfig(run.config), format: run.format, rowCount: run.rowCount, trigger: run.trigger,
      by: run.userId ? (users.get(run.userId) ?? null) : null, at: run.createdAt,
    }));
  }

  // ---- internals ----

  private async execute(actor: Actor, schedule: { id: string; organizationId: string; ownerId: string; name: string; kind: string; config: Prisma.JsonValue; frequency: string; format: string; recipientIds: string[] }, lang: ReportLang, now: Date) {
    const config = parseConfig(schedule.config);
    const result = await this.exportReport(actor, { kind: schedule.kind, config, format: schedule.format === 'csv' ? 'csv' : 'xlsx' }, lang, 'schedule', schedule.id, schedule.name);
    const recipients = [...new Set([...schedule.recipientIds, schedule.ownerId])];
    await this.prisma.notification.createMany({
      data: recipients.map((userId) => ({
        organizationId: schedule.organizationId, userId, type: 'report_ready', data: { reportName: schedule.name, rowCount: result.rowCount }, link: '/admin/reports?tab=history',
      })),
    });
    await this.prisma.reportSchedule.update({ where: { id: schedule.id }, data: { lastRunAt: now, nextRunAt: nextRunAfter(schedule.frequency as Frequency, now) } });
    return result;
  }

  private assertKind(kind: string) {
    if (kind !== 'progress' && !REPORT_TEMPLATE_IDS.includes(kind)) throw new BadRequestException('Unknown report');
  }

  private async checkRecipients(organizationId: string, ids: string[]): Promise<string[]> {
    const unique = [...new Set(ids)];
    if (unique.length === 0) return [];
    const found = await this.prisma.user.count({ where: { organizationId, id: { in: unique }, deletedAt: null } });
    if (found !== unique.length) throw new BadRequestException('A recipient is not in this organization');
    return unique;
  }

  private async ownSaved(actor: Actor, id: string) {
    const saved = await this.prisma.savedReport.findFirst({ where: { id, organizationId: actor.organizationId, ownerId: actor.id }, select: { id: true } });
    if (!saved) throw new NotFoundException('Saved report not found');
  }

  private async schedule(organizationId: string, id: string) {
    const schedule = await this.prisma.reportSchedule.findFirst({ where: { id, organizationId } });
    if (!schedule) throw new NotFoundException('Timetable not found');
    return schedule;
  }

  private async scheduleView(organizationId: string, item: { id: string; name: string; kind: string; config: Prisma.JsonValue; frequency: string; format: string; recipientIds: string[]; enabled: boolean; nextRunAt: Date; lastRunAt: Date | null }) {
    const recipients = await this.prisma.user.findMany({ where: { organizationId, id: { in: item.recipientIds } }, select: { id: true, firstName: true, lastName: true, email: true } });
    return {
      id: item.id, name: item.name, kind: item.kind, config: parseConfig(item.config), frequency: item.frequency as Frequency, format: item.format, enabled: item.enabled,
      nextRunAt: item.nextRunAt, lastRunAt: item.lastRunAt,
      recipients: recipients.map((user) => ({ id: user.id, name: [user.lastName, user.firstName].filter(Boolean).join(' ') || user.email })),
    };
  }
}

function reportLangOf(locale: string | null | undefined): ReportLang {
  const short = (locale ?? '').slice(0, 2).toLowerCase();
  return short === 'en' || short === 'kk' || short === 'zh' ? short : 'ru';
}
