import { BadRequestException, Injectable } from '@nestjs/common';

import { observeReport } from '../../common/observability/metrics.js';
import { PrismaService } from '../../database/prisma.service.js';
import { MAX_EXPORT_ROWS } from '../checklists/public.js';
import type { TeamScopeActor } from '../manager-team-scope/public.js';
import type { CourseUserRow } from './course-analytics.js';
import { CourseAnalyticsService } from './course-analytics.service.js';
import {
  ProgressBucket,
  completionSeries,
  progressState,
  sortProgressRows,
  type ProgressDimension,
  type ProgressRow,
} from './progress-analytics.js';
import { label, type LabelKey, type ReportLang } from './report-labels.js';
import { courseAnalyticsQuerySchema, type AnalyticsOverviewQuery, type ProgressQuery } from './reports.schemas.js';

type Actor = TeamScopeActor & { locale?: string | null };
type Cell = string | number;

export type ProgressColumn = { key: string; label: string; defaultOn: boolean };

const NUMBER_KEYS = ['assigned', 'passed', 'failed', 'inProgress', 'notStarted', 'overdue', 'percent', 'avgScore'] as const;
const DAY_MS = 86_400_000;
const TOP = 8;

function personName(user: { firstName: string; lastName: string; email: string } | undefined): string {
  if (!user) return '—';
  return [user.lastName, user.firstName].filter(Boolean).join(' ') || user.email;
}

/** The columns of the table of one slice; the first one carries the name of the slice. */
export function progressColumns(dimension: ProgressDimension, lang: ReportLang): ProgressColumn[] {
  const own = (key: LabelKey, defaultOn = true) => ({ key, label: label(key, lang), defaultOn });
  return [
    { key: 'name', label: label(`name_${dimension}` as LabelKey, lang), defaultOn: true },
    ...(dimension === 'users' ? [own('department'), own('position', false), own('group')] : []),
    ...NUMBER_KEYS.map((key) => own(key)),
  ];
}

/**
 * Stage 27.12: "Анализ прогресса" and the overview of the analytics page. All numbers come from the rows of the course
 * analytics (same scope: administrator = organization, manager = team, instructor = own courses); this class only
 * cuts them by slice and counts. A read cut by the row limit says `truncated`, an export of it is refused.
 */
