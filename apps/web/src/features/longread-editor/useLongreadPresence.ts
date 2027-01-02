import { useEffect, useRef, useState } from 'react';
import type { LongreadEditLock, LongreadEditTarget } from '../../shared/api/longreads.js';
import { startPresence } from './presencePoll.js';

export function useLongreadPresence(id: string | null | undefined, refresh: (revision: number) => void) {
  const [locks, setLocks] = useState<LongreadEditLock[]>([]);
  const [sessionId] = useState(() => crypto.randomUUID());
  const refreshDraft = useRef(refresh);
  refreshDraft.current = refresh;
  const target = useRef<LongreadEditTarget | null>(null);
  const tick = useRef<() => void>(() => {});

  useEffect(() => {
    if (!id) return;
    return startPresence(id, sessionId, { target, refresh: refreshDraft, tick, setLocks });
  }, [id, sessionId]);

  return {
    lock: (kind: LongreadEditTarget['kind'], id: string | undefined) =>
      locks.find((lease) => lease.kind === kind && lease.id === id && lease.expiresAt > Date.now()),
    edit: (kind: LongreadEditTarget['kind'], id: string | undefined) => {
      if (!id || (target.current?.kind === kind && target.current.id === id)) return;
      target.current = { kind, id };
      tick.current();
    },
    clear: () => {
      if (!target.current) return;
      target.current = null;
      tick.current();
    },
  };
}
