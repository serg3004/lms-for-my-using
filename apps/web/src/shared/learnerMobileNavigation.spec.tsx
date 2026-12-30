import '../i18n/index.js';

import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { LearnerPageLayout } from './learnerPageLayout.js';

const bar = (path: string) => {
  const html = renderToStaticMarkup(<LearnerPageLayout currentPath={path}><p>Page</p></LearnerPageLayout>);
  const start = html.indexOf('class="admin-bottomnav"');
  expect(start).toBeGreaterThan(-1);
  return html.slice(start, html.indexOf('</nav>', start));
};

describe('LearnerPageLayout mobile navigation', () => {
  it('shows the bar of the reference: home, courses, tests, certificates and «More», marking a nested page', () => {
    const html = bar('/learn/courses/course-1');

    expect([...html.matchAll(/href="([^"]+)"/g)].map((match) => match[1])).toEqual(['/learn', '/learn/courses', '/learn/assessments', '/learn/certificates']);
    expect(html).toContain('<button type="button">');
    expect(html).toMatch(/aria-current="page"[^>]*href="\/learn\/courses"/);
  });

  it('does not mark Home active for unrelated learner routes', () => {
    expect(bar('/learn/notifications')).not.toContain('aria-current="page"');
  });
});
