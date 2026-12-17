/**
 * Stage 27.7: "view as" for an administrator. The view token lives in this tab only (sessionStorage), so closing the tab ends the
 * view and the administrator's own session in other tabs is never touched. While it is set every API call carries it and nothing
 * but reading is sent (the server refuses changes as well).
 */
const KEY = 'lms.viewAs';

export type ViewAsState = { token: string; expiresAt: string; userId: string };

export function readViewAs(): ViewAsState | null {
  try {
    const raw = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as Partial<ViewAsState> | null;
    if (!raw || typeof raw.token !== 'string' || typeof raw.userId !== 'string' || typeof raw.expiresAt !== 'string') return null;
    if (new Date(raw.expiresAt).getTime() <= Date.now()) { sessionStorage.removeItem(KEY); return null; }
    return { token: raw.token, expiresAt: raw.expiresAt, userId: raw.userId };
  } catch {
    return null;
  }
}

export function writeViewAs(state: ViewAsState) {
  try { sessionStorage.setItem(KEY, JSON.stringify(state)); } catch { /* the view then cannot open */ }
}

export function clearViewAs() {
  try { sessionStorage.removeItem(KEY); } catch { /* nothing to clear */ }
}
