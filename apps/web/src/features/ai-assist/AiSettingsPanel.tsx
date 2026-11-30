import { AI_FEATURES, AI_MAX_DAILY_USER_LIMIT, AI_MAX_MONTHLY_LIMIT, type AiFeature, type AiSettings, type AiUsage } from '@lms/shared/ai';
import { type FormEvent, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { getAiSettings, getAiUsage, saveAiSettings } from '../../shared/api/ai.js';
import { AdminCard, FormField } from '../../shared/adminPage.js';

type Form = { enabled: boolean; features: AiFeature[]; monthlyLimit: number; dailyUserLimit: number; consent: boolean };
type State = 'loading' | 'ready' | 'saving' | 'saved' | 'loadError' | 'saveError';

/** PR 560: the administrator agrees to the data transfer, switches the AI layer on, chooses functions and limits, and sees the usage. */
export function AiSettingsPanel() {
  const { t, i18n } = useTranslation();
  const [settings, setSettings] = useState<AiSettings | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [usage, setUsage] = useState<AiUsage | null>(null);
  const [state, setState] = useState<State>('loading');

  const adopt = (next: AiSettings) => {
    setSettings(next);
    setForm({ enabled: next.enabled, features: next.features, monthlyLimit: next.monthlyLimit, dailyUserLimit: next.dailyUserLimit, consent: next.consent.current });
  };

  useEffect(() => {
    Promise.all([getAiSettings(), getAiUsage()]).then(([next, used]) => { adopt(next); setUsage(used); setState('ready'); }).catch(() => setState('loadError'));
  }, []);

  const change = (patch: Partial<Form>) => { setForm((current) => (current ? { ...current, ...patch } : current)); setState('ready'); };
  const toggle = (feature: AiFeature, on: boolean) => form && change({ features: AI_FEATURES.filter((item) => (item === feature ? on : form.features.includes(item))) });

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!form) return;
    setState('saving');
    try {
      adopt(await saveAiSettings(form));
      setUsage(await getAiUsage());
      setState('saved');
    } catch {
      setState('saveError');
    }
  }

  const when = (iso: string) => new Date(iso).toLocaleString(i18n.language);
  const needConsent = Boolean(form?.enabled && !form.consent);

  return (
    <>
      {state === 'loading' ? <p role="status">{t('ai.loading')}</p> : null}
      {state === 'loadError' ? <p className="admin-form__error" role="alert">{t('ai.loadError')}</p> : null}
      {settings && form ? (
        <AdminCard>
          <form className="admin-form" onSubmit={(event) => void save(event)}>
            {!settings.providerConfigured ? <p role="note">{t('ai.noProvider')}</p> : null}
            <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <input type="checkbox" checked={form.enabled} onChange={(event) => change({ enabled: event.target.checked })} />
              <span>{t('ai.enabled')}</span>
            </label>
            <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
              <input type="checkbox" checked={form.consent} onChange={(event) => change({ consent: event.target.checked })} />
              <span>{t('ai.consent')}</span>
            </label>
            {settings.consent.accepted && !settings.consent.current ? <p role="note">{t('ai.consentOutdated')}</p> : null}
            {settings.consent.current && settings.consent.at ? <p className="admin-form__hint">{t('ai.consentInfo', { date: when(settings.consent.at), name: settings.consent.by?.name ?? '' })}</p> : null}
            {needConsent ? <p className="admin-form__error" role="alert">{t('ai.needConsent')}</p> : null}
            <fieldset>
              <legend>{t('ai.features')}</legend>
              {AI_FEATURES.map((feature) => (
                <label key={feature} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <input type="checkbox" checked={form.features.includes(feature)} onChange={(event) => toggle(feature, event.target.checked)} />
                  <span>{t(`ai.feature.${feature}`)}</span>
                </label>
              ))}
              <p className="admin-form__hint">{t('ai.featuresHint')}</p>
            </fieldset>
            <div className="admin-form__row">
              <FormField id="ai-monthly-limit" label={t('ai.monthlyLimit')} hint={t('ai.limitHint', { max: AI_MAX_MONTHLY_LIMIT })}>
                <input id="ai-monthly-limit" type="number" min={0} max={AI_MAX_MONTHLY_LIMIT} required value={form.monthlyLimit} onChange={(event) => change({ monthlyLimit: Number(event.target.value) })} />
              </FormField>
              <FormField id="ai-daily-limit" label={t('ai.dailyUserLimit')} hint={t('ai.limitHint', { max: AI_MAX_DAILY_USER_LIMIT })}>
                <input id="ai-daily-limit" type="number" min={0} max={AI_MAX_DAILY_USER_LIMIT} required value={form.dailyUserLimit} onChange={(event) => change({ dailyUserLimit: Number(event.target.value) })} />
              </FormField>
            </div>
            {state === 'saved' ? <p role="status">{t('ai.saved')}</p> : null}
            {state === 'saveError' ? <p className="admin-form__error" role="alert">{t('ai.saveError')}</p> : null}
            <div className="admin-form__actions">
              <button className="admin-btn admin-btn--primary" type="submit" disabled={state === 'saving' || needConsent}>{state === 'saving' ? t('ai.saving') : t('ai.save')}</button>
            </div>
          </form>
        </AdminCard>
      ) : null}
      {usage ? (
        <AdminCard>
          <h2>{t('ai.usageTitle')}</h2>
          <p>{t('ai.usageMonth', { used: usage.month.used, limit: usage.month.limit })}</p>
          <p className="admin-form__hint">{t('ai.usageNote')}</p>
          {usage.recent.length === 0 ? <p>{t('ai.usageEmpty')}</p> : (
            <div style={{ overflowX: 'auto' }}>
              <table>
                <thead><tr><th>{t('ai.col.time')}</th><th>{t('ai.col.user')}</th><th>{t('ai.col.feature')}</th><th>{t('ai.col.outcome')}</th><th>{t('ai.col.size')}</th></tr></thead>
                <tbody>
                  {usage.recent.map((entry) => (
                    <tr key={entry.id}>
                      <td>{when(entry.at)}</td><td>{entry.user?.name ?? '—'}</td><td>{t(`ai.feature.${entry.feature}`)}</td>
                      <td>{t(`ai.outcome.${entry.outcome}`)}</td><td>{entry.inputChars} / {entry.outputChars}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </AdminCard>
      ) : null}
    </>
  );
}
