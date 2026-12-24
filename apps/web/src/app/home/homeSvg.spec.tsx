import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { KpiRing, KpiSpark, ProgressChart } from './homeSvg.js';

describe('pictures of the home page', () => {
  it('draws a sparkline in the colour of the card with a label', () => {
    const html = renderToStaticMarkup(<KpiSpark color="#4f46e5" label="Users" values={[0, 2, 4]} />);
    expect(html).toContain('aria-label="Users"');
    expect(html).toContain('stroke="#4f46e5"');
    expect(html).toContain('M0.0 27.0L48.0 15.0L96.0 3.0');
  });

  it('draws a ring with the text in the middle and never more than the whole circle', () => {
    const html = renderToStaticMarkup(<KpiRing color="#10b981" label="Done" percent={150} text="150%" />);
    expect(html).toContain('150%</text>');
    expect(html).toContain('stroke-dasharray="150.8 150.8"');
    expect(renderToStaticMarkup(<KpiRing color="#10b981" label="Done" percent={-5} text="0%" />)).toContain('stroke-dasharray="0.0 150.8"');
  });

  it('draws one line and one area for every series of the chart over a common scale', () => {
    const lines = [
      { key: 'completions', color: '#4f46e5', name: 'Done', values: [1, 2, 3] },
      { key: 'assignments', color: '#06b6d4', name: 'Given', values: [5, 0, 1] },
    ];
    const html = renderToStaticMarkup(<ProgressChart dates={['2026-12-01', '2026-12-02', '2026-12-03']} label="Chart" lang="en" lines={lines} />);
    expect(html).toContain('aria-label="Chart"');
    expect(html).toContain('stroke="#4f46e5"');
    expect(html).toContain('stroke="#06b6d4"');
    expect(html).toContain('Dec 1');
    expect(html).toContain('Dec 3');
  });
});
