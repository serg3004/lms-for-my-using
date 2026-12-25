import { describe, expect, it } from 'vitest';

import { certificateStanding } from './certificates/standing.js';

const now = new Date('2026-12-17T00:00:00.000Z');

describe('certificateStanding (stage 27.6)', () => {
  it('treats a certificate without a term as valid', () => {
    expect(certificateStanding({ status: 'issued', validUntil: null }, now)).toBe('valid');
  });
  it('warns when the term ends within 30 days', () => {
    expect(certificateStanding({ status: 'issued', validUntil: '2027-01-05T00:00:00.000Z' }, now)).toBe('soon');
  });
  it('is valid when the term is far away', () => {
    expect(certificateStanding({ status: 'issued', validUntil: '2027-12-01T00:00:00.000Z' }, now)).toBe('valid');
  });
  it('is expired by status or by date', () => {
    expect(certificateStanding({ status: 'expired', validUntil: null }, now)).toBe('expired');
    expect(certificateStanding({ status: 'issued', validUntil: '2026-12-01T00:00:00.000Z' }, now)).toBe('expired');
  });
  it('keeps revoked certificates revoked', () => {
    expect(certificateStanding({ status: 'revoked', validUntil: '2026-12-01T00:00:00.000Z' }, now)).toBe('revoked');
  });
});
