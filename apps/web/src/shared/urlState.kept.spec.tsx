// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';

import { useUrlFilters, useUrlPage, useUrlSort } from './urlState.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | undefined;
let seen: { search: string; filters: { status: string; who: string }; page: number; sort: unknown };
let act_: { change: () => void; reset: () => void };

function Probe() {
  const [filters, setFilters] = useUrlFilters({ status: 'all', who: '' }, '', 'who');
  const [page, setPage] = useUrlPage();
  const [sort, setSort] = useUrlSort();
  seen = { search: useLocation().search, filters, page, sort };
  act_ = {
    change: () => { setFilters({ status: 'open', who: 'Анна' }); setPage(3); setSort({ key: 'title', direction: 'descending' }); },
    reset: () => { setFilters({ status: 'all', who: '' }); setPage(1); setSort(undefined); },
  };
  return null;
}

async function mount() {
  root = createRoot(document.createElement('div'));
  await act(async () => { root!.render(<MemoryRouter initialEntries={['/list']}><Probe /></MemoryRouter>); });
}

describe('filters that are remembered', () => {
  afterEach(async () => {
    await act(async () => { root?.unmount(); });
    window.sessionStorage.clear();
  });

  it('writes several changes of one click together, keeps a typed name out of the address and returns it later', async () => {
    await mount();
    await act(async () => { act_.change(); });
    expect(seen.search).toBe('?status=open&page=3&sort=title%3Adescending');
    expect(seen.filters).toEqual({ status: 'open', who: 'Анна' });
    expect(seen.page).toBe(3);
    expect(seen.sort).toEqual({ key: 'title', direction: 'descending' });

    await act(async () => { root!.unmount(); });
    await mount();
    expect(seen.filters.who).toBe('Анна');

    await act(async () => { act_.reset(); });
    expect(seen.search).toBe('');
    expect(seen.filters).toEqual({ status: 'all', who: '' });
  });
});
