export type ResultAttempt = { id: string; assessmentId: string; userId: string; percentage: number; passed: boolean; completedAt: string | null };
export type ResultAssessment = { id: string; courseId: string; title: string; passingScore: number };

/** Ten buckets of ten points: how many attempts scored 0–9, 10–19 … 90–100. */
export function scoreBuckets(attempts: readonly ResultAttempt[]): number[] {
  const buckets = Array.from({ length: 10 }, () => 0);
  for (const attempt of attempts) {
    const index = Math.min(9, Math.max(0, Math.floor(attempt.percentage / 10)));
    buckets[index] = (buckets[index] ?? 0) + 1;
  }
  return buckets;
}

export type TestStats = { assessment: ResultAssessment; attempts: number; average: number; passRate: number };

/** Per test: how many attempts, the average score and the share of passed attempts. */
export function testStats(assessments: readonly ResultAssessment[], attempts: readonly ResultAttempt[]): TestStats[] {
  return assessments.map((assessment) => {
    const own = attempts.filter((attempt) => attempt.assessmentId === assessment.id);
    const average = own.length ? Math.round(own.reduce((sum, attempt) => sum + attempt.percentage, 0) / own.length) : 0;
    const passRate = own.length ? Math.round((own.filter((attempt) => attempt.passed).length / own.length) * 100) : 0;
    return { assessment, attempts: own.length, average, passRate };
  });
}

export type NeedHelp = { userId: string; failed: number; lastPercentage: number; courseId: string };

/** People whose latest attempt is not passed, the most failed attempts first (at most `limit`). */
export function needHelp(assessments: readonly ResultAssessment[], attempts: readonly ResultAttempt[], limit = 5): NeedHelp[] {
  const courseOf = new Map(assessments.map((assessment) => [assessment.id, assessment.courseId]));
  const byUser = new Map<string, ResultAttempt[]>();
  for (const attempt of attempts) byUser.set(attempt.userId, [...(byUser.get(attempt.userId) ?? []), attempt]);
  const rows: NeedHelp[] = [];
  for (const [userId, list] of byUser) {
    const latest = [...list].sort((a, b) => new Date(b.completedAt ?? 0).getTime() - new Date(a.completedAt ?? 0).getTime())[0];
    if (!latest || latest.passed) continue;
    rows.push({ userId, failed: list.filter((attempt) => !attempt.passed).length, lastPercentage: latest.percentage, courseId: courseOf.get(latest.assessmentId) ?? '' });
  }
  return rows.sort((a, b) => b.failed - a.failed).slice(0, limit);
}

export type ScoredAttempt = ResultAttempt & { startedAt?: string | null };

/** The average score of the attempts; zero without attempts. */
export function averageScore(attempts: readonly ResultAttempt[]): number {
  return attempts.length ? Math.round(attempts.reduce((sum, attempt) => sum + attempt.percentage, 0) / attempts.length) : 0;
}

const doneAt = (attempt: ResultAttempt) => new Date(attempt.completedAt ?? 0).getTime();

/** «Сдали с первого раза»: the share of first attempts (one per person and test) that are passed. */
export function firstTryPassRate(attempts: readonly ResultAttempt[]): number {
  const first = new Map<string, ResultAttempt>();
  for (const attempt of attempts) {
    const key = `${attempt.userId}:${attempt.assessmentId}`;
    const known = first.get(key);
    if (!known || doneAt(attempt) < doneAt(known)) first.set(key, attempt);
  }
  return first.size ? Math.round(([...first.values()].filter((attempt) => attempt.passed).length / first.size) * 100) : 0;
}

/** Minutes from the start of an attempt to its end, at least one; null when either time is unknown. */
export function attemptMinutes(attempt: ScoredAttempt): number | null {
  if (!attempt.startedAt || !attempt.completedAt) return null;
  return Math.max(1, Math.round((doneAt(attempt) - new Date(attempt.startedAt).getTime()) / 60_000));
}

/**
 * The average score of each of the last `days` days. A day without attempts repeats the day before, the days before the
 * first attempt repeat its value, so the line has no holes.
 */
export function dailyScores(attempts: readonly ResultAttempt[], now: number, days = 90): { dates: string[]; values: number[] } {
  const byDay = new Map<string, ResultAttempt[]>();
  for (const attempt of attempts) {
    if (!attempt.completedAt) continue;
    const day = attempt.completedAt.slice(0, 10);
    byDay.set(day, [...(byDay.get(day) ?? []), attempt]);
  }
  const dates = Array.from({ length: days }, (_, index) => new Date(now - (days - 1 - index) * 86_400_000).toISOString().slice(0, 10));
  const found = dates.map((date) => byDay.get(date)).find((list) => list !== undefined);
  let last = found ? averageScore(found) : 0;
  const values = dates.map((date) => {
    const list = byDay.get(date);
    if (list) last = averageScore(list);
    return last;
  });
  return { dates, values };
}

export type CourseAssignmentRecord = { courseId: string; status: string; dueAt: string | null; userId: string | null; score?: number | null };
export type CourseResult = { courseId: string; assigned: number; done: number; percent: number; overdue: number; score: number | null };

/** Per course with assignments: how many are assigned, finished and overdue, and the average final score. */
export function courseResults(assignments: readonly CourseAssignmentRecord[], now: number): CourseResult[] {
  const byCourse = new Map<string, CourseAssignmentRecord[]>();
  for (const item of assignments) {
    if (item.status === 'cancelled') continue;
    byCourse.set(item.courseId, [...(byCourse.get(item.courseId) ?? []), item]);
  }
  return [...byCourse].map(([courseId, list]) => {
    const done = list.filter((item) => item.status === 'completed');
    const scores = done.map((item) => item.score).filter((score): score is number => typeof score === 'number');
    return {
      courseId,
      assigned: list.length,
      done: done.length,
      percent: Math.round((done.length / list.length) * 100),
      overdue: list.filter((item) => item.status !== 'completed' && item.dueAt !== null && new Date(item.dueAt).getTime() < now).length,
      score: scores.length ? Math.round(scores.reduce((sum, score) => sum + score, 0) / scores.length) : null,
    };
  });
}
