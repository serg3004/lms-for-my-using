import { AI_ASSISTANT_ABILITIES, AI_EDITOR_FUNCTIONS, AI_FEATURES, AI_LANGUAGES, AI_MAX_INSTRUCTION, AI_MAX_NAME, AI_MODELS, AI_ROLES, AI_STYLES, type AiFeature, type AiProfile, type AiSettings, type AiUsage } from '@lms/shared/ai';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { getAiSettings, getAiUsage, saveAiSettings } from '../../shared/api/ai.js';
import { AdminCard, AdminPageHeader } from '../../shared/adminPage.js';
import { LineIcon } from '../../shared/lineIcons.js';
import { SaveBar, SettingsCard, SettingsSlider, SettingsToggle } from '../../shared/settingsParts.js';
import { ChatPanel } from '../../shared/helper/ChatPanel.js';

type Form = { enabled: boolean; features: AiFeature[]; monthlyLimit: number; dailyUserLimit: number; consent: boolean; profile: AiProfile };
type Phase = 'loading' | 'ready' | 'saving' | 'loadError';

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const PRESETS = ['courses', 'methodist', 'analyst'] as const;
const toggled = <T,>(list: readonly T[], value: T, on: boolean, order: readonly T[]): T[] => order.filter((item) => (item === value ? on : list.includes(item)));
const featureKey = (feature: AiFeature) => ((AI_ASSISTANT_ABILITIES as readonly string[]).includes(feature) ? `aiPage.ability.${feature}.0` : `ai.feature.${feature}`);

function Spark({ days, label }: { days: AiUsage['days']; label: string }) {
  const top = Math.max(1, ...days.map((day) => day.count));
  const points = days.map((day, index) => `${(index / Math.max(1, days.length - 1)) * 100},${28 - (day.count / top) * 26}`).join(' ');
  return <svg aria-label={label} className="ai-spark" preserveAspectRatio="none" role="img" viewBox="0 0 100 30"><polygon fill="var(--color-primary)" opacity="0.12" points={`0,30 ${points} 100,30`} /><polyline fill="none" points={points} stroke="var(--color-primary)" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" vectorEffect="non-scaling-stroke" /></svg>;
}

/** The helper as it is saved now, to try it before the staff sees it. */
function TrialChat({ dirty, name }: { dirty: boolean; name: string }) {
  const { t } = useTranslation();
  return (
    <AdminCard>
      {dirty ? <p className="rp-note" role="note">{t('aiPage.chatSaveFirst')}</p> : null}
      <ChatPanel
        head={(chat) => (
          <div className="ai-chat-head">
            <span aria-hidden="true" className="ai-chat-head__icon"><LineIcon name="bot" size={18} /></span>
            <div><h2>{name}</h2><small>{t('aiPage.chatNote')}</small></div>
            <button aria-label={t('aiPage.chatClear')} className="lk-pick" disabled={chat.turns.length === 0} onClick={chat.clear} title={t('aiPage.chatClear')} type="button"><LineIcon name="refresh" size={16} /></button>
          </div>
        )}
        intro={t('aiPage.chatGreeting', { name })}
        name={name}
        suggestions={[0, 1, 2, 3].map((index) => t(`aiPage.suggestion.${index}`))}
      />
    </AdminCard>
  );
}

function UsageCard({ usage }: { usage: AiUsage }) {
  const { t } = useTranslation();
  return (
    <SettingsCard subtitle={t('aiPage.usageNote')} title={t('aiPage.usageTitle')}>
      <div className="ai-usage">
        <p><b>{usage.days.reduce((sum, day) => sum + day.count, 0)}</b><small>{t('aiPage.usageTotal')}</small></p>
        <Spark days={usage.days} label={t('aiPage.usageChart')} />
      </div>
      <p className="rp-muted">{t('ai.usageMonth', { used: usage.month.used, limit: usage.month.limit })}</p>
    </SettingsCard>
  );
}

