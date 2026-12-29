import { useEffect, useSyncExternalStore } from 'react';
import { PAUSE_KEY } from './model.js';

/** The reader's «stop animations» switch, shared by everything that moves: effects, characters, animations, moving pictures. */
const listeners = new Set<() => void>();
let unsaved = false;
function readPaused(): boolean {
  try { return sessionStorage.getItem(PAUSE_KEY) === '1'; } catch { return unsaved; }
}
export function setReadingPaused(value: boolean) {
  unsaved = value;
  try { sessionStorage.setItem(PAUSE_KEY, value ? '1' : '0'); } catch { /* the choice just is not remembered */ }
  listeners.forEach((listener) => listener());
}
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export const useReadingPaused = () => useSyncExternalStore(subscribe, readPaused);

/** Whether a moving thing plays: the reader's own «Play» or «Pause» wins, otherwise it starts by itself unless the reader stopped all animations.
 *  Stopping all of them also forgets that own choice, so what was started by hand stops too. */
export function useWanted(choice: boolean | null, forget: (value: null) => void, auto: boolean): boolean {
  const held = useReadingPaused();
  useEffect(() => { if (held) forget(null); }, [held, forget]);
  return choice ?? (!held && auto);
}
