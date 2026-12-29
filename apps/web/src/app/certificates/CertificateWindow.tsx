import { useTranslation } from 'react-i18next';

import type { CertificateSummary } from '../../shared/api/types.js';
import { formatShortDate } from '../../shared/formatDate.js';
import { LineIcon } from '../../shared/lineIcons.js';
import { Button } from '../../shared/ui.js';
import { WindowFrame } from '../../shared/windowFrame.js';

/** The window «Сертификат» (reference `dlg-certview`): the certificate as the holder sees it, with «Закрыть», «Номер» (copy) and «Отозвать». */
export function CertificateWindow({ certificate, locale, onClose, onRevoke }: { certificate: CertificateSummary; locale: string; onClose: () => void; onRevoke?: () => void }) {
  const { t } = useTranslation();
  const holder = [certificate.user?.lastName, certificate.user?.firstName].filter(Boolean).join(' ') || certificate.user?.email || '—';
  const code = certificate.verificationCode ?? '';
  return (
    <WindowFrame
      onClose={onClose}
      open
      title={t('learn.certs.windowTitle')}
      wide
      footer={<>
        <Button type="button" variant="secondary" onClick={onClose}>{t('learn.close')}</Button>
        <Button type="button" variant="secondary" onClick={() => void navigator.clipboard?.writeText(code).catch(() => undefined)}><LineIcon name="copy" size={16} />{t('learn.certs.number')}</Button>
        {certificate.status === 'revoked' || !onRevoke ? null : <Button type="button" onClick={onRevoke}><LineIcon name="trash" size={16} />{t('learn.certs.revoke')}</Button>}
      </>}
    >
      <div className="lr-cert">
        <LineIcon name="award" size={44} />
        <small>{`${certificate.organization?.name ?? ''} · ${t('learn.certs.platform')}`.toUpperCase()}</small>
        <h3>{t('learn.certs.ofCompletion')}</h3>
        <small>{t('learn.certs.confirms')}</small>
        <b>{holder}</b>
        <small>{t(certificate.longreadId ? 'longreadCertificate.passed' : 'learn.certs.passed')}</small>
        <b>«{certificate.course?.title ?? ''}»</b>
        <small>{formatShortDate(certificate.issuedAt, locale)} · № {code}</small>
      </div>
    </WindowFrame>
  );
}
