// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import '../i18n/index.js';
import { apiRequest } from './apiClient.js';
import { currentUndo, dismissUndo, UNDONE_EVENT } from './shell/undo.js';

const answer = (undoId?: string) => new Response('{}', { status: 200, headers: undoId ? { 'x-undo-id': undoId } : {} });

describe('«Отменить» after a deletion', () => {
  const calls: string[] = [];
  let ids: (string | undefined)[] = [];

  beforeEach(() => {
    calls.length = 0;
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      calls.push(`${init?.method ?? 'GET'} ${url}`);
      return answer(init?.method === 'DELETE' ? ids.shift() : undefined);
    }));
  });
  afterEach(() => {
    dismissUndo();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('offers nothing when the server kept no way back', async () => {
    ids = [undefined];
    await apiRequest('/courses/1', { method: 'DELETE' });
    expect(currentUndo()).toBeNull();
  });

  it('takes back everything deleted in one go, last first, then asks the page to read again', async () => {
    ids = ['a', 'b'];
    const reread = vi.fn();
    window.addEventListener(UNDONE_EVENT, reread);
    await apiRequest('/materials/1', { method: 'DELETE' });
    await apiRequest('/materials/2', { method: 'DELETE' });
    expect(currentUndo()?.message).toBe('Удалено');
    await currentUndo()!.undo();
    expect(calls.filter((call) => call.startsWith('POST'))).toEqual(['POST /api/v1/undo/b', 'POST /api/v1/undo/a']);
    expect(reread).toHaveBeenCalledTimes(1);
    window.removeEventListener(UNDONE_EVENT, reread);
  });

  it('keeps a later deletion on its own', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    ids = ['old', 'new'];
    await apiRequest('/courses/1', { method: 'DELETE' });
    vi.setSystemTime(Date.now() + 60_000);
    await apiRequest('/courses/2', { method: 'DELETE' });
    await currentUndo()!.undo();
    expect(calls.filter((call) => call.startsWith('POST'))).toEqual(['POST /api/v1/undo/new']);
  });
});
