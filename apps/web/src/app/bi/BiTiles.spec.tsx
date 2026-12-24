import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { BiDepartments, BiTiles } from './BiTiles.js';

const tiles = { completion: 52, overdue: 16, checksClean: null, checksViolations: 0, outOfZone: 0, readings: 3, certificates: 42, employees: 48 };

describe('«Единый дашборд»', () => {
  it('shows eight numbers in two rows; a problem counter is red while there is a problem and green when there is none', () => {
    const html = renderToStaticMarkup(<BiTiles tiles={tiles} />);
    expect(html.match(/class="bi-tiles"/g)).toHaveLength(2);
    expect(html.match(/class="bi-tile /g)).toHaveLength(8);
    expect(html).toContain('bi-tile--bad"><span aria-hidden="true"><svg');
    expect(html).toContain('<b>52%</b>');
    expect(html).toContain('<b>—</b>');
    expect(html.match(/bi-tile--bad/g)).toHaveLength(1);
    expect(html.match(/bi-tile--ok/g)).toHaveLength(2);
    expect(renderToStaticMarkup(<BiTiles tiles={{ ...tiles, overdue: 0, outOfZone: 6 }} />).match(/bi-tile--bad/g)).toHaveLength(1);
  });

  it('draws at most six bars; the best department is the longest, each bar has its own colour', () => {
    const departments = Array.from({ length: 8 }, (_, index) => ({ id: String(index), name: `Unit ${index}`, assigned: 4, percent: 80 - index * 10 }));
    const html = renderToStaticMarkup(<BiDepartments departments={departments} />);
    expect(html.match(/bi-bars__row/g)).toHaveLength(6);
    expect(html).toContain('width:100%;background:#4f46e5');
    expect(html).toContain('width:87.5%;background:#06b6d4');
    expect(html).not.toContain('Unit 6');
  });

  it('keeps a bar of a department with no finished assignments visible and says so when there are no departments', () => {
    expect(renderToStaticMarkup(<BiDepartments departments={[{ id: 'a', name: 'Empty', assigned: 1, percent: 0 }]} />)).toContain('width:2%');
    expect(renderToStaticMarkup(<BiDepartments departments={[]} />)).toContain('hm-muted');
  });
});
