import { useCallback, useRef } from 'react';

/**
 * For switches that change at once and are saved in the background: the list is read again only after the last change is
 * saved. An answer read between two quick clicks would move the switch back.
 */
export function useSaveThenRefresh(refresh: () => Promise<void>) {
  const saving = useRef(0);
  return useCallback(async (save: () => Promise<unknown>, failed: () => void) => {
    saving.current += 1;
    try {
      await save();
    } catch {
      failed();
    }
    saving.current -= 1;
    if (saving.current === 0) await refresh();
  }, [refresh]);
}
