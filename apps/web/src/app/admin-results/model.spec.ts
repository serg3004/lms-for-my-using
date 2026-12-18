import { describe, expect, it } from 'vitest';

import { needHelp, scoreBuckets, testStats, type ResultAssessment, type ResultAttempt } from './model.js';

const tests: ResultAssessment[] = [
  { id: 't1', courseId: 'c1', title: 'Safety', passingScore: 70 },
  { id: 't2', courseId: 'c2', title: 'Hygiene', passingScore: 70 },
];
const attempt = (id: string, assessmentId: string, userId: string, percentage: number, day: number): ResultAttempt => ({
  id, assessmentId, userId, percentage, passed: percentage >= 70, completedAt: `2027-03-${String(day).padStart(2, '0')}T10:00:00Z`,
});

describe('scoreBuckets', () => {
  it('puts 100 into the last bucket and 0 into the first', () => {
    const buckets = scoreBuckets([attempt('a', 't1', 'u', 100, 1), attempt('b', 't1', 'u', 0, 2), attempt('c', 't1', 'u', 69, 3), attempt('d', 't1', 'u', 70, 4)]);
    expect(buckets[0]).toBe(1);
    expect(buckets[6]).toBe(1);
    expect(buckets[7]).toBe(1);
    expect(buckets[9]).toBe(1);
    expect(buckets.reduce((sum, value) => sum + value, 0)).toBe(4);
  });
});

describe('testStats', () => {
  it('counts attempts, the average and the pass rate per test, and is zero for a test without attempts', () => {
    const stats = testStats(tests, [attempt('a', 't1', 'u1', 90, 1), attempt('b', 't1', 'u2', 50, 2)]);
    expect(stats[0]).toMatchObject({ attempts: 2, average: 70, passRate: 50 });
    expect(stats[1]).toMatchObject({ attempts: 0, average: 0, passRate: 0 });
  });
});

describe('needHelp', () => {
  it('lists people whose latest attempt failed, most failures first', () => {
    const rows = needHelp(tests, [
      attempt('a', 't1', 'u1', 40, 1), attempt('b', 't1', 'u1', 50, 2),
      attempt('c', 't1', 'u2', 30, 3),
      attempt('d', 't2', 'u3', 20, 1), attempt('e', 't2', 'u3', 95, 5),
    ]);
    expect(rows.map((row) => row.userId)).toEqual(['u1', 'u2']);
    expect(rows[0]).toMatchObject({ failed: 2, lastPercentage: 50, courseId: 'c1' });
  });

  it('is limited to the asked number', () => {
    const many = Array.from({ length: 8 }, (_, index) => attempt(`x${index}`, 't1', `u${index}`, 10, 1));
    expect(needHelp(tests, many, 3)).toHaveLength(3);
  });
});
