import { useTranslation } from 'react-i18next';

import type { IssuedBadge } from '../../shared/api/badge.js';
import type { EmployeeOverview } from '../../shared/api/employeeCard.js';
import { formatDate } from '../../shared/formatDate.js';
import { Avatar, Button } from '../../shared/ui.js';
import { BadgeSheet } from '../admin-users/BadgeSheet.js';
import type { ScanMark } from './ScanWindow.js';

/** The left card of «Бейдж и QR»: the badge as it is printed, with the code once it has been issued here. */
export function BadgePreview({ subject, canIssue, code, onIssued }: { subject: EmployeeOverview['subject']; canIssue: boolean; code: string | null; onIssued: (cards: IssuedBadge[]) => void }) {
  const { t } = useTranslation();
  return (
    <section aria-label={t('people.badge.cardLabel')} className="admin-card badge-preview">
      <strong className="badge-preview__brand">{t('people.badge.brand')}</strong>
      <Avatar firstName={subject.firstName} lastName={subject.lastName ?? undefined} size="lg" />
      <h2>{[subject.lastName, subject.firstName].filter(Boolean).join(' ')}</h2>
      <em>{subject.roles.map((role) => t(`admin.roles.options.${role}`, role)).join(', ')}</em>
      {code ? <img alt={t('badge.admin.imageLabel')} className="badge-preview__qr" height={160} src={code} width={160} /> : <p className="badge-preview__qr badge-preview__qr--empty">{t(canIssue ? 'people.badge.notIssued' : 'people.badge.cannotIssue')}</p>}
      {subject.email ? <small>{subject.email}</small> : null}
      {canIssue ? <BadgeSheet key={subject.id} onIssued={onIssued} single userIds={[subject.id]} /> : null}
    </section>
  );
}

/** The right card: «Отметка по QR» with the button that opens the scanner and the marks made in this visit. */
export function MarksCard({ marks, onScan }: { marks: ScanMark[]; onScan: () => void }) {
  const { t } = useTranslation();
  return (
    <section className="admin-card">
      <h2>{t('people.badge.markTitle')}</h2>
      <p>{t('people.badge.markText')}</p>
      <Button onClick={onScan} type="button">{t('people.badge.scan')}</Button>
      {marks.length === 0 ? <p className="people-empty">{t('people.badge.noMarks')}</p> : <ul className="people-list">{marks.map((mark, index) => <li className="people-list__event" key={`${mark.at}-${index}`}><small>{formatDate(mark.at, undefined, { timeStyle: 'short', dateStyle: 'medium' })}</small><span>{mark.name}</span></li>)}</ul>}
    </section>
  );
}
