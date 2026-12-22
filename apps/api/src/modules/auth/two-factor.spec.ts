import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';

import { base32Decode, base32Encode, currentStep, decryptSecret, encryptSecret, hashRecoveryCode, hotp, looksLikeRecoveryCode, newRecoveryCodes, newTwoFactorSecret, otpauthUri, recoveryCodeCount, signChallenge, verifyChallenge, verifyTotp } from './two-factor.js';

describe('two-factor code', () => {
  const previous = process.env.JWT_SECRET;
  beforeEach(() => { process.env.JWT_SECRET = 'test-secret-test-secret-test-secret-123'; });
  afterEach(() => { if (previous === undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = previous; });

  it('matches the RFC 6238 test vector (SHA-1, 59 seconds)', () => {
    const secret = base32Encode(Buffer.from('12345678901234567890'));
    expect(hotp(secret, currentStep(59_000))).toBe('287082');
    expect(base32Decode(secret).toString()).toBe('12345678901234567890');
  });

  it('accepts a code of the neighbouring step and refuses a step that was already used', () => {
    const secret = newTwoFactorSecret();
    const now = 1_700_000_000_000;
    const step = currentStep(now);
    expect(verifyTotp(secret, hotp(secret, step), null, now)).toBe(step);
    expect(verifyTotp(secret, hotp(secret, step - 1), null, now)).toBe(step - 1);
    expect(verifyTotp(secret, hotp(secret, step), step, now)).toBeNull();
    expect(verifyTotp(secret, hotp(secret, step + 5), null, now)).toBeNull();
    expect(verifyTotp(secret, '12345', null, now)).toBeNull();
    expect(verifyTotp(secret, 'abcdef', null, now)).toBeNull();
  });

  it('encrypts the secret so that only the same key reads it', () => {
    const secret = newTwoFactorSecret();
    const stored = encryptSecret(secret);
    expect(stored).not.toContain(secret);
    expect(decryptSecret(stored)).toBe(secret);
    process.env.JWT_SECRET = 'another-secret-another-secret-another-1';
    expect(() => decryptSecret(stored)).toThrow();
  });

  it('makes eight different one-time recovery codes that can be told from a six-digit code', () => {
    const { codes, hashes } = newRecoveryCodes();
    expect(codes).toHaveLength(recoveryCodeCount);
    expect(new Set(codes).size).toBe(recoveryCodeCount);
    expect(hashes[0]).toBe(hashRecoveryCode(codes[0]!.toUpperCase().replace('-', ' ')));
    expect(looksLikeRecoveryCode(codes[0]!)).toBe(true);
    expect(looksLikeRecoveryCode('123456')).toBe(false);
  });

  it('signs a challenge for the right person and mode only', async () => {
    const token = await signChallenge('user-1', 'org-1', 'verify');
    await expect(verifyChallenge(token)).resolves.toEqual({ userId: 'user-1', organizationId: 'org-1', mode: 'verify' });
    await expect(verifyChallenge(`${token}x`)).rejects.toThrow();
  });

  it('builds the address a QR code carries', () => {
    expect(otpauthUri('ABC234', 'a@b.c', 'My LMS')).toBe('otpauth://totp/My%20LMS%3Aa%40b.c?secret=ABC234&issuer=My%20LMS&algorithm=SHA1&digits=6&period=30');
  });
});
