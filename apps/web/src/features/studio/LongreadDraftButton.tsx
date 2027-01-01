import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { unpublishLongread } from '../../shared/api/longreads.js';
import { ConfirmDialog } from '../../shared/ConfirmDialog.js';

/** «Back to draft»: readers stop seeing the longread until it is published again; the draft itself stays. */
export function LongreadDraftButton({ target, onDone }: { target: string; onDone: () => void }) {
  const { t } = useTranslation();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  async function confirm() {
    setAsking(false); setBusy(true); setFailed(false);
    try { await unpublishLongread(target); onDone(); } catch { setFailed(true); } finally { setBusy(false); }
  }
  return <>
    <button className="admin-btn admin-btn--secondary" type="button" disabled={busy} onClick={() => setAsking(true)}>{t('studio.toDraft')}</button>
    {failed && <span className="admin-form__error" role="alert">{t('studio.toDraftFailed')}</span>}
    <ConfirmDialog open={asking} title={t('studio.toDraftTitle')} message={t('studio.toDraftMessage')} confirmLabel={t('studio.toDraft')}
      cancelLabel={t('longread.cancel')} onCancel={() => setAsking(false)} onConfirm={() => void confirm()} />
  </>;
}
