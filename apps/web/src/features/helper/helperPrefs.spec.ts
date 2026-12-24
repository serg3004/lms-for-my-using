// @vitest-environment jsdom
import { defaultHelperPrefs } from '@lms/shared/helper';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const update = vi.hoisted(() => vi.fn());
vi.mock('../../shared/api/auth.js', () => ({ updateCurrentUserPreferences: update }));

import { adoptProfileHelper, getHelperState, stopHelperSync, updateHelper } from './helperPrefs.js';

beforeEach(() => { vi.useFakeTimers(); update.mockReset().mockResolvedValue({}); updateHelper({ ...defaultHelperPrefs, corner: 'br' as const, motion: true, phone: false, pos: null }); stopHelperSync(); update.mockClear(); });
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
    expect(sent).not.toHaveProperty('corner');
    expect(sent).not.toHaveProperty('motion');
  });

  it('keeps the corner and motion on the device without sending them', () => {
    adoptProfileHelper(undefined);
    updateHelper({ corner: 'tl', motion: false });
    vi.advanceTimersByTime(1000);
    expect(update).not.toHaveBeenCalled();
    expect(JSON.parse(localStorage.getItem('lms.helperDevice')!)).toEqual({ corner: 'tl', motion: false, phone: false });
    expect(localStorage.getItem('lms.helperPrefs')).not.toContain('corner');
  });

  it('keeps the place the helper was dragged to on the device, and forgets it on reset', () => {
    adoptProfileHelper(undefined);
    updateHelper({ pos: { x: 0.25, y: 0.75 } });
    vi.advanceTimersByTime(1000);
    expect(update).not.toHaveBeenCalled();
    expect(JSON.parse(localStorage.getItem('lms.helperDevice')!).pos).toEqual({ x: 0.25, y: 0.75 });
    expect(localStorage.getItem('lms.helperPrefs')).not.toContain('pos');
    updateHelper({ pos: null, corner: 'br' });
    expect(JSON.parse(localStorage.getItem('lms.helperDevice')!)).toEqual({ corner: 'br', motion: true, phone: false });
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
