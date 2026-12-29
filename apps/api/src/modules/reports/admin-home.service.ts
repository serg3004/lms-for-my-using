import { Inject, Injectable } from '@nestjs/common';

import { certificateTitle } from '../../common/longread-certificate.js';
import { currentTime } from '../../common/clock.js';
import { expectedAssignee } from '../../common/expected-assignee.js';
import { isBrevoConfigured } from '../../common/mail/brevo.js';
import { isResendConfigured } from '../../common/mail/resend.js';
import { isSmtpConfigured } from '../../common/mail/smtp.js';
import { observeReport } from '../../common/observability/metrics.js';
import { PrismaService } from '../../database/prisma.service.js';
import { BACKGROUND_JOB_BACKEND, type BackgroundJobBackend } from '../background-jobs/public.js';
import type { TeamScopeActor } from '../manager-team-scope/public.js';
import { UploadService } from '../upload/public.js';
import { WorkplacesService } from '../workplaces/public.js';
import { CourseAnalyticsService } from './course-analytics.service.js';
import { completionByDepartment, departmentShares, learningNumbers, runningTotal } from './admin-home-metrics.js';
import { completionSeries } from './progress-analytics.js';
import { ProgressReportService } from './progress-report.service.js';
import { courseAnalyticsQuerySchema } from './reports.schemas.js';

type Actor = TeamScopeActor;
type AdminHomeQuery = { from?: Date; to?: Date };
type SystemCheckState = 'ok' | 'warn' | 'error' | 'off';
type SystemCheck = { key: 'api' | 'database' | 'storage' | 'mail' | 'antivirus' | 'jobs'; state: SystemCheckState; ms?: number; detail?: string };

const DAY_MS = 86_400_000;
const REMINDER_LIMIT = 200;
const SPARK_DAYS = 30;
const DEADLINE_DAYS = 14;
const HEAT = 5;

