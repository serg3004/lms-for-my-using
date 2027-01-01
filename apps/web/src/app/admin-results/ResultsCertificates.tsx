import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { revokeCertificate } from '../../shared/api/certificates.js';
import { formatShortDate } from '../../shared/formatDate.js';
import { LineIcon } from '../../shared/lineIcons.js';
import { NumberPager } from '../../shared/numberPager.js';
import { useRights } from '../../shared/rights.js';
import { Button, EmptyState, SearchInput } from '../../shared/ui.js';
import { ConfirmDialog } from '../../shared/ConfirmDialog.js';
import { CertificateWindow } from '../certificates/CertificateWindow.js';
import { certificateStanding } from '../certificates/standing.js';
import { ResultPerson } from './resultsCells.js';
import { findCourseTitle, findUserLabel } from './resultsExport.js';
import type { Certificate, ResultsData } from './types.js';
import { useKeptText, useUrlPage } from '../../shared/urlState.js';

const PER_PAGE = 10;

export const certificateNumber = (item: Certificate) => (item.verificationCode ?? '').replace(/^LMS-/, '');

type RowProps = { item: Certificate; data: ResultsData; onOpen: (item: Certificate) => void; onCopy: (item: Certificate) => void; onRevoke?: (item: Certificate) => void };

function Row({ item, data, onOpen, onCopy, onRevoke }: RowProps) {
  const { t, i18n } = useTranslation();
  const standing = certificateStanding(item);
  return (
    <tr>
      <td><b>{certificateNumber(item)}</b></td>
      <td><ResultPerson userId={item.userId} users={data.users} /></td>
      <td className="rs-wide">{item.course?.title ?? findCourseTitle(data.courses, item.courseId ?? '')}</td>
      <td>{formatShortDate(item.issuedAt, i18n.language)}</td>
      <td><span className={`as-badge as-badge--${standing === 'valid' ? 'done' : standing === 'soon' ? 'progress' : 'overdue'}`}>{t(`learn.certs.standing.${standing}`)}</span></td>
      <td className="lr-end">
        <Button onClick={() => onOpen(item)} size="sm" type="button" variant="secondary"><LineIcon name="eye" size={16} /> {t('admin.resultsView.certs.open', 'Open')}</Button>
        <button aria-label={t('admin.resultsView.certs.copy', 'Copy the number')} className="lr-iconbtn" onClick={() => onCopy(item)} type="button"><LineIcon name="copy" size={18} /></button>
        {onRevoke ? <button aria-label={t('admin.resultsView.certs.revoke', 'Revoke certificate')} className="lr-iconbtn" onClick={() => onRevoke(item)} type="button"><LineIcon name="trash" size={18} /></button> : null}
      </td>
    </tr>
  );
}

/** Copy the number, revoke with a confirmation; `say` reports what happened. */
function useCertificateRows(say: (text: string) => void, reload: () => Promise<void>) {
  const { t } = useTranslation();
  const [revoking, setRevoking] = useState<Certificate | null>(null);
  const [busy, setBusy] = useState(false);
  const copy = (item: Certificate) => {
    void navigator.clipboard?.writeText(item.verificationCode ?? '')
      .then(() => say(t('admin.resultsView.certs.copied', 'Number copied')))
      .catch(() => say(t('admin.resultsView.certs.copyFailed', 'Could not copy the number.')));
  };
  const revoke = async () => {
    if (!revoking) return;
    setBusy(true);
    try {
      await revokeCertificate(revoking.id);
      say(t('learn.certs.revoked', 'Certificate revoked'));
      await reload();
    } catch {
      say(t('learn.certs.actionError', 'That did not work. Try again.'));
    }
    setBusy(false);
    setRevoking(null);
  };
  return { revoking, setRevoking, busy, copy, revoke };
}

type Props = { data: ResultsData; say: (text: string) => void; reload: () => Promise<void> };

/** «Сертификаты»: every issued certificate with a search; open, copy the number, revoke. */
export function ResultsCertificates({ data, say, reload }: Props) {
  const { t, i18n } = useTranslation();
  const rights = useRights();
  const [q, setQ] = useKeptText('certificates');
  const [page, setPage] = useUrlPage('certificatesPage');
  const [opened, setOpened] = useState<Certificate | null>(null);
  const actions = useCertificateRows(say, reload);
  const needle = q.trim().toLowerCase();
  const rows = data.certificates.filter((item) => !needle || `${findUserLabel(data.users, item.userId)} ${item.course?.title ?? ''} ${certificateNumber(item)}`.toLowerCase().includes(needle));
  const current = Math.min(page, Math.max(1, Math.ceil(rows.length / PER_PAGE)));
  return (
    <div className="rs-overview">
      <div className="lib-toolbar"><SearchInput label={t('admin.resultsView.certs.searchLabel', 'Search certificates')} onChange={(next) => { setQ(next); setPage(1); }} placeholder={t('admin.resultsView.certs.search', 'Learner, course or number')} value={q} /></div>
      <div className="lr-card">
        {rows.length === 0 ? <EmptyState message={t('admin.resultsView.noCertificates', 'No certificates have been issued yet.')} /> : (
          <>
            <table aria-label={t('admin.resultsView.tab.certificates', 'Certificates')} className="lr-table rs-table">
              <thead><tr>
                <th>{t('admin.resultsView.certs.number', 'Number')}</th><th>{t('admin.results.col.learner', 'Learner')}</th><th className="rs-wide">{t('admin.results.col.course', 'Course')}</th>
                <th>{t('admin.results.col.issuedAt', 'Issued')}</th><th>{t('admin.results.col.status', 'Status')}</th><th />
              </tr></thead>
              <tbody>{rows.slice((current - 1) * PER_PAGE, current * PER_PAGE).map((item) => <Row data={data} item={item} key={item.id} onCopy={actions.copy} onOpen={setOpened} onRevoke={rights.remind ? actions.setRevoking : undefined} />)}</tbody>
            </table>
            <NumberPager onPage={setPage} page={current} perPage={PER_PAGE} total={rows.length} />
          </>
        )}
      </div>
      {opened ? <CertificateWindow certificate={opened} locale={i18n.language} onClose={() => setOpened(null)} /> : null}
      <ConfirmDialog
        busy={actions.busy}
        cancelLabel={t('common.cancel', 'Cancel')}
        confirmLabel={t('learn.certs.revoke', 'Revoke')}
        danger
        message={actions.revoking ? t('admin.resultsView.certs.revokeMessage', 'Certificate {{number}} of “{{name}}” stops being valid.', { number: certificateNumber(actions.revoking), name: findUserLabel(data.users, actions.revoking.userId) }) : ''}
        onCancel={() => actions.setRevoking(null)}
        onConfirm={() => void actions.revoke()}
        open={actions.revoking !== null}
        title={t('admin.resultsView.certs.revokeTitle', 'Revoke the certificate?')}
      />
    </div>
  );
}
