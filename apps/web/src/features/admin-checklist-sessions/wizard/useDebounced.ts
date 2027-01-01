import { useEffect, useState } from 'react';

const SEARCH_DEBOUNCE_MS = 300;

/** Shared with EditSessionDialog.tsx (PR 302) -- same debounced-search pattern, same delay. */
export function useDebounced(value: string) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value.trim()), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [value]);
  return debounced;
}
