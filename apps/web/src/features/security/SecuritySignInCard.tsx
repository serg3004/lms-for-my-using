import { useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { getLoginProtection, saveLoginProtection } from '../../shared/api/organizations.js';
import { getSecurityPolicy, saveSecurityPolicy, TWO_FACTOR_ROLES, type SecurityPolicy } from '../../shared/api/security.js';
import { ApiClientError } from '../../shared/apiClient.js';

type TwoFactorPreset = 'off' | 'admins' | 'all' | 'custom';

/** Off, only administrators, everybody; any other mix of roles (set on the password policy page) shows as "custom". */
function presetOf(roles: readonly string[]): TwoFactorPreset {
  if (roles.length === 0) return 'off';
  if (roles.length === 1 && roles[0] === 'admin') return 'admins';
  if (roles.length === TWO_FACTOR_ROLES.length) return 'all';
  return 'custom';
}

const parseIpRules = (text: string) => [...new Set(text.split(/[\s,;]+/).map((item) => item.trim()).filter(Boolean))];

type Form = { preset: TwoFactorPreset; idle: string; fails: string; ips: string; showSessions: boolean };
type Edit = <K extends keyof Form>(key: K, value: Form[K]) => void;

function SignInFields({ form, edit }: { form: Form; edit: Edit }) {
  const { t } = useTranslation();
  return (
    <>
      <label className="sx-field" htmlFor="sec-2fa">{t('securityPage.twoFactor')}
        <select id="sec-2fa" onChange={(event) => edit('preset', event.target.value as TwoFactorPreset)} value={form.preset}>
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
  const [policy, setPolicy] = useState<SecurityPolicy | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  // What the server holds now: the «Сохранить» button appears only when the card differs from it.
  const [kept, setKept] = useState<Form | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'saving' | 'saved' | 'loadError'>('loading');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([getSecurityPolicy(organizationId), getLoginProtection(organizationId)])
      .then(([security, protection]) => {
        setPolicy(security);
        const loaded: Form = { preset: presetOf(security.twoFactorRoles), idle: String(security.idleMinutes), fails: String(protection.maxFailures), ips: security.allowedIpRanges.join(', '), showSessions: security.showUserSessions };
        setForm(loaded);
        setKept(loaded);
        setState('ready');
      })
      .catch(() => setState('loadError'));
  }, [organizationId]);

  const edit: Edit = (key, value) => { setForm((current) => (current ? { ...current, [key]: value } : current)); setState('ready'); setError(null); };

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!policy || !form) return;
    setState('saving');
    setError(null);
    try {
      const twoFactorRoles = form.preset === 'off' ? [] : form.preset === 'admins' ? ['admin' as const] : form.preset === 'all' ? [...TWO_FACTOR_ROLES] : policy.twoFactorRoles;
      const saved = await saveSecurityPolicy(organizationId, { idleMinutes: Number(form.idle), twoFactorRoles, allowedIpRanges: parseIpRules(form.ips), showUserSessions: form.showSessions });
      // The lock thresholds live in another record: read the latest values and change only the one this card owns.
      const protection = await getLoginProtection(organizationId);
      await saveLoginProtection(organizationId, { ...protection, maxFailures: Number(form.fails) });
      setPolicy(saved);
      setKept(form);
      setState('saved');
      onSaved();
    } catch (reason) {
      const code = reason instanceof ApiClientError ? reason.details[0]?.code : undefined;
      setError(code === 'SECURITY_IP_LOCKOUT' ? 'securityPage.ipLockout' : code === 'SECURITY_IP_RULE_INVALID' ? 'securityPage.ipInvalid' : 'securityPage.saveError');
      setState('ready');
    }
  }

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
