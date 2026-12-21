import { createCipheriv, createDecipheriv, createHash, createHmac, hkdfSync, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';

import { SignJWT, jwtVerify } from 'jose';

import { getJwtSecret } from '../../config/env.js';

/**
 * Stage 27.19: the second step of sign-in, a six-digit code from an authenticator app (RFC 6238, SHA-1, 30 seconds). The secret
 * is stored encrypted, a code is accepted once, and eight one-time recovery codes cover a lost phone.
 */
const base32Alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const stepSeconds = 30;
const codeDigits = 6;
/** One step back and one forward: a phone clock that is a little off still works. */
const stepWindow = 1;
export const recoveryCodeCount = 8;
export const twoFactorChallengeMinutes = 5;
const recoveryAlphabet = 'abcdefghjkmnpqrstuvwxyz23456789';

export function base32Encode(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += base32Alphabet[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += base32Alphabet[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(text: string): Buffer {
  const clean = text.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const char of clean) {
    value = (value << 5) | base32Alphabet.indexOf(char);
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

export const newTwoFactorSecret = () => base32Encode(randomBytes(20));

export function hotp(secret: string, counter: number): string {
  const buffer = Buffer.alloc(8);
  buffer.writeBigUInt64BE(BigInt(counter));
  const digest = createHmac('sha1', base32Decode(secret)).update(buffer).digest();
  const offset = digest[digest.length - 1]! & 15;
  const binary = ((digest[offset]! & 0x7f) << 24) | (digest[offset + 1]! << 16) | (digest[offset + 2]! << 8) | digest[offset + 3]!;
  return String(binary % 10 ** codeDigits).padStart(codeDigits, '0');
}

export const currentStep = (now = Date.now()) => Math.floor(now / 1000 / stepSeconds);

/**
 * The step a code belongs to, or null. A step that is not newer than `lastUsedStep` is refused, so a code seen once
 * (for example on a shoulder) cannot be used again.
 */
export function verifyTotp(secret: string, code: string, lastUsedStep: number | null, now = Date.now()): number | null {
  const entered = code.replace(/\s+/g, '');
  if (!/^\d{6}$/.test(entered)) return null;
  const center = currentStep(now);
  for (let step = center - stepWindow; step <= center + stepWindow; step += 1) {
    if (lastUsedStep !== null && step <= lastUsedStep) continue;
    const expected = Buffer.from(hotp(secret, step));
    if (timingSafeEqual(expected, Buffer.from(entered))) return step;
  }
  return null;
}

/** The address the QR code carries; the authenticator app reads the secret from it. */
export function otpauthUri(secret: string, account: string, issuer: string): string {
  const label = encodeURIComponent(`${issuer}:${account}`);
  return `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=${codeDigits}&period=${stepSeconds}`;
}

function derivedKey(info: string): Buffer {
  return Buffer.from(hkdfSync('sha256', getJwtSecret(), 'lms-two-factor', info, 32));
}

export function encryptSecret(secret: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', derivedKey('secret-encryption'), iv);
  const body = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), body].map((part) => part.toString('base64url')).join('.');
}

export function decryptSecret(stored: string): string {
  const [iv, tag, body] = stored.split('.').map((part) => Buffer.from(part, 'base64url'));
  if (!iv || !tag || !body) throw new Error('Broken two-factor secret');
  const decipher = createDecipheriv('aes-256-gcm', derivedKey('secret-encryption'), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(body), decipher.final()]).toString('utf8');
}

export const hashRecoveryCode = (code: string) => createHash('sha256').update(code.toLowerCase().replace(/[^a-z0-9]/g, '')).digest('hex');

export function newRecoveryCodes(): { codes: string[]; hashes: string[] } {
  const codes = Array.from({ length: recoveryCodeCount }, () => {
    const chars = Array.from({ length: 10 }, () => recoveryAlphabet[randomInt(recoveryAlphabet.length)]).join('');
    return `${chars.slice(0, 5)}-${chars.slice(5)}`;
  });
  return { codes, hashes: codes.map(hashRecoveryCode) };
}

/** Looks like a recovery code (not a six-digit code). */
export const looksLikeRecoveryCode = (value: string) => /^[a-z0-9]{5}-?[a-z0-9]{5}$/i.test(value.trim()) && !/^\d{6}$/.test(value.trim());

export type TwoFactorMode = 'verify' | 'setup';

const challengeAudience = 'lms-two-factor';

export async function signChallenge(userId: string, organizationId: string, mode: TwoFactorMode): Promise<string> {
  return new SignJWT({ organizationId, mode })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(userId)
    .setAudience(challengeAudience)
    .setIssuedAt()
    .setExpirationTime(`${twoFactorChallengeMinutes}m`)
    .sign(derivedKey('challenge'));
}

export async function verifyChallenge(token: string): Promise<{ userId: string; organizationId: string; mode: TwoFactorMode }> {
  const { payload } = await jwtVerify(token, derivedKey('challenge'), { audience: challengeAudience, algorithms: ['HS256'] });
  const mode = payload.mode;
  if (typeof payload.sub !== 'string' || typeof payload.organizationId !== 'string' || (mode !== 'verify' && mode !== 'setup')) throw new Error('Bad challenge');
  return { userId: payload.sub, organizationId: payload.organizationId, mode };
}
