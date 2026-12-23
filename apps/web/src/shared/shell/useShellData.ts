import { useEffect, useState } from 'react';

import { listSpaces } from '../api/accounts.js';
import { getShellCounters, type ShellCounters } from '../api/shellCounters.js';

const FRESH_MS = 30_000;
let counterCache: { at: number; data: ShellCounters } | null = null;
let ownerCache: Promise<boolean> | null = null;

/** The red numbers of the sidebar and the storage strip; one request per page, reused for 30 seconds when pages follow each other. */
export function useShellCounters(enabled: boolean): ShellCounters | null {
  const [data, setData] = useState<ShellCounters | null>(counterCache?.data ?? null);
  useEffect(() => {
    if (!enabled) return;
    if (counterCache && Date.now() - counterCache.at < FRESH_MS) { setData(counterCache.data); return; }
    const controller = new AbortController();
    void getShellCounters(controller.signal)
      .then((counters) => { counterCache = { at: Date.now(), data: counters }; setData(counters); })
      .catch(() => { /* the numbers are a hint: the menu works without them */ });
    return () => controller.abort();
  }, [enabled]);
  return enabled ? data : null;
}

/** Whether the person owns the account (the «Account» section and the role line show it); asked once per page load. */
export function useAccountOwner(enabled: boolean): boolean {
  const [owner, setOwner] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    ownerCache ??= listSpaces().then((list) => list.isOwner).catch(() => false);
    let alive = true;
    void ownerCache.then((value) => { if (alive) setOwner(value); });
    return () => { alive = false; };
  }, [enabled]);
  return owner;
}
