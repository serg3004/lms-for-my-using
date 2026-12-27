import { BadRequestException, Injectable } from '@nestjs/common';

import { currentTime } from '../../common/clock.js';
import { observeReport } from '../../common/observability/metrics.js';
import { PrismaService } from '../../database/prisma.service.js';
import { MAX_EXPORT_ROWS } from '../checklists/public.js';
import type { TeamScopeActor } from '../manager-team-scope/public.js';
import type { CourseUserRow } from './course-analytics.js';
import { CourseAnalyticsService } from './course-analytics.service.js';
import {
  ProgressBucket,
  matchesState,
  sortProgressRows,
  testSlice,
  type ProgressDimension,
  type ProgressRow,
} from './progress-analytics.js';
import { label, type LabelKey, type ReportLang } from './report-labels.js';
import type { ProgressQuery } from './reports.schemas.js';

type Actor = TeamScopeActor & { locale?: string | null };
type Cell = string | number;

export type ProgressColumn = { key: string; label: string; defaultOn: boolean };

const DAY_MS = 86_400_000;

export function personName(user: { firstName: string; lastName: string; email: string } | undefined): string {
  if (!user) return '—';
  return [user.lastName, user.firstName].filter(Boolean).join(' ') || user.email;
}

const COUNTS = ['passed', 'inProgress', 'notStarted', 'overdue'] as const;

/** The columns of the table of one slice, in the order of the reference; the first one carries the name of the slice. */
export function progressColumns(dimension: ProgressDimension, lang: ReportLang): ProgressColumn[] {
  const own = (key: string, text: LabelKey = key as LabelKey, defaultOn = true) => ({ key, label: label(text, lang), defaultOn });
  const name = { key: 'name', label: label(`name_${dimension}` as LabelKey, lang), defaultOn: true };
  if (dimension === 'tests') {
    return [name, own('course'), own('attempts'), own('passed', 'testPassed'), own('failed', 'testFailed'), own('percent', 'success'), own('avgScore')];
  }
  const first = dimension === 'users' ? [own('department'), own('position'), own('group')]
    : dimension === 'courses' ? [own('courseStatus')]
      : [own('people', dimension === 'groups' ? 'learners' : 'employees')];
  const score = dimension === 'users' || dimension === 'courses' ? [own('avgScore')] : [];
  return [name, ...first, own('percent'), own('assigned'), ...COUNTS.map((key) => own(key)), own('failed', 'failed', false), ...score];
}

