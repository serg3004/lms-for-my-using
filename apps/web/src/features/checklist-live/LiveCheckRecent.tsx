import { useTranslation } from 'react-i18next';

import { listInstancesForChecklist } from '../../shared/api/checklists.js';
import { useAsyncData } from '../../shared/useAsyncData.js';

/** The latest finished checks of the chosen sheet. */
export function LiveCheckRecent({ checklistId, version }: { checklistId: string; version: number }) {
  const { t, i18n } = useTranslation();
  const { state } = useAsyncData(() => listInstancesForChecklist(checklistId), [checklistId, version], { error: t('liveCheck.recentError'), unauthenticated: t('liveCheck.recentError') });
  const done = state.status === 'loaded' ? state.data.filter((item) => item.completedAt).sort((a, b) => b.completedAt!.localeCompare(a.completedAt!)).slice(0, 5) : [];
  return <section className="live-card">
    <h2>{t('liveCheck.recent')}</h2>
    {state.status === 'error' && <p className="admin-form__error" role="alert">{state.message}</p>}
    {state.status === 'loaded' && done.length === 0 && <p className="live-empty">{t('liveCheck.none')}</p>}
    <ul className="live-recent">{done.map((item) => <li key={item.id}>
      <span>{new Date(item.completedAt!).toLocaleString(i18n.language, { dateStyle: 'medium', timeStyle: 'short' })}{item.isGuest ? ` · ${t('liveCheck.guest')}` : ''}</span>
      <strong>{item.percentage ?? 0}%</strong>
    </li>)}</ul>
  </section>;
}
