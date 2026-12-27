import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { badgeTokenFrom } from '../badge/badgeToken.js';
import { useQrCamera } from '../badge/useQrCamera.js';
import { markEmployeeCardChecked, openEmployeeCard } from '../../shared/api/employeeCard.js';
import { Button, Input } from '../../shared/ui.js';
import { WindowFrame } from '../../shared/windowFrame.js';

export type ScanMark = { userId: string; name: string };

/**
 * Stage 28.4: «Сканировать QR» on the page «Бейдж и QR». The code is read from the camera (or typed, or put in by a scanner);
 * the card of the person is opened to learn the name and then marked as checked, which is the mark of presence at a training.
 */
export function ScanWindow({ onClose, onMark }: { onClose: () => void; onMark: (mark: ScanMark) => void }) {
  const { t } = useTranslation();
  const [cameraOn, setCameraOn] = useState(false);
  const [typed, setTyped] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function take(text: string) {
    const token = badgeTokenFrom(text);
    if (!token) { setProblem(t('people.badge.scanInvalid')); return; }
    if (busy) return;
    setBusy(true);
    setCameraOn(false);
    setProblem(null);
    try {
      const card = await openEmployeeCard(token);
      const { userId } = await markEmployeeCardChecked(token);
      onMark({ userId, name: card.subject.name });
      setTyped('');
    } catch {
      setProblem(t('people.badge.scanFailed'));
    }
    setBusy(false);
  }

  const video = useQrCamera(cameraOn, (token) => void take(token), (reason) => { setCameraOn(false); setProblem(t(reason === 'camera' ? 'badge.scan.cameraDenied' : 'badge.scan.cameraUnsupported')); });

  return (
    <WindowFrame footer={<Button onClick={onClose} type="button" variant="secondary">{t('common.close', 'Close')}</Button>} onClose={onClose} open title={t('people.badge.scanTitle')}>
      <div className="admin-form">
        <p>{t('people.badge.scanText')}</p>
        {cameraOn ? <video aria-label={t('badge.scan.cameraLabel')} className="people-camera" muted playsInline ref={video} /> : null}
        <Button onClick={() => { setProblem(null); setCameraOn(!cameraOn); }} type="button" variant="secondary">{t(cameraOn ? 'badge.scan.cameraStop' : 'badge.scan.cameraStart')}</Button>
        <form onSubmit={(event: FormEvent) => { event.preventDefault(); void take(typed); }}>
          <Input autoComplete="off" hint={t('people.badge.scanHint')} label={t('badge.scan.manualLabel')} onChange={(event) => setTyped(event.target.value)} spellCheck={false} value={typed} />
          <Button disabled={busy || typed.trim() === ''} type="submit">{t('people.badge.scanSubmit')}</Button>
        </form>
        {problem ? <p className="admin-form__error" role="alert">{problem}</p> : null}
      </div>
    </WindowFrame>
  );
}
