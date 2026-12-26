import { defaultHelperPrefs, helperPrefsSchema, type HelperPrefs } from '@lms/shared/helper';
import { useSyncExternalStore } from 'react';

import { updateCurrentUserPreferences } from '../../shared/api/auth.js';

/** What stays on the device: where the helper stands and whether motion is wanted (it depends on the screen and the system setting). */
const HELPER_CORNERS = ['br', 'bl', 'tr', 'tl'] as const;
type Corner = (typeof HELPER_CORNERS)[number];
/** The place the person dragged the helper to: the centre of the helper as a share of the window, so it follows a resize. */
export type HelperPos = { x: number; y: number };
type HelperDevice = { corner: Corner; motion: boolean; phone: boolean; pos: HelperPos | null };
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
  const corner = HELPER_CORNERS.find((item) => item === device?.corner) ?? 'br';
  const at = device?.pos;
  const pos = at && Number.isFinite(at.x) && Number.isFinite(at.y) ? { x: Math.min(1, Math.max(0, at.x)), y: Math.min(1, Math.max(0, at.y)) } : null;
  return { ...(prefs.success ? prefs.data : defaultHelperPrefs), corner, motion: device?.motion !== false, phone: device?.phone !== false, pos };
}

let state: HelperState = load();
const listeners = new Set<() => void>();
let syncing = false;
let timer: ReturnType<typeof setTimeout> | undefined;

const split = (value: HelperState): { prefs: HelperPrefs; device: HelperDevice } => {
  const { corner, motion, phone, pos, ...prefs } = value;
  return { prefs, device: { corner, motion, phone, pos } };
};

function commit(next: HelperState, send: boolean) {
  state = next;
  const { prefs, device } = split(next);
  writeJson(PREFS_KEY, prefs);
  writeJson(DEVICE_KEY, { corner: device.corner, motion: device.motion, phone: device.phone, ...(device.pos ? { pos: device.pos } : {}) });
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
  const profileKeys = Object.keys(patch).some((key) => key !== 'corner' && key !== 'motion' && key !== 'phone' && key !== 'pos');
  commit({ ...state, ...patch }, profileKeys);
}

/** The profile wins over the device after sign-in. Without a saved choice the device choice is kept (and sent once, so other devices get it). */
export function adoptProfileHelper(helper: HelperPrefs | undefined) {
  syncing = true;
  if (helper) commit({ ...state, ...helper }, false);
}
export function stopHelperSync() { syncing = false; clearTimeout(timer); }

const NARROW = '(max-width: 720px)';
/** Phone screens: the helper is there, as in the reference, smaller and above the bottom bar; the person can turn it off for this device. */
export function useNarrowScreen(): boolean {
  return useSyncExternalStore(
    (listener) => { const query = typeof window.matchMedia === 'function' ? window.matchMedia(NARROW) : null; query?.addEventListener?.('change', listener); return () => query?.removeEventListener?.('change', listener); },
    () => (typeof window.matchMedia === 'function' ? window.matchMedia(NARROW).matches : false),
    () => false,
  );
}
