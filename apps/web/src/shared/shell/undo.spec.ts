import { afterEach, describe, expect, it, vi } from 'vitest';

import { currentUndo, dismissUndo, offerUndo, subscribeUndo } from './undo.js';

afterEach(() => dismissUndo());

describe('the undo offer', () => {
  it('holds the last offer and tells the listeners', () => {
    const listener = vi.fn();
    const stop = subscribeUndo(listener);
    offerUndo('Deleted', async () => undefined);
    expect(currentUndo()?.message).toBe('Deleted');
    expect(listener).toHaveBeenCalledTimes(1);
    stop();
    offerUndo('Archived', async () => undefined);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('replaces the previous offer and ignores a stale dismiss', () => {
    offerUndo('first', async () => undefined);
    const first = currentUndo()!;
    offerUndo('second', async () => undefined);
    dismissUndo(first.id);
    expect(currentUndo()?.message).toBe('second');
    dismissUndo();
    expect(currentUndo()).toBeNull();
  });
});
