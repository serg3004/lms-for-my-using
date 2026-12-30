import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { downloadCertificatePdf, getCertificate } from '../shared/api/certificates.js';
import { formatNullableDate } from '../shared/formatDate.js';
import { useSession } from '../shared/session.js';
import { Button, PageState } from '../shared/ui.js';
import { useAsyncData } from '../shared/useAsyncData.js';
import { WindowFrame } from '../shared/windowFrame.js';

type Props = { certificateId: string; number: string; onClose: () => void };

function Sheet({ certificateId, number }: { certificateId: string; number: string }) {
  const { t } = useTranslation();
  const { currentUser } = useSession();
  const { state } = useAsyncData(() => getCertificate(certificateId), [certificateId], { unauthenticated: t('certificates.sessionExpired'), error: t('certificates.loadError') });
  if (state.status !== 'loaded') return <PageState message={state.status === 'loading' ? t('certificates.loading') : state.message} variant={state.status === 'loading' ? 'loading' : 'error'} />;

  const certificate = state.data;
  const owner = certificate.user ?? currentUser;
  const date = (value: string) => formatNullableDate(value, '', undefined, { dateStyle: 'medium' });
  return (
    <div style={{ display: 'grid', justifyItems: 'center', textAlign: 'center', gap: 6, padding: '28px 16px', border: '6px double var(--color-primary)', borderRadius: 12 }}>
      <small style={{ color: 'var(--color-text-muted)' }}>{certificate.organization?.name}</small>
      <strong style={{ fontSize: 28, color: 'var(--color-primary)' }}>{t('portal.certificates.window')}</strong>
      <span>{t('portal.certificates.confirms')}</span>
      <strong style={{ fontSize: 18 }}>{owner ? [owner.firstName, owner.lastName].filter(Boolean).join(' ') : ''}</strong>
      <span>{t(certificate.longreadId ? 'portal.certificates.passedLongread' : 'portal.certificates.passed')}</span>
      <strong>«{certificate.course?.title}»</strong>
      <span style={{ color: 'var(--color-text-muted)' }}>{date(certificate.issuedAt)} · {t('portal.certificates.number', { n: number })}</span>
      <span style={{ color: 'var(--color-text-muted)' }}>{certificate.validUntil ? `${t('certificates.validity')}: ${date(certificate.validUntil)}` : t('certificates.validityUnlimited')}</span>
    </div>
  );
}

/** Plan 28.12: the certificate in a window of the portal; its page (printing, sharing) stays one click away. */
export function PortalCertificateWindow({ certificateId, number, onClose }: Props) {
  const { t } = useTranslation();
  const [note, setNote] = useState<'' | 'copied' | 'failed'>('');
  const copy = () => { void navigator.clipboard.writeText(number).then(() => setNote('copied')).catch(() => undefined); };
  const download = () => { void downloadCertificatePdf(certificateId).catch(() => setNote('failed')); };

  return (
    <WindowFrame
      footer={<>
        <a className="ds-button ds-button--ghost ds-button--sm" href={`/learn/certificates/${encodeURIComponent(certificateId)}`}>{t('portal.certificates.page')}</a>
        <Button onClick={download} variant="ghost">{t('certificates.downloadPdf')}</Button>
        <Button onClick={copy} variant="secondary">{t('portal.certificates.copy')}</Button>
        <Button onClick={onClose}>{t('common.close', 'Close')}</Button>
      </>}
      onClose={onClose}
      open
      title={t('portal.certificates.window')}
      wide
    >
      <Sheet certificateId={certificateId} number={number} />
      <p aria-live="polite" style={{ margin: '8px 0 0', color: note === 'failed' ? 'var(--color-danger)' : 'var(--color-text-muted)' }}>
        {note === 'copied' ? t('portal.certificates.copied') : note === 'failed' ? t('certificates.downloadFailed') : ''}
      </p>
    </WindowFrame>
  );
}
