import { readViewAs } from './viewAs.js';

/** Plan 28.12: a page of «Портал пользователя» asks for the person's own learning, also when they manage or teach. */
export const PORTAL_HEADER = 'X-LMS-Portal';

/** Pages under /learn that are staff work done from the portal: checking answers and checklists of the team. */
const STAFF_PAGES = ['/learn/checklists', '/learn/assessment-reviews'];
/** Calls about the person themselves and the organization, which are the same whatever page asks. */
const UNSCOPED_CALLS = ['/auth', '/account', '/users', '/organizations'];

const startsWithPath = (path: string, prefix: string) => path === prefix || path.startsWith(`${prefix}/`) || path.startsWith(`${prefix}?`);

function isPortalPage() {
  if (typeof window === 'undefined') return false;
  const page = window.location.pathname;
  return startsWithPath(page, '/learn') && !STAFF_PAGES.some((prefix) => startsWithPath(page, prefix));
}

/** Stage 27.7: while an administrator looks at a colleague's screens the view token rides on every call. */
function withViewAs(path: string, headers: Headers) {
  const view = readViewAs();
  if (view && !path.startsWith('/auth/view-as/start')) headers.set('X-View-As', view.token);
  return headers;
}

export function scopeHeaders(path: string, headers: Headers) {
  if (isPortalPage() && !UNSCOPED_CALLS.some((prefix) => startsWithPath(path, prefix))) headers.set(PORTAL_HEADER, 'learner');
  return withViewAs(path, headers);
}

/**
 * Sends a call from a portal page as a learner's. When the learner's rights are not enough (a page a member of staff
 * opened to look at a course they do not take), it is sent once more with everything the person may do, as before.
 */
export async function scopedFetch(path: string, url: string, init: RequestInit & { headers: Headers }) {
  const headers = scopeHeaders(path, new Headers(init.headers));
  const response = await fetch(url, { ...init, headers });
  if (!headers.has(PORTAL_HEADER) || (response.status !== 403 && response.status !== 404)) return response;
  headers.delete(PORTAL_HEADER);
  return fetch(url, { ...init, headers });
}
