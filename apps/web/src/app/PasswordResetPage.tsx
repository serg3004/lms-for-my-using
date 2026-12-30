import { cloneElement, FormEvent, type ReactElement, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router-dom';

import { acceptInvitation, confirmPasswordReset, requestPasswordReset } from '../shared/api/auth.js';
import { ApiClientError } from '../shared/apiClient.js';
import { SkipLink } from '../shared/ui.js';
import { LoginLanguageMenu } from '../shared/LoginLanguageMenu.js';
import { PasswordInput } from '../shared/PasswordInput.js';
import { passwordViolationMessages } from '../shared/passwordPolicyErrors.js';

// The same short name or ID of the organization that the sign-in form accepts.
const organizationPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$|^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type View = 'request' | 'sent' | 'confirm' | 'invalid' | 'success';

/** `mode="invitation"` (PR 487): the same set-a-password flow, opened from the invitation email at `/invitation?token=`. */
export function PasswordResetPage({ mode = 'reset' }: { mode?: 'reset' | 'invitation' } = {}) {
  const { t } = useTranslation();
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token')?.trim() ?? '';
  const invitation = mode === 'invitation';
  const [view, setView] = useState<View>(token.length >= 32 ? 'confirm' : token || invitation ? 'invalid' : 'request');
  const { organizationId, setOrganizationId, signIn } = useLinkedOrganization(searchParams.get('org'));
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [passwordConfirmation, setPasswordConfirmation] = useState('');
  // Errors hold translation keys, so they follow the language when it is switched after an error.
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [passwordProblems, setPasswordProblems] = useState<string[]>([]);

  async function submitRequest(event: FormEvent) {
    event.preventDefault();
    const nextErrors: Record<string, string> = {};
    if (!organizationId.trim()) nextErrors.organizationId = 'passwordReset.required';
    else if (!organizationPattern.test(organizationId.trim())) nextErrors.organizationId = 'passwordReset.organizationInvalid';
    if (!email.trim()) nextErrors.email = 'passwordReset.required';
    else if (!/^\S+@\S+\.\S+$/.test(email.trim())) nextErrors.email = 'passwordReset.emailInvalid';
    setErrors(nextErrors);
    setErrorMessage(null);
    if (Object.keys(nextErrors).length) return;

    setIsSubmitting(true);
    try {
      await requestPasswordReset({ organizationId: organizationId.trim(), email: email.trim() });
      setView('sent');
    } catch {
      setErrorMessage('passwordReset.requestError');
    } finally {
      setIsSubmitting(false);
    }
  }

  async function submitPassword(event: FormEvent) {
    event.preventDefault();
    const nextErrors: Record<string, string> = {};
    if (!password) nextErrors.password = 'passwordReset.required';
    if (password !== passwordConfirmation) nextErrors.passwordConfirmation = 'passwordReset.passwordMismatch';
    setErrors(nextErrors);
    setErrorMessage(null);
    setPasswordProblems([]);
    if (Object.keys(nextErrors).length) return;

    setIsSubmitting(true);
    try {
      await (invitation ? acceptInvitation : confirmPasswordReset)({ token, password });
      setPassword('');
      setPasswordConfirmation('');
      setView('success');
    } catch (error) {
      const violations = passwordViolationMessages(error, t);
      if (violations) setPasswordProblems(violations);
      else if (error instanceof ApiClientError && error.status === 400) setView('invalid');
      else setErrorMessage('passwordReset.confirmError');
    } finally {
      setIsSubmitting(false);
    }
  }

  const statusView = view === 'sent' || view === 'invalid' || view === 'success';
  const statusTitle = view === 'sent' ? 'sentTitle' : view === 'success' ? 'successTitle' : 'invalidTitle';
  const statusCopy = view === 'sent' ? 'sent' : view === 'success' ? 'success' : 'invalid';

  return <>
    <SkipLink label={t('a11y.skipToContent')} />
    <main className="login-page" id="main-content" tabIndex={-1}>
      <section className="login-hero" aria-labelledby="password-reset-hero-title">
        <div className="login-hero__brand">LearnSpace</div>
        <div className="login-hero__content"><h1 id="password-reset-hero-title">{t('passwordReset.heroTitle')}</h1><p>{t('passwordReset.heroText')}</p></div>
        <div className="login-hero__footer">LearnSpace</div>
      </section>
      <section className="login-side">
        <LoginLanguageMenu />
        <div className="login-card">
          {statusView ? <div className="password-reset-status" role="status">
            <div className="password-reset-status__icon" aria-hidden="true">{view === 'success' ? '✓' : view === 'sent' ? '✉' : '!'}</div>
            <header className="login-header"><h2>{t(invitation && view !== 'sent' ? `passwordReset.invitation.${statusTitle}` : `passwordReset.${statusTitle}`)}</h2><p>{t(invitation && view !== 'sent' ? `passwordReset.invitation.${statusCopy}` : `passwordReset.${statusCopy}`)}</p></header>
            {view === 'invalid' && !invitation ? <Link className="login-form__submit password-reset-link" to="/password-reset">{t('passwordReset.retry')}</Link> : null}
            <Link className="password-reset-secondary" to={signIn}>{t('passwordReset.backToLogin')}</Link>
          </div> : <>
            <header className="login-header"><h2>{t(view === 'confirm' ? (invitation ? 'passwordReset.invitation.confirmTitle' : 'passwordReset.confirmTitle') : 'passwordReset.requestTitle')}</h2><p>{t(view === 'confirm' ? (invitation ? 'passwordReset.invitation.confirmSubtitle' : 'passwordReset.confirmSubtitle') : 'passwordReset.requestSubtitle')}</p></header>
            <form className="login-form" onSubmit={view === 'confirm' ? submitPassword : submitRequest}>
              {view === 'request' ? <>
                <ResetField id="reset-organization" label={t('passwordReset.organizationId')} error={errors.organizationId ? t(errors.organizationId) : undefined}><input id="reset-organization" autoComplete="organization" value={organizationId} onChange={(event) => setOrganizationId(event.target.value)} /></ResetField>
                <ResetField id="reset-email" label={t('passwordReset.email')} error={errors.email ? t(errors.email) : undefined}><input id="reset-email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} /></ResetField>
              </> : <>
                <ResetField id="reset-password" label={t('passwordReset.password')} error={errors.password ? t(errors.password) : undefined}><PasswordInput id="reset-password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} /></ResetField>
                <ResetField id="reset-password-confirmation" label={t('passwordReset.confirmPassword')} error={errors.passwordConfirmation ? t(errors.passwordConfirmation) : undefined}><PasswordInput id="reset-password-confirmation" autoComplete="new-password" value={passwordConfirmation} onChange={(event) => setPasswordConfirmation(event.target.value)} /></ResetField>
              </>}
              {passwordProblems.length ? <ul className="login-form__error" role="alert">{passwordProblems.map((problem) => <li key={problem}>{problem}</li>)}</ul> : null}
              {errorMessage ? <p className="login-form__error" role="alert">{t(errorMessage)}</p> : null}
              <button className="login-form__submit" disabled={isSubmitting} type="submit">{t(view === 'confirm' ? (isSubmitting ? 'passwordReset.submitting' : 'passwordReset.submit') : (isSubmitting ? 'passwordReset.requesting' : 'passwordReset.request'))}</button>
              <Link className="password-reset-secondary" to={signIn}>{t('passwordReset.backToLogin')}</Link>
            </form>
          </>}
        </div>
      </section>
    </main>
  </>;
}

/** The organization of the link, or the one typed, so the sign-in page after it opens filled in. */
function useLinkedOrganization(linked: string | null) {
  const [organizationId, setOrganizationId] = useState(linked?.trim() ?? '');
  const name = linked?.trim() || organizationId.trim();
  return { organizationId, setOrganizationId, signIn: name ? `/login?org=${encodeURIComponent(name)}` : '/login' };
}

function ResetField({ id, label, error, children }: { id: string; label: string; error?: string; children: ReactElement<{ 'aria-describedby'?: string; 'aria-invalid'?: boolean; required?: boolean }> }) {
  const input = cloneElement(children, { required: true, 'aria-invalid': Boolean(error), 'aria-describedby': error ? `${id}-error` : undefined });
  return <><label htmlFor={id}>{label}{input}</label>{error ? <p className="login-form__field-error" id={`${id}-error`} role="alert">{error}</p> : null}</>;
}
