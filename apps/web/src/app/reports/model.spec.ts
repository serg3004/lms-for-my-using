import { describe, expect, it } from 'vitest';
import { activeFilters, clearFilters, filterValue, periodProblem, setFilter, share, withDimension, withPeriod } from './model.js';

describe('reports model (stage 27.12)', () => {
  it('checks a custom period', () => {
    expect(periodProblem({ period: '30' })).toBeNull();
    expect(periodProblem({ period: 'custom', from: '2026-12-01' })).toBe('incomplete');
    expect(periodProblem({ period: 'custom', from: '2026-12-05', to: '2026-12-01' })).toBe('order');
    expect(periodProblem({ period: 'custom', from: '2026-12-01', to: '2026-12-05' })).toBeNull();
  });

  it('drops the own days when a preset is chosen', () => {
    expect(withPeriod({ period: 'custom', from: '2026-12-01', to: '2026-12-05', dimension: 'users' }, '7')).toEqual({ period: '7', dimension: 'users' });
    expect(withPeriod({ period: '7', from: undefined }, 'custom')).toMatchObject({ period: 'custom' });
  });

  it('keeps filters and forgets columns and sorting when the slice changes', () => {
    const config = { period: '30' as const, dimension: 'users' as const, departmentId: 'd1', columns: ['name'], sort: 'percent' as const, direction: 'desc' as const };
    expect(withDimension(config, 'courses')).toEqual({ period: '30', dimension: 'courses', departmentId: 'd1' });
  });

  it('turns filters on and off', () => {
    let config = setFilter({ period: 'all' }, 'courseId', 'c1');
    config = setFilter(config, 'state', 'overdue');
    expect(activeFilters(config)).toEqual(['courseId', 'state']);
    expect(filterValue(config, 'courseId')).toBe('c1');
    expect(setFilter(config, 'courseId', '').courseIds).toBeUndefined();
    expect(clearFilters({ ...config, search: 'x', departmentId: 'd' })).toEqual({ period: 'all' });
  });

  it('computes shares', () => {
    expect(share(1, 3)).toBe(33);
    expect(share(1, 0)).toBe(0);
  });
});
