import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { getLoginProtection, getPasswordPolicy, saveLoginProtection, savePasswordPolicy, type LoginProtection } from '../shared/api/organizations.js';
import { getSecurityPolicy, saveSecurityPolicy, TWO_FACTOR_ROLES, type SecurityPolicy, type TwoFactorRole } from '../shared/api/security.js';
import { AdminPageHeader, AdminPageLayout, type AdminNavItem } from '../shared/adminPage.js';
import { useSession } from '../shared/session.js';
import { passwordMeter, passwordRules, policyLevel, policyScore, RECOMMENDED, type PolicyForm } from '../features/security/passwordPolicyLogic.js';

type Loaded = { policy: PolicyForm; protection: LoginProtection; security: SecurityPolicy };

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function toForm(passwordPolicy: Awaited<ReturnType<typeof getPasswordPolicy>>, protection: LoginProtection, security: SecurityPolicy): PolicyForm {
  const mfa = Object.fromEntries(TWO_FACTOR_ROLES.map((role) => [role, security.twoFactorRoles.includes(role)])) as Record<TwoFactorRole, boolean>;
  return {
    min: passwordPolicy.minLength,
    up: passwordPolicy.requireUpper ?? false,
    low: passwordPolicy.requireLower ?? false,
    dig: passwordPolicy.requireDigit ?? true,
    spec: passwordPolicy.requireSpecial ?? false,
    common: passwordPolicy.forbidCommon ?? true,
    pers: passwordPolicy.forbidPersonal ?? true,
    exp: passwordPolicy.maxAgeDays ?? 0,
    hist: passwordPolicy.historyCount,
    fails: protection.maxFailures,
    lock: protection.lockMinutes,
    idle: security.idleMinutes,
    mfa,
  };
}

function Slider({ id, label, min, max, value, unit, hint, never, onChange }: { id: string; label: string; min: number; max: number; value: number; unit?: string; hint?: string; never?: string; onChange: (value: number) => void }) {
  return (
    <div className="pp-slider">
      <label htmlFor={id}>{label}</label>
      <div className="pp-slider__row">
        <input id={id} max={max} min={min} onChange={(event) => onChange(Number(event.target.value))} type="range" value={value} />
        <output htmlFor={id}>{value === 0 && never ? never : `${value}${unit ? ` ${unit}` : ''}`}</output>
      </div>
      {hint ? <small className="rp-muted">{hint}</small> : null}
    </div>
  );
}

function Toggle({ id, label, hint, checked, onChange }: { id: string; label: string; hint?: string; checked: boolean; onChange: (value: boolean) => void }) {
  return (
    <label className="pp-toggle" htmlFor={id}>
      <input checked={checked} className="admin-switch" id={id} onChange={(event) => onChange(event.target.checked)} role="switch" type="checkbox" />
      <span>{label}{hint ? <small className="rp-muted">{hint}</small> : null}</span>
    </label>
  );
}

