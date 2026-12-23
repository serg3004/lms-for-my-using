import { useEffect, type RefObject } from 'react';

const POSITIONS_KEY = 'lms.scroll.positions';
const INDEX_KEY = 'lms.scroll.index';
const MAX_SAVED = 60;
const TRIES = 25;

function read(): Record<string, number> {
  try {
    const raw = JSON.parse(sessionStorage.getItem(POSITIONS_KEY) ?? '{}') as unknown;
    return raw && typeof raw === 'object' ? (raw as Record<string, number>) : {};
  } catch {
    return {};
  }
}

function write(positions: Record<string, number>) {
  const keys = Object.keys(positions);
  const kept = keys.length > MAX_SAVED ? Object.fromEntries(keys.slice(-MAX_SAVED).map((key) => [key, positions[key]!])) : positions;
  try { sessionStorage.setItem(POSITIONS_KEY, JSON.stringify(kept)); } catch { /* the position is just not remembered */ }
}

/** The place of this entry in the history (react-router writes it); null when it is not known. */
function historyIndex(): number | null {
  const state = window.history.state as { idx?: unknown } | null;
  return typeof state?.idx === 'number' ? state.idx : null;
}

function readLastIndex(): number | null {
  try { return Number(sessionStorage.getItem(INDEX_KEY)) || null; } catch { return null; }
}

/**
 * «Back» returns to the place where the person stopped. The page scrolls inside `.admin-shell`, not in the window,
 * so the browser does not do it. The place is kept per address; it is put back only when the history went back (or reloaded),
 * after the content is tall enough (the data of a page arrives a moment after the page).
 */
export function useScrollRestore(ref: RefObject<HTMLElement | null>, address: string) {
  useEffect(() => {
    const element = ref.current;
    if (!element) return undefined;
    const index = historyIndex();
    const last = readLastIndex();
    if (index !== null) { try { sessionStorage.setItem(INDEX_KEY, String(index)); } catch { /* ignore */ } }
    const wentBack = index !== null && last !== null && index <= last;
    const wanted = wentBack ? read()[address] ?? 0 : 0;

    let tries = 0;
    let timer: number | undefined;
    function put() {
      if (!element || wanted <= 0) return;
      tries += 1;
      if (element.scrollHeight - element.clientHeight >= wanted || tries >= TRIES) { element.scrollTop = wanted; return; }
      timer = window.setTimeout(put, 120);
    }
    put();

    let pending: number | undefined;
    function save() {
      window.clearTimeout(pending);
      pending = window.setTimeout(() => {
        const positions = read();
        delete positions[address];
        positions[address] = element!.scrollTop;
        write(positions);
      }, 150);
    }
    element.addEventListener('scroll', save, { passive: true });
    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(pending);
      element.removeEventListener('scroll', save);
      const positions = read();
      delete positions[address];
      positions[address] = element.scrollTop;
      write(positions);
    };
  }, [ref, address]);
}
