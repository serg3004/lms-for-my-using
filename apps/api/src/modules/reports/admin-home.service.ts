import { Injectable } from '@nestjs/common';

import { currentTime } from '../../common/clock.js';
import { observeReport } from '../../common/observability/metrics.js';
import { PrismaService } from '../../database/prisma.service.js';
import type { TeamScopeActor } from '../manager-team-scope/public.js';
import { WorkplacesService } from '../workplaces/public.js';
import { loadHomeCounts } from './admin-home-counts.js';
import { completionByDepartment, learningNumbers, runningTotal } from './admin-home-metrics.js';
import { departmentLoad, nearestDeadlines, recentActivity } from './admin-home-parts.js';
import { CourseAnalyticsService } from './course-analytics.service.js';
import { completionSeries } from './progress-analytics.js';
import { ProgressReportService } from './progress-report.service.js';
import { courseAnalyticsQuerySchema } from './reports.schemas.js';
import { SystemStatusService, type SystemCheck } from './system-status.service.js';

type Actor = TeamScopeActor;
type AdminHomeQuery = { from?: Date; to?: Date };

const DAY_MS = 86_400_000;
const SPARK_DAYS = 30;

/** A line of `SPARK_DAYS` counters, the oldest day first. */
export function sparkline(dates: Date[], now: Date, days = SPARK_DAYS): number[] {
  const end = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const line = new Array<number>(days).fill(0);
  for (const date of dates) {
    const index = days - 1 - Math.floor((end - Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())) / DAY_MS);
    if (index >= 0 && index < days) line[index] = (line[index] ?? 0) + 1;
  }
  return line;
}

/**
 * Stage 27.13: the data of the administrator's home page. The learning numbers come from the same rows as the analytics
 * (`CourseAnalyticsService.loadRows`, one row per course and employee), the rest are plain counts of the organization.
 */
@Injectable()
export class AdminHomeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly analytics: CourseAnalyticsService,
    private readonly progress: ProgressReportService,
    private readonly workplaces: WorkplacesService,
    private readonly status: SystemStatusService,
  ) {}

  async home(actor: Actor, query: AdminHomeQuery) {
    return observeReport('admin_home', () => this.build(actor, query));
  }

  private async build(actor: Actor, query: AdminHomeQuery) {
    const organizationId = actor.organizationId;
    const now = currentTime();
    const to = query.to ?? now;
    const from = query.from ?? new Date(to.getTime() - 29 * DAY_MS);
    const monthAgo = new Date(now.getTime() - 30 * DAY_MS);
    const sparkFrom = new Date(Math.floor((now.getTime() - (SPARK_DAYS - 1) * DAY_MS) / DAY_MS) * DAY_MS);

    const data = await this.analytics.loadRows(actor, courseAnalyticsQuerySchema.parse({}));
    const counts = await loadHomeCounts(this.prisma, this.workplaces, { organizationId, now, from, to, sparkFrom });
    const { usersTotal, usersBefore, userDates, coursesTotal, coursesPublished, draftCourses, certificatesTotal, certDates, invitedUsers, departments, positions, assignmentsTotal, assignmentDates, overdueAssignments, overdueCount, outOfZone } = counts;

    const rows = data.rows;
    const titles = new Map(data.courses.map((course) => [course.id, course.title]));
    const numbers = learningNumbers(rows, monthAgo);

    const meta = await this.progress.userMeta(organizationId, [...new Set(rows.map((row) => row.userId))], { department: true, groups: false, position: false });
    const { departmentRows, heatmap } = departmentLoad(rows, meta.department, titles);
    const deadlines = nearestDeadlines(data, titles, now);
    const activity = recentActivity(counts, data, titles);

    return {
      generatedAt: now.toISOString(),
      truncated: data.truncated,
      period: { from: from.toISOString(), to: to.toISOString() },
      onboarding: { structure: departments > 0 && positions > 0, people: usersTotal > 1, course: coursesPublished > 0, assignment: assignmentsTotal > 0 },
      kpi: {
        users: { total: usersTotal, last30: userDates.length, spark: runningTotal(usersBefore, sparkline(userDates.map((user) => user.createdAt), now)) },
        courses: { total: coursesTotal, published: coursesPublished },
        completion: { percent: numbers.percent, deltaMonth: numbers.deltaMonth },
        certificates: { total: certificatesTotal, last30: certDates.length, spark: sparkline(certDates.map((item) => item.issuedAt), now) },
      },
      series: {
        completions: completionSeries(numbers.completedDates, from, to),
        assignments: completionSeries(assignmentDates.map((item) => item.createdAt), from, to),
      },
      attention: { invitedUsers, overdue: overdueCount, overdueAssignmentIds: overdueAssignments.map((item) => item.id), draftCourses, outOfZone },
      funnel: { assigned: numbers.assigned, started: numbers.started, passed: numbers.completed, certificates: rows.filter((row) => row.certificate?.status === 'issued').length },
      departments: departmentRows.slice(0, 8).map((row) => ({ id: row.id, name: row.name, assigned: row.assigned, percent: row.percent })),
      deadlines,
      activity,
      heatmap,
    };
  }

  /** The learning part of «Единый дашборд»: the same numbers as the home page (completion, by department) and the people outside the zone of their workplace. */
  async learningSummary(actor: Actor) {
    const data = await this.analytics.loadRows(actor, courseAnalyticsQuerySchema.parse({}));
    const meta = await this.progress.userMeta(actor.organizationId, [...new Set(data.rows.map((row) => row.userId))], { department: true, groups: false, position: false });
    // «Выполнение по подразделениям» shows the units inside the structure; a flat structure shows all of its departments.
    const children = new Set((await this.prisma.department.findMany({ where: { organizationId: actor.organizationId, parentId: { not: null } }, select: { id: true } })).map((row) => row.id));
    const shares = completionByDepartment(data.rows, (userId) => meta.department.get(userId));
    const inner = shares.filter((share) => children.has(share.id));
    return {
      truncated: data.truncated,
      completion: learningNumbers(data.rows, currentTime()).percent,
      departments: inner.length > 0 ? inner : shares,
      outOfZone: await this.workplaces.outOfZoneCount(actor.organizationId, 30),
    };
  }

  systemStatus(actor: Actor): Promise<{ checkedAt: string; checks: SystemCheck[] }> {
    return this.status.systemStatus(actor);
  }
}
