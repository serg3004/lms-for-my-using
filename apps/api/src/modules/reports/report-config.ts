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

/** What the clock and the calendar of a time zone show at a moment, as if it were UTC. */
function wallClock(instant: Date, timeZone: string): number {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' })
    .formatToParts(instant).map((part) => [part.type, Number(part.value)])) as Record<string, number>;
  return Date.UTC(parts.year!, parts.month! - 1, parts.day!, parts.hour!, parts.minute!, parts.second!);
}

/** The moment at which the clock of a time zone shows 09:00 on the calendar day `day` (given as UTC midnight). */
function nineOClock(day: number, timeZone: string): Date {
  const wanted = day + 9 * 3_600_000;
  const offset = (instant: number) => wallClock(new Date(instant), timeZone) - instant;
  const guess = wanted - offset(wanted);
  return new Date(wanted - offset(guess));
}

function knownTimeZone(timeZone: string): string {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
    return timeZone;
  } catch {
    return 'UTC';
  }
}

/**
 * The next moment a timetable fires after `from`: 09:00 of its owner's time zone every day, every Monday or on the
 * 1st of the month.
 */
export function nextRunAfter(frequency: 'daily' | 'weekly' | 'monthly', from: Date, timeZone = 'UTC'): Date {
  const zone = knownTimeZone(timeZone);
  const local = new Date(wallClock(from, zone));
  const year = local.getUTCFullYear();
  const month = local.getUTCMonth();
  if (frequency === 'monthly') {
    const thisMonth = nineOClock(Date.UTC(year, month, 1), zone);
    return thisMonth > from ? thisMonth : nineOClock(Date.UTC(year, month + 1, 1), zone);
  }
  const step = frequency === 'weekly' ? 7 : 1;
  let day = Date.UTC(year, month, local.getUTCDate());
  if (frequency === 'weekly') day += ((8 - new Date(day).getUTCDay()) % 7) * 86_400_000;
  while (nineOClock(day, zone) <= from) day += step * 86_400_000;
  return nineOClock(day, zone);
}
