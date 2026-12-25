import type { CertificateSummary } from '../../shared/api/types.js';

const SOON_DAYS = 30;

export type Standing = 'valid' | 'soon' | 'expired' | 'revoked';

/** Stage 27.6: what a certificate is worth today: valid, ending within 30 days, expired, or revoked. */
export function certificateStanding(certificate: Pick<CertificateSummary, 'status' | 'validUntil'>, now: Date = new Date()): Standing {
  if (certificate.status === 'revoked') return 'revoked';
  const until = certificate.validUntil ? new Date(certificate.validUntil) : null;
  if (certificate.status === 'expired' || (until && until <= now)) return 'expired';
  if (until && until.getTime() - now.getTime() <= SOON_DAYS * 86_400_000) return 'soon';
  return 'valid';
}
