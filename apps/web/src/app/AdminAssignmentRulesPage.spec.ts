import { describe, expect, it } from 'vitest';

import { isDraftReady } from './AdminAssignmentRulesPage.js';

describe('isDraftReady', () => {
  const base = { name: 'Welcome', courseIds: ['c1'], dueDays: 14 };

  it('accepts a rule with a name, a course and a sensible term', () => {
    expect(isDraftReady(base)).toBe(true);
  });

  it('refuses a blank name, no courses or a term outside 1-365 days', () => {
    expect(isDraftReady({ ...base, name: '   ' })).toBe(false);
    expect(isDraftReady({ ...base, courseIds: [] })).toBe(false);
    expect(isDraftReady({ ...base, dueDays: 0 })).toBe(false);
    expect(isDraftReady({ ...base, dueDays: 366 })).toBe(false);
    expect(isDraftReady({ ...base, dueDays: 2.5 })).toBe(false);
  });
});
