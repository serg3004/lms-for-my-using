import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';

import { currentTime } from '../../common/clock.js';
import { observeReport } from '../../common/observability/metrics.js';
import { PrismaService } from '../../database/prisma.service.js';
import type { TeamScopeActor } from '../manager-team-scope/public.js';
import { ManagerTeamScope } from '../manager-team-scope/public.js';
import { OrganizationAccessScopeService } from '../organization-access-scope/public.js';
import { builderConfigSchema, dashboardsSchema, type BuilderConfig, type Dashboards } from './analytics.schemas.js';
import { CourseAnalyticsService } from './course-analytics.service.js';
import { RECORD_LOADERS } from './report-builder.records.js';
import { buildReport } from './report-builder.js';
import type { ReportLang } from './report-labels.js';

const DAY_MS = 86_400_000;
/** The kind of a report saved in the builder; the library of ready reports never shows these. */
export const BUILDER_KIND = 'builder';
const EMPTY_BOARDS: Dashboards = { activeId: 'main', boards: [] };
// A Map, so that the name of the data set sent by a caller can only ever pick one of the loaders.
const LOADERS = new Map(Object.entries(RECORD_LOADERS));

type Window = { from?: Date; to?: Date };

/** The chosen period and the one of the same length before it (none for «за всё время»). */
function builderWindows(config: Pick<BuilderConfig, 'period' | 'from' | 'to'>, now: Date = currentTime()): { current: Window; previous: Window | null } {
  if (config.period === '0') return { current: {}, previous: null };
  const current = config.period === 'custom'
    ? { from: new Date(`${config.from}T00:00:00.000Z`), to: new Date(`${config.to}T23:59:59.999Z`) }
    : { from: new Date(now.getTime() - Number(config.period) * DAY_MS), to: now };
  const length = current.to.getTime() - current.from.getTime();
  return { current, previous: { from: new Date(current.from.getTime() - length - 1), to: new Date(current.from.getTime() - 1) } };
}

/** Stage 28.6: the report builder and the dashboards a person arranged for themselves. */
@Injectable()
export class AnalyticsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly analytics: CourseAnalyticsService,
    private readonly orgAccessScope: OrganizationAccessScopeService = new OrganizationAccessScopeService(prisma, new ManagerTeamScope()),
  ) {}

  async build(actor: TeamScopeActor, config: BuilderConfig, lang: ReportLang) {
    const loader = LOADERS.get(config.ds);
    if (!loader) throw new BadRequestException('Unknown data set');
    return observeReport('report_builder', async () => {
      const load = (window: Window) => loader({ prisma: this.prisma, analytics: this.analytics, orgAccessScope: this.orgAccessScope, actor, lang, ...window });
      const input = { ds: config.ds, measure: config.measure, dim: config.dim, dim2: config.dim2, filterDim: config.filterDim, filterValue: config.filterValue };
      const windows = builderWindows(config);
      const report = buildReport(await load(windows.current), input);
      const previous = windows.previous ? buildReport(await load(windows.previous), { ...input, dim2: '' }).total : null;
      return { ...report, previous };
    });
  }

  async listSaved(actor: TeamScopeActor) {
    const saved = await this.prisma.savedReport.findMany({ where: { organizationId: actor.organizationId, ownerId: actor.id, kind: BUILDER_KIND }, orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }], take: 100 });
    return saved.flatMap((item) => {
      const config = builderConfigSchema.safeParse(item.config);
      return config.success ? [{ id: item.id, name: item.name, config: config.data }] : [];
    });
  }

  async createSaved(actor: TeamScopeActor, input: { name: string; config: BuilderConfig }) {
    const created = await this.prisma.savedReport.create({
      data: { organizationId: actor.organizationId, ownerId: actor.id, name: input.name, kind: BUILDER_KIND, config: input.config as Prisma.InputJsonValue },
    });
    return { id: created.id, name: created.name, config: input.config };
  }

  async deleteSaved(actor: TeamScopeActor, id: string) {
    const removed = await this.prisma.savedReport.deleteMany({ where: { id, organizationId: actor.organizationId, ownerId: actor.id, kind: BUILDER_KIND } });
    if (removed.count === 0) throw new NotFoundException('Saved report not found');
    return { status: 'deleted' as const };
  }

  async getDashboards(actor: TeamScopeActor): Promise<Dashboards> {
    const row = await this.prisma.analyticsBoards.findUnique({ where: { organizationId_userId: { organizationId: actor.organizationId, userId: actor.id } } });
    const stored = dashboardsSchema.safeParse(row?.data);
    return stored.success ? stored.data : EMPTY_BOARDS;
  }

  async saveDashboards(actor: TeamScopeActor, input: Dashboards): Promise<Dashboards> {
    const key = { organizationId: actor.organizationId, userId: actor.id };
    await this.prisma.analyticsBoards.upsert({ where: { organizationId_userId: key }, create: { ...key, data: input }, update: { data: input } });
    return input;
  }
}
