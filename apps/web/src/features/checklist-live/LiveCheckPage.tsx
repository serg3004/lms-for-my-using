import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

import { listChecklistScales, listChecklists } from '../../shared/api/checklists.js';
import type { ChecklistSummary } from '../../shared/api/types.js';
import { AdminPageHeader, AdminPageLayout } from '../../shared/adminPage.js';
import { plainText } from '../../shared/RichText.js';
import { useSession } from '../../shared/session.js';
import { PageState } from '../../shared/ui.js';
import { useAsyncData } from '../../shared/useAsyncData.js';
import { ChecklistPublicAccessCard } from '../admin-checklists/ChecklistPublicAccessCard.js';
import { LiveCheckRecent } from './LiveCheckRecent.js';
import { LiveCheckSheet } from './LiveCheckSheet.js';
import './live.css';

function Workspace({ checklist, scales }: { checklist: ChecklistSummary; scales: Awaited<ReturnType<typeof listChecklistScales>> }) {
  const { t } = useTranslation();
  const { currentUser } = useSession();
  const [version, setVersion] = useState(0);
  return <div className="live-grid">
    <LiveCheckSheet checklist={checklist} scales={scales} userId={currentUser?.id ?? ''} onFinished={() => setVersion((value) => value + 1)} />
    <div className="live-side">
      <section className="live-card">
        <h2>{t('liveCheck.link')}</h2>
        {checklist.accessMode === 'free'
          ? <ChecklistPublicAccessCard checklistId={checklist.id} title={plainText(checklist.title)} savedAccessMode="free" status={checklist.status} isAdmin={currentUser?.roles.includes('admin') ?? false} />
          : <p className="live-empty">{t('liveCheck.linkOnlyFree')}</p>}
      </section>
      <LiveCheckRecent checklistId={checklist.id} version={version} />
    </div>
  </div>;
}

/** «Сессия проверки»: a check run right now, the link to the same sheet and the latest results. */
export function LiveCheckPage() {
  const { t } = useTranslation();
  const [chosen, setChosen] = useState('');
  const { state } = useAsyncData(async () => {
    const [checklists, scales] = await Promise.all([listChecklists(), listChecklistScales()]);
    return { checklists: checklists.filter((item) => item.status === 'published' && item.items.length > 0), scales };
  }, [], { error: t('liveCheck.loadError'), unauthenticated: t('liveCheck.loadError') });
  const data = state.status === 'loaded' ? state.data : null;
  const checklist = data?.checklists.find((item) => item.id === chosen) ?? data?.checklists[0];
  return <AdminPageLayout brandLabel={t('admin.navLink')} sidebarLabel={t('admin.navLink')} navItems={[]}>
    <AdminPageHeader eyebrow={t('studio.brand')} title={t('liveCheck.title')} subtitle={t('liveCheck.lead')}
      action={<div className="live-pick">
        {checklist && <select aria-label={t('liveCheck.checklist')} value={checklist.id} onChange={(event) => setChosen(event.target.value)}>
          {data!.checklists.map((item) => <option key={item.id} value={item.id}>{plainText(item.title)}</option>)}
        </select>}
        <Link className="admin-btn admin-btn--secondary" to="/admin/checklists/sessions">{t('liveCheck.planned')}</Link>
      </div>} />
    {state.status === 'loading' && <PageState variant="loading" message={t('liveCheck.loading')} />}
    {state.status === 'error' && <PageState variant="error" message={state.message} />}
    {data && !checklist && <p className="live-empty">{t('liveCheck.empty')}</p>}
    {checklist && <Workspace key={checklist.id} checklist={checklist} scales={data!.scales} />}
  </AdminPageLayout>;
}
