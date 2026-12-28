import { createHash, randomBytes } from 'node:crypto';

import { BadRequestException, Injectable, UnauthorizedException } from '@nestjs/common';

import { currentTime } from '../../common/clock.js';
import { expectedAssignee } from '../../common/expected-assignee.js';
import { PrismaService } from '../../database/prisma.service.js';
import { AuditLogService } from '../audit-log/public.js';
import { MAX_EXPORT_ROWS, serializeReportCsv } from '../checklists/public.js';
import { ManagerTeamScope, unrestrictedActor } from '../manager-team-scope/public.js';
import type { TeamScopeActor } from '../manager-team-scope/public.js';
import { OrganizationAccessScopeService } from '../organization-access-scope/public.js';
import { AdminHomeService } from './admin-home.service.js';
import { ReportLibraryService } from './report-library.service.js';
import { label, type ReportLang } from './report-labels.js';
import { reportConfigSchema } from './reports.schemas.js';

type BiDataset = 'learning' | 'checks' | 'structure' | 'summary';
type Cell = string | number;

const KEY_PREFIX = 'lmsbi_';
const digest = (key: string) => createHash('sha256').update(key).digest('hex');

/**
 * Stage 27.13: «Единый дашборд» (the tiles) and «Выгрузка для BI»: four data sets for Power BI, Excel or Metabase.
 * A set is downloaded by an administrator in the browser, or read by a BI tool with the organization's read-only key
 * (`Authorization: Bearer lmsbi_…`). Only the SHA-256 of the key is stored; the key is shown once when it is made.
 */
