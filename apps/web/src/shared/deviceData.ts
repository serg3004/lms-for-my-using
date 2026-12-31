/**
 * Plan 28.17 (V9 038): what stays on the device after a person leaves it, and how the other tabs learn about that.
 * Answers not yet sent are never thrown away without the person's own sign-out: they wait for their author.
 */
import { dropOutboxCopies } from './offline/outbox.js';

const SIGNED_IN_KEY = 'lms.signed-in';
/** Unfinished answers of tests and the marks on their questions; the server keeps everything already saved. */
const ATTEMPT_KEYS = /^assessment-(draft|marked):/;

function safely(work: () => void) {
  try { work(); } catch { /* storage is closed or blocked: there is nothing kept either */ }
}

/** The person signed out themselves: copies of checks, unfinished test answers and the tab's memory go. */
export function forgetPerson() {
  dropOutboxCopies();
  safely(() => {
    for (const key of Object.keys(localStorage)) if (ATTEMPT_KEYS.test(key)) localStorage.removeItem(key);
    sessionStorage.clear();
    localStorage.setItem(SIGNED_IN_KEY, '');
  });
}

/**
 * Another tab of the same browser signed out, or signed in as somebody else (or into another organization): this tab
 * still shows the previous person, so it starts over. The tabs share one sign-in, so before that the server is asked
 * who this tab is now; an answer that names the same person changes nothing. A view-as tab only follows a sign-out.
 */
export function followSignIn(userId: string, viewing: boolean, whoNow: () => Promise<string>, startOver: () => void = () => window.location.reload()) {
  if (!viewing) safely(() => localStorage.setItem(SIGNED_IN_KEY, userId));
  const changed = (event: StorageEvent) => {
    if (event.key !== SIGNED_IN_KEY || event.newValue === null || event.newValue === userId) return;
    if (event.newValue === '') startOver();
    else if (!viewing) void whoNow().then((now) => { if (now !== userId) startOver(); }, () => startOver());
  };
  window.addEventListener('storage', changed);
  return () => window.removeEventListener('storage', changed);
}
