import { useEffect, useRef, useState } from 'react';
import { updateLongreadPresence, type LongreadEditLock, type LongreadEditTarget } from '../../shared/api/longreads.js';

export function useLongreadPresence(id: string | null | undefined, refresh: (revision: number) => void) {
  const [locks, setLocks] = useState<LongreadEditLock[]>([]);
  const [sessionId] = useState(() => crypto.randomUUID());
  const refreshDraft = useRef(refresh);
  refreshDraft.current = refresh;
  const target = useRef<LongreadEditTarget | null>(null);
  const tick = useRef<() => void>(() => {});

  useEffect(() => {
    if (!id) return;
    let active = true;
    let inFlight = false;
    let pending = false;
    let suspended = false;
    async function poll() {
      if (!active || suspended || !id) return;
      if (inFlight) { pending = true; return; }
      inFlight = true;
      try {
        const result = await updateLongreadPresence(id, sessionId, target.current);
        if (active && !suspended) {
          setLocks((previous) => previous.length === result.locks.length && previous.every(({ kind, id, name, expiresAt }, index) => {
            const next = result.locks[index];
            return next?.kind === kind && next.id === id && next.name === name && next.expiresAt === expiresAt;
          }) ? previous : result.locks);
          refreshDraft.current(result.revision);
        } else {
          leave();
        }
      } catch {
        // The next heartbeat retries.
      } finally {
        inFlight = false;
        if (pending) { pending = false; void poll(); }
      }
    }
    function leave() {
      if (id) void updateLongreadPresence(id, sessionId, null, true).catch(() => {});
    }
    function hide() { suspended = true; leave(); }
    function show() { suspended = false; void poll(); }
    tick.current = () => { void poll(); };
    void poll();
    const timer = window.setInterval(tick.current, 5000);
    window.addEventListener('pagehide', hide);
    window.addEventListener('pageshow', show);
    return () => {
      active = false;
      tick.current = () => {};
      window.clearInterval(timer);
      window.removeEventListener('pagehide', hide);
      window.removeEventListener('pageshow', show);
      leave();
    };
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
