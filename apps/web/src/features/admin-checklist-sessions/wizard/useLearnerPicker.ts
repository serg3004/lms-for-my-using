import { useEffect, useState } from 'react';
import { listChecklistSessionParticipants } from '../../../shared/api/checklistSessions.js';
import type { ChecklistSessionParticipant } from '../../../shared/api/types.js';
import { useDebounced } from './useDebounced.js';

type Participant = ChecklistSessionParticipant;

/** Search for employees and the ones already chosen. */
export function useLearnerPicker(open: boolean, step: number, initialLearner: Participant | null | undefined) {
  const [search, setSearch] = useState('');
  const debounced = useDebounced(search);
  const [results, setResults] = useState<Participant[]>([]);
  const [selected, setSelected] = useState<Map<string, Participant>>(new Map());
  const [lookup, setLookup] = useState<'loading' | 'ready' | 'error'>('loading');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (open && initialLearner) setSelected(new Map([[initialLearner.id, initialLearner]]));
  }, [open, initialLearner]);
  useEffect(() => {
    if (!open || step !== 0) return;
    let cancelled = false;
    setLookup('loading');
    listChecklistSessionParticipants({ role: 'learner', search: debounced || undefined, pageSize: 20 })
      .then((result) => { if (!cancelled) { setResults(result.items); setLookup('ready'); } })
      .catch(() => { if (!cancelled) { setResults([]); setLookup('error'); } });
    return () => { cancelled = true; };
  }, [open, step, debounced, attempt]);
  return {
    search, setSearch, results, selected, setSelected, lookup,
    retry: () => setAttempt((value) => value + 1),
    toggle(participant: Participant) {
      setSelected((prev) => {
        const next = new Map(prev);
        if (next.has(participant.id)) next.delete(participant.id);
        else next.set(participant.id, participant);
        return next;
      });
    },
    drop(id: string) {
      setSelected((prev) => {
        if (!prev.has(id)) return prev;
        const next = new Map(prev);
        next.delete(id);
        return next;
      });
    },
    reset() { setSearch(''); setResults([]); setSelected(new Map()); },
  };
}
