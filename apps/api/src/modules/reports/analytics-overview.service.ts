import { Injectable } from '@nestjs/common';

import { currentTime } from '../../common/clock.js';
import { observeReport } from '../../common/observability/metrics.js';
import { PrismaService } from '../../database/prisma.service.js';
import type { TeamScopeActor } from '../manager-team-scope/public.js';
import { activityHeatmap, materialTypes, scoreBands } from './analytics-sections.js';
import type { CourseUserRow } from './course-analytics.js';
import { CourseAnalyticsService } from './course-analytics.service.js';
import { ProgressBucket, completionSeries } from './progress-analytics.js';
import { ProgressReportService, personName } from './progress-report.service.js';
import { courseAnalyticsQuerySchema, type AnalyticsOverviewQuery } from './reports.schemas.js';

const DAY_MS = 86_400_000;
const TOP = 8;
const EVENT_LIMIT = 20_000;

type Loaded = Awaited<ReturnType<CourseAnalyticsService['loadRows']>>;

function bucketsBy(rows: CourseUserRow[], key: (row: CourseUserRow) => string): Map<string, ProgressBucket> {
  const buckets = new Map<string, ProgressBucket>();
  for (const row of rows) {
    const id = key(row);
    const bucket = buckets.get(id) ?? new ProgressBucket();
    bucket.addRow(row);
    buckets.set(id, bucket);
  }
  return buckets;
}

/** The dashboard of the analytics page: the same rows and scope as the analysis of progress, cut into its cards. */
@Injectable()
export class AnalyticsOverviewService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly analytics: CourseAnalyticsService,
    private readonly progress: ProgressReportService,
  ) {}

  async overview(actor: TeamScopeActor, query: AnalyticsOverviewQuery) {
    return observeReport('analytics_overview', async () => {
      const base = courseAnalyticsQuerySchema.parse({});
      // The numbers describe every assignment, as on the dashboard; the period cuts only what happened in time
      // (the line of completions and the activity map).
      const data = await this.analytics.loadRows(actor, { ...base, courseIds: query.courseIds });
      const rows = query.userId ? data.rows.filter((row) => row.userId === query.userId) : data.rows;
      const to = query.to ?? currentTime();
      const from = query.from ?? new Date(to.getTime() - 29 * DAY_MS);
      const [slices, events, materials, headcount] = await Promise.all([
        this.slices(actor, data, rows),
        this.events(actor.organizationId, data, rows, { from, to }),
        this.prisma.courseMaterial.findMany({ where: { organizationId: actor.organizationId, deletedAt: null }, select: { kind: true, mimeType: true } }),
        // With a filter the people are those the filtered numbers are about.
        query.userId || query.courseIds ? null : this.headcount(actor),
      ]);
      const total = new ProgressBucket();
      for (const row of rows) total.addRow(row);
      const completed = rows.flatMap((row) => (row.status === 'completed' && row.completedAt ? [row.completedAt] : []));
      return {
        period: { from: query.from ?? null, to: query.to ?? null },
        truncated: data.truncated,
        kpi: {
          ...total.counts(),
          activeUsers: headcount ?? new Set(rows.map((row) => row.userId)).size,
          courses: data.courses.filter((course) => course.status === 'published').length,
          certificates: rows.filter((row) => row.certificate?.status === 'issued').length,
        },
        series: completionSeries(completed, from, to),
        ...slices,
        scoreBands: scoreBands(rows.map((row) => row.testPercent)),
        heatmap: activityHeatmap(events, query.tzOffset),
        materialTypes: materialTypes(materials),
        options: {
          courses: data.courses.filter((course) => course.status !== 'archived').map((course) => ({ id: course.id, title: course.title })),
          users: [...data.users.values()].map((user) => ({ id: user.id, name: personName(user) })).sort((a, b) => a.name.localeCompare(b.name, 'ru')).slice(0, 500),
        },
      };
    });
  }

  /** The administrator counts every active person; others only those on the courses they see. */
  private async headcount(actor: TeamScopeActor): Promise<number | null> {
    if (!actor.roles.includes('admin')) return null;
    return this.prisma.user.count({ where: { organizationId: actor.organizationId, deletedAt: null, status: 'active' } });
  }

  private async slices(actor: TeamScopeActor, data: Loaded, rows: CourseUserRow[]) {
    const byUser = bucketsBy(rows, (row) => row.userId);
    const byCourse = bucketsBy(rows, (row) => row.courseId);
    const meta = await this.progress.userMeta(actor.organizationId, [...byUser.keys()], { department: true, groups: false, position: false });
    const byDepartment = bucketsBy(rows, (row) => meta.department.get(row.userId)?.id ?? 'none');
    const departments = new Map([...meta.department.values()].map((department) => [department.id, department.name]));
    const titles = new Map(data.courses.map((course) => [course.id, course.title]));
    const made = new Map(data.courses.map((course) => [course.id, course.createdAt?.getTime() ?? 0]));
    const named = (buckets: Map<string, ProgressBucket>, name: (id: string) => string) => [...buckets].map(([id, bucket]) => ({ id, name: name(id), ...bucket.counts() }));
    const courses = named(byCourse, (id) => titles.get(id) ?? '');
    return {
      byDepartment: named(byDepartment, (id) => departments.get(id) ?? '—').sort((a, b) => b.assigned - a.assigned || a.name.localeCompare(b.name, 'ru')).slice(0, TOP),
      overdueByCourse: courses.filter((entry) => entry.overdue > 0).sort((a, b) => b.overdue - a.overdue || a.name.localeCompare(b.name, 'ru')).slice(0, TOP),
      ranking: named(byUser, (id) => personName(data.users.get(id))).sort((a, b) => b.passed - a.passed || b.percent - a.percent || a.name.localeCompare(b.name, 'ru')).slice(0, TOP),
      // As in the list of courses: the newest first.
      courseTable: courses.sort((a, b) => (made.get(b.id) ?? 0) - (made.get(a.id) ?? 0) || a.name.localeCompare(b.name, 'ru')),
    };
  }

  /** When the people of the shown rows worked: finished lessons and finished tests of the period. */
  private async events(organizationId: string, data: Loaded, rows: CourseUserRow[], period: { from: Date; to: Date }): Promise<Date[]> {
    const userId = { in: [...new Set(rows.map((row) => row.userId))] };
    const courseId = { in: data.courses.map((course) => course.id) };
    if (userId.in.length === 0) return [];
    const completedAt = { gte: period.from, lte: period.to };
    const [lessons, attempts] = await Promise.all([
      this.prisma.progress.findMany({ where: { organizationId, userId, courseId, deletedAt: null, completedAt }, select: { completedAt: true }, take: EVENT_LIMIT }),
      this.prisma.assessmentAttempt.findMany({ where: { organizationId, userId, courseId, deletedAt: null, completedAt }, select: { completedAt: true }, take: EVENT_LIMIT }),
    ]);
    return [...lessons, ...attempts].flatMap((event) => (event.completedAt ? [event.completedAt] : []));
  }
}
