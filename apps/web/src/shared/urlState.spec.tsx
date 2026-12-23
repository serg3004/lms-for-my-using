import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';

import { pageValue, urlPage, urlValue, useUrlParams } from './urlState.js';

describe('list state in the address', () => {
  it('takes a value only from the allowed ones', () => {
    const params = new URLSearchParams('status=archived&sort=cheap');
    expect(urlValue(params, 'status', 'all', ['all', 'draft', 'archived'])).toBe('archived');
    expect(urlValue(params, 'sort', 'newest', ['newest', 'name'])).toBe('newest');
    expect(urlValue(params, 'missing', 'x')).toBe('x');
  });

  it('reads the page number and treats a wrong one as the first page', () => {
    expect(urlPage(new URLSearchParams('page=3'))).toBe(3);
    expect(urlPage(new URLSearchParams('page=0'))).toBe(1);
    expect(urlPage(new URLSearchParams('page=2.5'))).toBe(1);
    expect(urlPage(new URLSearchParams('page=abc'))).toBe(1);
    expect(urlPage(new URLSearchParams(''))).toBe(1);
  });

  it('does not write the first page', () => {
    expect(pageValue(1)).toBeNull();
    expect(pageValue(4)).toBe('4');
  });

  it('reads the current address inside a router', () => {
    function Probe() {
      const [params] = useUrlParams();
      return <p>{params.get('status')}|{urlPage(params)}</p>;
    }
    const html = renderToStaticMarkup(<MemoryRouter initialEntries={['/admin/users?status=invited&page=2']}><Probe /></MemoryRouter>);
    expect(html).toContain('invited|2');
  });
});
