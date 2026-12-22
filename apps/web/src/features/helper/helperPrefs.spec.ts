// @vitest-environment jsdom
import { defaultHelperPrefs } from '@lms/shared/helper';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const update = vi.hoisted(() => vi.fn());
vi.mock('../../shared/api/auth.js', () => ({ updateCurrentUserPreferences: update }));

import { adoptProfileHelper, getHelperState, stopHelperSync, updateHelper } from './helperPrefs.js';

beforeEach(() => { vi.useFakeTimers(); update.mockReset().mockResolvedValue({}); updateHelper({ ...defaultHelperPrefs, pos: null, motion: true }); stopHelperSync(); update.mockClear(); });
afterEach(() => { stopHelperSync(); vi.useRealTimers(); });

describe('helper choice (stage 27.20)', () => {
  it('does not call the API before the profile was adopted', () => {
    updateHelper({ mascot: 'owl' });
    vi.advanceTimersByTime(1000);
    expect(update).not.toHaveBeenCalled();
    expect(getHelperState().mascot).toBe('owl');
  });

  it('sends only the last value of a slider, and only the profile part', () => {
    adoptProfileHelper(undefined);
    updateHelper({ volume: 0.2 }); updateHelper({ volume: 0.4 }); updateHelper({ volume: 0.5 });
    vi.advanceTimersByTime(700);
    expect(update).toHaveBeenCalledTimes(1);
    const sent = update.mock.calls[0]![0].helper;
    expect(sent.volume).toBe(0.5);
    expect(sent).not.toHaveProperty('pos');
    expect(sent).not.toHaveProperty('motion');
  });

  it('keeps the position and motion on the device without sending them', () => {
    adoptProfileHelper(undefined);
    updateHelper({ pos: { x: 0.2, y: 0.3 }, motion: false });
    vi.advanceTimersByTime(1000);
    expect(update).not.toHaveBeenCalled();
    expect(JSON.parse(localStorage.getItem('lms.helperDevice')!)).toEqual({ pos: { x: 0.2, y: 0.3 }, motion: false, phone: false });
    expect(localStorage.getItem('lms.helperPrefs')).not.toContain('pos');
  });

  it('keeps the phone switch on the device only', () => {
    adoptProfileHelper(undefined);
    updateHelper({ phone: true });
    vi.advanceTimersByTime(1000);
    expect(update).not.toHaveBeenCalled();
    expect(JSON.parse(localStorage.getItem('lms.helperDevice')!).phone).toBe(true);
  });

  it('lets the profile win over the device and survives a failed save', async () => {
    adoptProfileHelper({ ...defaultHelperPrefs, mascot: 'dragon', clickFx: 'stars' });
    expect(getHelperState()).toMatchObject({ mascot: 'dragon', clickFx: 'stars' });
    update.mockRejectedValue(new Error('offline'));
    updateHelper({ show: false });
    await vi.advanceTimersByTimeAsync(700);
    expect(getHelperState().show).toBe(false);
  });
});
