import { departmentShares, learningNumbers, runningTotal } from './admin-home-metrics.js';
import type { CourseUserRow } from './course-analytics.js';

const row = (status: CourseUserRow['status'], completedAt: string | null = null) => ({ status, completedAt: completedAt ? new Date(completedAt) : null }) as CourseUserRow;

describe('learningNumbers', () => {
  const monthAgo = new Date('2026-11-15T09:00:00Z');

  it('counts a finished course as completed even when the test was failed', () => {
    const rows = [{ ...row('completed', '2026-12-01T10:00:00Z'), testResult: 'failed' } as CourseUserRow, row('in_progress'), row('not_started'), row('completed', '2026-10-01T10:00:00Z')];
    expect(learningNumbers(rows, monthAgo)).toMatchObject({ assigned: 4, started: 3, completed: 2, percent: 50, deltaMonth: 25 });
  });

  it('is all zero without assignments', () => {
    expect(learningNumbers([], monthAgo)).toMatchObject({ assigned: 0, started: 0, completed: 0, percent: 0, deltaMonth: 0, completedDates: [] });
  });
});

describe('runningTotal', () => {
  it('adds every day to the number of people before the window', () => {
    expect(runningTotal(35, [0, 2, 0, 1])).toEqual([35, 37, 37, 38]);
    expect(runningTotal(0, [])).toEqual([]);
  });
});

describe('departmentShares', () => {
  it('puts the best share first and breaks ties by size and name', () => {
    const list = departmentShares([
      { id: 'a', name: 'Склад', assigned: 10, completed: 3 },
      { id: 'b', name: 'Офис', assigned: 4, completed: 3 },
      { id: 'c', name: 'Кухня', assigned: 10, completed: 3 },
    ]);
    expect(list.map((item) => [item.id, item.percent])).toEqual([['b', 75], ['c', 30], ['a', 30]]);
  });
});
