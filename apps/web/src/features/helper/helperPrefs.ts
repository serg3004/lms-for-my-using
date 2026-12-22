import { defaultHelperPrefs, helperPrefsSchema, type HelperPrefs } from '@lms/shared/helper';
import { useSyncExternalStore } from 'react';

import { updateCurrentUserPreferences } from '../../shared/api/auth.js';

/** What stays on the device: where the helper stands and whether motion is wanted (it depends on the screen and the system setting). */
type HelperDevice = { pos: { x: number; y: number } | null; motion: boolean; phone: boolean };
type HelperState = HelperPrefs & HelperDevice;

const PREFS_KEY = 'lms.helperPrefs';
const DEVICE_KEY = 'lms.helperDevice';

function readJson(key: string): unknown {
  try { return JSON.parse(localStorage.getItem(key) ?? 'null'); } catch { return null; }
}
function writeJson(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* the choice then lasts until the page is closed */ }
}

function load(): HelperState {
  const prefs = helperPrefsSchema.safeParse(readJson(PREFS_KEY));
  const device = readJson(DEVICE_KEY) as Partial<HelperDevice> | null;
  const pos = device?.pos && typeof device.pos.x === 'number' && typeof device.pos.y === 'number' ? { x: Math.min(1, Math.max(0, device.pos.x)), y: Math.min(1, Math.max(0, device.pos.y)) } : null;
  return { ...(prefs.success ? prefs.data : defaultHelperPrefs), pos, motion: device?.motion !== false, phone: device?.phone === true };
}

let state: HelperState = load();
const listeners = new Set<() => void>();
let syncing = false;
let timer: ReturnType<typeof setTimeout> | undefined;

const split = (value: HelperState): { prefs: HelperPrefs; device: HelperDevice } => {
  const { pos, motion, phone, ...prefs } = value;
  return { prefs, device: { pos, motion, phone } };
};

function commit(next: HelperState, send: boolean) {
  state = next;
  const { prefs, device } = split(next);
  writeJson(PREFS_KEY, prefs);
  writeJson(DEVICE_KEY, device);
  listeners.forEach((listener) => listener());
  if (send && syncing) {
    // A slider sends many values: only the last one goes to the profile. A failure is silent, the device keeps the choice.
    clearTimeout(timer);
    timer = setTimeout(() => { void updateCurrentUserPreferences({ helper: split(state).prefs }).catch(() => undefined); }, 600);
  }
}

export const getHelperState = () => state;
export const useHelper = (): HelperState => useSyncExternalStore((listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; }, () => state, () => state);

/** Changes the choice; what belongs to the profile is saved there, the position and motion stay on the device. */
export function updateHelper(patch: Partial<HelperState>) {
  const profileKeys = Object.keys(patch).some((key) => key !== 'pos' && key !== 'motion' && key !== 'phone');
  commit({ ...state, ...patch }, profileKeys);
}

/** The profile wins over the device after sign-in. Without a saved choice the device choice is kept (and sent once, so other devices get it). */
export function adoptProfileHelper(helper: HelperPrefs | undefined) {
  syncing = true;
  if (helper) commit({ ...state, ...helper }, false);
}
export function stopHelperSync() { syncing = false; clearTimeout(timer); }

const NARROW = '(max-width: 720px)';
/** On a phone the helper would stand over the buttons of the page, so it is off there until the person turns it on for this device. */
export function useNarrowScreen(): boolean {
  return useSyncExternalStore(
    (listener) => { const query = typeof window.matchMedia === 'function' ? window.matchMedia(NARROW) : null; query?.addEventListener?.('change', listener); return () => query?.removeEventListener?.('change', listener); },
    () => (typeof window.matchMedia === 'function' ? window.matchMedia(NARROW).matches : false),
    () => false,
  );
}
