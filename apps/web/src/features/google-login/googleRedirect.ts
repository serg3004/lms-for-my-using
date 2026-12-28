/**
 * Stage 28.10: «Sign in with Google» as a plain redirect: the page goes to Google and comes back to `/login` with an ID token
 * in the address fragment, so no third-party script runs on the sign-in page.
 */
const KEY = 'lms.google-sign-in';

export const googleRedirectUri = () => `${window.location.origin}/login`;

function random(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function startGoogleSignIn(clientId: string, organizationId: string) {
  const nonce = random();
  const state = random();
  sessionStorage.setItem(KEY, JSON.stringify({ nonce, state, organizationId }));
  const query = new URLSearchParams({ client_id: clientId, redirect_uri: googleRedirectUri(), response_type: 'id_token', scope: 'openid email', nonce, state, prompt: 'select_account' });
  window.location.assign(`https://accounts.google.com/o/oauth2/v2/auth?${query.toString()}`);
}

/** What Google sent back, once: the fragment is removed from the address so the token stays out of history. */
export function takeGoogleReturn(): { idToken: string; nonce: string; organizationId: string } | null {
  if (typeof window === 'undefined' || !window.location.hash.includes('id_token=')) return null;
  const answer = new URLSearchParams(window.location.hash.slice(1));
  window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
  const saved = sessionStorage.getItem(KEY);
  sessionStorage.removeItem(KEY);
  if (!saved) return null;
  try {
    const { nonce, state, organizationId } = JSON.parse(saved) as { nonce: string; state: string; organizationId: string };
    const idToken = answer.get('id_token');
    return idToken && answer.get('state') === state ? { idToken, nonce, organizationId } : null;
  } catch {
    return null;
  }
}
