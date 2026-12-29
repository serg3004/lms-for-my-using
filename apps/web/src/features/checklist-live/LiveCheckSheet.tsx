import { useTranslation } from 'react-i18next';

import type { ChecklistScaleSummary, ChecklistSummary } from '../../shared/api/types.js';
import { plainText } from '../../shared/RichText.js';
import { LiveCheckEnd } from './LiveCheckEnd.js';
import { LiveCheckItems } from './LiveCheckItems.js';
import { answered } from './model.js';
import { useLiveCheck } from './useLiveCheck.js';

export function LiveCheckSheet({ checklist, scales, userId, onFinished }: { checklist: ChecklistSummary; scales: ChecklistScaleSummary[]; userId: string; onFinished: () => void }) {
  const { t } = useTranslation();
  const run = useLiveCheck(checklist, userId, onFinished);
  const items = [...(run.instance?.checklist?.items ?? checklist.items)].sort((a, b) => a.order - b.order);
  const done = answered(run.instance, items);
  const required = items.filter((item) => item.isRequired);
  const requiredLeft = required.length - answered(run.instance, required);
  const sheet = { ...checklist, scaleLevels: run.instance?.checklist?.scaleLevels ?? checklist.scaleLevels };
  return <section className="live-card" aria-label={plainText(checklist.title)}>
    <h2>{plainText(checklist.title)} <span className="live-count">{t('liveCheck.progress', { done, total: items.length })}</span></h2>
    <progress max={items.length || 1} value={done} aria-label={t('liveCheck.progress', { done, total: items.length })} />
    <LiveCheckItems items={items} checklist={sheet} instance={run.instance} scales={scales} run={run} />
    {run.error && <p className="admin-form__error" role="alert">{run.error}</p>}
    {run.instance && requiredLeft > 0 && <p className="admin-form__hint">{t('liveCheck.requiredLeft')}</p>}
    {run.percent !== null && <p role="status">{t('liveCheck.finished', { percent: run.percent })}</p>}
    {run.waiting && <p className="admin-form__hint">{t('liveCheck.waiting')}</p>}
    <LiveCheckEnd run={run} signing={(run.instance?.checklist ?? checklist).signatureRequired === true} ready={done > 0 && requiredLeft === 0} />
  </section>;
}
