import { generateKeyPair, SignJWT, type JWTVerifyGetKey } from 'jose';

import { googleEmail } from './google-login.js';

const CLIENT = '123-abc.apps.googleusercontent.com';

describe('Google ID token (stage 28.10)', () => {
  let privateKey: CryptoKey;
  let keys: JWTVerifyGetKey;
  beforeAll(async () => {
    const pair = await generateKeyPair('RS256');
    privateKey = pair.privateKey;
    keys = (async () => pair.publicKey) as unknown as JWTVerifyGetKey;
  });

  const token = (claims: Record<string, unknown>, audience = CLIENT, issuer = 'https://accounts.google.com') =>
    new SignJWT({ email: 'Ann@Example.test', email_verified: true, nonce: 'n-1', ...claims }).setProtectedHeader({ alg: 'RS256' })
      .setIssuer(issuer).setAudience(audience).setIssuedAt().setExpirationTime('5m').sign(privateKey);

  it('gives the confirmed address of a token made for this client and this page', async () => {
    expect(await googleEmail(await token({}), CLIENT, 'n-1', keys)).toBe('ann@example.test');
  });

  it('refuses another client, another issuer, another page, an unconfirmed address and a foreign signature', async () => {
    expect(await googleEmail(await token({}, 'other.apps.googleusercontent.com'), CLIENT, 'n-1', keys)).toBeNull();
    expect(await googleEmail(await token({}, CLIENT, 'https://evil.test'), CLIENT, 'n-1', keys)).toBeNull();
    expect(await googleEmail(await token({ nonce: 'n-2' }), CLIENT, 'n-1', keys)).toBeNull();
    expect(await googleEmail(await token({ email_verified: false }), CLIENT, 'n-1', keys)).toBeNull();
    const other = await generateKeyPair('RS256');
    expect(await googleEmail(await token({}), CLIENT, 'n-1', (async () => other.publicKey) as unknown as JWTVerifyGetKey)).toBeNull();
  });
});
