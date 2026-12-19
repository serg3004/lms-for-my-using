import { describe, expect, it } from 'vitest';

import { greetingFor, heatLevel, linePoints, percentOf } from './model.js';

describe('home model', () => {
  it('greets by the hour', () => {
    expect([4, 5, 11, 12, 17, 18, 22, 23, 0].map(greetingFor)).toEqual(['night', 'morning', 'morning', 'day', 'day', 'evening', 'evening', 'night', 'night']);
  });

  it('draws a line from edge to edge', () => {
    expect(linePoints([0, 10], 100, 50, 10, 5)).toBe('0,45 100,5');
    expect(linePoints([0], 100, 50, 0, 5)).toBe('0,45');
    expect(linePoints([], 100, 50, 10)).toBe('');
  });

  it('counts a share and levels of heat', () => {
    expect(percentOf(1, 3)).toBe(33);
    expect(percentOf(1, 0)).toBe(0);
    expect([null, 0, 19, 20, 40, 60, 80, 100].map(heatLevel)).toEqual([null, 0, 0, 1, 2, 3, 4, 4]);
  });
});
