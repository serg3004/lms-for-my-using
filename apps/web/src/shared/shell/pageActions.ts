import { useEffect, useId, useSyncExternalStore } from 'react';

/** What the page on screen can do: offered first by «Search everything» (Ctrl K). */
export type PageAction = { key: string; label: string; run: () => void };

const OPEN_SEARCH_EVENT = 'lms:open-search';
export const openSearch = () => window.dispatchEvent(new Event(OPEN_SEARCH_EVENT));

/** For the shell: opens the search window when a part of the page asks for it. */
export function useSearchRequest(open: (value: true) => void) {
  useEffect(() => {
    const listener = () => open(true);
    window.addEventListener(OPEN_SEARCH_EVENT, listener);
    return () => window.removeEventListener(OPEN_SEARCH_EVENT, listener);
  }, [open]);
}

const sources = new Map<string, readonly PageAction[]>();
const listeners = new Set<() => void>();
let all: readonly PageAction[] = [];

function publish() {
  all = [...sources.values()].flat();
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** Lends the actions of a part of the page to the search window while that part is on screen. */
export function usePageActions(actions: readonly PageAction[]) {
  const id = useId();
  useEffect(() => { sources.set(id, actions); publish(); });
  useEffect(() => () => { sources.delete(id); publish(); }, [id]);
}

export const usePageActionList = () => useSyncExternalStore(subscribe, () => all, () => all);
