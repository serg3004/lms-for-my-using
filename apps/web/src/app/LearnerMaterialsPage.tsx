import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { listMyAssessments } from '../shared/api/assessments.js';
import { listCourses } from '../shared/api/courses.js';
import { getMaterialDownloadUrl, listCourseMaterials } from '../shared/api/materials.js';
import type { CourseMaterialSummary } from '../shared/api/types.js';
import { AdminPageHeader } from '../shared/adminPage.js';
import { CARD, GRID, PortalIcon } from '../shared/portalUi.js';
import { offlineOwner, offlineReaderPath } from '../features/longread-offline/store.js';
import { LongreadCatalog } from '../features/longread-library/LongreadCatalog.js';
import { listMyLongreads, type LongreadAssignmentSource } from '../shared/api/longreads.js';
import { Badge, DataTable, PageState, type Column } from '../shared/ui.js';
import { useAsyncData } from '../shared/useAsyncData.js';
import { PortalMaterialWindow } from './PortalMaterialWindow.js';
import { useUrlState } from '../shared/urlState.js';

type Status = 'notStarted' | 'inProgress' | 'completed' | 'pendingReview';
type Library = CourseMaterialSummary[];
type Row = { key: string; kind: 'longread' | 'assessment'; title: string; href: string; dueAt: string | null; status: Status; source?: LongreadAssignmentSource };

/** The materials of the courses the person is on, each once (a library material can sit in several courses). */
async function loadCourseMaterials(): Promise<Library> {
  try {
    const courses = await listCourses({ page: 1, pageSize: 100 });
    const lists = await Promise.all(courses.items.map((course) => listCourseMaterials(course.id).catch(() => [] as Library)));
    const seen = new Map<string, CourseMaterialSummary>();
    for (const material of lists.flat()) if (material.status !== 'archived' && !seen.has(material.id)) seen.set(material.id, material);
    return [...seen.values()];
  } catch {
    return [];
  }
}

function sizeLabel(bytes: number | null, language: string): string {
  return `${new Intl.NumberFormat(language, { maximumFractionDigits: 1 }).format((bytes ?? 0) / (1024 * 1024))} ${language.startsWith('ru') || language.startsWith('kk') ? 'МБ' : 'MB'}`;
}

/** A link opens as it is; a file opens by a short-lived address, in a tab made at the click so the browser does not stop it. */
async function openMaterial(material: CourseMaterialSummary) {
  if (material.kind === 'link' && material.fileUrl) { window.open(material.fileUrl, '_blank', 'noopener,noreferrer'); return; }
  const tab = window.open('', '_blank');
  if (tab) tab.opener = null;
  try {
    const { url } = await getMaterialDownloadUrl(material.id);
    if (tab) tab.location.href = url; else window.open(url, '_blank', 'noopener');
  } catch (error) {
    tab?.close();
    throw error;
  }
}

/**
 * PR 552: "My materials" — the longreads and the standalone tests given to the person directly, with the due date and where
 * they stand. What belongs to a course stays in the course.
 */
export function LearnerMaterialsPage() {
  const { t, i18n } = useTranslation();
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [query, setQuery] = useUrlState('q', '');
  const [openError, setOpenError] = useState(false);
  const [viewed, setViewed] = useState<CourseMaterialSummary | null>(null);
  const { state, refresh } = useAsyncData<{ rows: Row[]; library: Library }>(async () => {
    const [longreads, assessments, library] = await Promise.all([listMyLongreads(), listMyAssessments(), loadCourseMaterials()]);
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
    return { rows: rows.sort((a, b) => Date.parse(a.dueAt ?? '') - Date.parse(b.dueAt ?? '')), library };
  }, [t], { unauthenticated: t('materials.sessionExpired'), error: t('materials.loadError') });

  if (state.status === 'loading') return <PageState message={t('materials.loading')} variant="loading" />;
  if (state.status !== 'loaded') return <PageState title={t('materials.title')} message={state.message} variant="error" action={<a href="/learn">{t('learner.navLink')}</a>} />;

  const { rows, library } = state.data;
  const needle = query.trim().toLocaleLowerCase();
  const shown = library.filter((material) => !needle || material.title.toLocaleLowerCase().includes(needle));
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
    <AdminPageHeader eyebrow={t('portal.eyebrow')} subtitle={t('portal.materials.subtitle')} title={t('portal.materials.title')} />
    <input
      aria-label={t('portal.materials.searchLabel')}
      onChange={(event) => setQuery(event.target.value)}
      placeholder={t('portal.materials.search')}
      style={{ ...CARD, width: '100%', boxSizing: 'border-box', padding: '11px 14px', margin: '0 0 16px', color: 'var(--color-text)' }}
      type="search"
      value={query}
    />
    {viewed ? <PortalMaterialWindow failed={openError} material={viewed} onClose={() => setViewed(null)} onOpen={() => { setOpenError(false); void openMaterial(viewed).catch(() => setOpenError(true)); }} /> : null}
    {shown.length === 0 ? <p style={{ color: 'var(--color-text-muted)' }}>{t('portal.materials.empty')}</p> : (
      <div style={{ ...GRID, marginBottom: 26 }}>
        {shown.map((material) => (
          <button
            key={material.id}
            onClick={() => { setOpenError(false); setViewed(material); }}
            style={{ ...CARD, padding: 14, display: 'grid', gap: 8, textAlign: 'left', cursor: 'pointer', color: 'var(--color-text)', font: 'inherit' }}
            type="button"
          >
            <span aria-hidden="true" style={{ width: 36, height: 36, borderRadius: 10, display: 'grid', placeItems: 'center', background: 'var(--color-surface-muted)', color: material.kind === 'link' ? 'var(--color-primary)' : 'var(--color-text-muted)' }}>
              <PortalIcon name={material.kind === 'link' ? 'link' : 'file'} size={18} />
            </span>
            <strong style={{ fontSize: 14 }}>{material.title}</strong>
            <span style={{ color: 'var(--color-text-muted)', fontSize: 12 }}>{t(material.kind === 'link' ? 'portal.materials.link' : 'portal.materials.file')} · {sizeLabel(material.sizeBytes, i18n.language)}</span>
          </button>
        ))}
      </div>
    )}
    <h2 style={{ fontSize: 16, margin: '0 0 12px' }}>{t('portal.materials.mine')}</h2>
    {offlineOwner() && <p><a href={offlineReaderPath}>{t('longreadOffline.library')}</a></p>}
    <DataTable columns={columns} density="dense" emptyMessage={t('materials.empty')} keyExtractor={(row) => row.key} label={t('materials.title')} rows={rows}
      responsiveDetails={{ label: t('courses.details'), expandLabel: (row) => `${t('courses.details')}: ${row.title}`, collapseLabel: (row) => `${t('courses.details')}: ${row.title}` }} />
    <details open={catalogOpen} onToggle={(event) => setCatalogOpen(event.currentTarget.open)}>
      <summary>{t('longreadAccess.catalog')}</summary>
      {catalogOpen && <LongreadCatalog onEnrolled={refresh} />}
    </details>
  </>;
}
