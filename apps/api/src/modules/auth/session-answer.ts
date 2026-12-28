import { createCsrfToken, setAuthCookies, type AuthCookieResponse } from './auth.cookies.js';

/** The answer of a finished sign-in: the cookies are set, and the body carries what the web app keeps. */
export function sessionAnswer(result: { accessToken: string; refreshToken: string; tokenType: string; user: unknown }, response: AuthCookieResponse) {
  const csrfToken = createCsrfToken();

  setAuthCookies(response, result.accessToken, csrfToken, result.refreshToken);

  return {
    accessToken: result.accessToken,
    tokenType: result.tokenType,
    user: result.user,
    csrfToken,
  };
}

/** Where a sign-in comes from. */
export function clientContext(request: { headers: { 'user-agent'?: string | string[] | undefined }; ip?: string | undefined }) {
  const userAgent = request.headers['user-agent'];
  return { userAgent: typeof userAgent === 'string' ? userAgent : undefined, ip: request.ip };
}
