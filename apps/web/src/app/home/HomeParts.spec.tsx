import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { AreaChart, HeatTable, Ring, Spark } from './HomeParts.js';

describe('home parts', () => {
  it('draws a line for the last days', () => {
    const html = renderToStaticMarkup(<Spark label="Users" line={[0, 2, 4]} />);
    expect(html).toContain('aria-label="Users"');
    expect(html).toContain('points="0,29 60,16 120,3"');
  });

  it('keeps a ring inside 0..100', () => {
    expect(renderToStaticMarkup(<Ring label="Done" value={150} />)).toContain('stroke-dasharray="94.24777960769379 0"');
    expect(renderToStaticMarkup(<Ring label="Done" value={-5} />)).toContain('stroke-dasharray="0 94.24777960769379"');
  });

  it('writes the totals of every line of the chart', () => {
    const points = [{ date: '2026-12-01', value: 1 }, { date: '2026-12-02', value: 2 }];
    const html = renderToStaticMarkup(<AreaChart label="Chart" lang="en" lines={[{ key: 'completions', points }, { key: 'assignments', points: [{ date: '2026-12-01', value: 5 }] }]} names={{ completions: 'Done', assignments: 'Given' }} />);
    expect(html).toContain('Done: <b>3</b>');
    expect(html).toContain('Given: <b>5</b>');
  });

  it('shows a dash for a pair without people and the number for the rest', () => {
    const heat = { departments: [{ id: 'd', name: 'Sales' }], courses: [{ id: 'a', title: 'Safety' }, { id: 'b', title: 'Service' }], cells: [[85, null]] };
    const html = renderToStaticMarkup(<HeatTable empty="none" heat={heat} />);
    expect(html).toContain('hm-heat__cell--4">85%');
    expect(html).toContain('hm-heat__cell--none">—');
    expect(renderToStaticMarkup(<HeatTable empty="Nothing here" heat={{ departments: [], courses: [], cells: [] }} />)).toContain('Nothing here');
  });
});
