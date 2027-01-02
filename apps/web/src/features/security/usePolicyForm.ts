import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { getLoginProtection, getPasswordPolicy, saveLoginProtection, savePasswordPolicy, type LoginProtection } from '../../shared/api/organizations.js';
import { getSecurityPolicy, saveSecurityPolicy, TWO_FACTOR_ROLES, type SecurityPolicy, type TwoFactorRole } from '../../shared/api/security.js';
import { useSession } from '../../shared/session.js';
import type { PolicyForm } from './passwordPolicyLogic.js';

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

/** The three records behind the screen are saved one after another: the rules, the lock and the session settings. */
async function storePolicy(organizationId: string, form: PolicyForm, loaded: Loaded) {
  await savePasswordPolicy(organizationId, { minLength: form.min, historyCount: form.hist, requireUpper: form.up, requireLower: form.low, requireDigit: form.dig, requireSpecial: form.spec, forbidCommon: form.common, forbidPersonal: form.pers, maxAgeDays: form.exp });
  const protection = await saveLoginProtection(organizationId, { ...loaded.protection, maxFailures: form.fails, lockMinutes: form.lock });
  const security = await saveSecurityPolicy(organizationId, { ...loaded.security, idleMinutes: form.idle, twoFactorRoles: TWO_FACTOR_ROLES.filter((role) => form.mfa[role]) });
  return { protection, security };
}

/** The form of the screen: read once, changed in place, saved as a whole. */
export function usePolicyForm() {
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

  const dirty = Boolean(loaded && form && !same(loaded.policy, form));
  const patch = (changes: Partial<PolicyForm>) => { setForm((current) => (current ? { ...current, ...changes } : current)); setMessage(null); };

  async function save() {
    if (!currentUser || !loaded || !form) return;
    setState('saving');
    setMessage(null);
    try {
      const { protection, security } = await storePolicy(currentUser.organizationId, form, loaded);
      setLoaded({ policy: form, protection, security });
      setMessage({ tone: 'ok', text: t('passwordPolicy.saved') });
    } catch {
      setMessage({ tone: 'error', text: t('passwordPolicy.saveError') });
    } finally {
      setState('ready');
    }
  }

  return { loaded, form, setForm, state, message, setMessage, dirty, patch, save };
}
