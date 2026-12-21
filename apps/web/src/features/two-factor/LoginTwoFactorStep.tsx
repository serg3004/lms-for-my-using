import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { finishLoginTwoFactorSetup, loginWithCode, startLoginTwoFactorSetup, type TwoFactorChallenge } from '../../shared/api/security.js';
import type { LoginResponse } from '../../shared/api/types.js';
import { RecoveryCodes, TwoFactorSetup, twoFactorErrorKey } from './TwoFactorSetup.js';

/** The second step of sign-in: a code from the app (or a recovery code), or, the first time, setting the app up. */
export function LoginTwoFactorStep({ challenge, onSignedIn, onBack }: { challenge: TwoFactorChallenge; onSignedIn: (result: LoginResponse) => void; onBack: () => void }) {
  const { t } = useTranslation();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<{ result: LoginResponse; codes: string[] } | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || !code.trim()) return;
    setBusy(true);
    setError(null);
    try {
      onSignedIn(await loginWithCode(challenge.challengeToken, code.trim()));
    } catch (reason) {
      setError(twoFactorErrorKey(reason));
      setBusy(false);
    }
  }

  if (pending) return <RecoveryCodes codes={pending.codes} onDone={() => onSignedIn(pending.result)} />;

  if (challenge.twoFactor === 'setup') {
    return (
      <div className="tf-step">
        <h2>{t('twoFactor.setupTitle')}</h2>
        <p className="rp-muted">{t('twoFactor.setupHint')}</p>
        <TwoFactorSetup
          onConfirm={async (value) => {
            const { recoveryCodes, ...result } = await finishLoginTwoFactorSetup(challenge.challengeToken, value);
            setPending({ result, codes: recoveryCodes });
          }}
          start={() => startLoginTwoFactorSetup(challenge.challengeToken)}
          submitLabel={t('twoFactor.confirmAndSignIn')}
        />
        <button className="login-form__forgot" onClick={onBack} type="button">{t('twoFactor.back')}</button>
      </div>
    );
  }

  return (
    <form className="login-form tf-step" noValidate onSubmit={(event) => void submit(event)}>
      <h2>{t('twoFactor.verifyTitle')}</h2>
      <p className="rp-muted">{t('twoFactor.verifyHint')}</p>
      <label htmlFor="twoFactorCode">
        {t('twoFactor.verifyLabel')}
        <input autoComplete="one-time-code" autoFocus id="twoFactorCode" onChange={(event) => setCode(event.target.value)} value={code} />
      </label>
      {error ? <p className="login-form__error" role="alert">{t(error)}</p> : null}
      <button className="login-form__submit" disabled={busy || !code.trim()} type="submit">{busy ? t('twoFactor.checking') : t('twoFactor.signIn')}</button>
      <button className="login-form__forgot" onClick={onBack} type="button">{t('twoFactor.back')}</button>
    </form>
  );
}
