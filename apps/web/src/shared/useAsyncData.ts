import { useCallback, useEffect, useRef, useState, type DependencyList } from 'react';

import { toAsyncDataErrorState, toLoadedState, toLoadingState, type AsyncDataMessages, type AsyncDataState } from './asyncData.js';

export function useAsyncData<T>(
  load: (signal: AbortSignal) => Promise<T>,
  deps: DependencyList,
  messages: AsyncDataMessages,
): { state: AsyncDataState<T>; reload: () => Promise<void>; refresh: () => Promise<void>; mutate: (updater: (data: T) => T) => void } {
  const [state, setState] = useState<AsyncDataState<T>>(toLoadingState());
  const cancelPrevious = useRef<() => void>(() => {});
  const localChanges = useRef(0);

  const run = useCallback(async (background = false) => {
    cancelPrevious.current();
    const controller = new AbortController();
    cancelPrevious.current = () => {
      controller.abort();
    };

    // A background refresh keeps what is on screen (no spinner, no unmounted form) and keeps it when the refresh fails.
    if (!background) setState(toLoadingState());
    const changesAtStart = localChanges.current;
    try {
      const data = await load(controller.signal);
      // A background answer asked for before a change made on the screen is older than the screen (a switch would jump back): it is dropped.
      const outdated = background && localChanges.current !== changesAtStart;
      if (!controller.signal.aborted && !outdated) setState(toLoadedState(data));
    } catch (error) {
      if (!controller.signal.aborted && !background) setState(toAsyncDataErrorState(error, messages));
    }
    // deps is caller-controlled, mirroring the existing useAdminUsers.ts convention.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  useEffect(() => {
    void run(false);
    return () => cancelPrevious.current();
  }, [run]);

  const mutate = useCallback((updater: (data: T) => T) => {
    localChanges.current += 1;
    setState((current) => (current.status === 'loaded' ? toLoadedState(updater(current.data)) : current));
  }, []);

  const reload = useCallback(() => run(false), [run]);
  /** Reloads without the loading state: the screen stays as it is until the new data arrives (PR 478). */
  const refresh = useCallback(() => run(true), [run]);

  return { state, reload, refresh, mutate };
}
