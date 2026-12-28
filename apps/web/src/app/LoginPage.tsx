import { useOptionalSession } from '../shared/session.js';
import { ChangeEvent, FormEvent, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

import { login } from '../shared/api/auth.js';
import { getLoginErrorMessage } from '../shared/apiErrorFeedback.js';
import { hasValidationErrors, validateRequiredFields, type FormValidationErrors } from '../shared/formValidation.js';
import { LoginLanguageMenu } from '../shared/LoginLanguageMenu.js';
import { SkipLink } from '../shared/ui.js';
import { AuthorshipNote } from '../shared/AuthorshipNote.js';
import { qrSvg } from '../features/admin-checklists/publicQr.js';
import { startPageStyle, useStartPageBackground } from '../shared/startPages.js';
import { isTwoFactorChallenge, type TwoFactorChallenge } from '../shared/api/security.js';
import { googleLogin } from '../shared/api/googleLogin.js';
import { GoogleSignInButton } from '../features/google-login/GoogleSignInButton.js';
import { takeGoogleReturn } from '../features/google-login/googleRedirect.js';
import { ApiClientError } from '../shared/apiClient.js';
import { LoginTwoFactorStep } from '../features/two-factor/LoginTwoFactorStep.js';

type LoginFormState = {
  organizationId: string;
  email: string;
  password: string;
  /** PR 501: sign-in without email. */
  employeeNumber: string;
  lastName: string;
};

type LoginFormField = keyof LoginFormState;

type LoginLocationState = {
  from?: {
    pathname?: unknown;
    search?: unknown;
  };
};

const REMEMBERED_LOGIN_KEY = 'lms-remembered-login';
const ORGANIZATION_KEY = /^[\p{L}\p{N}._-]{1,100}$/u;

/** The link of the organization QR: `/login?org=<id or short name>&method=number`. */
export function loginLinkFor(origin: string, organization: string) {
  return `${origin}/login?org=${encodeURIComponent(organization.trim())}&method=number`;
}

function OrganizationQr({ organization, t }: { organization: string; t: (key: string) => string }) {
  const trimmed = organization.trim();
  // An organization id or short name is letters, digits, dots, dashes and underscores: anything else makes no link.
  const link = ORGANIZATION_KEY.test(trimmed) ? loginLinkFor(window.location.origin, trimmed) : '';
  const image = useMemo(() => (link ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(qrSvg(link))}` : null), [link]);
  return (
    <div className="login-qr">
      <p>{t('startPages.orgQr.hint')}</p>
      {image ? (
        <>
          <img alt={t('startPages.orgQr.imageLabel')} src={image} />
          <a className="login-form__forgot" href={link}>{t('startPages.orgQr.openLink')}</a>
          <p>{t('startPages.orgQr.note')}</p>
        </>
      ) : (
        <p role="status">{t('startPages.orgQr.needOrganization')}</p>
      )}
    </div>
  );
}

function getRememberedLogin(): Pick<LoginFormState, 'organizationId' | 'email'> | null {
  try {
    const storedValue = localStorage.getItem(REMEMBERED_LOGIN_KEY);
    if (!storedValue) return null;

    const parsedValue = JSON.parse(storedValue) as Partial<LoginFormState>;
    if (typeof parsedValue.organizationId !== 'string' || typeof parsedValue.email !== 'string') return null;

    return {
      organizationId: parsedValue.organizationId,
      email: parsedValue.email,
    };
  } catch {
    return null;
  }
}

function getInitialLoginFormState(search: string): LoginFormState {
  const rememberedLogin = getRememberedLogin();
  const linked = new URLSearchParams(search).get('org')?.trim().slice(0, 100) ?? '';

  return {
    organizationId: linked || rememberedLogin?.organizationId || '',
    email: rememberedLogin?.email ?? '',
    password: '',
    employeeNumber: '',
    lastName: '',
  };
}

export function getLoginRedirectPath(locationState: unknown, user?: { roles: string[]; inspector?: unknown }) {
  // PR 507: an outside inspector has only the employee card.
  if (user?.inspector) return '/employee-card';
  const from = (locationState as LoginLocationState | null)?.from;
  const fromPath = from?.pathname;
  if (typeof fromPath === 'string' && fromPath.startsWith('/') && !fromPath.startsWith('//')) {
    const search = typeof from?.search === 'string' && from.search.startsWith('?') ? from.search : '';
    return fromPath + search;
  }

  if (user?.roles.includes('admin')) {
    return '/admin';
  }

  if (user?.roles.includes('instructor') && !user.roles.includes('admin')) {
    return '/instructor/dashboard';
  }

  if (user?.roles.includes('manager') && !user.roles.includes('admin') && !user.roles.includes('instructor')) {
    return '/manager/dashboard';
  }

  if (
    user?.roles.includes('mentor') &&
    !user.roles.includes('admin') &&
    !user.roles.includes('instructor') &&
    !user.roles.includes('manager')
  ) {
    return '/mentor';
  }

  return '/learn';
}

export function LoginPage() {
  const { t } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();
  const session = useOptionalSession();
  function finishSignIn(user: Parameters<typeof getLoginRedirectPath>[1]) {
    session?.clearSession();
    navigate(getLoginRedirectPath(location.state, user), { replace: true });
  }
  const [formState, setFormState] = useState(() => getInitialLoginFormState(location.search));
  const [validationErrors, setValidationErrors] = useState<FormValidationErrors<LoginFormField>>({});
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const params = new URLSearchParams(location.search);
  const fromOrganizationQr = params.get('org') !== null && params.get('method') === 'number';
  const [rememberMe, setRememberMe] = useState(() => fromOrganizationQr || getRememberedLogin() !== null);
  const [byNumber, setByNumber] = useState(() => fromOrganizationQr);
  /** Stage 27.19: after the password, a code from the authenticator app. */
  const [challenge, setChallenge] = useState<TwoFactorChallenge | null>(null);
  /** PR 617: the third way shows the QR of the organization's sign-in for a phone. */
  const [byQr, setByQr] = useState(false);
  const background = useStartPageBackground('login', formState.organizationId);

  const updateField =
    (field: LoginFormField) =>
    (event: ChangeEvent<HTMLInputElement>) => {
      setFormState((currentFormState) => ({
        ...currentFormState,
        [field]: event.target.value,
      }));
      setValidationErrors((currentErrors) => {
        if (!currentErrors[field]) return currentErrors;

        const nextErrors = { ...currentErrors };
        delete nextErrors[field];
        return nextErrors;
      });
    };

  const active = (method: 'email' | 'number' | 'qr') => (method === 'qr' ? byQr : method === 'number' ? byNumber && !byQr : !byNumber && !byQr);

  // Stage 28.10: the way back from Google. The token is taken from the address once, so a second run finds nothing.
  useEffect(() => {
    const back = takeGoogleReturn();
    if (!back) return;
    setFormState((current) => ({ ...current, organizationId: back.organizationId }));
    setIsSubmitting(true);
    googleLogin(back)
      .then((result) => {
        if (isTwoFactorChallenge(result)) { setChallenge(result); return; }
        setIsLoggedIn(true);
        finishSignIn(result.user);
      })
      .catch((error: unknown) => setErrorMessage(error instanceof ApiClientError && error.details[0]?.code === 'AUTH_PASSWORD_FIRST' ? t('googleLogin.passwordFirst')
        : error instanceof ApiClientError && error.status === 401 ? t('googleLogin.noAccount') : getLoginErrorMessage(error, t)))
      .finally(() => setIsSubmitting(false));
  // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the page is opened from Google
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    setInfoMessage(null);
    setIsLoggedIn(false);

    const nextValidationErrors = validateRequiredFields<LoginFormField>([
      { name: 'organizationId', value: formState.organizationId, message: t('validation.required') },
      ...(byNumber
        ? [
            { name: 'employeeNumber' as const, value: formState.employeeNumber, message: t('validation.required') },
            { name: 'lastName' as const, value: formState.lastName, message: t('validation.required') },
          ]
        : [{ name: 'email' as const, value: formState.email, message: t('validation.required') }]),
      { name: 'password', value: formState.password, message: t('validation.required') },
    ]);

    setValidationErrors(nextValidationErrors);
    if (hasValidationErrors(nextValidationErrors)) return;

    setIsSubmitting(true);

    try {
      const loginResult = await login(byNumber
        ? {
            organizationId: formState.organizationId.trim(),
            employeeNumber: formState.employeeNumber.trim(),
            lastName: formState.lastName.trim(),
            password: formState.password,
          }
        : {
            organizationId: formState.organizationId.trim(),
            email: formState.email.trim(),
            password: formState.password,
          });

      // Only the organization (and the email, when that method is used) is kept on the device: the employee number and the full name are
      // personal data and a shared device must not show them to the next person; the browser's own autofill offers them to their owner.
      if (rememberMe) {
        localStorage.setItem(
          REMEMBERED_LOGIN_KEY,
          JSON.stringify({
            organizationId: formState.organizationId.trim(),
            email: byNumber ? '' : formState.email.trim(),
          }),
        );
      } else {
        localStorage.removeItem(REMEMBERED_LOGIN_KEY);
      }

      setFormState((currentFormState) => ({
        ...currentFormState,
        password: '',
      }));
      if (isTwoFactorChallenge(loginResult)) {
        setChallenge(loginResult);
        return;
      }
      setIsLoggedIn(true);
      finishSignIn(loginResult.user);
    } catch (error) {
      setErrorMessage(getLoginErrorMessage(error, t));
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <>
      <SkipLink label={t('a11y.skipToContent')} />
      <main className="login-page" id="main-content" style={startPageStyle(background.image, background.dim)} tabIndex={-1}>
      <section className="login-hero" aria-labelledby="login-hero-title">
        <div className="login-hero__brand">LearnSpace</div>

        <div className="login-hero__content">
          <h1 id="login-hero-title">{t('login.heroTitle')}</h1>
          <p>{t('login.heroText')}</p>
        </div>

        <div aria-hidden="true" />
      </section>

      <section className="login-side">
        <LoginLanguageMenu />

        <div className="login-card">
          <header className="login-header">
            <h2>{t('login.title')}</h2>
            <p>{t('login.subtitle')}</p>
          </header>

          {challenge ? (
            <LoginTwoFactorStep
              challenge={challenge}
              onBack={() => setChallenge(null)}
              onSignedIn={(result) => { setIsLoggedIn(true); finishSignIn(result.user); }}
            />
          ) : null}

          <div aria-label={t('identity.loginTabs')} className="login-methods" hidden={challenge !== null} role="group">
            {(['email', 'number', 'qr'] as const).map((method) => (
              <button
                aria-pressed={active(method)}
                key={method}
                onClick={() => { setByQr(method === 'qr'); setByNumber(method === 'number'); setValidationErrors({}); setErrorMessage(null); }}
                type="button"
              >
                {method === 'qr' ? t('startPages.methodQr') : method === 'number' ? t('startPages.methodNumber') : t('startPages.methodEmail')}
              </button>
            ))}
          </div>

          {byQr ? (
            <>
              <label className="login-qr__organization" htmlFor="qrOrganizationId" style={{ display: 'grid', gap: '8px', marginBottom: '16px', fontWeight: 600, fontSize: '14px' }}>
                {t('login.organizationId')}
                <input id="qrOrganizationId" onChange={updateField('organizationId')} placeholder={t('login.organizationIdPlaceholder')} type="text" value={formState.organizationId} />
              </label>
              <OrganizationQr organization={formState.organizationId} t={t as (key: string) => string} />
            </>
          ) : null}

          <form className="login-form" hidden={challenge !== null} style={byQr ? { display: "none" } : undefined} onSubmit={handleSubmit}>
            <label htmlFor="organizationId">
              {t('login.organizationId')}
              <input
                aria-describedby={validationErrors.organizationId ? 'organizationId-error' : undefined}
                aria-invalid={Boolean(validationErrors.organizationId)}
                autoComplete="organization"
                id="organizationId"
                name="organizationId"
                onChange={updateField('organizationId')}
                placeholder={t('login.organizationIdPlaceholder')}
                required
                type="text"
                value={formState.organizationId}
              />
            </label>
            {validationErrors.organizationId ? (
              <p className="login-form__field-error" id="organizationId-error" role="alert">
                {validationErrors.organizationId}
              </p>
            ) : null}

            {byNumber ? (
              <>
                <label htmlFor="employeeNumber">
                  {t('identity.employeeNumber')}
                  <input
                    aria-describedby={validationErrors.employeeNumber ? 'employeeNumber-error' : 'login-number-hint'}
                    aria-invalid={Boolean(validationErrors.employeeNumber)}
                    autoComplete="username"
                    id="employeeNumber"
                    name="employeeNumber"
                    onChange={updateField('employeeNumber')}
                    placeholder={t('identity.employeeNumberPlaceholder')}
                    required
                    type="text"
                    value={formState.employeeNumber}
                  />
                </label>
                {validationErrors.employeeNumber ? (
                  <p className="login-form__field-error" id="employeeNumber-error" role="alert">
                    {validationErrors.employeeNumber}
                  </p>
                ) : null}

                <label htmlFor="lastName">
                  {t('startPages.fullName')}
                  <input
                    aria-describedby={validationErrors.lastName ? 'lastName-error' : 'login-number-hint'}
                    aria-invalid={Boolean(validationErrors.lastName)}
                    autoComplete="name"
                    id="lastName"
                    name="lastName"
                    onChange={updateField('lastName')}
                    placeholder={t('startPages.fullNamePlaceholder')}
                    required
                    type="text"
                    value={formState.lastName}
                  />
                </label>
                {validationErrors.lastName ? (
                  <p className="login-form__field-error" id="lastName-error" role="alert">
                    {validationErrors.lastName}
                  </p>
                ) : null}
                <p className="login-form__hint" id="login-number-hint">{t('startPages.fullNameHint')}</p>
              </>
            ) : (
              <>
                <label htmlFor="email">
                  {t('login.email')}
                  <input
                    aria-describedby={validationErrors.email ? 'email-error' : undefined}
                    aria-invalid={Boolean(validationErrors.email)}
                    autoComplete="email"
                    id="email"
                    name="email"
                    onChange={updateField('email')}
                    placeholder={t('login.emailPlaceholder')}
                    required
                    type="email"
                    value={formState.email}
                  />
                </label>
                {validationErrors.email ? (
                  <p className="login-form__field-error" id="email-error" role="alert">
                    {validationErrors.email}
                  </p>
                ) : null}
              </>
            )}

            <label htmlFor="password">
              {t('login.password')}
              <div className="login-form__password-wrapper">
                <input
                  aria-describedby={validationErrors.password ? 'password-error' : undefined}
                  aria-invalid={Boolean(validationErrors.password)}
                  autoComplete="current-password"
                  id="password"
                  name="password"
                  onChange={updateField('password')}
                  placeholder={t('login.passwordPlaceholder')}
                  required
                  type={showPassword ? 'text' : 'password'}
                  value={formState.password}
                />
                <button
                  aria-label={showPassword ? t('login.hidePassword') : t('login.showPassword')}
                  className="login-form__toggle-password"
                  onClick={() => setShowPassword((previousValue) => !previousValue)}
                  type="button"
                >
                  {showPassword ? (
                    <svg aria-hidden="true" viewBox="0 0 24 24">
                      <path d="M3 3l18 18M10.6 10.7a2 2 0 002.7 2.7M9.9 4.2A10.7 10.7 0 0112 4c5.2 0 8.8 4.5 9.7 6a1.8 1.8 0 010 2 16.6 16.6 0 01-3.1 3.6M6.2 6.2A16.3 16.3 0 002.3 10a1.8 1.8 0 000 2c.9 1.5 4.5 6 9.7 6 1.2 0 2.3-.2 3.3-.6" />
                    </svg>
                  ) : (
                    <svg aria-hidden="true" viewBox="0 0 24 24">
                      <path d="M2.3 10a1.8 1.8 0 000 2c.9 1.5 4.5 6 9.7 6s8.8-4.5 9.7-6a1.8 1.8 0 000-2C20.8 8.5 17.2 4 12 4S3.2 8.5 2.3 10z" />
                      <circle cx="12" cy="11" r="3" />
                    </svg>
                  )}
                </button>
              </div>
            </label>
            {validationErrors.password ? (
              <p className="login-form__field-error" id="password-error" role="alert">
                {validationErrors.password}
              </p>
            ) : null}

            <div className="login-form__options">
              <label className="login-form__remember">
                <input
                  checked={rememberMe}
                  onChange={(event) => setRememberMe(event.target.checked)}
                  type="checkbox"
                />
                <span>{byNumber ? t('startPages.remember') : t('login.rememberMe')}</span>
              </label>
              <Link
                className="login-form__forgot"
                to="/password-reset"
              >
                {t('login.forgotPassword')}
              </Link>
            </div>
            <div className="login-form__links">
              <Link className="login-form__forgot" to="/activate">{t('identity.activateLink')}</Link>
              <Link className="login-form__forgot" to="/badge">{t('badge.link')}</Link>
            </div>

            {infoMessage ? (
              <p className="login-form__info" role="status">
                {infoMessage}
              </p>
            ) : null}
            {errorMessage ? (
              <p className="login-form__error" role="alert">
                {errorMessage}
              </p>
            ) : null}
            {isLoggedIn ? (
              <p className="login-form__success" role="status">
                {t('login.success')}
              </p>
            ) : null}

            <button className="login-form__submit" disabled={isSubmitting} type="submit">
              {isSubmitting ? t('login.submitting') : t('login.submit')}
            </button>
            <GoogleSignInButton organization={formState.organizationId} />
          </form>
        </div>
      </section>
      <AuthorshipNote />
      </main>
    </>
  );
}
