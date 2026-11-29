import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

import { LongreadAssignDialog } from '../features/longread-library/LongreadAssignDialog.js';
import { listAssignableLongreads } from '../shared/api/longreads.js';
import { ManagerPageLayout } from '../shared/managerLayout.js';
import { Button, DataTable, PageState, type Column } from '../shared/ui.js';
import { useAsyncData } from '../shared/useAsyncData.js';

type Item = { id: string; title: string };

/** PR 552: the manager gives published longreads to their own team (a person or a group of it); the API checks the team. */
export function ManagerLongreadsPage() {
  const { t } = useTranslation();
  const [selected, setSelected] = useState<Item | null>(null);
  const error = t('manager.longreads.loadError');
  const { state } = useAsyncData<Item[]>(() => listAssignableLongreads(), [t], { unauthenticated: error, error });

  if (state.status === 'loading') return <ManagerPageLayout><PageState message={t('manager.longreads.loading')} variant="loading" /></ManagerPageLayout>;
  if (state.status !== 'loaded') return <ManagerPageLayout><PageState message={error} variant="error" /></ManagerPageLayout>;

  const columns: Column<Item>[] = [
    { key: 'title', label: t('manager.longreads.columnTitle'), priority: 'primary', render: (item) => item.title },
    { key: 'action', label: t('manager.longreads.columnAction'), priority: 'primary', render: (item) => <Button variant="secondary" size="sm" type="button" onClick={() => setSelected(item)}>{t('manager.longreads.assign')}</Button> },
    { key: 'analytics', label: t('longreadAnalytics.title'), priority: 'secondary', render: (item) => <Link to={`/manager/longreads/${encodeURIComponent(item.id)}/analytics`}>{t('longreadAnalytics.open')}</Link> },
  ];
  return <ManagerPageLayout>
    <div style={{ marginBottom: '22px' }}>
      <h1 style={{ margin: 0, fontSize: 'clamp(28px,4vw,36px)', fontWeight: 800 }}>{t('manager.longreads.title')}</h1>
      <p style={{ margin: '8px 0 0', color: 'var(--color-text-muted)' }}>{t('manager.longreads.subtitle')}</p>
    </div>
    <DataTable columns={columns} density="dense" emptyMessage={t('manager.longreads.empty')} keyExtractor={(item) => item.id}
      label={t('manager.longreads.title')} rows={state.data}
      responsiveDetails={{ label: t('courses.details'), expandLabel: (item) => `${t('courses.details')}: ${item.title}`, collapseLabel: (item) => `${t('courses.details')}: ${item.title}` }} />
    <LongreadAssignDialog longread={selected} onClose={() => setSelected(null)} manager />
  </ManagerPageLayout>;
}
