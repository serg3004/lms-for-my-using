import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import type { EmployeeOverview } from '../../shared/api/employeeCard.js';
import { formatDate } from '../../shared/formatDate.js';
import { LineIcon } from '../../shared/lineIcons.js';
import { Avatar, Button } from '../../shared/ui.js';
import type { ScanMark } from './ScanWindow.js';

/** The left card of «Бейдж и QR»: the badge as it is printed, with the code once it has been issued here. */
export function BadgePreview({ subject, canIssue, code }: { subject: EmployeeOverview['subject']; canIssue: boolean; code: string | null }) {
  const { t } = useTranslation();
  return (
    <section aria-label={t('people.badge.cardLabel')} className="badge-preview">
      <strong className="badge-preview__brand"><LineIcon name="cap" size={18} /> {t('people.badge.brand')}</strong>
      <Avatar firstName={subject.firstName} lastName={subject.lastName ?? undefined} size="lg" />
      <h3>{[subject.lastName, subject.firstName].filter(Boolean).join(' ')}</h3>
      <small>{subject.position || subject.roles.map((role) => t(`admin.roles.options.${role}`, role)).join(', ')}</small>
      {code ? <img alt={t('badge.admin.imageLabel')} className="badge-preview__qr" height={160} src={code} width={160} /> : <p className="badge-preview__qr badge-preview__qr--empty">{t(canIssue ? 'people.badge.notIssued' : 'people.badge.cannotIssue')}</p>}
      {subject.email ? <small>{subject.email}</small> : null}
    </section>
  );
}

/** The right card: «Отметка по QR» with the button that opens the scanner and the marks made in this visit. */
export function MarksCard({ marks, onScan, children }: { marks: ScanMark[]; onScan: () => void; /** Issuing and printing of the badge of the chosen person. */ children?: ReactNode }) {
  const { t } = useTranslation();
  return (
    <section className="lr-card">
      <div className="lr-ch"><h3>{t('people.badge.markTitle')}</h3></div>
      <div className="lr-cb">
        <p className="hnt"><LineIcon name="bot" size={16} /><span>{t('people.badge.markText')}</span></p>
        <Button onClick={onScan} type="button"><LineIcon name="check" size={16} /> {t('people.badge.scan')}</Button>
        {children}
        {marks.length === 0 ? <p className="lr-empty-s">{t('people.badge.noMarks')}</p> : <ul className="people-list">{marks.map((mark, index) => <li className="people-list__event" key={`${mark.at}-${index}`}><small>{formatDate(mark.at, undefined, { timeStyle: 'short', dateStyle: 'medium' })}</small><span>{mark.name}</span></li>)}</ul>}
      </div>
    </section>
  );
}
