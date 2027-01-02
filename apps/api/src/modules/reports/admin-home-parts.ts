import { certificateTitle } from '../../common/longread-certificate.js';
import type { HomeCounts } from './admin-home-counts.js';
import { departmentShares } from './admin-home-metrics.js';
import type { CourseAnalyticsService } from './course-analytics.service.js';
import { personName } from './person-name.js';

/** The blocks of the home page that are counted from the learning rows. */

const DAY_MS = 86_400_000;
const DEADLINE_DAYS = 14;
const HEAT = 5;

type Data = Awaited<ReturnType<CourseAnalyticsService['loadRows']>>;
type Titles = ReadonlyMap<string, string>;

/** Completion by department and the «department × course» heat map of the biggest ones. */
export function departmentLoad(rows: Data['rows'], departmentOf: ReadonlyMap<string, { id: string; name: string }>, titles: Titles) {
  const byDepartment = new Map<string, { id: string; name: string; assigned: number; completed: number }>();
  const heat = new Map<string, Map<string, { sum: number; count: number }>>();
  const courseWeight = new Map<string, number>();
  for (const row of rows) {
    const department = departmentOf.get(row.userId);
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
  const heatmap = {
    departments: heatDepartments.map((row) => ({ id: row.id, name: row.name })),
    courses: heatCourses.map((id) => ({ id, title: titles.get(id) ?? '' })),
    cells: heatDepartments.map((department) => heatCourses.map((courseId) => {
      const cell = heat.get(department.id)?.get(courseId);
      return cell && cell.count > 0 ? Math.round(cell.sum / cell.count) : null;
    })),
  };
  return { departmentRows, heatmap };
}

/** The six unfinished course assignments with the nearest due date (overdue ones first). */
export function nearestDeadlines(data: Data, titles: Titles, now: Date) {
  const horizon = now.getTime() + DEADLINE_DAYS * DAY_MS;
  return data.rows
    .filter((row) => row.status !== 'completed' && row.dueAt && row.dueAt.getTime() <= horizon && !data.archived.has(row.userId))
    .sort((a, b) => a.dueAt!.getTime() - b.dueAt!.getTime() || a.userId.localeCompare(b.userId))
    .slice(0, 6)
    .map((row) => ({ userId: row.userId, name: personName(data.users.get(row.userId)), courseId: row.courseId, course: titles.get(row.courseId) ?? '', dueAt: row.dueAt, percent: row.lessonsPercent, overdue: row.overdue }));
}

/** The latest added people, certificates, assignments and finished courses, newest first. */
export function recentActivity({ recentUsers, recentCertificates, recentAssignments }: HomeCounts, data: Data, titles: Titles) {
  return [
    ...recentUsers.map((user) => ({ type: 'user_added' as const, group: 'people' as const, id: user.id, date: user.createdAt, name: personName(user), course: null as string | null })),
    ...recentCertificates.map((item) => ({ type: 'certificate_issued' as const, group: 'certificates' as const, id: item.id, date: item.issuedAt, name: personName(item.user ?? undefined), course: certificateTitle(item) })),
    ...recentAssignments.map((item) => ({ type: 'assignment_created' as const, group: 'learning' as const, id: item.id, date: item.createdAt, name: personName(item.user ?? undefined), course: item.course.title })),
    ...data.rows.filter((row) => row.status === 'completed' && row.completedAt).sort((a, b) => b.completedAt!.getTime() - a.completedAt!.getTime()).slice(0, 6)
      .map((row) => ({ type: 'course_completed' as const, group: 'learning' as const, id: `${row.courseId}:${row.userId}`, date: row.completedAt!, name: personName(data.users.get(row.userId)), course: titles.get(row.courseId) ?? '' })),
  ].sort((a, b) => b.date.getTime() - a.date.getTime() || a.id.localeCompare(b.id)).slice(0, 12);
}