function personName(user: { firstName: string; lastName: string; email: string } | undefined): string {
  if (!user) return '—';
  return [user.lastName, user.firstName].filter(Boolean).join(' ') || user.email;
}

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
    private readonly upload: UploadService,
    private readonly workplaces: WorkplacesService,
    @Inject(BACKGROUND_JOB_BACKEND) private readonly jobs: BackgroundJobBackend,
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
    const live = { organizationId, deletedAt: null } as const;

    const data = await this.analytics.loadRows(actor, courseAnalyticsQuerySchema.parse({}));
    const [usersTotal, usersBefore, userDates, coursesTotal, coursesPublished, draftCourses, certificatesTotal, certDates, invitedUsers, departments, positions, assignmentsTotal, assignmentDates, overdueAssignments, recentUsers, recentCertificates, recentAssignments, outOfZone] = await Promise.all([
      this.prisma.user.count({ where: live }),
      this.prisma.user.count({ where: { ...live, createdAt: { lt: sparkFrom } } }),
      this.prisma.user.findMany({ where: { ...live, createdAt: { gte: sparkFrom } }, select: { createdAt: true } }),
      this.prisma.course.count({ where: live }),
      this.prisma.course.count({ where: { ...live, status: 'published' } }),
      this.prisma.course.count({ where: { ...live, status: 'draft' } }),
      this.prisma.certificate.count({ where: { ...live, status: 'issued' } }),
      this.prisma.certificate.findMany({ where: { ...live, status: 'issued', issuedAt: { gte: sparkFrom } }, select: { issuedAt: true } }),
      this.prisma.user.count({ where: { ...live, status: 'invited' } }),
      this.prisma.department.count({ where: { organizationId, archivedAt: null } }),
      this.prisma.position.count({ where: { organizationId, archivedAt: null } }),
      this.prisma.assignment.count({ where: { ...live, status: { not: 'cancelled' } } }),
      this.prisma.assignment.findMany({ where: { ...live, status: { not: 'cancelled' }, createdAt: { gte: from, lte: to } }, select: { createdAt: true }, take: 20_000 }),
      this.prisma.assignment.findMany({ where: { ...live, status: 'assigned', dueAt: { lt: now }, AND: [expectedAssignee] }, select: { id: true }, orderBy: [{ dueAt: 'asc' }, { id: 'asc' }], take: REMINDER_LIMIT }),
      this.prisma.user.findMany({ where: live, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], take: 6, select: { id: true, firstName: true, lastName: true, email: true, createdAt: true } }),
      this.prisma.certificate.findMany({ where: { ...live, status: 'issued' }, orderBy: [{ issuedAt: 'desc' }, { id: 'asc' }], take: 6, select: { id: true, issuedAt: true, user: { select: { firstName: true, lastName: true, email: true } }, course: { select: { title: true } }, longread: { select: { title: true } } } }),
      this.prisma.assignment.findMany({ where: { ...live, status: { not: 'cancelled' } }, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], take: 6, select: { id: true, createdAt: true, user: { select: { firstName: true, lastName: true, email: true } }, course: { select: { title: true } } } }),
      this.workplaces.outOfZoneCount(organizationId, 30),
    ]);
    const overdueCount = await this.prisma.assignment.count({ where: { ...live, status: 'assigned', dueAt: { lt: now }, AND: [expectedAssignee] } });

    const rows = data.rows;
    const titles = new Map(data.courses.map((course) => [course.id, course.title]));
    const numbers = learningNumbers(rows, monthAgo);

    const meta = await this.progress.userMeta(organizationId, [...new Set(rows.map((row) => row.userId))], { department: true, groups: false, position: false });
    const byDepartment = new Map<string, { id: string; name: string; assigned: number; completed: number }>();
    const heat = new Map<string, Map<string, { sum: number; count: number }>>();
    const courseWeight = new Map<string, number>();
    for (const row of rows) {
      const department = meta.department.get(row.userId);
      const key = department?.id ?? 'none';
      const entry = byDepartment.get(key) ?? { id: key, name: department?.name ?? '—', assigned: 0, completed: 0 };
      entry.assigned += 1;
      if (row.status === 'completed') entry.completed += 1;
      byDepartment.set(key, entry);
      const cells = heat.get(key) ?? new Map<string, { sum: number; count: number }>();
      const cell = cells.get(row.courseId) ?? { sum: 0, count: 0 };
      cell.sum += row.lessonsPercent;
      cell.count += 1;
      cells.set(row.courseId, cell);
      heat.set(key, cells);
      courseWeight.set(row.courseId, (courseWeight.get(row.courseId) ?? 0) + 1);
    }
    const departmentRows = departmentShares(byDepartment.values());
    const heatDepartments = [...departmentRows].sort((a, b) => b.assigned - a.assigned || a.name.localeCompare(b.name, 'ru')).slice(0, HEAT);
    const heatCourses = [...courseWeight].sort((a, b) => b[1] - a[1] || (titles.get(a[0]) ?? '').localeCompare(titles.get(b[0]) ?? '', 'ru')).slice(0, HEAT).map(([id]) => id);

    const horizon = now.getTime() + DEADLINE_DAYS * DAY_MS;
    const deadlines = rows
      .filter((row) => row.status !== 'completed' && row.dueAt && row.dueAt.getTime() <= horizon && !data.archived.has(row.userId))
      .sort((a, b) => a.dueAt!.getTime() - b.dueAt!.getTime() || a.userId.localeCompare(b.userId))
      .slice(0, 6)
      .map((row) => ({ userId: row.userId, name: personName(data.users.get(row.userId)), courseId: row.courseId, course: titles.get(row.courseId) ?? '', dueAt: row.dueAt, percent: row.lessonsPercent, overdue: row.overdue }));

    const activity = [
      ...recentUsers.map((user) => ({ type: 'user_added' as const, group: 'people' as const, id: user.id, date: user.createdAt, name: personName(user), course: null as string | null })),
      ...recentCertificates.map((item) => ({ type: 'certificate_issued' as const, group: 'certificates' as const, id: item.id, date: item.issuedAt, name: personName(item.user ?? undefined), course: certificateTitle(item) })),
      ...recentAssignments.map((item) => ({ type: 'assignment_created' as const, group: 'learning' as const, id: item.id, date: item.createdAt, name: personName(item.user ?? undefined), course: item.course.title })),
      ...rows.filter((row) => row.status === 'completed' && row.completedAt).sort((a, b) => b.completedAt!.getTime() - a.completedAt!.getTime()).slice(0, 6)
        .map((row) => ({ type: 'course_completed' as const, group: 'learning' as const, id: `${row.courseId}:${row.userId}`, date: row.completedAt!, name: personName(data.users.get(row.userId)), course: titles.get(row.courseId) ?? '' })),
    ].sort((a, b) => b.date.getTime() - a.date.getTime() || a.id.localeCompare(b.id)).slice(0, 12);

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
      heatmap: {
        departments: heatDepartments.map((row) => ({ id: row.id, name: row.name })),
        courses: heatCourses.map((id) => ({ id, title: titles.get(id) ?? '' })),
        cells: heatDepartments.map((department) => heatCourses.map((courseId) => {
          const cell = heat.get(department.id)?.get(courseId);
          return cell && cell.count > 0 ? Math.round(cell.sum / cell.count) : null;
        })),
      },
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

  /** The "system state" card: every check is quick and one failing check never fails the page. */
  async systemStatus(actor: Actor): Promise<{ checkedAt: string; checks: SystemCheck[] }> {
    void actor;
    const timed = async (run: () => Promise<SystemCheckState | { state: SystemCheckState; detail?: string }>): Promise<{ state: SystemCheckState; ms: number; detail?: string }> => {
      const started = Date.now();
      try {
        const result = await run();
        const state = typeof result === 'string' ? result : result.state;
        return { state, ms: Date.now() - started, ...(typeof result === 'string' || !result.detail ? {} : { detail: result.detail }) };
      } catch {
        return { state: 'error', ms: Date.now() - started };
      }
    };
    const [database, storage, jobs] = await Promise.all([
      timed(async () => { await this.prisma.$queryRaw`SELECT 1`; return 'ok'; }),
      timed(async () => ((await this.upload.checkReadiness()) === 'ok' ? 'ok' : 'off')),
      timed(async () => {
        const status = await this.jobs.getOperationalStatus();
        if (status.status === 'disabled') return 'off';
        return { state: status.failed + status.deadLetter > 0 ? 'warn' : 'ok', detail: `${status.waiting + status.active}` };
      }),
    ]);
    const mail: SystemCheckState = isResendConfigured() || isBrevoConfigured() || isSmtpConfigured() ? 'ok' : 'off';
    const antivirus: SystemCheckState = (process.env['MALWARE_SCANNER_URL'] && process.env['MALWARE_SCANNER_CALLBACK_SECRET']) || process.env['MALWARE_SCANNER_MODE'] === 'builtin' ? 'ok' : 'off';
    return {
      checkedAt: currentTime().toISOString(),
      checks: [
        { key: 'api', state: 'ok', ms: 0 },
        { key: 'database', ...database },
        { key: 'storage', ...storage },
        { key: 'mail', state: mail },
        { key: 'antivirus', state: antivirus },
        { key: 'jobs', ...jobs },
      ],
    };
  }
}
