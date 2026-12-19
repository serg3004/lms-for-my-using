import { sparkline } from './admin-home.service.js';

describe('sparkline', () => {
  const now = new Date('2026-12-19T10:00:00Z');

  it('puts today in the last place and counts each day', () => {
    const line = sparkline([new Date('2026-12-19T01:00:00Z'), new Date('2026-12-19T23:00:00Z'), new Date('2026-12-18T12:00:00Z')], now);
    expect(line).toHaveLength(30);
    expect(line.slice(-2)).toEqual([1, 2]);
    expect(line.reduce((sum, value) => sum + value, 0)).toBe(3);
  });

  it('ignores days outside the window', () => {
    expect(sparkline([new Date('2026-11-01T00:00:00Z'), new Date('2027-01-01T00:00:00Z')], now).every((value) => value === 0)).toBe(true);
  });
});
