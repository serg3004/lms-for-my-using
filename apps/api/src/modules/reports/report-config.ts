import { currentTime } from '../../common/clock.js';
import { progressQuerySchema, type ProgressQuery, type ReportConfig } from './reports.schemas.js';

const DAY_MS = 86_400_000;

/** A preset period is counted back from the moment the report is made (so a timetable keeps its meaning); a custom one is two whole days. */
export function resolvePeriod(config: Pick<ReportConfig, 'period' | 'from' | 'to'>, now: Date = currentTime()): { from?: Date; to?: Date } {
  if (config.period === 'all') return {};
  if (config.period === 'custom') return { from: new Date(`${config.from}T00:00:00.000Z`), to: new Date(`${config.to}T23:59:59.999Z`) };
  const days = Number(config.period);
  if (days) return { from: new Date(now.getTime() - days * DAY_MS), to: now };
  return calendarPeriod(config.period, now);
}

/** «Эта неделя», «Прошлая неделя», «Этот месяц», «Прошлый месяц», «Этот год» (weeks start on Monday, UTC). */
function calendarPeriod(period: ReportConfig['period'], now: Date): { from: Date; to: Date } {
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();
  const monday = Date.UTC(year, month, now.getUTCDate()) - ((now.getUTCDay() + 6) % 7) * DAY_MS;
  if (period === 'week') return { from: new Date(monday), to: now };
  if (period === 'pweek') return { from: new Date(monday - 7 * DAY_MS), to: new Date(monday - 1) };
  if (period === 'month') return { from: new Date(Date.UTC(year, month, 1)), to: now };
  if (period === 'pmonth') return { from: new Date(Date.UTC(year, month - 1, 1)), to: new Date(Date.UTC(year, month, 1) - 1) };
  return { from: new Date(Date.UTC(year, 0, 1)), to: now };
}

/** The analysis of progress as the server reads it, from what a saved report or a timetable remembers. */
export function progressQueryFromConfig(config: ReportConfig, now: Date = currentTime()): ProgressQuery {
  const { from, to } = resolvePeriod(config, now);
  return progressQuerySchema.parse({
    dimension: config.dimension ?? 'users',
    from: from?.toISOString(),
    to: to?.toISOString(),
    departmentId: config.departmentId,
    includeDescendants: config.departmentId ? 'true' : undefined,
    groupId: config.groupId,
    managerId: config.managerId,
    role: config.role,
    courseIds: config.courseIds?.join(','),
    state: config.state,
    search: config.search,
    sort: config.sort,
    direction: config.direction,
    page: 1,
    pageSize: 100,
  });
}

/** The next moment a timetable fires after `from`: 09:00 UTC every day, every Monday or on the 1st of the month. */
export function nextRunAfter(frequency: 'daily' | 'weekly' | 'monthly', from: Date): Date {
  const at = (year: number, month: number, dayOfMonth: number) => new Date(Date.UTC(year, month, dayOfMonth, 9, 0, 0, 0));
  const year = from.getUTCFullYear();
  const month = from.getUTCMonth();
  const dayOfMonth = from.getUTCDate();
  if (frequency === 'monthly') {
    const thisMonth = at(year, month, 1);
    return thisMonth > from ? thisMonth : at(year, month + 1, 1);
  }
  let candidate = at(year, month, dayOfMonth);
  if (frequency === 'weekly') candidate = at(year, month, dayOfMonth + ((8 - candidate.getUTCDay()) % 7));
  while (candidate <= from) candidate = at(candidate.getUTCFullYear(), candidate.getUTCMonth(), candidate.getUTCDate() + (frequency === 'weekly' ? 7 : 1));
  return candidate;
}
