import { currentTime } from './clock.js';

describe('currentTime', () => {
  const saved = process.env['LMS_FIXED_NOW'];
  afterEach(() => {
    if (saved === undefined) delete process.env['LMS_FIXED_NOW'];
    else process.env['LMS_FIXED_NOW'] = saved;
  });

  it('follows the real clock by default', () => {
    delete process.env['LMS_FIXED_NOW'];
    expect(Math.abs(currentTime().getTime() - Date.now())).toBeLessThan(1_000);
  });

  it('returns the pinned time while LMS_FIXED_NOW is set', () => {
    process.env['LMS_FIXED_NOW'] = '2026-12-15T09:00:00Z';
    expect(currentTime().toISOString()).toBe('2026-12-15T09:00:00.000Z');
  });
});