/** People go as in the list of users, newest accounts first, and the one who looks at the report comes last; the rest by name. */
function inListOrder<Row extends { id: string }>(dimension: string, rows: Row[], viewerId: string, users: ReadonlyMap<string, { createdAt?: Date }>): Row[] {
  if (dimension !== 'users') return rows;
  const joined = (id: string) => (id === viewerId ? 0 : users.get(id)?.createdAt?.getTime() ?? 0);
  return [...rows].sort((a, b) => joined(b.id) - joined(a.id));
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
      const full = await this.build(actor, query, lang);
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
  async slice(actor: Actor, query: ProgressQuery, lang: ReportLang): Promise<{ rows: ProgressRow[]; truncated: boolean }> {
    const full = await this.build(actor, query, lang);
    return { rows: this.finish(full.rows, query), truncated: full.truncated };
  }

  /** The whole slice as a table (head and rows) with the chosen columns. */
  async table(actor: Actor, query: ProgressQuery, lang: ReportLang, columnKeys?: string[]): Promise<{ title: string; head: string[]; rows: Cell[][]; truncated: boolean }> {
    const { rows, truncated } = await this.slice(actor, query, lang);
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
    const now = currentTime().getTime();
    return {
      truncated: data.truncated,
      rows: late.map((row) => ({
        name: personName(data.users.get(row.userId)), department: meta.department.get(row.userId)?.name ?? '—', course: titles.get(row.courseId) ?? '',
        dueAt: row.dueAt!, days: Math.max(1, Math.round((now - row.dueAt!.getTime()) / DAY_MS)),
      })).sort((a, b) => b.days - a.days || a.name.localeCompare(b.name, 'ru')),
    };
  }

  /** Refuses a file that would be cut by the row limits (the same rule as the course analytics export). */
  assertWholeTable(table: { rows: Cell[][]; truncated: boolean }): void {
    if (table.truncated || table.rows.length > MAX_EXPORT_ROWS) throw new BadRequestException(`The export is limited to ${MAX_EXPORT_ROWS} rows. Narrow the filters.`);
  }

  private finish(rows: ProgressRow[], query: ProgressQuery): ProgressRow[] {
    const search = query.search?.toLowerCase();
    const found = search ? rows.filter((row) => row.name.toLowerCase().includes(search)) : rows;
    return query.sort ? sortProgressRows(found, query.sort, query.direction) : found;
  }

  private async build(actor: Actor, query: ProgressQuery, lang: ReportLang) {
    const data = await this.analytics.loadRows(actor, query);
    const scoped = query.userId ? data.rows.filter((row) => row.userId === query.userId) : data.rows;
    const rows = query.state ? scoped.filter((row) => matchesState(row, query.state!)) : scoped;
    const total = new ProgressBucket();
    for (const row of rows) total.addRow(row);
    const filterOptions = await this.analytics.filterOptions(actor);
    const courseOptions = data.courses.map((course) => ({ id: course.id, title: course.title }));
    const base = { truncated: data.truncated, kpi: total.counts(), filterOptions, courseOptions };
    if (query.dimension === 'tests') return { ...base, rows: sortProgressRows(await this.testRows(actor, data, query), 'name', 'asc') };

    const userIds = [...new Set(rows.map((row) => row.userId))];
    const meta = await this.userMeta(actor.organizationId, userIds, {
      department: query.dimension === 'users' || query.dimension === 'departments',
      groups: query.dimension === 'users' || query.dimension === 'groups',
      position: query.dimension === 'users',
    });
    const titles = new Map(data.courses.map((course) => [course.id, course.title]));
    const status = new Map(data.courses.map((course) => [course.id, label(`lesson_${course.status}` as LabelKey, lang)]));
    const buckets = new Map<string, { row: Omit<ProgressRow, keyof ReturnType<ProgressBucket['counts']>>; bucket: ProgressBucket; people: Set<string> }>();
    const put = (id: string, name: string, extra: { department?: string; position?: string; group?: string; courseStatus?: string }, row: CourseUserRow) => {
      const entry = buckets.get(id) ?? { row: { id, name, ...extra }, bucket: new ProgressBucket(), people: new Set<string>() };
      entry.bucket.addRow(row);
      entry.people.add(row.userId);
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
        put(row.courseId, titles.get(row.courseId) ?? '', { courseStatus: status.get(row.courseId) }, row);
      } else if (query.dimension === 'departments') {
        const department = meta.department.get(row.userId);
        put(department?.id ?? 'none', department?.name ?? '—', {}, row);
      } else {
        const groups = meta.groups.get(row.userId) ?? [];
        if (groups.length === 0) put('none', '—', {}, row);
        for (const group of groups) put(group.id, group.name, {}, row);
      }
    }
    const listed = sortProgressRows([...buckets.values()].map(({ row, bucket, people }) => ({ ...row, people: people.size, ...bucket.counts() })), 'name', 'asc');
    return { ...base, rows: inListOrder(query.dimension, listed, actor.id, data.users) };
  }

  /** Tests: one row per published test of the visible courses, counted by attempts. */
  private async testRows(actor: Actor, data: Awaited<ReturnType<CourseAnalyticsService['loadRows']>>, query: ProgressQuery): Promise<ProgressRow[]> {
    const userIds = query.userId ? [query.userId] : [...data.users.keys()];
    if (userIds.length === 0 || data.courses.length === 0) return [];
    const attempts = await this.prisma.assessmentAttempt.findMany({
      where: {
        organizationId: actor.organizationId,
        userId: { in: userIds },
        courseId: { in: data.courses.map((course) => course.id) },
        status: 'completed',
        deletedAt: null,
        countsTowardResults: true,
        longreadRevisionId: null,
        assessment: { deletedAt: null, status: 'published' },
        ...(query.from || query.to ? { startedAt: { ...(query.from ? { gte: query.from } : {}), ...(query.to ? { lte: query.to } : {}) } } : {}),
      },
      select: { assessmentId: true, courseId: true, passed: true, percentage: true, assessment: { select: { title: true } } },
      take: 20_000,
    });
    return testSlice(attempts, new Map(data.courses.map((course) => [course.id, course.title])), query.state);
  }

  async userMeta(organizationId: string, userIds: string[], want: { department: boolean; groups: boolean; position: boolean }) {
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
