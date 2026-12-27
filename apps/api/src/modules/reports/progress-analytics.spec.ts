import { ProgressBucket, completionSeries, matchesState, progressState, sortProgressRows, type ProgressRow } from './progress-analytics.js';

const row = (over: Partial<Parameters<typeof progressState>[0]> = {}) => ({ status: 'not_started' as const, testResult: 'no_test' as const, overdue: false, ...over });

describe('analysis of progress counts (stage 27.12)', () => {
  it('puts every pair into one state in a fixed order', () => {
    expect(progressState(row({ status: 'completed' }))).toBe('passed');
    expect(progressState(row({ status: 'completed', testResult: 'failed' }))).toBe('passed');
    expect(progressState(row({ status: 'in_progress', testResult: 'failed', overdue: true }))).toBe('overdue');
    expect(progressState(row({ status: 'in_progress', overdue: true }))).toBe('overdue');
    expect(progressState(row({ status: 'in_progress' }))).toBe('inProgress');
    expect(progressState(row())).toBe('notStarted');
  });

  it('counts a failed test on top of the state, only while the course is not completed', () => {
    const late = row({ status: 'in_progress', testResult: 'failed', overdue: true });
    const bucket = new ProgressBucket();
    bucket.addRow(late as never);
    bucket.addRow(row({ status: 'completed', testResult: 'failed' }) as never);
    expect(bucket.counts()).toMatchObject({ assigned: 2, passed: 1, overdue: 1, failed: 1, percent: 50 });
    expect([matchesState(late, 'failed'), matchesState(late, 'overdue'), matchesState(row({ status: 'completed', testResult: 'failed' }), 'failed')]).toEqual([true, true, false]);
  });

  it('counts the trained share and the average score', () => {
    const bucket = new ProgressBucket();
    bucket.add('passed', 90);
    bucket.add('passed', 70);
    bucket.add('overdue', null);
    bucket.add('failed', 40);
    expect(bucket.counts()).toEqual({ assigned: 4, passed: 2, failed: 1, inProgress: 0, notStarted: 0, overdue: 1, percent: 50, avgScore: 67 });
    expect(new ProgressBucket().counts()).toMatchObject({ assigned: 0, percent: 0, avgScore: null });
  });

  it('sorts by a number or by name and keeps ties stable', () => {
    const make = (id: string, name: string, percent: number, avgScore: number | null): ProgressRow => ({ id, name, assigned: 1, passed: 0, failed: 0, inProgress: 0, notStarted: 0, overdue: 0, percent, avgScore });
    const rows = [make('1', 'Борис', 50, 70), make('2', 'Анна', 50, null), make('3', 'Вера', 90, 80)];
    expect(sortProgressRows(rows, 'percent', 'desc').map((item) => item.id)).toEqual(['3', '2', '1']);
    expect(sortProgressRows(rows, 'name', 'asc').map((item) => item.name)).toEqual(['Анна', 'Борис', 'Вера']);
    expect(sortProgressRows(rows, 'avgScore', 'asc').map((item) => item.id)).toEqual(['2', '1', '3']);
  });

  it('builds a daily line for a short period and a weekly one for a long period', () => {
    const daily = completionSeries([new Date('2026-12-02T10:00:00Z'), new Date('2026-12-02T12:00:00Z'), new Date('2026-12-04T09:00:00Z')], new Date('2026-12-01T00:00:00Z'), new Date('2026-12-05T00:00:00Z'));
    expect(daily).toEqual([
      { date: '2026-12-01', value: 0 }, { date: '2026-12-02', value: 2 }, { date: '2026-12-03', value: 0 }, { date: '2026-12-04', value: 1 }, { date: '2026-12-05', value: 0 },
    ]);
    const weekly = completionSeries([new Date('2026-06-10T10:00:00Z')], new Date('2026-05-01T00:00:00Z'), new Date('2026-07-01T00:00:00Z'));
    expect(weekly.length).toBeLessThan(15);
    expect(weekly.every((point) => new Date(`${point.date}T00:00:00Z`).getUTCDay() === 1)).toBe(true);
    expect(weekly.find((point) => point.value === 1)?.date).toBe('2026-06-08');
  });
});
