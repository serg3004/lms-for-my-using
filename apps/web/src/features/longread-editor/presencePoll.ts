import type { Dispatch, RefObject, SetStateAction } from 'react';

import { updateLongreadPresence, type LongreadEditLock, type LongreadEditTarget } from '../../shared/api/longreads.js';

type Links = {
  target: RefObject<LongreadEditTarget | null>;
  refresh: RefObject<(revision: number) => void>;
  tick: RefObject<() => void>;
  setLocks: Dispatch<SetStateAction<LongreadEditLock[]>>;
};

const sameLocks = (previous: LongreadEditLock[], next: LongreadEditLock[]) => previous.length === next.length && previous.every(({ kind, id, name, expiresAt }, index) => {
  const lock = next[index];
  return lock?.kind === kind && lock.id === id && lock.name === name && lock.expiresAt === expiresAt;
});

/** Tells the server every few seconds what is being edited here and takes back what others hold; answers with how to stop. */
export function startPresence(id: string, sessionId: string, { target, refresh, tick, setLocks }: Links) {
  let active = true;
  let inFlight = false;
  let pending = false;
  let suspended = false;
  async function poll() {
    if (!active || suspended) return;
    if (inFlight) { pending = true; return; }
    inFlight = true;
    try {
      const result = await updateLongreadPresence(id, sessionId, target.current);
      if (active && !suspended) {
        setLocks((previous) => sameLocks(previous, result.locks) ? previous : result.locks);
        refresh.current(result.revision);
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
    void updateLongreadPresence(id, sessionId, null, true).catch(() => {});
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
}
