import { describe, expect, it } from 'vitest';

import { chartGrid, chartIndexAt, chartLabelIndexes, chartPaths, chartTop, chartX, chartY, dayMonth, monthShort, ringArc, sparkPaths, sparkPoints } from './homeGeometry.js';

describe('geometry of the home page', () => {
  it('puts the smallest value of a sparkline at the bottom and the largest at the top', () => {
    const points = sparkPoints([2, 6, 4]);
    expect(points[0]).toEqual([0, 27]);
    expect(points[1]).toEqual([48, 3]);
    expect(points[2]).toEqual([96, 15]);
  });

  it('draws a flat line for equal values and for no values, and closes the area at the bottom', () => {
    expect(sparkPaths([5, 5]).line).toBe('M0.0 27.0L96.0 27.0');
    expect(sparkPaths([]).line).toBe('M0.0 27.0');
    expect(sparkPaths([1, 2]).area.endsWith('L96 30L0 30Z')).toBe(true);
  });

  it('keeps the arc of a ring between nothing and the whole circle', () => {
    const full = ringArc(100);
    expect(ringArc(150).dash).toBe(full.dash);
    expect(ringArc(-5).dash).toBe(0);
    expect(ringArc(50).dash).toBeCloseTo(full.length / 2);
    expect(full.radius).toBe(24);
  });

  it('chooses the top of the scale: a tenth above the largest value, in steps of 2 (10 above 50)', () => {
    const line = (values: number[]) => ({ key: 'a', color: '#000', name: 'a', values });
    expect(chartTop([line([3, 6])])).toBe(8);
    expect(chartTop([line([0])])).toBe(2);
    expect(chartTop([line([48, 66])])).toBe(80);
  });

  it('spreads the days over the width and the values over the height', () => {
    expect(chartX(0, 30)).toBe(40);
    expect(chartX(29, 30)).toBe(708);
    expect(chartY(0, 10)).toBe(224);
    expect(chartY(10, 10)).toBe(14);
    expect(chartGrid(8).map((tick) => tick.label)).toEqual(['0', '2', '4', '6', '8']);
    expect(chartPaths([0, 8], 8).line).toBe('M40.0 224.0L708.0 14.0');
  });

  it('labels about seven days and always the last one', () => {
    expect(chartLabelIndexes(30)).toEqual([0, 5, 10, 15, 20, 25, 29]);
    expect(chartLabelIndexes(3)).toEqual([0, 1, 2]);
  });

  it('finds the day under the pointer and stays inside the chart', () => {
    expect(chartIndexAt(-100, 30)).toBe(0);
    expect(chartIndexAt(5000, 30)).toBe(29);
    expect(chartIndexAt(chartX(10, 30), 30)).toBe(10);
  });

  it('writes the month in three letters in Russian and with the system name elsewhere', () => {
    const day = new Date('2026-12-15T00:00:00Z');
    expect(monthShort(day, 'ru')).toBe('дек');
    expect(dayMonth(day, 'ru')).toBe('15 дек');
    expect(dayMonth(day, 'en')).toBe('Dec 15');
  });
});
