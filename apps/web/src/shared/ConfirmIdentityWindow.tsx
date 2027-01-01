import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { confirmIdentity, getConfirmationState } from './api/confirmation.js';
import { ApiClientError } from './apiClient.js';
import { setConfirmationWindow } from './confirmIdentity.js';
import { Button, Dialog, Input } from './ui.js';

export function ConfirmIdentityWindow() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [needsCode, setNeedsCode] = useState(false);
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [problem, setProblem] = useState<'wrong' | 'wait' | 'failed' | null>(null);
  const [busy, setBusy] = useState(false);
  const answer = useRef<((confirmed: boolean) => void) | null>(null);
 
  useEffect(() => {
    setConfirmationWindow(() => new Promise<boolean>((resolve) => {
      answer.current = resolve;
      setPassword('');
      setCode('');
      setProblem(null);
      setOpen(true);
      void getConfirmationState().then((state) => setNeedsCode(state.needsCode)).catch(() => undefined);
    }));
    return () => { setConfirmationWindow(null); answer.current?.(false); };
  }, []);

  function close(confirmed: boolean) {
    setOpen(false);
    setPassword('');
    answer.current?.(confirmed);
    answer.current = null;
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setProblem(null);
    try {
      await confirmIdentity(password, needsCode ? code.trim() : undefined);
      close(true);
    } catch (cause) {
      const status = cause instanceof ApiClientError ? cause.status : 0;
      setProblem(status === 400 ? 'wrong' : status === 429 ? 'wait' : 'failed');
    } finally {
      setBusy(false);
    }
  }

  if (!open) return null;
  return <Dialog describedBy="confirm-identity-hint" labelledBy="confirm-identity-title" onClose={() => close(false)} open={open}>
    <form onSubmit={(event) => void submit(event)}>
      <h2 id="confirm-identity-title">{t('confirmIdentity.title')}</h2>
      <p id="confirm-identity-hint">{t('confirmIdentity.hint')}</p>
      <Input autoComplete="current-password" label={t('confirmIdentity.password')} onChange={(event) => setPassword(event.target.value)} required type="password" value={password} />
      {needsCode ? <Input autoComplete="one-time-code" label={t('confirmIdentity.code')} onChange={(event) => setCode(event.target.value)} required value={code} /> : null}
      {problem ? <p role="alert">{t(`confirmIdentity.${problem}`)}</p> : null}
      <div className="ds-dialog__actions">
        <Button onClick={() => close(false)} type="button" variant="secondary">{t('confirmIdentity.cancel')}</Button>
        <Button disabled={busy || !password} type="submit">{t('confirmIdentity.submit')}</Button>
      </div>
    </form>
  </Dialog>;
}
