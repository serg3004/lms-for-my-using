import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { HomeHeat } from './HomeHeat.js';

describe('learning map', () => {
  it('shows a dash for a pair without people and the number for the rest', () => {
    const heat = { departments: [{ id: 'd', name: 'Sales' }], courses: [{ id: 'a', title: 'Safety' }, { id: 'b', title: 'Service' }], cells: [[85, null]] };
    const html = renderToStaticMarkup(<HomeHeat heat={heat} />);
    expect(html).toContain('class="hd-heat__cell" style="--p:85">85%');
    expect(html).toContain('class="hd-heat__none">—');
    expect(html).toContain('Sales');
  });

  it('says that there is nothing to show without departments or courses', () => {
    const html = renderToStaticMarkup(<HomeHeat heat={{ departments: [], courses: [], cells: [] }} />);
    expect(html).toContain('hd-empty');
    expect(html).not.toContain('<table');
  });
});
