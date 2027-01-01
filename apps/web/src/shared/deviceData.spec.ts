// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

import { followSignIn, forgetPerson } from './deviceData';
import { readState, resetOutbox, writeState } from './offline/outbox';

const told = (value: string | null) => window.dispatchEvent(new StorageEvent('storage', { key: 'lms.signed-in', newValue: value }));

afterEach(() => { resetOutbox(); localStorage.clear(); sessionStorage.clear(); });

describe('what stays on the device after a person leaves', () => {
  it('drops copies of checks, test answers and the tab memory, and keeps unsent answers for their author', () => {
    writeState({ owner: 'anna', ops: [{ id: '1', owner: 'anna', instanceId: 'i', itemId: 'x', kind: 'answer' }], instances: { i: { id: 'i' } as never }, lists: { mine: ['i'] } });
    localStorage.setItem('assessment-draft:a1', '{"q":["o"]}');
    localStorage.setItem('assessment-marked:a1', '["q"]');
    localStorage.setItem('lms.themeMode', 'dark');
    sessionStorage.setItem('search', 'Иванов');

    forgetPerson();

    expect(readState()).toMatchObject({ owner: '', instances: {}, lists: {} });
    expect(readState().ops).toHaveLength(1);
    expect(Object.keys(localStorage).filter((key) => key.startsWith('assessment-'))).toEqual([]);
    expect(localStorage.getItem('lms.themeMode')).toBe('dark');
    expect(sessionStorage.length).toBe(0);
  });

  it('starts a tab over when another tab signs out or signs in as somebody else', async () => {
    const startOver = vi.fn();
    const stop = followSignIn('anna', false, () => Promise.resolve('boris'), startOver);
    told('anna');
    told(null);
    expect(startOver).not.toHaveBeenCalled();
    told('');
    told('boris');
    await vi.waitFor(() => expect(startOver).toHaveBeenCalledTimes(2));
    stop();
    told('');
    expect(startOver).toHaveBeenCalledTimes(2);
  });

  it('keeps the tab while the server still knows it as the same person, and starts over when it is not let in', async () => {
    const startOver = vi.fn();
    const whoNow = vi.fn(() => Promise.resolve('anna'));
    const stop = followSignIn('anna', false, whoNow, startOver);
    told('boris');
    await vi.waitFor(() => expect(whoNow).toHaveBeenCalled());
    await Promise.resolve();
    expect(startOver).not.toHaveBeenCalled();
    whoNow.mockImplementation(() => Promise.reject(new Error('401')));
    told('boris');
    await vi.waitFor(() => expect(startOver).toHaveBeenCalledTimes(1));
    stop();
  });

  it('keeps a view-as tab open until a sign-out', () => {
    const startOver = vi.fn();
    const whoNow = vi.fn(() => Promise.resolve('administrator'));
    const stop = followSignIn('viewed', true, whoNow, startOver);
    told('administrator');
    expect(whoNow).not.toHaveBeenCalled();
    expect(startOver).not.toHaveBeenCalled();
    told('');
    expect(startOver).toHaveBeenCalledTimes(1);
    stop();
  });
});
