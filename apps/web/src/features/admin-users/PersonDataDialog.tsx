import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { anonymizePerson, exportPersonData } from '../../shared/api/personData.js';
import { downloadBlob } from '../../shared/downloadCsv.js';
import { Button, Dialog } from '../../shared/ui.js';
import { userName, type AdminUserSummary } from './model.js';

type Step = 'choose' | 'anonymize' | 'remove';

async function saveFile(user: AdminUserSummary) {
  const data = await exportPersonData(user.id);
  downloadBlob(`person-${user.id.slice(0, 8)}-${data.exportedAt.slice(0, 10)}.json`, new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
}

/** Plan 28.17: the data of one person, given out as a file or taken away for good. */
export function PersonDataDialog({ user, onClose, onForgotten }: { user: AdminUserSummary; onClose: () => void; onForgotten: (message: string) => void }) {
  const { t } = useTranslation();
  const [step, setStep] = useState<Step>('choose');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(false);
  const active = user.status === 'active';

  async function run(work: () => Promise<void>) {
    setBusy(true);
    setProblem(false);
    try { await work(); } catch { setProblem(true); } finally { setBusy(false); }
  }
  const forget = () => run(async () => {
    await anonymizePerson(user.id, step === 'remove');
    onForgotten(t(step === 'remove' ? 'personData.removed' : 'personData.anonymized'));
  });

  return <Dialog describedBy="person-data-hint" labelledBy="person-data-title" onClose={onClose} open>
    <h2 id="person-data-title">{t('personData.title', { name: userName(user) })}</h2>
    <p id="person-data-hint">{t(step === 'choose' ? 'personData.hint' : step === 'remove' ? 'personData.removeWarning' : 'personData.anonymizeWarning')}</p>
    {active && step === 'choose' ? <p>{t('personData.activeFirst')}</p> : null}
    {problem ? <p role="alert">{t('personData.failed')}</p> : null}
    <div className="ds-dialog__actions">
      <Button onClick={step === 'choose' ? onClose : () => setStep('choose')} type="button" variant="secondary">{t(step === 'choose' ? 'personData.close' : 'personData.back')}</Button>
      {step === 'choose' ? <>
        <Button disabled={busy} onClick={() => void run(() => saveFile(user))} type="button">{t('personData.download')}</Button>
        <Button disabled={busy || active} onClick={() => setStep('anonymize')} type="button" variant="secondary">{t('personData.anonymize')}</Button>
        <Button disabled={busy || active} onClick={() => setStep('remove')} type="button" variant="danger">{t('personData.remove')}</Button>
      </> : <Button disabled={busy} onClick={() => void forget()} type="button" variant="danger">{t(step === 'remove' ? 'personData.remove' : 'personData.anonymize')}</Button>}
    </div>
  </Dialog>;
}
