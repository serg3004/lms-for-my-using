import { useId, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import {
  createLongreadRule, getLongreadAccessSettings, listLongreadRuleHistory, saveLongreadCatalogSettings, setLongreadRuleEnabled,
  type LongreadCatalogSettings, type LongreadRuleTarget,
} from '../../shared/api/longreads.js';
import { Button, PageState } from '../../shared/ui.js';
import { useAsyncData } from '../../shared/useAsyncData.js';

const roles = ['learner', 'instructor', 'mentor', 'manager', 'admin'] as const;

export function LongreadAccessSettings({ longreadId }: { longreadId: string }) {
  const { t } = useTranslation();
  const id = useId();
  const error = t('longreadAccess.error');
  const { state, reload, mutate } = useAsyncData((signal) => getLongreadAccessSettings(longreadId, signal), [longreadId, error], { unauthenticated: error, error });
  const [target, setTarget] = useState<LongreadRuleTarget>('department');
  const [targetId, setTargetId] = useState('');
  const [dueDays, setDueDays] = useState('30');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [historyId, setHistoryId] = useState<string | null>(null);

  if (state.status === 'loading') return <PageState variant="loading" message={t('materials.loading')} />;
  if (state.status !== 'loaded') return <PageState variant="error" message={state.message}
    action={<Button type="button" variant="secondary" onClick={() => void reload()}>{t('longreadAccess.retry')}</Button>} />;

  const { rules, departments, groups, catalog } = state.data;
  const roleOptions = roles.map((role) => ({ id: role, name: t(`admin.roles.options.${role}`) }));
  const options = { department: departments, group: groups, role: roleOptions };

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setFeedback('');
    const input = { target, targetId, dueDays: Number(dueDays) };
    try {
      const { id: ruleId } = await createLongreadRule(longreadId, input);
      mutate((data) => ({ ...data, rules: [...data.rules, { ...input, id: ruleId, enabled: true }] }));
      setTargetId('');
    } catch {
      setFeedback(error);
    } finally {
      setBusy(false);
    }
  }

  async function toggle(ruleId: string, enabled: boolean) {
    setBusy(true);
    setFeedback('');
    try {
      await setLongreadRuleEnabled(longreadId, ruleId, enabled);
      mutate((data) => ({ ...data, rules: data.rules.map((rule) => rule.id === ruleId ? { ...rule, enabled } : rule) }));
    } catch {
      setFeedback(error);
    } finally {
      setBusy(false);
    }
  }

  return <>
    <h3>{t('longreadAccess.rules')}</h3>
    <form className="admin-form" onSubmit={(event) => void add(event)}>
      <label htmlFor={`${id}-target`}>{t('admin.longreadAssign.target')}</label>
      <select id={`${id}-target`} value={target} onChange={(event) => { setTarget(event.target.value as LongreadRuleTarget); setTargetId(''); }}>
        <option value="department">{t('admin.longreadAssign.department')}</option>
        <option value="group">{t('admin.longreadAssign.group')}</option>
        <option value="role">{t('admin.roles.role')}</option>
      </select>
      <label htmlFor={`${id}-recipient`}>{t('admin.longreadAssign.recipient')}</label>
      <select id={`${id}-recipient`} required value={targetId} onChange={(event) => setTargetId(event.target.value)}>
        <option value="">{t('admin.longreadAssign.choose')}</option>
        {options[target].map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select>
      <label htmlFor={`${id}-days`}>{t('longreadAccess.dueDays')}</label>
      <input id={`${id}-days`} type="number" min={1} max={3650} required value={dueDays} onChange={(event) => setDueDays(event.target.value)} />
      <div className="admin-form__actions">
        <Button type="submit" disabled={busy || !targetId}>{t('longreadAccess.addRule')}</Button>
      </div>
    </form>
    {rules.length > 0 && <ul>{rules.map((rule) => <li key={rule.id}>
      <p>{t(rule.target === 'role' ? 'admin.roles.role' : `admin.longreadAssign.${rule.target}`)} · {options[rule.target].find((item) => item.id === rule.targetId)?.name ?? t('longreadAccess.targetUnavailable')} · {t('longreadAccess.days', { count: rule.dueDays })}</p>
      <div className="td-actions" style={{ flexWrap: 'wrap' }}>
        <Button variant="secondary" size="sm" type="button" disabled={busy} onClick={() => void toggle(rule.id, !rule.enabled)}>
          {t(rule.enabled ? 'longreadAccess.disable' : 'longreadAccess.enable')}
        </Button>
        <Button variant="secondary" size="sm" type="button" aria-expanded={historyId === rule.id} onClick={() => setHistoryId(historyId === rule.id ? null : rule.id)}>
          {t('longreadAccess.history')}
        </Button>
      </div>
      {historyId === rule.id && <RuleHistory key={rule.id} longreadId={longreadId} ruleId={rule.id} />}
    </li>)}</ul>}
    {feedback && <p role="alert">{feedback}</p>}
    {catalog && <CatalogSettings longreadId={longreadId} initial={catalog} />}
  </>;
}

function RuleHistory({ longreadId, ruleId }: { longreadId: string; ruleId: string }) {
  const { t, i18n } = useTranslation();
  const [page, setPage] = useState(1);
  const error = t('longreadAccess.error');
  const { state } = useAsyncData((signal) => listLongreadRuleHistory(longreadId, ruleId, page, signal), [longreadId, ruleId, page, error], { unauthenticated: error, error });
  if (state.status === 'loading') return <p role="status">{t('materials.loading')}</p>;
  if (state.status !== 'loaded') return <p role="alert">{state.message}</p>;
  return <>
    {state.data.items.length ? <ul>{state.data.items.map((item) => <li key={item.userId}>
      {item.name} · {new Date(item.assignedAt).toLocaleString(i18n.language)}
    </li>)}</ul> : <p>{t('longreadAccess.historyEmpty')}</p>}
    <div className="td-actions" style={{ flexWrap: 'wrap' }}>
      {page > 1 && <Button variant="secondary" size="sm" type="button" onClick={() => setPage(page - 1)}>{t('admin.assessmentBuilder.list.previous')}</Button>}
      {state.data.hasNext && <Button variant="secondary" size="sm" type="button" onClick={() => setPage(page + 1)}>{t('admin.assessmentBuilder.list.next')}</Button>}
    </div>
  </>;
}

function CatalogSettings({ longreadId, initial }: { longreadId: string; initial: LongreadCatalogSettings }) {
  const { t } = useTranslation();
  const id = useId();
  const [settings, setSettings] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<'error' | 'saved' | null>(null);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      setSettings(await saveLongreadCatalogSettings(longreadId, {
        ...settings, catalogDescription: settings.catalogDescription?.trim() || null, catalogCoverUrl: settings.catalogCoverUrl?.trim() || null,
      }));
      setFeedback('saved');
    } catch {
      setFeedback('error');
    } finally {
      setBusy(false);
    }
  }

  return <>
    <h3>{t('longreadAccess.catalog')}</h3>
    <form className="admin-form" onSubmit={(event) => void save(event)}>
      <label><input type="checkbox" checked={settings.catalogListed} onChange={(event) => setSettings({ ...settings, catalogListed: event.target.checked })} />{' '}
        {t('longreadAccess.listed')}</label>
      <label htmlFor={`${id}-description`}>{t('longreadAccess.description')}</label>
      <textarea id={`${id}-description`} rows={3} maxLength={1000} value={settings.catalogDescription ?? ''} onChange={(event) => setSettings({ ...settings, catalogDescription: event.target.value })} />
      <label htmlFor={`${id}-cover`}>{t('longreadAccess.cover')}</label>
      <input id={`${id}-cover`} type="url" maxLength={2048} value={settings.catalogCoverUrl ?? ''} onChange={(event) => setSettings({ ...settings, catalogCoverUrl: event.target.value })} />
      <label htmlFor={`${id}-days`}>{t('longreadAccess.dueDays')}</label>
      <input id={`${id}-days`} type="number" min={1} max={3650} required value={settings.catalogDueDays || ''} onChange={(event) => setSettings({ ...settings, catalogDueDays: Number(event.target.value) })} />
      <div className="admin-form__actions"><Button type="submit" disabled={busy}>{t('longreadAccess.save')}</Button></div>
    </form>
    {feedback && <p role={feedback === 'error' ? 'alert' : 'status'}>{t(`longreadAccess.${feedback}`)}</p>}
  </>;
}
