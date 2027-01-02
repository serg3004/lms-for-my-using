import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { disableTwoFactor, finishTwoFactorSetup, getTwoFactorStatus, newRecoveryCodes, startTwoFactorSetup, type TwoFactorStatus } from '../../shared/api/security.js';
import { RecoveryCodes, TwoFactorSetup, twoFactorErrorKey } from './TwoFactorSetup.js';

type Mode = 'idle' | 'setup' | 'password-disable' | 'password-codes';

function PasswordForm({ mode, password, busy, onPassword, onSubmit, onCancel }: {
  mode: Mode; password: string; busy: boolean; onPassword: (value: string) => void; onSubmit: (event: FormEvent) => void; onCancel: () => void;
}) {
  const { t } = useTranslation();
  return (
    <form className="tf-password" onSubmit={onSubmit}>
      <label className="rp-field">
        <span>{t('twoFactor.passwordLabel')}</span>
        <input autoComplete="current-password" onChange={(event) => onPassword(event.target.value)} type="password" value={password} />
      </label>
      <div className="rp-actions">
        <button className="admin-btn admin-btn--primary" disabled={busy || !password} type="submit">{mode === 'password-disable' ? t('twoFactor.disable') : t('twoFactor.newCodes')}</button>
        <button className="admin-btn admin-btn--secondary" onClick={onCancel} type="button">{t('twoFactor.cancel')}</button>
      </div>
    </form>
  );
}

/** What can be done with the second step now. */
function IdleActions({ status, onMode }: { status: TwoFactorStatus; onMode: (mode: Mode) => void }) {
  const { t } = useTranslation();
  return (
    <div className="rp-actions">
      {status.enabled ? (
        <>
          <button className="admin-btn admin-btn--secondary" onClick={() => onMode('password-codes')} type="button">{t('twoFactor.newCodes')}</button>
          {status.required ? null : <button className="admin-btn admin-btn--secondary" onClick={() => onMode('password-disable')} type="button">{t('twoFactor.disable')}</button>}
        </>
      ) : (
        <button className="admin-btn admin-btn--primary" onClick={() => onMode('setup')} type="button">{t('twoFactor.enable')}</button>
      )}
    </div>
  );
}

/** The profile: turn the second sign-in step on or off, and get new recovery codes. Turning it off needs the password. */
export function TwoFactorCard({ className = 'learner-profile__card' }: { className?: string }) {
  const { t } = useTranslation();
  const [status, setStatus] = useState<TwoFactorStatus | null>(null);
  const [mode, setMode] = useState<Mode>('idle');
  const [codes, setCodes] = useState<string[] | null>(null);
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    getTwoFactorStatus().then((value) => { setStatus(value); setError(null); }).catch(() => setError('twoFactor.loadError'));
  }, []);
  useEffect(load, [load]);

  async function submitPassword(event: FormEvent) {
    event.preventDefault();
    if (busy || !password) return;
    setBusy(true);
    setError(null);
    try {
      if (mode === 'password-disable') await disableTwoFactor(password);
      else setCodes((await newRecoveryCodes(password)).recoveryCodes);
      setMode('idle');
      setPassword('');
      load();
    } catch (reason) {
      setError(twoFactorErrorKey(reason));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="two-factor-title" className={className}>
      <h2 id="two-factor-title">{t('twoFactor.title')}</h2>
      <p>{t('twoFactor.hint')}</p>
      {error ? <p className="rp-note rp-note--error" role="alert">{t(error)}</p> : null}
      {codes ? <RecoveryCodes codes={codes} onDone={() => setCodes(null)} /> : null}
      {status && !codes ? (
        <>
          <p role="status"><strong>{status.enabled ? t('twoFactor.statusOn') : t('twoFactor.statusOff')}</strong>{status.enabled ? ` · ${t('twoFactor.codesLeft', { n: status.recoveryCodesLeft })}` : ''}</p>
          {status.required ? <p className="rp-muted">{t('twoFactor.requiredNote')}</p> : null}
          {mode === 'setup' ? (
            <TwoFactorSetup
              onConfirm={async (value) => { setCodes((await finishTwoFactorSetup(value)).recoveryCodes); setMode('idle'); load(); }}
              start={startTwoFactorSetup}
              submitLabel={t('twoFactor.confirmAndEnable')}
            />
          ) : null}
          {mode === 'password-disable' || mode === 'password-codes' ? (
            <PasswordForm busy={busy} mode={mode} onCancel={() => { setMode('idle'); setPassword(''); setError(null); }} onPassword={setPassword} onSubmit={(event) => void submitPassword(event)} password={password} />
          ) : null}
          {mode === 'idle' ? <IdleActions onMode={setMode} status={status} /> : null}
        </>
      ) : null}
    </section>
  );
}
