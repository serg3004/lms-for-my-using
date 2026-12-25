import { describe, expect, it, vi } from 'vitest';

vi.mock('react', () => ({
  useCallback: (fn: unknown) => fn,
  useRef: (initial: unknown) => ({ current: initial }),
}));

import { useSaveThenRefresh } from './useSaveThenRefresh';

describe('useSaveThenRefresh', () => {
  it('reads the list again only after the last of two quick saves, and reports a refused one', async () => {
    const refresh = vi.fn().mockResolvedValue(undefined);
    const failed = vi.fn();
    const save = useSaveThenRefresh(refresh);
    let finishFirst: () => void = () => {};
    const first = save(() => new Promise<void>((resolve) => { finishFirst = resolve; }), failed);
    const second = save(() => Promise.reject(new Error('no')), failed);

    await second;
    expect(failed).toHaveBeenCalledTimes(1);
    expect(refresh).not.toHaveBeenCalled();

    finishFirst();
    await first;
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});
