import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { downloadCertificatePdf, getCertificatePdfPath } from '../shared/api/certificates.js';

function useDownloads(ids: readonly string[]) {
  const [state, setState] = useState<'idle' | 'busy' | 'failed'>('idle');
  async function start() {
    setState('busy');
    try {
      for (const id of ids) await downloadCertificatePdf(id);
      setState('idle');
    } catch {
      setState('failed');
    }
  }
  return { busy: state === 'busy', failed: state === 'failed', start: () => void start() };
}

function Failed() {
  const { t } = useTranslation();
  return <p role="alert" style={{ margin: 0, color: 'var(--color-danger)' }}>{t('certificates.downloadFailed')}</p>;
}

/** Plan 28.12: «Скачать все» saves the PDF files one after another (opening a tab for each was stopped by the browser). */
export function DownloadAllCertificates({ ids }: { ids: readonly string[] }) {
  const { t } = useTranslation();
  const { busy, failed, start } = useDownloads(ids);
  return (
    <>
      {failed ? <Failed /> : null}
      <button className="ds-button ds-button--secondary ds-button--sm" disabled={busy} onClick={start} type="button">{t('certificates.downloadAll')}</button>
    </>
  );
}

export function CertificatePdfLink({ id }: { id: string }) {
  const { t } = useTranslation();
  const { failed, start } = useDownloads([id]);
  return (
    <>
      <a className="learner-btn learner-btn--primary" href={getCertificatePdfPath(id)} download onClick={(event) => { event.preventDefault(); start(); }}>
        {t('certificates.downloadPdf')}
      </a>
      {failed ? <Failed /> : null}
    </>
  );
}
