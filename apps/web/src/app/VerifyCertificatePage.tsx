import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router-dom';

import { checkCertificate, type CertificateCheck } from '../shared/api/certificateForm.js';
import { ApiClientError } from '../shared/apiClient.js';
import { formatShortDate } from '../shared/formatDate.js';
import { SkipLink } from '../shared/ui.js';

type State = { step: 'idle' } | { step: 'busy' } | { step: 'error'; tooMany: boolean } | { step: 'done'; answer: CertificateCheck };

/** What the check found: the facts printed on the certificate and whether it still holds. */
function CertificateAnswer({ answer }: { answer: CertificateCheck }) {
  const { t, i18n } = useTranslation();
  if (!answer.found) return <p role="status"><b>{t('certCheck.notFound')}</b></p>;
  const date = (value: string) => formatShortDate(value, i18n.language);
  const facts: [string, string][] = [
    [t('certCheck.holder'), answer.holder], [t(answer.longread ? 'longreadCertificate.subject' : 'certCheck.course'), answer.course], [t('certCheck.organization'), answer.organization],
    [t('certCheck.issuedAt'), date(answer.issuedAt)], [t('certCheck.validUntil'), answer.validUntil ? date(answer.validUntil) : t('certCheck.forever')],
    [t('certCheck.number'), answer.code],
  ];
  return (
    <div role="status">
      <p><span className={`as-badge as-badge--${answer.status === 'valid' ? 'done' : 'overdue'}`}>{t(`certCheck.status.${answer.status}`)}</span></p>
      <dl style={{ display: 'grid', gap: 8, margin: 0 }}>
        {facts.map(([name, value]) => <div key={name} style={{ overflowWrap: 'anywhere' }}><dt style={{ color: 'var(--color-text-muted)', fontSize: 13 }}>{name}</dt><dd style={{ margin: 0, fontWeight: 600 }}>{value}</dd></div>)}
      </dl>
    </div>
  );
}

/** Stage 28.10: `/verify`, open to anyone: is the certificate with this number real, whose is it and is it still valid. */
export function VerifyCertificatePage() {
  const { t } = useTranslation();
  const { code: fromAddress } = useParams();
  const navigate = useNavigate();
  const [code, setCode] = useState(fromAddress ?? '');
  const [state, setState] = useState<State>({ step: 'idle' });

  const check = useCallback(async (value: string) => {
    setState({ step: 'busy' });
    try {
      setState({ step: 'done', answer: await checkCertificate(value) });
    } catch (error) {
      setState({ step: 'error', tooMany: error instanceof ApiClientError && error.status === 429 });
    }
  }, []);

  useEffect(() => { if (fromAddress) { setCode(fromAddress); void check(fromAddress); } }, [fromAddress, check]);

  function submit(event: FormEvent) {
    event.preventDefault();
    const value = code.trim().toUpperCase();
    if (!value) return;
    // The number goes into the address, so the answer can be shared; the same number is asked again in place.
    if (value === fromAddress) void check(value);
    else navigate(`/verify/${encodeURIComponent(value)}`);
  }

  return (
    <>
      <SkipLink label={t('a11y.skipToContent')} />
      <main className="login-page" id="main-content" tabIndex={-1}>
        <section className="login-hero" aria-labelledby="verify-hero-title">
          <div className="login-hero__brand">LearnSpace</div>
          <div className="login-hero__content">
            <h1 id="verify-hero-title">{t('certCheck.title')}</h1>
            <p>{t('certCheck.hint')}</p>
          </div>
          <div aria-hidden="true" />
        </section>
        <section className="login-side">
          <div className="login-card">
            <form onSubmit={submit} style={{ display: 'grid', gap: 10 }}>
              <label htmlFor="verify-code">{t('certCheck.number')}</label>
              <input autoCapitalize="characters" autoComplete="off" className="lr-input" id="verify-code" maxLength={40} onChange={(event) => setCode(event.target.value)} placeholder="LMS-XXXXXXXXXX" spellCheck={false} value={code} />
              <button className="login-form__submit" disabled={state.step === 'busy' || !code.trim()} type="submit">{t('certCheck.check')}</button>
            </form>
            {state.step === 'busy' ? <p role="status">{t('learn.loading')}</p> : null}
            {state.step === 'error' ? <p className="admin-form__error" role="alert">{t(state.tooMany ? 'certCheck.tooMany' : 'certCheck.error')}</p> : null}
            {state.step === 'done' ? <CertificateAnswer answer={state.answer} /> : null}
          </div>
        </section>
      </main>
    </>
  );
}
