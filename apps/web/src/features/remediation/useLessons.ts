import { useEffect, useState } from 'react';

import { listLongreads } from '../../shared/api/longreads.js';

export type Lessons = { items: Array<{ id: string; title: string }>; total: number; loaded: boolean; search: string; setSearch: (value: string) => void };

/** The published longreads of the editor's organization. The list is an extra: without it a chosen lesson stays chosen. */
export function useLessons(): Lessons {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState<{ items: Lessons['items']; total: number } | null>(null);
  useEffect(() => {
    let live = true;
    Promise.resolve(listLongreads({ status: 'published', perPage: 100, sort: 'title', order: 'asc', search: search.trim() || undefined }))
      .then((found) => { if (live) setPage({ items: found?.items ?? [], total: found?.total ?? 0 }); })
      .catch(() => undefined);
    return () => { live = false; };
  }, [search]);
  return { items: page?.items ?? [], total: page?.total ?? 0, loaded: page !== null, search, setSearch };
}
