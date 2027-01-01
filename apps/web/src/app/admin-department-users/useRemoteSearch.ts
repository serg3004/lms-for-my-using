import { useEffect, useState } from 'react';

const SEARCH_DEBOUNCE_MS = 300;

export type RemoteSearch<T> = { term: string; status: 'idle' | 'loading' | 'error'; results: T[] };

/** Debounced server-side search for a picker. `load` must stay the same between renders. */
export function useRemoteSearch<T>(load: (term: string) => Promise<{ items: T[] }>): [RemoteSearch<T>, (term: string) => void] {
  const [search, setSearch] = useState<RemoteSearch<T>>({ term: '', status: 'idle', results: [] });

  useEffect(() => {
    const term = search.term.trim();
    if (!term) {
      setSearch((prev) => (prev.status === 'idle' && prev.results.length === 0 ? prev : { ...prev, status: 'idle', results: [] }));
      return;
    }
    let cancelled = false;
    setSearch((prev) => ({ ...prev, status: 'loading' }));
    const timer = setTimeout(() => {
      load(term)
        .then((res) => { if (!cancelled) setSearch((prev) => ({ ...prev, status: 'idle', results: res.items })); })
        .catch(() => { if (!cancelled) setSearch((prev) => ({ ...prev, status: 'error', results: [] })); });
    }, SEARCH_DEBOUNCE_MS);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [search.term, load]);

  return [search, (term: string) => setSearch((prev) => ({ ...prev, term }))];
}
