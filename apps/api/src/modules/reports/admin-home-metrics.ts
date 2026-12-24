import type { CourseUserRow } from './course-analytics.js';

export type LearningNumbers = { assigned: number; started: number; completed: number; percent: number; deltaMonth: number; completedDates: Date[] };

/**
 * The learning numbers of the home page. «Completed» is a course that is finished, whatever its final test said: the results of tests
 * have their own reports. The change of the month is the share of assignments that were completed during the last 30 days.
 */
export function learningNumbers(rows: readonly CourseUserRow[], monthAgo: Date): LearningNumbers {
  const done = rows.filter((row) => row.status === 'completed');
  const completedDates = done.flatMap((row) => (row.completedAt ? [row.completedAt] : []));
  const share = (count: number) => (rows.length === 0 ? 0 : Math.round((count / rows.length) * 100));
  return {
    assigned: rows.length,
    started: rows.filter((row) => row.status !== 'not_started').length,
    completed: done.length,
    percent: share(done.length),
    deltaMonth: share(completedDates.filter((date) => date >= monthAgo).length),
    completedDates,
  };
}

/** A running total: `before` at the start of the window, then every day adds its own. */
export function runningTotal(before: number, perDay: readonly number[]): number[] {
  let total = before;
  return perDay.map((count) => (total += count));
}

export type DepartmentShare = { id: string; name: string; assigned: number; completed: number };

/** Departments by the share of completed assignments (the best first), then by size and name. */
export function departmentShares(entries: Iterable<DepartmentShare>) {
  return [...entries]
    .map((entry) => ({ id: entry.id, name: entry.name, assigned: entry.assigned, percent: Math.round((entry.completed / entry.assigned) * 100) }))
    .sort((a, b) => b.percent - a.percent || b.assigned - a.assigned || a.name.localeCompare(b.name, 'ru'));
}

/** Completion by department for the rows of the learners; people without a department go to one common line. */
export function completionByDepartment(rows: readonly CourseUserRow[], departmentOf: (userId: string) => { id: string; name: string } | undefined) {
  const byDepartment = new Map<string, DepartmentShare>();
  for (const row of rows) {
    const department = departmentOf(row.userId);
    const key = department?.id ?? 'none';
    const entry = byDepartment.get(key) ?? { id: key, name: department?.name ?? '—', assigned: 0, completed: 0 };
    entry.assigned += 1;
    if (row.status === 'completed') entry.completed += 1;
    byDepartment.set(key, entry);
  }
  return departmentShares(byDepartment.values());
}
