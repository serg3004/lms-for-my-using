import { longreadResultMetadataSchema } from '../../common/assessment-frozen.js';

type Finished = { percentage: number; passed: boolean; longreadMetadata: unknown };

/** The results of a longread test apart, version by version of the longread. */
function byVersion(attempts: Finished[]) {
  const groups = new Map<string, { lessonId: string | null; longreadId: string | null; version: number; attemptsCount: number; passedCount: number; percentages: number[] }>();
  for (const attempt of attempts) {
    const parsed = longreadResultMetadataSchema.safeParse(attempt.longreadMetadata);
    if (!parsed.success) continue;
    const { lessonId, longreadId, version } = parsed.data;
    const key = `${lessonId ?? longreadId}:${version}`;
    const group = groups.get(key) ?? { lessonId, longreadId: longreadId ?? null, version, attemptsCount: 0, passedCount: 0, percentages: [] };
    group.attemptsCount++; group.passedCount += Number(attempt.passed); group.percentages.push(attempt.percentage); groups.set(key, group);
  }
  return [...groups.values()].map(({ percentages, ...group }) => ({ ...group, averagePercentage: Math.round(percentages.reduce((sum, value) => sum + value, 0) / percentages.length) }));
}

export function attemptTotals(attempts: Finished[]) {
  const attemptsCount = attempts.length;
  const passedCount = attempts.filter((attempt) => attempt.passed).length;
  const percentages = attempts.map((attempt) => attempt.percentage);
  const versions = byVersion(attempts);
  return {
    attemptsCount,
    passedCount,
    failedCount: attemptsCount - passedCount,
    averagePercentage: attemptsCount > 0 ? Math.round(percentages.reduce((sum, value) => sum + value, 0) / attemptsCount) : 0,
    highestPercentage: attemptsCount > 0 ? Math.max(...percentages) : 0,
    lowestPercentage: attemptsCount > 0 ? Math.min(...percentages) : 0,
    ...(versions.length ? { versions } : {}),
  };
}
