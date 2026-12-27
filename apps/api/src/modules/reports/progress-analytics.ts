import type { CourseUserRow } from './course-analytics.js';

/**
 * Stage 27.12: the "analysis of progress" counts (like course-analytics.ts, pure functions over loaded rows).
 *
 * One (course, employee) row falls into exactly one state, checked in this order: passed (the course is completed),
 * overdue (the due date has passed), in progress, not started. "Обученность" is passed / assigned, the same number as
 * «Завершение» of the dashboard. `failed` is counted on top of the states: a course that is not completed and has a
 * failed test. The state `failed` itself is used only for the slice of tests (one attempt is passed or failed).
 */
export const PROGRESS_DIMENSIONS = ['users', 'departments', 'groups', 'courses', 'tests'] as const;
export type ProgressDimension = (typeof PROGRESS_DIMENSIONS)[number];
export const PROGRESS_STATES = ['passed', 'failed', 'inProgress', 'notStarted', 'overdue'] as const;
export type ProgressState = (typeof PROGRESS_STATES)[number];

export function progressState(row: Pick<CourseUserRow, 'status' | 'testResult' | 'overdue'>): ProgressState {
  if (row.status === 'completed') return 'passed';
  if (row.overdue) return 'overdue';
  return row.status === 'in_progress' ? 'inProgress' : 'notStarted';
}

const hasFailedTest = (row: Pick<CourseUserRow, 'status' | 'testResult'>): boolean => row.status !== 'completed' && row.testResult === 'failed';

export const matchesState = (row: Pick<CourseUserRow, 'status' | 'testResult' | 'overdue'>, state: ProgressState): boolean =>
  state === 'failed' ? hasFailedTest(row) : progressState(row) === state;

export type ProgressCounts = {
  assigned: number;
  passed: number;
  failed: number;
  inProgress: number;
  notStarted: number;
  overdue: number;
  percent: number;
  avgScore: number | null;
};

export class ProgressBucket {
  assigned = 0;
  passed = 0;
  failed = 0;
  inProgress = 0;
  notStarted = 0;
  overdue = 0;
  private scoreSum = 0;
  private scoreCount = 0;

  addRow(row: CourseUserRow): void {
    this.add(progressState(row), row.testPercent);
    if (hasFailedTest(row)) this.failed += 1;
  }

  add(state: ProgressState, score: number | null): void {
    this.assigned += 1;
    this[state] += 1;
    if (score !== null) {
      this.scoreSum += score;
      this.scoreCount += 1;
    }
  }

  counts(): ProgressCounts {
    return {
      assigned: this.assigned,
      passed: this.passed,
      failed: this.failed,
      inProgress: this.inProgress,
      notStarted: this.notStarted,
      overdue: this.overdue,
      percent: this.assigned === 0 ? 0 : Math.round((this.passed / this.assigned) * 100),
      avgScore: this.scoreCount === 0 ? null : Math.round(this.scoreSum / this.scoreCount),
    };
  }
}

export const SORT_KEYS = ['name', 'department', 'position', 'group', 'courseStatus', 'course', 'people', 'attempts', 'assigned', 'passed', 'failed', 'inProgress', 'notStarted', 'overdue', 'percent', 'avgScore'] as const;
export type SortKey = (typeof SORT_KEYS)[number];

/** `people` for departments and groups; `courseStatus` for courses; `course` and `attempts` for tests. */
export type ProgressRow = ProgressCounts & {
  id: string; name: string; department?: string; position?: string; group?: string;
  people?: number; courseStatus?: string; course?: string; attempts?: number;
};

export function sortProgressRows(rows: ProgressRow[], key: SortKey, direction: 'asc' | 'desc'): ProgressRow[] {
  const sign = direction === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    const left = a[key] ?? -1;
    const right = b[key] ?? -1;
    const order = typeof left === 'number' && typeof right === 'number' ? left - right : String(left).localeCompare(String(right), 'ru');
    return sign * order || a.name.localeCompare(b.name, 'ru') || a.id.localeCompare(b.id);
  });
}

type TestAttempt = { assessmentId: string; courseId: string | null; passed: boolean; percentage: number; assessment: { title: string } };

/** «Тесты»: attempts, passed and failed ones, the share of passed and the average score of each test. */
export function testSlice(attempts: TestAttempt[], courses: Map<string, string>, state?: ProgressState): ProgressRow[] {
  const tests = new Map<string, { name: string; course: string; bucket: ProgressBucket }>();
  for (const attempt of attempts) {
    const test = tests.get(attempt.assessmentId) ?? { name: attempt.assessment.title, course: courses.get(attempt.courseId ?? '') ?? '—', bucket: new ProgressBucket() };
    test.bucket.add(attempt.passed ? 'passed' : 'failed', attempt.percentage);
    tests.set(attempt.assessmentId, test);
  }
  return [...tests]
    .map(([id, test]) => ({ id, name: test.name, course: test.course, ...test.bucket.counts(), attempts: test.bucket.assigned }))
    .filter((row) => !state || row[state] > 0);
}

/** Completed courses per day (up to 45 days) or per week (Monday) for the line of the dashboard. */
export function completionSeries(dates: Date[], from: Date, to: Date): Array<{ date: string; value: number }> {
  const day = 86_400_000;
  const start = Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate());
  const end = Date.UTC(to.getUTCFullYear(), to.getUTCMonth(), to.getUTCDate());
  const daily = (end - start) / day <= 45;
  const bucketStart = (time: number) => {
    const midnight = Date.UTC(new Date(time).getUTCFullYear(), new Date(time).getUTCMonth(), new Date(time).getUTCDate());
    if (daily) return midnight;
    const weekday = (new Date(midnight).getUTCDay() + 6) % 7;
    return midnight - weekday * day;
  };
  const counts = new Map<number, number>();
  for (let time = bucketStart(start); time <= end; time += daily ? day : 7 * day) counts.set(time, 0);
  for (const date of dates) {
    const time = date.getTime();
    if (time < start || time >= end + day) continue;
    const key = bucketStart(time);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => a[0] - b[0]).map(([time, value]) => ({ date: new Date(time).toISOString().slice(0, 10), value }));
}
