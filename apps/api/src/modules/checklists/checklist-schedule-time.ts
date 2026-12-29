/** Plan 28.11 (7): when a repeating checklist runs, in the time zone of the person who set it. */
export type ScheduleRule = { frequency: string; weekdays: number[]; monthDay: number | null; time: string; timezone: string; lastRunOn: string | null };

export function isTimeZone(value: string) {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

/** The calendar day and the clock of a moment in a time zone. */
export function localMoment(now: Date, timezone: string) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(now);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((entry) => entry.type === type)!.value;
  return { date: `${part('year')}-${part('month')}-${part('day')}`, time: `${part('hour')}:${part('minute')}` };
}

function runsOn(rule: ScheduleRule, day: Date) {
  if (rule.frequency === 'monthly') {
    const lastDay = new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth() + 1, 0)).getUTCDate();
    // «31st» in a shorter month means its last day.
    return day.getUTCDate() === Math.min(rule.monthDay ?? 1, lastDay);
  }
  return rule.weekdays.includes(day.getUTCDay() || 7);
}

export function isScheduleDue(rule: ScheduleRule, now: Date) {
  const local = localMoment(now, rule.timezone);
  return rule.lastRunOn !== local.date && local.time >= rule.time && runsOn(rule, new Date(`${local.date}T00:00:00Z`));
}

/** The next day it runs, `YYYY-MM-DD` in its own time zone; null when no day of the rule exists. */
export function nextRunDate(rule: ScheduleRule, now: Date) {
  const local = localMoment(now, rule.timezone);
  const day = new Date(`${local.date}T00:00:00Z`);
  for (let step = 0; step <= 62; step += 1) {
    const date = day.toISOString().slice(0, 10);
    if (runsOn(rule, day) && date !== rule.lastRunOn && (step > 0 || local.time < rule.time)) return date;
    day.setUTCDate(day.getUTCDate() + 1);
  }
  return null;
}