@Injectable()
export class ProgressReportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly analytics: CourseAnalyticsService,
  ) {}

  async getProgress(actor: Actor, query: ProgressQuery, lang: ReportLang) {
    return observeReport('progress_report', async () => {
      const full = await this.build(actor, query);
      const rows = this.finish(full.rows, query);
      const pageStart = (query.page - 1) * query.pageSize;
      return {
        dimension: query.dimension,
        period: { from: query.from ?? null, to: query.to ?? null },
        truncated: full.truncated,
        kpi: full.kpi,
        total: rows.length,
        page: query.page,
        pageSize: query.pageSize,
        columns: progressColumns(query.dimension, lang),
        rows: rows.slice(pageStart, pageStart + query.pageSize),
        filterOptions: full.filterOptions,
        courseOptions: full.courseOptions,
      };
    });
  }

  /** The whole slice (no paging) as rows with their numbers, for a file or a ready-made report. */
  async slice(actor: Actor, query: ProgressQuery): Promise<{ rows: ProgressRow[]; truncated: boolean }> {
    const full = await this.build(actor, query);
    return { rows: this.finish(full.rows, query), truncated: full.truncated };
  }

  /** The whole slice as a table (head and rows) with the chosen columns. */
  async table(actor: Actor, query: ProgressQuery, lang: ReportLang, columnKeys?: string[]): Promise<{ title: string; head: string[]; rows: Cell[][]; truncated: boolean }> {
    const { rows, truncated } = await this.slice(actor, query);
    const all = progressColumns(query.dimension, lang);
    const chosen = columnKeys?.length ? all.filter((column) => columnKeys.includes(column.key) || column.key === 'name') : all.filter((column) => column.defaultOn);
    return {
      title: `${label('progress_title', lang)}: ${label(`name_${query.dimension}` as LabelKey, lang)}`,
      head: chosen.map((column) => column.label),
      rows: rows.map((row) => chosen.map((column) => {
        const value = (row as Record<string, unknown>)[column.key];
        return typeof value === 'number' || typeof value === 'string' ? value : '';
      })),
      truncated,
    };
  }

  /** Every (employee, course) pair whose due date has passed, with the department of the employee. */
  async overdueRows(actor: Actor, query: ProgressQuery): Promise<{ rows: Array<{ name: string; department: string; course: string; dueAt: Date; days: number }>; truncated: boolean }> {
    const data = await this.analytics.loadRows(actor, query);
    const late = data.rows.filter((row) => row.overdue && row.status !== 'completed' && row.dueAt);
    const meta = await this.userMeta(actor.organizationId, [...new Set(late.map((row) => row.userId))], { department: true, groups: false, position: false });
    const titles = new Map(data.courses.map((course) => [course.id, course.title]));
    const now = Date.now();
    return {
      truncated: data.truncated,
      rows: late.map((row) => ({
        name: personName(data.users.get(row.userId)), department: meta.department.get(row.userId)?.name ?? '—', course: titles.get(row.courseId) ?? '',
        dueAt: row.dueAt!, days: Math.max(1, Math.round((now - row.dueAt!.getTime()) / DAY_MS)),
      })).sort((a, b) => b.days - a.days || a.name.localeCompare(b.name, 'ru')),
    };
  }

  async overview(actor: Actor, query: AnalyticsOverviewQuery) {
    return observeReport('analytics_overview', async () => {
      const base = courseAnalyticsQuerySchema.parse({});
      const data = await this.analytics.loadRows(actor, { ...base, from: query.from, to: query.to, courseIds: query.courseIds });
      const rows = query.userId ? data.rows.filter((row) => row.userId === query.userId) : data.rows;
      const total = new ProgressBucket();
      for (const row of rows) total.addRow(row);
      const byCourse = new Map<string, ProgressBucket>();
      const byUser = new Map<string, ProgressBucket>();
      for (const row of rows) {
        byCourse.set(row.courseId, (byCourse.get(row.courseId) ?? new ProgressBucket()));
        byCourse.get(row.courseId)!.addRow(row);
        byUser.set(row.userId, (byUser.get(row.userId) ?? new ProgressBucket()));
        byUser.get(row.userId)!.addRow(row);
      }
      const meta = await this.userMeta(actor.organizationId, [...byUser.keys()], { department: true, groups: false, position: false });
      const byDepartment = new Map<string, { name: string; bucket: ProgressBucket }>();
      for (const row of rows) {
        const dept = meta.department.get(row.userId);
        const key = dept?.id ?? 'none';
        const entry = byDepartment.get(key) ?? { name: dept?.name ?? '—', bucket: new ProgressBucket() };
        entry.bucket.addRow(row);
        byDepartment.set(key, entry);
      }
      const titles = new Map(data.courses.map((course) => [course.id, course.title]));
      const to = query.to ?? new Date();
      const from = query.from ?? new Date(to.getTime() - 29 * DAY_MS);
      const completed = rows.flatMap((row) => (row.status === 'completed' && row.completedAt ? [row.completedAt] : []));
      return {
        period: { from: query.from ?? null, to: query.to ?? null },
        truncated: data.truncated,
        kpi: {
          ...total.counts(),
          activeUsers: byUser.size,
          courses: data.courses.length,
          certificates: rows.filter((row) => row.certificate?.status === 'issued').length,
        },
        series: completionSeries(completed, from, to),
        byDepartment: [...byDepartment].map(([id, entry]) => ({ id, name: entry.name, ...entry.bucket.counts() }))
          .sort((a, b) => b.assigned - a.assigned || a.name.localeCompare(b.name, 'ru')).slice(0, TOP),
        overdueByCourse: [...byCourse].map(([id, bucket]) => ({ id, name: titles.get(id) ?? '', ...bucket.counts() }))
          .filter((entry) => entry.overdue > 0).sort((a, b) => b.overdue - a.overdue || a.name.localeCompare(b.name, 'ru')).slice(0, TOP),
        ranking: [...byUser].map(([id, bucket]) => ({ id, name: personName(data.users.get(id)), ...bucket.counts() }))
          .sort((a, b) => b.passed - a.passed || b.percent - a.percent || a.name.localeCompare(b.name, 'ru')).slice(0, TOP),
        courseTable: [...byCourse].map(([id, bucket]) => ({ id, name: titles.get(id) ?? '', ...bucket.counts() }))
          .sort((a, b) => a.name.localeCompare(b.name, 'ru')),
        options: {
          courses: data.courses.map((course) => ({ id: course.id, title: course.title })),
          users: [...data.users.values()].map((user) => ({ id: user.id, name: personName(user) })).sort((a, b) => a.name.localeCompare(b.name, 'ru')).slice(0, 500),
        },
      };
    });
  }

  /** Refuses a file that would be cut by the row limits (the same rule as the course analytics export). */
  assertWholeTable(table: { rows: Cell[][]; truncated: boolean }): void {
    if (table.truncated || table.rows.length > MAX_EXPORT_ROWS) throw new BadRequestException(`The export is limited to ${MAX_EXPORT_ROWS} rows. Narrow the filters.`);
  }

  private finish(rows: ProgressRow[], query: ProgressQuery): ProgressRow[] {
    const search = query.search?.toLowerCase();
    const found = search ? rows.filter((row) => row.name.toLowerCase().includes(search)) : rows;
    return sortProgressRows(found, query.sort, query.direction);
  }

  private async build(actor: Actor, query: ProgressQuery) {
    const data = await this.analytics.loadRows(actor, query);
    const scoped = query.userId ? data.rows.filter((row) => row.userId === query.userId) : data.rows;
    const rows = query.state ? scoped.filter((row) => progressState(row) === query.state) : scoped;
    const total = new ProgressBucket();
    for (const row of rows) total.addRow(row);
    const filterOptions = await this.analytics.filterOptions(actor);
    const courseOptions = data.courses.map((course) => ({ id: course.id, title: course.title }));
    const base = { truncated: data.truncated, kpi: total.counts(), filterOptions, courseOptions };
    if (query.dimension === 'tests') return { ...base, rows: await this.testRows(actor, data, query) };

    const userIds = [...new Set(rows.map((row) => row.userId))];
    const meta = await this.userMeta(actor.organizationId, userIds, {
      department: query.dimension === 'users' || query.dimension === 'departments',
      groups: query.dimension === 'users' || query.dimension === 'groups',
      position: query.dimension === 'users',
    });
    const titles = new Map(data.courses.map((course) => [course.id, course.title]));
    const buckets = new Map<string, { row: Omit<ProgressRow, keyof ReturnType<ProgressBucket['counts']>>; bucket: ProgressBucket }>();
    const put = (id: string, name: string, extra: { department?: string; position?: string; group?: string }, row: CourseUserRow) => {
      const entry = buckets.get(id) ?? { row: { id, name, ...extra }, bucket: new ProgressBucket() };
      entry.bucket.addRow(row);
      buckets.set(id, entry);
    };
    for (const row of rows) {
      if (query.dimension === 'users') {
        const groups = meta.groups.get(row.userId) ?? [];
        put(row.userId, personName(data.users.get(row.userId)), {
          department: meta.department.get(row.userId)?.name ?? '—',
          position: meta.position.get(row.userId) ?? '—',
          group: groups.map((group) => group.name).join(', ') || '—',
        }, row);
      } else if (query.dimension === 'courses') {
        put(row.courseId, titles.get(row.courseId) ?? '', {}, row);
      } else if (query.dimension === 'departments') {
        const department = meta.department.get(row.userId);
        put(department?.id ?? 'none', department?.name ?? '—', {}, row);
      } else {
        const groups = meta.groups.get(row.userId) ?? [];
        if (groups.length === 0) put('none', '—', {}, row);
        for (const group of groups) put(group.id, group.name, {}, row);
      }
    }
    return { ...base, rows: [...buckets.values()].map(({ row, bucket }) => ({ ...row, ...bucket.counts() })) };
  }

  /** Tests: one row per published test of the visible courses; the people are those who have an attempt. */
  private async testRows(actor: Actor, data: Awaited<ReturnType<CourseAnalyticsService['loadRows']>>, query: ProgressQuery): Promise<ProgressRow[]> {
    const userIds = query.userId ? [query.userId] : [...data.users.keys()];
    if (userIds.length === 0 || data.courses.length === 0) return [];
    const attempts = await this.prisma.assessmentAttempt.findMany({
      where: {
        organizationId: actor.organizationId,
        userId: { in: userIds },
        courseId: { in: data.courses.map((course) => course.id) },
        deletedAt: null,
        countsTowardResults: true,
        longreadRevisionId: null,
        assessment: { deletedAt: null, status: 'published' },
        ...(query.from || query.to ? { startedAt: { ...(query.from ? { gte: query.from } : {}), ...(query.to ? { lte: query.to } : {}) } } : {}),
      },
      select: { assessmentId: true, userId: true, status: true, passed: true, percentage: true, assessment: { select: { title: true } } },
      take: 20_000,
    });
    type PerUser = { passed: boolean; failed: boolean; open: boolean; best: number | null };
    const tests = new Map<string, { name: string; users: Map<string, PerUser> }>();
    for (const attempt of attempts) {
      const test = tests.get(attempt.assessmentId) ?? { name: attempt.assessment.title, users: new Map<string, PerUser>() };
      const person = test.users.get(attempt.userId) ?? { passed: false, failed: false, open: false, best: null };
      if (attempt.status === 'completed') {
        if (attempt.passed) person.passed = true; else person.failed = true;
        person.best = Math.max(person.best ?? 0, attempt.percentage);
      } else {
        person.open = true;
      }
      test.users.set(attempt.userId, person);
      tests.set(attempt.assessmentId, test);
    }
    return [...tests].map(([id, test]) => {
      const bucket = new ProgressBucket();
      for (const person of test.users.values()) {
        bucket.add(person.passed ? 'passed' : person.failed ? 'failed' : 'inProgress', person.best);
      }
      return { id, name: test.name, ...bucket.counts() };
    }).filter((row) => !query.state || row[query.state] > 0);
  }

  private async userMeta(organizationId: string, userIds: string[], want: { department: boolean; groups: boolean; position: boolean }) {
    const department = new Map<string, { id: string; name: string }>();
    const groups = new Map<string, Array<{ id: string; name: string }>>();
    const position = new Map<string, string>();
    if (userIds.length === 0) return { department, groups, position };
    const [memberships, members, users] = await Promise.all([
      want.department ? this.prisma.departmentMembership.findMany({
        where: { organizationId, userId: { in: userIds }, isPrimary: true, effectiveTo: null },
        select: { userId: true, department: { select: { id: true, name: true } } },
      }) : [],
      want.groups ? this.prisma.groupMember.findMany({
        where: { organizationId, userId: { in: userIds }, deletedAt: null, group: { deletedAt: null } },
        select: { userId: true, group: { select: { id: true, name: true } } },
        orderBy: { group: { name: 'asc' } },
      }) : [],
      want.position ? this.prisma.user.findMany({ where: { organizationId, id: { in: userIds } }, select: { id: true, position: true } }) : [],
    ]);
    for (const membership of memberships) department.set(membership.userId, membership.department);
    for (const member of members) groups.set(member.userId, [...(groups.get(member.userId) ?? []), member.group]);
    for (const user of users) if (user.position) position.set(user.id, user.position);
    return { department, groups, position };
  }
}