@Injectable()
export class BiExportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly home: AdminHomeService,
    private readonly library: ReportLibraryService,
    private readonly auditLog: AuditLogService,
    private readonly orgScope: OrganizationAccessScopeService = new OrganizationAccessScopeService(prisma, new ManagerTeamScope()),
  ) {}

  async summary(actor: TeamScopeActor) {
    const organizationId = actor.organizationId;
    const live = { organizationId, deletedAt: null } as const;
    const now = currentTime();
    const learning = await this.home.learningSummary(actor);
    // A manager counts their own team only; the scope of every other role is the whole organization (an empty filter).
    const people = await this.orgScope.user(actor);
    const owned = Object.keys(people).length > 0 ? { user: people } : {};
    const assigned = await this.orgScope.assignment(actor);
    const [overdue, employees, certificates, readings, checks] = await Promise.all([
      this.prisma.assignment.count({ where: { AND: [{ ...live, ...assigned, status: 'assigned', dueAt: { lt: now } }, expectedAssignee] } }),
      this.prisma.user.count({ where: { ...live, ...people } }),
      this.prisma.certificate.count({ where: { ...live, ...owned, status: 'issued' } }),
      this.prisma.longreadReading.count({ where: { organizationId, ...owned } }),
      this.prisma.checklistInstance.groupBy({ by: ['passed'], where: { ...live, ...owned, completedAt: { not: null }, scored: true }, _count: { _all: true } }),
    ]);
    const clean = checks.find((entry) => entry.passed)?._count._all ?? 0;
    const bad = checks.find((entry) => !entry.passed)?._count._all ?? 0;
    return {
      truncated: learning.truncated,
      tiles: {
        completion: learning.completion,
        overdue,
        checksClean: clean + bad === 0 ? null : Math.round((clean / (clean + bad)) * 100),
        checksViolations: bad,
        outOfZone: learning.outOfZone,
        readings,
        certificates,
        employees,
      },
      departments: learning.departments.map((row) => ({ id: row.id, name: row.name, assigned: row.assigned, percent: row.percent })),
    };
  }

  /** One data set as a table; the file of the browser and the key of a BI tool get the same rows. */
  async dataset(actor: TeamScopeActor & { locale?: string | null }, dataset: BiDataset, lang: ReportLang): Promise<{ dataset: BiDataset; head: string[]; rows: Cell[][]; csv: string; filename: string }> {
    let head: string[];
    let rows: Cell[][];
    if (dataset === 'summary') {
      const { tiles } = await this.summary(actor);
      head = [label('bi_indicator', lang), label('bi_value', lang)];
      rows = [
        [label('bi_completion', lang), tiles.completion], [label('bi_overdue', lang), tiles.overdue],
        [label('bi_checks_clean', lang), tiles.checksClean ?? ''], [label('bi_violations', lang), tiles.checksViolations],
        [label('bi_out_of_zone', lang), tiles.outOfZone], [label('bi_readings', lang), tiles.readings], [label('bi_certificates', lang), tiles.certificates], [label('bi_employees', lang), tiles.employees],
      ];
    } else {
      const kind = dataset === 'learning' ? 'progress' : dataset === 'checks' ? 'chk' : 'dep';
      const config = reportConfigSchema.parse(dataset === 'learning' ? { dimension: 'users' } : {});
      const table = await this.library.run(actor, { kind, config }, lang);
      if (table.truncated || table.rows.length > MAX_EXPORT_ROWS) throw new BadRequestException(`The export is limited to ${MAX_EXPORT_ROWS} rows.`);
      head = table.head;
      rows = table.rows;
    }
    return { dataset, head, rows, csv: serializeReportCsv([head, ...rows]), filename: `bi-${dataset}-${new Date().toISOString().slice(0, 10)}.csv` };
  }

  // ---- the key of a BI tool ----

  async access(actor: TeamScopeActor) {
    const token = await this.prisma.biAccessToken.findFirst({ where: { organizationId: actor.organizationId, revokedAt: null }, orderBy: { createdAt: 'desc' } });
    return { enabled: Boolean(token), hint: token?.tokenHint ?? null, createdAt: token?.createdAt ?? null, lastUsedAt: token?.lastUsedAt ?? null };
  }

  /** Makes a new key (the old one stops working) and returns it; this is the only time the key is shown. */
  async enable(actor: TeamScopeActor) {
    const key = `${KEY_PREFIX}${randomBytes(24).toString('base64url')}`;
    await this.prisma.$transaction([
      this.prisma.biAccessToken.updateMany({ where: { organizationId: actor.organizationId, revokedAt: null }, data: { revokedAt: new Date() } }),
      this.prisma.biAccessToken.create({ data: { organizationId: actor.organizationId, tokenHash: digest(key), tokenHint: key.slice(-4), createdById: actor.id || null } }),
    ]);
    await this.auditLog.record({ organizationId: actor.organizationId, actorId: actor.id || null, action: 'bi_access.enabled', targetType: 'bi_access', summary: 'Turned on the read-only key for BI tools' });
    return { key, hint: key.slice(-4) };
  }

  async disable(actor: TeamScopeActor) {
    const { count } = await this.prisma.biAccessToken.updateMany({ where: { organizationId: actor.organizationId, revokedAt: null }, data: { revokedAt: new Date() } });
    if (count > 0) await this.auditLog.record({ organizationId: actor.organizationId, actorId: actor.id || null, action: 'bi_access.disabled', targetType: 'bi_access', summary: 'Turned off the read-only key for BI tools' });
    return { enabled: false };
  }

  /** The key of a BI tool → the organization (read-only, never a person). */
  async actorForKey(header: string | undefined): Promise<TeamScopeActor> {
    const key = header?.startsWith('Bearer ') ? header.slice(7).trim() : '';
    if (!key.startsWith(KEY_PREFIX)) throw new UnauthorizedException('A BI key is required');
    const token = await this.prisma.biAccessToken.findUnique({ where: { tokenHash: digest(key) } });
    if (!token || token.revokedAt) throw new UnauthorizedException('The BI key is not valid');
    await this.prisma.biAccessToken.update({ where: { id: token.id }, data: { lastUsedAt: new Date() } });
    return unrestrictedActor(token.organizationId);
  }
}
