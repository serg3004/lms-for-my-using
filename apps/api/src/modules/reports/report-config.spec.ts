import { nextRunAfter, progressQueryFromConfig, resolvePeriod } from './report-config.js';
import { reportConfigSchema } from './reports.schemas.js';

describe('report period and timetable (stage 27.12)', () => {
  const now = new Date('2026-12-18T10:00:00Z');

  it('counts a preset back from the moment of the report and keeps a custom period as two whole days', () => {
    expect(resolvePeriod({ period: 'all' }, now)).toEqual({});
    expect(resolvePeriod({ period: '30' }, now)).toEqual({ from: new Date('2026-11-18T10:00:00Z'), to: now });
    expect(resolvePeriod({ period: 'custom', from: '2026-12-01', to: '2026-12-05' }, now)).toEqual({ from: new Date('2026-12-01T00:00:00.000Z'), to: new Date('2026-12-05T23:59:59.999Z') });
  });

  it('refuses a custom period without both days or in the wrong order', () => {
    expect(reportConfigSchema.safeParse({ period: 'custom', from: '2026-12-05' }).success).toBe(false);
    expect(reportConfigSchema.safeParse({ period: 'custom', from: '2026-12-05', to: '2026-12-01' }).success).toBe(false);
    expect(reportConfigSchema.safeParse({ period: 'custom', from: '2026-12-01', to: '2026-12-05' }).success).toBe(true);
    expect(reportConfigSchema.safeParse({ period: '7', unknown: 1 }).success).toBe(false);
  });

  it('turns a saved config into the query of the analysis', () => {
    const query = progressQueryFromConfig(reportConfigSchema.parse({ period: '7', dimension: 'departments', departmentId: '9c1b6f4e-0000-4000-8000-000000000001', state: 'overdue' }), now);
    expect(query).toMatchObject({ dimension: 'departments', state: 'overdue', includeDescendants: true, from: new Date('2026-12-11T10:00:00Z'), to: now });
  });

  it('finds the next moment of a timetable', () => {
    expect(nextRunAfter('daily', new Date('2026-12-18T08:00:00Z')).toISOString()).toBe('2026-12-18T09:00:00.000Z');
    expect(nextRunAfter('daily', new Date('2026-12-18T09:00:00Z')).toISOString()).toBe('2026-12-19T09:00:00.000Z');
    expect(nextRunAfter('weekly', new Date('2026-12-18T10:00:00Z')).toISOString()).toBe('2026-12-21T09:00:00.000Z');
    expect(nextRunAfter('weekly', new Date('2026-12-21T08:00:00Z')).toISOString()).toBe('2026-12-21T09:00:00.000Z');
    expect(nextRunAfter('weekly', new Date('2026-12-21T10:00:00Z')).toISOString()).toBe('2026-12-28T09:00:00.000Z');
    expect(nextRunAfter('monthly', new Date('2026-12-18T10:00:00Z')).toISOString()).toBe('2027-01-01T09:00:00.000Z');
    expect(nextRunAfter('monthly', new Date('2026-12-01T08:00:00Z')).toISOString()).toBe('2026-12-01T09:00:00.000Z');
  });

  it('fires at 09:00 on the clock of the owner', () => {
    const at = (frequency: 'daily' | 'weekly' | 'monthly', from: string, zone: string) => nextRunAfter(frequency, new Date(from), zone).toISOString();
    expect(at('daily', '2026-12-18T03:00:00Z', 'Asia/Almaty')).toBe('2026-12-18T04:00:00.000Z');
    expect(at('daily', '2026-12-18T04:00:00Z', 'Asia/Almaty')).toBe('2026-12-19T04:00:00.000Z');
    // Saturday 20:00 UTC is already Sunday 01:00 in Almaty; the next Monday is the 21st.
    expect(at('weekly', '2026-12-19T20:00:00Z', 'Asia/Almaty')).toBe('2026-12-21T04:00:00.000Z');
    expect(at('monthly', '2026-12-31T23:00:00Z', 'Asia/Almaty')).toBe('2027-01-01T04:00:00.000Z');
    // Summer time: the same wall clock, another offset.
    expect(at('daily', '2027-03-27T12:00:00Z', 'Europe/Berlin')).toBe('2027-03-28T07:00:00.000Z');
    expect(at('daily', '2027-10-30T12:00:00Z', 'Europe/Berlin')).toBe('2027-10-31T08:00:00.000Z');
    expect(at('daily', '2026-12-18T08:00:00Z', 'Mars/Base')).toBe('2026-12-18T09:00:00.000Z');
  });
});