function Card({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return (
    <section className="admin-card pp-card">
      <h2>{title}</h2>
      {subtitle ? <p className="rp-muted">{subtitle}</p> : null}
      {children}
    </section>
  );
}

function Strength({ form }: { form: PolicyForm }) {
  const { t } = useTranslation();
  const score = policyScore(form);
  const level = policyLevel(score);
  const circumference = 2 * Math.PI * 40;
  return (
    <section className="admin-card pp-card" aria-labelledby="pp-strength-title">
      <h2 id="pp-strength-title">{t('passwordPolicy.strengthTitle')}</h2>
      <div className="pp-strength">
        <svg aria-hidden="true" className="pp-ring" viewBox="0 0 100 100">
          <circle className="rp-ring__track" cx="50" cy="50" fill="none" r="40" strokeWidth="10" />
          <circle className={`pp-ring__value pp-ring__value--${level}`} cx="50" cy="50" fill="none" r="40" strokeDasharray={`${(score / 100) * circumference} ${circumference}`} strokeLinecap="round" strokeWidth="10" transform="rotate(-90 50 50)" />
          <text className="rp-ring__text" textAnchor="middle" x="50" y="56">{score}%</text>
        </svg>
        <div>
          <strong role="status">{t(`passwordPolicy.level.${level}`)}</strong>
          <p className="rp-muted">{t(level === 'strong' ? 'passwordPolicy.levelHintStrong' : 'passwordPolicy.levelHintWeak')}</p>
        </div>
      </div>
    </section>
  );
}

function Checker({ form }: { form: PolicyForm }) {
  const { t } = useTranslation();
  const { currentUser } = useSession();
  const [sample, setSample] = useState('');
  const [show, setShow] = useState(false);
  const rules = useMemo(() => passwordRules(sample, form, currentUser ?? undefined), [sample, form, currentUser]);
  const meter = passwordMeter(sample);
  return (
    <section className="admin-card pp-card" aria-labelledby="pp-checker-title">
      <h2 id="pp-checker-title">{t('passwordPolicy.checkerTitle')}</h2>
      <p className="rp-muted">{t('passwordPolicy.checkerHint')}</p>
      <label className="rp-field">
        <span className="rp-sr">{t('passwordPolicy.checkerLabel')}</span>
        <input autoComplete="off" onChange={(event) => setSample(event.target.value)} placeholder={t('passwordPolicy.checkerPlaceholder')} type={show ? 'text' : 'password'} value={sample} />
      </label>
      <label className="rp-check"><input checked={show} onChange={(event) => setShow(event.target.checked)} type="checkbox" /><span>{t('passwordPolicy.showSample')}</span></label>
      <div aria-label={t(`passwordPolicy.meter.${meter}`)} className="pp-meter" role="img">
        {[0, 1, 2, 3].map((index) => <i className={sample && index < meter ? `pp-meter__on pp-meter__on--${meter}` : undefined} key={index} />)}
      </div>
      <p className="rp-muted">{sample ? t(`passwordPolicy.meter.${meter}`) : t('passwordPolicy.meterEmpty')}</p>
      <ul className="pp-rules">
        {rules.map((rule) => (
          <li className={sample ? (rule.ok ? 'pp-rule pp-rule--ok' : 'pp-rule pp-rule--bad') : 'pp-rule'} key={rule.key}>
            <span aria-hidden="true">{sample ? (rule.ok ? '✓' : '✕') : '•'}</span>
            <span>{t(`passwordPolicy.rule.${rule.key}`, { n: rule.n })}{sample ? <span className="rp-sr"> — {t(rule.ok ? 'passwordPolicy.ruleMet' : 'passwordPolicy.ruleNotMet')}</span> : null}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Stage 27.19: the password policy on one screen: composition, term, lock, idle logout, two-step sign-in by role, and a live check. */
export function AdminPasswordPolicyPage() {
  const { t } = useTranslation();
  const { currentUser } = useSession();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [form, setForm] = useState<PolicyForm | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'saving' | 'loadError'>('loading');
  const [message, setMessage] = useState<{ tone: 'ok' | 'error' | 'info'; text: string } | null>(null);

  const organizationId = currentUser?.organizationId;
  useEffect(() => {
    if (!organizationId) return;
    Promise.all([getPasswordPolicy(organizationId), getLoginProtection(organizationId), getSecurityPolicy(organizationId)])
      .then(([passwordPolicy, protection, security]) => {
        const policy = toForm(passwordPolicy, protection, security);
        setLoaded({ policy, protection, security });
        setForm(policy);
        setState('ready');
      })
      .catch(() => setState('loadError'));
  }, [organizationId]);

  const navItems: AdminNavItem[] = [
    { label: t('admin.title', 'Admin dashboard'), href: '/admin' },
    { label: t('passwordPolicy.navTitle'), href: '/admin/password-policy', isCurrent: true },
  ];

  const dirty = Boolean(loaded && form && !same(loaded.policy, form));
  const patch = (changes: Partial<PolicyForm>) => { setForm((current) => (current ? { ...current, ...changes } : current)); setMessage(null); };

  async function save() {
    if (!currentUser || !loaded || !form) return;
    setState('saving');
    setMessage(null);
    try {
      const organizationId = currentUser.organizationId;
      await savePasswordPolicy(organizationId, { minLength: form.min, historyCount: form.hist, requireUpper: form.up, requireLower: form.low, requireDigit: form.dig, requireSpecial: form.spec, forbidCommon: form.common, forbidPersonal: form.pers, maxAgeDays: form.exp });
      const protection = await saveLoginProtection(organizationId, { ...loaded.protection, maxFailures: form.fails, lockMinutes: form.lock });
      const security = await saveSecurityPolicy(organizationId, { ...loaded.security, idleMinutes: form.idle, twoFactorRoles: TWO_FACTOR_ROLES.filter((role) => form.mfa[role]) });
      setLoaded({ policy: form, protection, security });
      setMessage({ tone: 'ok', text: t('passwordPolicy.saved') });
    } catch {
      setMessage({ tone: 'error', text: t('passwordPolicy.saveError') });
    } finally {
      setState('ready');
    }
  }

  const header = (
    <AdminPageHeader
      action={<button className="admin-btn admin-btn--secondary" disabled={!form} onClick={() => { patch({ ...RECOMMENDED }); setMessage({ tone: 'info', text: t('passwordPolicy.recommendedApplied') }); }} type="button">{t('passwordPolicy.recommended')}</button>}
      eyebrow={t('passwordPolicy.eyebrow')}
      subtitle={t('passwordPolicy.subtitle')}
      title={t('passwordPolicy.title')}
    />
  );

  return (
    <AdminPageLayout brandLabel={t('admin.navLink', 'Admin')} navItems={navItems} sidebarLabel={t('admin.sidebarLabel', 'Admin navigation')}>
      {header}
      {state === 'loading' ? <p role="status">{t('security.loading')}</p> : null}
      {state === 'loadError' ? <p className="rp-note rp-note--error" role="alert">{t('passwordPolicy.loadError')}</p> : null}
      {form ? (
        <>
          <div className="pp-grid">
            <div className="pp-col">
              <Card title={t('passwordPolicy.compositionTitle')}>
                <Slider id="pp-min" label={t('passwordPolicy.minLength')} max={32} min={5} onChange={(min) => patch({ min })} unit={t('passwordPolicy.unitChars')} value={form.min} />
                <div className="pp-toggles">
                  <Toggle checked={form.up} id="pp-up" label={t('passwordPolicy.upper')} onChange={(up) => patch({ up })} />
                  <Toggle checked={form.low} id="pp-low" label={t('passwordPolicy.lower')} onChange={(low) => patch({ low })} />
                  <Toggle checked={form.dig} id="pp-dig" label={t('passwordPolicy.digits')} onChange={(dig) => patch({ dig })} />
                  <Toggle checked={form.spec} hint={t('passwordPolicy.specialHint')} id="pp-spec" label={t('passwordPolicy.special')} onChange={(spec) => patch({ spec })} />
                  <Toggle checked={form.common} hint={t('passwordPolicy.commonHint')} id="pp-common" label={t('passwordPolicy.common')} onChange={(common) => patch({ common })} />
                  <Toggle checked={form.pers} id="pp-pers" label={t('passwordPolicy.personal')} onChange={(pers) => patch({ pers })} />
                </div>
              </Card>
              <Card title={t('passwordPolicy.termTitle')}>
                <Slider hint={t('passwordPolicy.expHint')} id="pp-exp" label={t('passwordPolicy.exp')} max={365} min={0} never={t('passwordPolicy.never')} onChange={(exp) => patch({ exp })} unit={t('passwordPolicy.unitDays')} value={form.exp} />
                <Slider id="pp-hist" label={t('passwordPolicy.hist')} max={12} min={0} onChange={(hist) => patch({ hist })} unit={t('passwordPolicy.unitPasswords')} value={form.hist} />
                <Slider id="pp-fails" label={t('passwordPolicy.fails')} max={15} min={3} onChange={(fails) => patch({ fails })} unit={t('passwordPolicy.unitTries')} value={form.fails} />
                <Slider id="pp-lock" label={t('passwordPolicy.lock')} max={120} min={1} onChange={(lock) => patch({ lock })} unit={t('passwordPolicy.unitMinutes')} value={form.lock} />
                <Slider hint={t('passwordPolicy.idleHint')} id="pp-idle" label={t('passwordPolicy.idle')} max={240} min={0} never={t('passwordPolicy.never')} onChange={(idle) => patch({ idle })} unit={t('passwordPolicy.unitMinutes')} value={form.idle} />
              </Card>
              <Card subtitle={t('passwordPolicy.mfaHint')} title={t('passwordPolicy.mfaTitle')}>
                <div className="pp-toggles">
                  {TWO_FACTOR_ROLES.map((role) => (
                    <Toggle checked={form.mfa[role]} hint={t('passwordPolicy.mfaRequired')} id={`pp-mfa-${role}`} key={role} label={t(`passwordPolicy.role.${role}`)} onChange={(value) => patch({ mfa: { ...form.mfa, [role]: value } })} />
                  ))}
                </div>
              </Card>
            </div>
            <div className="pp-col pp-sticky">
              <Strength form={form} />
              <Checker form={form} />
            </div>
          </div>
          <div className="pp-savebar" role="group" aria-label={t('passwordPolicy.saveBar')}>
            <span role="status">{message ? message.text : dirty ? t('passwordPolicy.unsaved') : t('passwordPolicy.allSaved')}</span>
            <button className="admin-btn admin-btn--secondary" disabled={!dirty || state === 'saving'} onClick={() => { setForm(loaded?.policy ?? form); setMessage(null); }} type="button">{t('passwordPolicy.cancel')}</button>
            <button className="admin-btn admin-btn--primary" disabled={!dirty || state === 'saving'} onClick={() => void save()} type="button">{state === 'saving' ? t('passwordPolicy.saving') : t('passwordPolicy.save')}</button>
          </div>
        </>
      ) : null}
    </AdminPageLayout>
  );
}
