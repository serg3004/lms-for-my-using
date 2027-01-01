import { useEffect, useState } from 'react';
import { listChecklistSessionParticipants } from '../../../shared/api/checklistSessions.js';
import type { ChecklistSessionParticipant } from '../../../shared/api/types.js';
import { useDebounced } from './useDebounced.js';

/** Search for the observer; in observer mode the caller is fixed and nothing is searched. */
export function useObserverPicker(open: boolean, step: number, fixed: ChecklistSessionParticipant | undefined) {
  const [search, setSearch] = useState('');
  const debounced = useDebounced(search);
  const [results, setResults] = useState<ChecklistSessionParticipant[]>([]);
  const [selection, setSelection] = useState<ChecklistSessionParticipant | null>(null);
  useEffect(() => {
    if (!open || step !== 0 || fixed) return;
    let cancelled = false;
    listChecklistSessionParticipants({ role: 'observer', search: debounced || undefined, pageSize: 20 })
      .then((result) => { if (!cancelled) setResults(result.items); })
      .catch(() => { if (!cancelled) setResults([]); });
    return () => { cancelled = true; };
  }, [open, step, debounced, fixed]);
  return {
    search, setSearch, results, fixed, selected: fixed ?? selection, setSelection,
    reset() { setSearch(''); setResults([]); setSelection(null); },
  };
}
