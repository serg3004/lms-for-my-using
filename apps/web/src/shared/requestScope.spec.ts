import { afterEach, describe, expect, it, vi } from 'vitest';

import { PORTAL_HEADER, scopeHeaders, scopedFetch } from './requestScope.js';

const marked = (path: string) => scopeHeaders(path, new Headers()).has(PORTAL_HEADER);
const onPage = (pathname: string) => vi.stubGlobal('window', { location: { pathname } });

describe('portal requests (plan 28.12)', () => {
  afterEach(() => vi.unstubAllGlobals());

  it("asks for the person's own learning from the pages of the portal", () => {
    for (const page of ['/learn', '/learn/courses', '/learn/assessments/a1', '/learn/certificates']) {
      onPage(page);
      expect(marked('/courses')).toBe(true);
    }
  });

  it('does not mark staff pages, pages outside the portal or calls about the person', () => {
    for (const page of ['/admin/courses', '/learning-paths', '/learn/checklists', '/learn/assessment-reviews']) {
      onPage(page);
      expect(marked('/courses')).toBe(false);
    }
    onPage('/learn');
    for (const path of ['/auth/me', '/account/spaces', '/users/me', '/organizations/o1']) expect(marked(path)).toBe(false);
    expect(marked('/users-report')).toBe(true);
  });

  it("sends a refused call once more with the person's own rights", async () => {
    onPage('/learn/courses/c1');
    const sent: boolean[] = [];
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init: { headers: Headers }) => {
      sent.push(init.headers.has(PORTAL_HEADER));
      return { status: sent.length === 1 ? 404 : 200 };
    }));

    await expect(scopedFetch('/courses/c1', '/api/v1/courses/c1', { headers: new Headers() })).resolves.toMatchObject({ status: 200 });
    expect(sent).toEqual([true, false]);
  });

  it('sends every other call once', async () => {
    onPage('/admin/courses');
    const fetchMock = vi.fn(async () => ({ status: 404 }));
    vi.stubGlobal('fetch', fetchMock);

    await scopedFetch('/courses/c1', '/api/v1/courses/c1', { headers: new Headers() });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
