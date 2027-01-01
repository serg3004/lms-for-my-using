import { useEffect, useState } from 'react';
import { listPublishedChecklists } from '../../../shared/api/checklistSessions.js';
import type { ChecklistSummary } from '../../../shared/api/types.js';

/** The published checklists and the chosen one. */
export function useChecklistChoice(open: boolean, step: number) {
  const [checklists, setChecklists] = useState<ChecklistSummary[]>([]);
  const [selectedId, setSelectedId] = useState('');
  // Distinguishes "still loading" from "no published checklists" (an empty result is a real answer).
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!open || step !== 1 || loaded) return;
    let cancelled = false;
    setFailed(false);
    listPublishedChecklists()
      .then((result) => { if (!cancelled) { setChecklists(result); setLoaded(true); } })
      .catch(() => { if (!cancelled) { setChecklists([]); setLoaded(true); setFailed(true); } });
    return () => { cancelled = true; };
  }, [open, step, loaded]);
  return {
    checklists, selectedId, setSelectedId, loaded, failed,
    selected: checklists.find((item) => item.id === selectedId) ?? null,
    retry: () => setLoaded(false),
    reset() { setChecklists([]); setLoaded(false); setFailed(false); setSelectedId(''); },
  };
}
