import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { qrSvg } from '../admin-checklists/publicQr.js';
import { ApiClientError } from '../../shared/apiClient.js';
import type { TwoFactorSetupData } from '../../shared/api/security.js';

/** Why a code or a password was refused, in the person's language. */
export function twoFactorErrorKey(error: unknown): string {
  const reason = error instanceof ApiClientError ? error.details[0]?.code : undefined;
  if (reason === 'TWO_FACTOR_CODE_INVALID') return 'twoFactor.codeInvalid';
  if (reason === 'PASSWORD_WRONG') return 'twoFactor.passwordWrong';
  if (reason === 'TWO_FACTOR_REQUIRED') return 'twoFactor.requiredNote';
  if (error instanceof ApiClientError && error.status === 401) return 'twoFactor.codeInvalid';
  return 'twoFactor.error';
}

/** The secret as a QR code for the authenticator app, with the same key as text, and the field for the first code. */
export function TwoFactorSetup({ start, onConfirm, submitLabel }: { start: () => Promise<TwoFactorSetupData>; onConfirm: (code: string) => Promise<void>; submitLabel: string }) {
  const { t } = useTranslation();
  const [data, setData] = useState<TwoFactorSetupData | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    start().then((value) => { if (alive) setData(value); }).catch((reason: unknown) => { if (alive) setError(twoFactorErrorKey(reason)); });
    return () => { alive = false; };
  // The secret is asked for once; asking again would replace the one the person has already scanned.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const image = useMemo(() => (data ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(qrSvg(data.otpauthUri))}` : null), [data]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || code.trim().length < 6) return;
    setBusy(true);
    setError(null);
    try {
      await onConfirm(code.trim());
    } catch (reason) {
      setError(twoFactorErrorKey(reason));
      setBusy(false);
    }
  }

  return (
    <form className="tf-setup" noValidate onSubmit={(event) => void submit(event)}>
      <p className="rp-muted">{t('twoFactor.scan')}</p>
      {image ? <img alt={t('twoFactor.qrAlt')} className="tf-qr" height={176} src={image} width={176} /> : <p role="status">{t('twoFactor.preparing')}</p>}
      {data ? <p className="rp-muted">{t('twoFactor.secretLabel')}: <code className="tf-secret">{data.secret}</code></p> : null}
      <label className="rp-field">
        <span>{t('twoFactor.codeLabel')}</span>
        <input autoComplete="one-time-code" inputMode="numeric" maxLength={7} onChange={(event) => setCode(event.target.value)} pattern="[0-9 ]*" value={code} />
      </label>
      {error ? <p className="rp-note rp-note--error" role="alert">{t(error)}</p> : null}
      <button className="admin-btn admin-btn--primary" disabled={busy || !data || code.trim().length < 6} type="submit">{submitLabel}</button>
    </form>
  );
}

/** Eight one-time codes for a lost phone; shown once. */
export function RecoveryCodes({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(codes.join('\n'));
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="tf-recovery">
      <h3>{t('twoFactor.recoveryTitle')}</h3>
      <p className="rp-muted">{t('twoFactor.recoveryHint')}</p>
      <ul className="tf-codes">{codes.map((item) => <li key={item}><code>{item}</code></li>)}</ul>
      <div className="rp-actions">
        <button className="admin-btn admin-btn--secondary" onClick={() => void copy()} type="button">{copied ? t('twoFactor.copied') : t('twoFactor.copy')}</button>
        <button className="admin-btn admin-btn--primary" onClick={onDone} type="button">{t('twoFactor.recoverySaved')}</button>
      </div>
    </div>
  );
}
