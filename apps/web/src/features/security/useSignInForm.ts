import { useEffect, useState, type FormEvent } from 'react';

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

export type SignInForm = { preset: TwoFactorPreset; idle: string; fails: string; ips: string; showSessions: boolean };
export type SignInEdit = <K extends keyof SignInForm>(key: K, value: SignInForm[K]) => void;

/** The «Вход» card: read once, edited in place, saved on «Сохранить». */
export function useSignInForm(organizationId: string, onSaved: () => void) {
  const [policy, setPolicy] = useState<SecurityPolicy | null>(null);
  const [form, setForm] = useState<SignInForm | null>(null);
  // What the server holds now: the «Сохранить» button appears only when the card differs from it.
  const [kept, setKept] = useState<SignInForm | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'saving' | 'saved' | 'loadError'>('loading');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([getSecurityPolicy(organizationId), getLoginProtection(organizationId)])
      .then(([security, protection]) => {
        setPolicy(security);
        const loaded: SignInForm = { preset: presetOf(security.twoFactorRoles), idle: String(security.idleMinutes), fails: String(protection.maxFailures), ips: security.allowedIpRanges.join(', '), showSessions: security.showUserSessions };
        setForm(loaded);
        setKept(loaded);
        setState('ready');
      })
      .catch(() => setState('loadError'));
  }, [organizationId]);

  const edit: SignInEdit = (key, value) => { setForm((current) => (current ? { ...current, [key]: value } : current)); setState('ready'); setError(null); };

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

  return { form, kept, state, error, edit, save };
}
