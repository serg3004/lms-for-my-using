// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { apiRequest } from './apiClient';
import { clearViewAs, readViewAs, writeViewAs } from './viewAs';

beforeEach(() => { sessionStorage.clear(); });
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); sessionStorage.clear(); });

const later = () => new Date(Date.now() + 10 * 60_000).toISOString();

describe('view-only mode of an administrator (stage 27.7)', () => {
  it('keeps the view token for this tab and forgets it when it has expired', () => {
    expect(readViewAs()).toBeNull();
    writeViewAs({ token: 't', userId: 'u', expiresAt: later() });
    expect(readViewAs()?.userId).toBe('u');
    writeViewAs({ token: 't', userId: 'u', expiresAt: new Date(Date.now() - 1000).toISOString() });
    expect(readViewAs()).toBeNull();
    writeViewAs({ token: 't', userId: 'u', expiresAt: later() });
    clearViewAs();
    expect(readViewAs()).toBeNull();
  });

  it('sends the token with every read', async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } }));
    vi.stubGlobal('fetch', fetchMock);
    writeViewAs({ token: 'view-token', userId: 'u', expiresAt: later() });

    await apiRequest('/auth/me');
    expect(new Headers(fetchMock.mock.calls[0]![1]!.headers).get('X-View-As')).toBe('view-token');
  });

  it('refuses a change before it leaves the browser', async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => new Response('{}', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    writeViewAs({ token: 'view-token', userId: 'u', expiresAt: later() });
    await expect(apiRequest('/courses', { method: 'POST', body: '{}' })).rejects.toMatchObject({ status: 403 });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
