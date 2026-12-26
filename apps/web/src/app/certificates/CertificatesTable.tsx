import type { TFunction } from 'i18next';

import type { CertificateSummary } from '../../shared/api/types.js';
import { formatShortDate } from '../../shared/formatDate.js';
import { PersonCell, StatusBadge, type Tone } from '../../shared/learning.js';
import { LineIcon } from '../../shared/lineIcons.js';
import { Button } from '../../shared/ui.js';
import { certificateStanding, type Standing } from './standing.js';

const TONE: Record<Standing, Tone | 'mute'> = { valid: 'ok', soon: 'warn', expired: 'bad', revoked: 'mute' };

const holderName = (item: CertificateSummary) => [item.user?.lastName, item.user?.firstName].filter(Boolean).join(' ') || item.user?.email || '—';

function CertificateRow({ item, locale, onOpen, onReassign, t }: { item: CertificateSummary; locale: string; onOpen: (item: CertificateSummary) => void; onReassign?: (item: CertificateSummary) => void; t: TFunction }) {
  const standing = certificateStanding(item);
  const forever = !item.validUntil && standing === 'valid';
  const needsRenewal = standing === 'soon' || standing === 'expired';
  return (
    <tr>
      <td><PersonCell id={item.userId} name={holderName(item)} sub={`№ ${(item.verificationCode ?? '').replace(/^LMS-/, '')}`} /></td>
      <td>{item.course?.title ?? '—'}</td>
      <td>{formatShortDate(item.issuedAt, locale)}</td>
      <td>{item.validUntil ? formatShortDate(item.validUntil, locale) : t('learn.certs.forever')}</td>
      <td><StatusBadge tone={forever ? 'mute' : TONE[standing]}>{forever ? t('learn.certs.standing.forever') : t(`learn.certs.standing.${standing}`)}</StatusBadge></td>
      <td className="lr-end">
        <button aria-label={t('learn.certs.open')} className="lr-iconbtn" onClick={() => onOpen(item)} type="button"><LineIcon name="eye" size={18} /></button>
        {needsRenewal && onReassign ? <Button size="sm" type="button" onClick={() => onReassign(item)}>{t('learn.certs.reassign')}</Button> : null}
      </td>
    </tr>
  );
}

/** The table of the certificates: who, which course, when issued, until when, the standing today. */
export function CertificatesTable({ items, locale, onOpen, onReassign, t }: { items: CertificateSummary[]; locale: string; onOpen: (item: CertificateSummary) => void; onReassign?: (item: CertificateSummary) => void; t: TFunction }) {
  return (
    <div className="lr-card">
      <table aria-label={t('admin.certificates.title', 'Certificates')} className="lr-table">
        <thead><tr>
          <th>{t('admin.certificates.col.learner', 'Employee')}</th><th>{t('admin.certificates.col.course', 'Course')}</th><th>{t('admin.certificates.col.issued', 'Issued')}</th>
          <th>{t('admin.certificates.col.until', 'Valid until')}</th><th>{t('admin.certificates.col.status', 'Status')}</th><th />
        </tr></thead>
        <tbody>{items.map((item) => <CertificateRow item={item} key={item.id} locale={locale} onOpen={onOpen} onReassign={onReassign} t={t} />)}</tbody>
      </table>
    </div>
  );
}
