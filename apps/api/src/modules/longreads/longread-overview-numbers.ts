import { learningHistorySchema } from '@lms/shared/longread-progress';

import type { SnapshotChapter } from './longread-publish-check.js';

/** The numbers of the analytics page of the longread library, counted from the readings the service has loaded. */

const DAY = 86_400_000;

export type ReadingRecord = { userId: string; status: string; score: number | null; createdAt: Date; updatedAt: Date; completedAt: Date | null; longreadReadingState: unknown };
export type ReadingRow = { longreadId: string; userId: string; completed: boolean; percent: number; startedAt: Date; completedAt: Date | null; updatedAt: Date; chapters: Record<string, unknown> };
export type OverviewDocument = { longreadId: string | null; publishedRevision: { snapshot: unknown } | null };

const median = (values: number[]) => {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b), middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle]! : Math.round((sorted[middle - 1]! + sorted[middle]!) / 2);
};
const share = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : 0);
export const dayKey = (date: Date) => date.toISOString().slice(0, 10);

function toRow(longreadId: string, item: ReadingRecord): ReadingRow {
  const state = (item.longreadReadingState ?? {}) as { version?: number; learning?: unknown };
  const parsed = learningHistorySchema.safeParse(state.learning);
  const completed = item.status === 'completed';
  return { longreadId, userId: item.userId, completed, percent: completed ? 100 : item.score ?? 0, startedAt: item.createdAt, completedAt: item.completedAt, updatedAt: item.updatedAt,
    chapters: parsed.success ? parsed.data[String(state.version)]?.chapters ?? {} : {} };
}

/** One line per reading; the progress of a lesson counts for the longread that stands in it. */
export function readingRows(readings: Array<ReadingRecord & { longreadId: string }>, progress: Array<ReadingRecord & { lessonId: string | null }>, lessonOwner: ReadonlyMap<string, string>): ReadingRow[] {
  return [
    ...readings.map((item) => toRow(item.longreadId, item)),
    ...progress.flatMap((item) => { const owner = item.lessonId ? lessonOwner.get(item.lessonId) : undefined; return owner ? [toRow(owner, item)] : []; }),
  ];
}

export function keyNumbers(rows: ReadingRow[], answered: number, notes: number) {
  const readers = new Set(rows.map((row) => row.userId)).size;
  const finished = rows.filter((row) => row.completed);
  const durations = finished.filter((row) => row.completedAt).map((row) => Math.max(0, Math.round((row.completedAt!.getTime() - row.startedAt.getTime()) / 1000)));
  return {
    views: rows.length, readers, finishedPercent: share(finished.length, rows.length),
    medianMinutes: durations.length ? Math.max(1, Math.round(median(durations)! / 60)) : null,
    answeredPercent: share(answered, readers), notes,
  };
}

/** Where readers stop: how many of the readers got to each chapter, by the title of the chapter. */
export function chapterStops(rows: ReadingRow[], documents: OverviewDocument[]) {
  const titles = new Map<string, Map<string, string>>();
  for (const document of documents) {
    if (!document.longreadId) continue;
    const snapshot = (document.publishedRevision?.snapshot ?? []) as SnapshotChapter[];
    titles.set(document.longreadId, new Map<string, string>(snapshot.filter((chapter) => !chapter.hidden).map((chapter) => [chapter.anchor, chapter.title ?? ''])));
  }
  const reach = new Map<string, { title: string; readers: number; reached: number }>();
  for (const row of rows) {
    for (const [anchor, title] of titles.get(row.longreadId) ?? []) {
      const key = title.trim().toLowerCase();
      const entry = reach.get(key) ?? { title, readers: 0, reached: 0 };
      entry.readers += 1;
      if (row.chapters[anchor] || row.completed) entry.reached += 1;
      reach.set(key, entry);
    }
  }
  return [...reach.values()].sort((a, b) => b.readers - a.readers || a.title.localeCompare(b.title)).slice(0, 8).map((entry) => ({ title: entry.title, percent: share(entry.reached, entry.readers), readers: entry.readers }));
}

/** Views by day (every day of the period, up to 90 shown, the last ones). */
export function viewsPerDay(rows: ReadingRow[], from: Date, to: Date) {
  const perDayMap = new Map<string, number>();
  for (const row of rows) perDayMap.set(dayKey(row.updatedAt), (perDayMap.get(dayKey(row.updatedAt)) ?? 0) + 1);
  const days: { day: string; views: number }[] = [];
  const spanDays = Math.min(90, Math.max(1, Math.ceil((to.getTime() - from.getTime()) / DAY)));
  for (let step = spanDays - 1; step >= 0; step -= 1) { const day = dayKey(new Date(to.getTime() - step * DAY)); days.push({ day, views: perDayMap.get(day) ?? 0 }); }
  return days;
}

export function topLongreads(chosen: Array<{ id: string; title: string }>, rows: ReadingRow[]) {
  const byLongread = new Map<string, ReadingRow[]>();
  for (const row of rows) byLongread.set(row.longreadId, [...(byLongread.get(row.longreadId) ?? []), row]);
  return chosen.map((item) => {
    const mine = byLongread.get(item.id) ?? [];
    return { id: item.id, title: item.title, readers: new Set(mine.map((row) => row.userId)).size, views: mine.length, finishedPercent: share(mine.filter((row) => row.completed).length, mine.length),
      averageProgress: mine.length ? Math.round(mine.reduce((sum, row) => sum + row.percent, 0) / mine.length) : 0 };
  }).filter((item) => item.views > 0).sort((a, b) => b.views - a.views || a.title.localeCompare(b.title)).slice(0, 8);
}

export function departmentStats(rows: ReadingRow[], department: ReadonlyMap<string, string>) {
  const groups = new Map<string, ReadingRow[]>();
  for (const row of rows) { const name = department.get(row.userId) ?? ''; groups.set(name, [...(groups.get(name) ?? []), row]); }
  return [...groups.entries()].map(([name, mine]) => ({
    name: name || null, readers: new Set(mine.map((row) => row.userId)).size, finishedPercent: share(mine.filter((row) => row.completed).length, mine.length),
  })).sort((a, b) => b.readers - a.readers || (a.name ?? '').localeCompare(b.name ?? '')).slice(0, 8);
}
