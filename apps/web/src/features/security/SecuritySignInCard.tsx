import { useTranslation } from 'react-i18next';

import { useSignInForm, type SignInEdit, type SignInForm } from './useSignInForm.js';

function SignInFields({ form, edit }: { form: SignInForm; edit: SignInEdit }) {
  const { t } = useTranslation();
  return (
    <>
      <label className="sx-field" htmlFor="sec-2fa">{t('securityPage.twoFactor')}
        <select id="sec-2fa" onChange={(event) => edit('preset', event.target.value as SignInForm['preset'])} value={form.preset}>
          <option value="off">{t('securityPage.twoFactorOff')}</option>
          <option value="admins">{t('securityPage.twoFactorAdmins')}</option>
          <option value="all">{t('securityPage.twoFactorAll')}</option>
          {form.preset === 'custom' ? <option value="custom">{t('securityPage.twoFactorCustom')}</option> : null}
        </select>
      </label>
      {form.preset === 'custom' ? <small className="rp-muted">{t('securityPage.twoFactorCustomHint')}</small> : null}
      <label className="sx-field" htmlFor="sec-idle" title={t('securityPage.idleHint')}>{t('securityPage.idle')}
        <input id="sec-idle" max={480} min={0} onChange={(event) => edit('idle', event.target.value)} required type="number" value={form.idle} />
      </label>
      <label className="sx-field" htmlFor="sec-fails">{t('securityPage.fails')}
        <input id="sec-fails" max={20} min={3} onChange={(event) => edit('fails', event.target.value)} required type="number" value={form.fails} />
      </label>
      <label className="sx-field" htmlFor="sec-ips" title={t('securityPage.ipsHint')}>{t('securityPage.ips')}
        <input id="sec-ips" onChange={(event) => edit('ips', event.target.value)} placeholder="10.0.0.0/24" type="text" value={form.ips} />
      </label>
      <label className="pp-toggle" htmlFor="sec-sessions">
        <input checked={form.showSessions} className="admin-switch" id="sec-sessions" onChange={(event) => edit('showSessions', event.target.checked)} role="switch" type="checkbox" />
        <span><b>{t('securityPage.showSessions')}</b></span>
      </label>
    </>
  );
}

/** Stage 27.19: «Вход»: two-step sign-in, idle logout, lock after wrong passwords, allowed addresses, whether people see their sessions. */
export function SecuritySignInCard({ organizationId, onSaved }: { organizationId: string; onSaved: () => void }) {
  const { t } = useTranslation();
  const { form, kept, state, error, edit, save } = useSignInForm(organizationId, onSaved);

  const dirty = JSON.stringify(form) !== JSON.stringify(kept);

  return (
    <section aria-labelledby="sign-in-title" className="hd-card sx-card">
      <h2 id="sign-in-title">{t('securityPage.signInTitle')}</h2>
      <form className="sx-form" onSubmit={(event) => void save(event)}>
        {state === 'loading' ? <p role="status">{t('security.loading')}</p> : null}
        {state === 'loadError' ? <p className="admin-form__error" role="alert">{t('securityPage.loadError')}</p> : null}
        {form ? (
          <>
            <SignInFields edit={edit} form={form} />
            {state === 'saved' && !dirty ? <p role="status">{t('securityPage.saved')}</p> : null}
            {error ? <p className="admin-form__error" role="alert">{t(error)}</p> : null}
            {dirty ? (
              <div className="admin-form__actions">
                <button className="admin-btn admin-btn--primary" disabled={state === 'saving'} type="submit">{state === 'saving' ? t('security.savingPolicy') : t('securityPage.save')}</button>
              </div>
            ) : null}
          </>
        ) : null}
      </form>
    </section>
  );
}
