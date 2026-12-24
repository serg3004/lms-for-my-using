import { useEffect, useState } from 'react';

import { listUsers } from '../../shared/api/users.js';
import type { UserSummary } from '../../shared/api/types.js';

const USER_SEARCH_DEBOUNCE_MS = 300;
const USER_SEARCH_PAGE_SIZE = 20;

export type UserSearchState = { term: string; status: 'idle' | 'loading' | 'error'; results: UserSummary[] };

const IDLE_USER_SEARCH: UserSearchState = { term: '', status: 'idle', results: [] };

/** Debounced server-side user search — replaces prefetching the whole org's users into one dropdown. */
export function useUserSearch(): [UserSearchState, (term: string) => void] {
  const [search, setSearch] = useState<UserSearchState>(IDLE_USER_SEARCH);

  useEffect(() => {
    const term = search.term.trim();
    if (!term) {
      setSearch((prev) => (prev.status === 'idle' && prev.results.length === 0 ? prev : { ...prev, status: 'idle', results: [] }));
      return;
    }

    let cancelled = false;
    setSearch((prev) => ({ ...prev, status: 'loading' }));
    const timer = setTimeout(() => {
      listUsers({ search: term, pageSize: USER_SEARCH_PAGE_SIZE })
        .then((res) => {
          if (!cancelled) setSearch((prev) => ({ ...prev, status: 'idle', results: res.items }));
        })
        .catch(() => {
          if (!cancelled) setSearch((prev) => ({ ...prev, status: 'error', results: [] }));
        });
    }, USER_SEARCH_DEBOUNCE_MS);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [search.term]);

  function setTerm(term: string) {
    setSearch((prev) => ({ ...prev, term }));
  }

  return [search, setTerm];
}
