import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { cleanUpStorage, getStorageReport, type StorageReport } from '../../shared/api/storageCheck.js';

function Report({ report, busy, onDelete }: { report: StorageReport; busy: boolean; onDelete: () => void }) {
  const { t } = useTranslation();
  const [sure, setSure] = useState(false);
  const left = report.orphans - report.deleted;
  return (
    <>
      <p className="au-shown" role="status">
        {t('storageCheck.result', { checked: report.checked, orphans: left, days: report.retentionDays, missing: report.missingCount })}
        {report.deleted ? ` ${t('storageCheck.deleted', { number: report.deleted })}` : ''}
      </p>
      {report.missing.length ? <p className="au-shown">{t('storageCheck.missing', { titles: report.missing.map((item) => item.title).join(', ') })}</p> : null}
      {left > 0 ? (
        <button className="admin-btn admin-btn--secondary" disabled={busy} onBlur={() => setSure(false)} onClick={() => (sure ? onDelete() : setSure(true))} type="button">
          {t(sure ? 'storageCheck.deleteSure' : 'storageCheck.delete')}
        </button>
      ) : null}
    </>
  );
}

/** Stage 28.20: on demand, the files in storage against the materials that name them. */
export function StorageCheck() {
  const { t } = useTranslation();
  const [report, setReport] = useState<StorageReport | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function run(action: () => Promise<StorageReport>) {
    setBusy(true);
    setFailed(false);
    try {
      setReport(await action());
    } catch {
      setFailed(true);
    }
    setBusy(false);
  }

  return (
    <div>
      <button className="admin-btn admin-btn--secondary" disabled={busy} onClick={() => void run(getStorageReport)} type="button">{t('storageCheck.check')}</button>
      {failed ? <p className="rp-note rp-note--error" role="alert">{t('storageCheck.error')}</p> : null}
      {report ? <Report busy={busy} onDelete={() => void run(cleanUpStorage)} report={report} /> : null}
    </div>
  );
}
