import { afterEach, describe, expect, it, vi } from 'vitest';

import { askConfirmation, setConfirmationWindow, withConfirmation } from './confirmIdentity';

const answer = (status: number, code?: string) => new Response(JSON.stringify({ error: { details: code ? [{ code }] : [] } }), { status });

afterEach(() => setConfirmationWindow(null));

describe('asking again who the person is', () => {
  it('sends the request once more after a confirmation', async () => {
    setConfirmationWindow(() => Promise.resolve(true));
    const send = vi.fn<() => Promise<Response>>().mockResolvedValueOnce(answer(403, 'CONFIRMATION_REQUIRED')).mockResolvedValue(answer(200));

    expect((await withConfirmation(send)).status).toBe(200);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('keeps the refusal when the person gives up, and asks nothing on other refusals', async () => {
    const ask = vi.fn(() => Promise.resolve(false));
    setConfirmationWindow(ask);

    expect((await withConfirmation(() => Promise.resolve(answer(403, 'CONFIRMATION_REQUIRED')))).status).toBe(403);
    expect((await withConfirmation(() => Promise.resolve(answer(403)))).status).toBe(403);
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it('opens one window for requests that wait together', async () => {
    const ask = vi.fn(() => Promise.resolve(true));
    setConfirmationWindow(ask);

    await expect(Promise.all([askConfirmation(), askConfirmation()])).resolves.toEqual([true, true]);
    expect(ask).toHaveBeenCalledTimes(1);
  });
});
