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
