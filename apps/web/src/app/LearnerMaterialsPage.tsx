import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { listMyAssessments } from '../shared/api/assessments.js';
import { offlineOwner, offlineReaderPath } from '../features/longread-offline/store.js';
import { LongreadCatalog } from '../features/longread-library/LongreadCatalog.js';
import { listMyLongreads, type LongreadAssignmentSource } from '../shared/api/longreads.js';
import { Badge, DataTable, PageState, type Column } from '../shared/ui.js';
import { useAsyncData } from '../shared/useAsyncData.js';

type Status = 'notStarted' | 'inProgress' | 'completed' | 'pendingReview';
type Row = { key: string; kind: 'longread' | 'assessment'; title: string; href: string; dueAt: string | null; status: Status; source?: LongreadAssignmentSource };

/**
 * PR 552: "My materials" — the longreads and the standalone tests given to the person directly, with the due date and where
 * they stand. What belongs to a course stays in the course.
 */
export function LearnerMaterialsPage() {
  const { t, i18n } = useTranslation();
  const [catalogOpen, setCatalogOpen] = useState(false);
  const { state, refresh } = useAsyncData<Row[]>(async () => {
    const [longreads, assessments] = await Promise.all([listMyLongreads(), listMyAssessments()]);
    const rows: Row[] = [
      ...longreads.map((item): Row => ({
        key: `longread:${item.longreadId}`, kind: 'longread', title: item.title, href: `/learn/longreads/${encodeURIComponent(item.longreadId)}`, dueAt: item.dueAt, source: item.source ?? 'manual',
        status: item.status === 'completed' ? 'completed' : item.status === 'in_progress' ? 'inProgress' : 'notStarted',
      })),
      ...assessments.filter((item) => item.assessment.courseId === null && item.dueAt).map((item): Row => ({
        key: `assessment:${item.assessment.id}`, kind: 'assessment', title: item.assessment.title, href: `/learn/assessments/${encodeURIComponent(item.assessment.id)}`, dueAt: item.dueAt,
        status: item.completed ? 'completed' : item.pendingReview ? 'pendingReview' : item.inProgress ? 'inProgress' : 'notStarted',
      })),
    ];
    return rows.sort((a, b) => Date.parse(a.dueAt ?? '') - Date.parse(b.dueAt ?? ''));
  }, [t], { unauthenticated: t('materials.sessionExpired'), error: t('materials.loadError') });

  if (state.status === 'loading') return <PageState message={t('materials.loading')} variant="loading" />;
  if (state.status !== 'loaded') return <PageState title={t('materials.title')} message={state.message} variant="error" action={<a href="/learn">{t('learner.navLink')}</a>} />;

  const now = Date.now();
  const date = (value: string) => new Date(value).toLocaleString(i18n.language);
  const columns: Column<Row>[] = [
    { key: 'title', label: t('materials.colTitle'), priority: 'primary', render: (row) => <a href={row.href}>{row.title}</a> },
    { key: 'kind', label: t('materials.colKind'), priority: 'secondary', render: (row) => t(`materials.kind.${row.kind}`) },
    { key: 'source', label: t('longreadAccess.source'), priority: 'secondary', render: (row) => row.source ? t(`longreadAccess.sources.${row.source}`) : '—' },
    { key: 'due', label: t('materials.colDue'), priority: 'primary', render: (row) => row.dueAt ? date(row.dueAt) : '—' },
    { key: 'status', label: t('materials.colStatus'), priority: 'primary', render: (row) => {
      const overdue = row.status !== 'completed' && row.dueAt !== null && Date.parse(row.dueAt) < now;
      return <Badge variant={row.status === 'completed' ? 'done' : overdue ? 'overdue' : row.status === 'notStarted' ? 'neutral' : 'info'}>{overdue ? t('materials.status.overdue') : t(`materials.status.${row.status}`)}</Badge>;
    } },
  ];
  return <>
    <div style={{ marginBottom: '22px' }}>
      <h1 style={{ margin: 0, fontSize: 'clamp(28px,4vw,36px)', fontWeight: 800 }}>{t('materials.title')}</h1>
      <p style={{ margin: '8px 0 0', color: 'var(--color-text-muted)' }}>{t('materials.subtitle')}</p>
    </div>
    {offlineOwner() && <p><a href={offlineReaderPath}>{t('longreadOffline.library')}</a></p>}
    <DataTable columns={columns} density="dense" emptyMessage={t('materials.empty')} keyExtractor={(row) => row.key} label={t('materials.title')} rows={state.data}
      responsiveDetails={{ label: t('courses.details'), expandLabel: (row) => `${t('courses.details')}: ${row.title}`, collapseLabel: (row) => `${t('courses.details')}: ${row.title}` }} />
    <details open={catalogOpen} onToggle={(event) => setCatalogOpen(event.currentTarget.open)}>
      <summary>{t('longreadAccess.catalog')}</summary>
      {catalogOpen && <LongreadCatalog onEnrolled={refresh} />}
    </details>
  </>;
}
