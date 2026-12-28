import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose';

/**
 * Stage 28.10: «Sign in with Google». The browser brings an ID token that Google signed for the organization's own
 * client ID; no client secret and no server settings are involved.
 */
const GOOGLE_ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];
let remoteKeys: JWTVerifyGetKey | undefined;
export const googleKeys = (): JWTVerifyGetKey => (remoteKeys ??= createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs')));

/** The confirmed e-mail address of a valid token, otherwise null. `nonce` ties the token to the page that asked for it. */
export async function googleEmail(idToken: string, clientId: string, nonce: string, keys: JWTVerifyGetKey = googleKeys()): Promise<string | null> {
  try {
    const { payload } = await jwtVerify(idToken, keys, { issuer: GOOGLE_ISSUERS, audience: clientId, algorithms: ['RS256'], requiredClaims: ['exp', 'iat'], maxTokenAge: '10m' });
    if (payload['nonce'] !== nonce || payload['email_verified'] !== true || typeof payload['email'] !== 'string') return null;
    return payload['email'].toLowerCase();
  } catch {
    return null;
  }
}