/** Stage 27.20: the AI screen: switch, helper settings, abilities, sources, access and limits, instruction, agreement, trial chat and usage. */
export function AiSettingsPanel() {
  const { t, i18n } = useTranslation();
  const [settings, setSettings] = useState<AiSettings | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [saved, setSaved] = useState<Form | null>(null);
  const [usage, setUsage] = useState<AiUsage | null>(null);
  const [phase, setPhase] = useState<Phase>('loading');
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  const toForm = (next: AiSettings): Form => ({ enabled: next.enabled, features: next.features, monthlyLimit: next.monthlyLimit, dailyUserLimit: next.dailyUserLimit, consent: next.consent.current, profile: next.profile });
  const adopt = (next: AiSettings) => { const value = toForm(next); setSettings(next); setForm(value); setSaved(value); };

  useEffect(() => {
    Promise.all([getAiSettings(), getAiUsage()]).then(([next, used]) => { adopt(next); setUsage(used); setPhase('ready'); }).catch(() => setPhase('loadError'));
  // eslint-disable-next-line react-hooks/exhaustive-deps -- loads once; adopt only sets state
  }, []);

  const patch = (changes: Partial<Form>) => { setForm((current) => (current ? { ...current, ...changes } : current)); setMessage(null); };
  const patchProfile = (changes: Partial<AiProfile>) => form && patch({ profile: { ...form.profile, ...changes } });
  const dirty = Boolean(form && saved && !same(form, saved));
  const needConsent = Boolean(form?.enabled && !form.consent);

  async function save() {
    if (!form) return;
    setPhase('saving');
    try {
      adopt(await saveAiSettings(form));
      setUsage(await getAiUsage());
      setMessage({ tone: 'ok', text: t('aiPage.saved') });
    } catch {
      setMessage({ tone: 'error', text: t('aiPage.saveError') });
    } finally {
      setPhase('ready');
    }
  }

  const when = (iso: string) => new Date(iso).toLocaleString(i18n.language);
  const name = form?.profile.name.trim() || t('aiPage.namePlaceholder');

  const header = (
    <AdminPageHeader
      action={form ? (
        <label className="pp-toggle" htmlFor="ai-enabled">
          <input aria-label={t('aiPage.enable')} checked={form.enabled} className="admin-switch" id="ai-enabled" onChange={(event) => patch({ enabled: event.target.checked })} role="switch" type="checkbox" />
          <span>{form.enabled ? t('aiPage.on') : t('aiPage.off')}</span>
        </label>
      ) : null}
      eyebrow={t('aiPage.eyebrow')}
      subtitle={t('aiPage.subtitle')}
      title={t('aiPage.title')}
    />
  );

  if (!settings || !form) {
    return (
      <>
        {header}
        {phase === 'loading' ? <p role="status">{t('aiPage.loading')}</p> : null}
        {phase === 'loadError' ? <p className="rp-note rp-note--error" role="alert">{t('aiPage.loadError')}</p> : null}
      </>
    );
  }

  const { profile } = form;
  return (
    <div className="pp-page lk-page">
      {header}
      {!settings.providerConfigured ? <p className="rp-note" role="note">{t('ai.noProvider')}</p> : null}
      <div className="pp-grid">
        <div className="pp-col">
          <SettingsCard title={t('aiPage.basicTitle')}>
            <div className="ai-two">
            <div className="admin-form__field">
              <label htmlFor="ai-name">{t('aiPage.name')}</label>
              <input id="ai-name" maxLength={AI_MAX_NAME} onChange={(event) => patchProfile({ name: event.target.value })} placeholder={t('aiPage.namePlaceholder')} value={profile.name} />
            </div>
            <div className="admin-form__field" role="group" aria-label={t('aiPage.style')}>
              <span className="lk-label">{t('aiPage.style')}</span>
              <div className="as-seg">
                {AI_STYLES.map((style) => <button aria-pressed={profile.style === style} className={profile.style === style ? 'as-seg__on' : undefined} key={style} onClick={() => patchProfile({ style })} type="button">{t(`aiPage.styleName.${style}`)}</button>)}
              </div>
            </div>
            </div>
            <div className="admin-form__field" role="group" aria-label={t('aiPage.model')}>
              <span className="lk-label">{t('aiPage.model')}</span>
              <div className="lk-cards">
                {AI_MODELS.map((model) => (
                  <button aria-pressed={profile.model === model} className="lk-card" key={model} onClick={() => patchProfile({ model })} type="button"><b>{t(`aiPage.modelName.${model}`)}</b><small>{t(`aiPage.modelHint.${model}`)}</small></button>
                ))}
              </div>
            </div>
            <div className="admin-form__field" role="group" aria-label={t('aiPage.languages')}>
              <span className="lk-label">{t('aiPage.languages')}</span>
              <div className="lk-row">
                {AI_LANGUAGES.map((code) => (
                  <button aria-pressed={profile.languages.includes(code)} className="lk-chip" key={code} onClick={() => { const next = toggled(profile.languages, code, !profile.languages.includes(code), AI_LANGUAGES); if (next.length) patchProfile({ languages: next }); }} type="button">{t(`aiPage.languageName.${code}`)}</button>
                ))}
              </div>
            </div>
          </SettingsCard>
          <SettingsCard title={t('aiPage.abilitiesTitle')}>
            <div className="pp-toggles">
              {AI_ASSISTANT_ABILITIES.map((ability) => (
                <SettingsToggle checked={form.features.includes(ability)} hint={t(`aiPage.ability.${ability}.1`)} id={`ai-ability-${ability}`} key={ability} label={t(`aiPage.ability.${ability}.0`)} onChange={(on) => patch({ features: toggled(form.features, ability, on, AI_FEATURES) })} />
              ))}
            </div>
            <h3 className="lk-label">{t('aiPage.editorTitle')}</h3>
            <p className="rp-muted">{t('aiPage.editorHint')}</p>
            <div className="pp-toggles">
              {AI_EDITOR_FUNCTIONS.map((feature) => (
                <SettingsToggle checked={form.features.includes(feature)} id={`ai-editor-${feature}`} key={feature} label={t(`ai.feature.${feature}`)} onChange={(on) => patch({ features: toggled(form.features, feature, on, AI_FEATURES) })} />
              ))}
            </div>
          </SettingsCard>
          <SettingsCard subtitle={t('aiPage.sourcesHint')} title={t('aiPage.sourcesTitle')}>
            <div className="pp-toggles">
              <SettingsToggle checked={profile.sources.materials} hint={t('aiPage.sourceMaterials.1', { n: settings.sources.materials })} id="ai-src-materials" label={t('aiPage.sourceMaterials.0')} onChange={(materials) => patchProfile({ sources: { ...profile.sources, materials } })} />
              <SettingsToggle checked={profile.sources.courses} hint={t('aiPage.sourceCourses.1', { n: settings.sources.courses })} id="ai-src-courses" label={t('aiPage.sourceCourses.0')} onChange={(courses) => patchProfile({ sources: { ...profile.sources, courses } })} />
              <SettingsToggle checked={profile.sources.results} hint={t('aiPage.sourceResults.1')} id="ai-src-results" label={t('aiPage.sourceResults.0')} onChange={(results) => patchProfile({ sources: { ...profile.sources, results } })} />
            </div>
          </SettingsCard>
          <SettingsCard title={t('aiPage.accessTitle')}>
            <div className="admin-form__field" role="group" aria-label={t('aiPage.who')}>
              <span className="lk-label">{t('aiPage.who')}</span>
              <div className="lk-row">
                {AI_ROLES.map((role) => (
                  <button aria-pressed={profile.roles.includes(role)} className="lk-chip" key={role} onClick={() => patchProfile({ roles: toggled(profile.roles, role, !profile.roles.includes(role), AI_ROLES) })} type="button">{t(`aiPage.role.${role}`)}</button>
                ))}
              </div>
            </div>
            <SettingsSlider id="ai-daily" label={t('aiPage.dailyLimit')} max={form.dailyUserLimit > 200 ? 1000 : 200} min={0} onChange={(dailyUserLimit) => patch({ dailyUserLimit })} value={form.dailyUserLimit} />
            <div className="admin-form__field">
              <label htmlFor="ai-monthly">{t('aiPage.monthlyLimit')}</label>
              <input id="ai-monthly" max={100000} min={0} onChange={(event) => patch({ monthlyLimit: Math.max(0, Math.min(100000, Number(event.target.value) || 0)) })} style={{ maxWidth: 160 }} type="number" value={form.monthlyLimit} />
            </div>
            <SettingsToggle checked={profile.noPersonalData} hint={t('aiPage.noPersonalHint')} id="ai-nopii" label={t('aiPage.noPersonal')} onChange={(noPersonalData) => patchProfile({ noPersonalData })} />
          </SettingsCard>
          <SettingsCard subtitle={t('aiPage.instructionHint')} title={t('aiPage.instructionTitle')}>
            <div className="lk-row">
              {PRESETS.map((preset) => <button className="lk-chip" key={preset} onClick={() => patchProfile({ instruction: t(`aiPage.preset.${preset}.1`) })} type="button">{t(`aiPage.preset.${preset}.0`)}</button>)}
            </div>
            <textarea aria-label={t('aiPage.instructionLabel')} maxLength={AI_MAX_INSTRUCTION} onChange={(event) => patchProfile({ instruction: event.target.value })} rows={6} value={profile.instruction} />
            <small className="rp-muted">{t('aiPage.instructionCount', { n: profile.instruction.length, max: AI_MAX_INSTRUCTION })}</small>
          </SettingsCard>
          <SettingsCard title={t('aiPage.consentTitle')}>
            <SettingsToggle checked={form.consent} id="ai-consent" label={t('ai.consent')} onChange={(consent) => patch({ consent })} />
            {settings.consent.accepted && !settings.consent.current ? <p className="rp-note" role="note">{t('ai.consentOutdated')}</p> : null}
            {settings.consent.current && settings.consent.at ? <small className="rp-muted">{t('ai.consentInfo', { date: when(settings.consent.at), name: settings.consent.by?.name ?? '' })}</small> : null}
            {needConsent ? <p className="rp-note rp-note--error" role="alert">{t('ai.needConsent')}</p> : null}
          </SettingsCard>
        </div>
        <div className="pp-col pp-sticky">
          <TrialChat dirty={dirty} name={name} />
          {usage ? <UsageCard usage={usage} /> : null}
        </div>
      </div>
      {usage ? (
        <AdminCard>
          <h2>{t('aiPage.journalTitle')}</h2>
          {usage.recent.length === 0 ? <p>{t('ai.usageEmpty')}</p> : (
            <div className="admin-table-wrap" role="region" aria-label={t('aiPage.journalTitle')} tabIndex={0}>
              <table>
                <thead><tr><th>{t('ai.col.time')}</th><th>{t('ai.col.user')}</th><th>{t('ai.col.feature')}</th><th>{t('ai.col.outcome')}</th><th>{t('ai.col.size')}</th></tr></thead>
                <tbody>
                  {usage.recent.map((entry) => (
                    <tr key={entry.id}>
                      <td>{when(entry.at)}</td><td>{entry.user?.name ?? '—'}</td><td>{t(featureKey(entry.feature))}</td>
                      <td>{t(`ai.outcome.${entry.outcome}`)}</td><td>{entry.inputChars} / {entry.outputChars}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </AdminCard>
      ) : null}
      {message ? <p className={`rp-note${message.tone === 'error' ? ' rp-note--error' : ''}`} role={message.tone === 'error' ? 'alert' : 'status'}>{message.text}</p> : null}
      <SaveBar busy={phase === 'saving'} dirty={dirty} disabled={needConsent} onCancel={() => { setForm(saved); setMessage(null); }} onSave={() => void save()} />
    </div>
  );
}
