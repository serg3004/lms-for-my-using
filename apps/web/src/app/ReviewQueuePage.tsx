import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { AdminPageHeader, AdminPageLayout, type AdminNavItem } from '../shared/adminPage.js';
import { InstructorPageLayout } from '../shared/instructorLayout.js';
import { EmptyState, PageState, SearchInput, Tabs } from '../shared/ui.js';
import { EMPTY_REVIEW_FILTERS, filterReviewRows, type ReviewFilters, type ReviewRow } from './admin-reviews/model.js';
import { ReviewCards } from './admin-reviews/ReviewCards.js';
import { ReviewWindow, type ReviewNotice } from './admin-reviews/ReviewWindow.js';
import { useReviewData } from './admin-reviews/useReviewData.js';
import { useUrlFilters, useUrlState } from '../shared/urlState.js';

type TabKey = 'pending' | 'reviewed';
const SEARCH_FROM = 12;

/** A short list needs no search and a list of one source no source filter; a filter that is in use stays. */
function ReviewFiltersBar({ rows, filters, onChange }: { rows: ReviewRow[]; filters: ReviewFilters; onChange: (next: ReviewFilters) => void }) {
  const { t } = useTranslation();
  const search = rows.length > SEARCH_FROM || filters.search !== '';
  const source = new Set(rows.map((row) => row.source)).size > 1 || filters.source !== 'all';
  if (!search && !source) return null;
  return (
    <div className="rv-filters">
      {search ? <SearchInput label={t('admin.reviews.searchLabel', 'Search works')} onChange={(next) => onChange({ ...filters, search: next })} placeholder={t('admin.reviews.searchPlaceholder', 'Learner, course or text')} value={filters.search} /> : null}
      {source ? (
        <select aria-label={t('admin.reviews.sourceLabel', 'Source')} className="lib-select" onChange={(event) => onChange({ ...filters, source: event.target.value as ReviewFilters['source'] })} value={filters.source}>
          <option value="all">{t('admin.reviews.source.all', 'All sources')}</option>
          <option value="work">{t('admin.reviews.source.workPlural', 'Practical works')}</option>
          <option value="assessment">{t('admin.reviews.source.assessmentPlural', 'Test answers')}</option>
          <option value="checklist">{t('admin.reviews.source.checklistPlural', 'Checklists')}</option>
        </select>
      ) : null}
    </div>
  );
}

function ReviewEmpty({ tab }: { tab: TabKey }) {
  const { t } = useTranslation();
  return tab === 'pending'
    ? <EmptyState message={t('admin.reviews.emptyPending', 'New works will appear here as soon as learners send them.')} title={t('admin.reviews.emptyPendingTitle', 'Everything is checked')} />
    : <EmptyState message={t('admin.reviews.emptyReviewed', 'Works you have checked will appear here.')} title={t('admin.reviews.emptyReviewedTitle', 'Nothing here yet')} />;
}

export function ReviewQueueContent() {
  const { t } = useTranslation();
  const [tab, setTab] = useUrlState<TabKey>('tab', 'pending', ['pending', 'reviewed']);
  const [filters, setFilters] = useUrlFilters<ReviewFilters>(EMPTY_REVIEW_FILTERS, '', 'search');
  const [open, setOpen] = useState<ReviewRow | null>(null);
  const [notice, setNotice] = useState<ReviewNotice | null>(null);
  const { state, refresh } = useReviewData();

  if (state.status === 'loading') return <PageState message={t('admin.reviews.loading', 'Loading works to check...')} variant="loading" />;
  if (state.status !== 'loaded') return <PageState message={state.message} title={t('admin.reviews.title', 'Review of works')} variant="error" />;

  const { data } = state;
  const rows = filterReviewRows(data[tab], filters);
  return (
    <div className="rv-page">
      <div className="rv-bar">
        <Tabs
          idPrefix="reviews"
          label={t('admin.reviews.tabsLabel', 'Works to check')}
          onChange={(key) => setTab(key as TabKey)}
          tabs={[
            { key: 'pending', label: `${t('admin.reviews.tab.pending', 'Waiting for review')} (${data.pending.length})` },
            { key: 'reviewed', label: t('admin.reviews.tab.reviewed', 'Reviewed') },
          ]}
          value={tab}
        />
        <ReviewFiltersBar filters={filters} onChange={setFilters} rows={data[tab]} />
      </div>

      {data.partial ? <p className="rv-note" role="status">{t('admin.reviews.partial', 'Some works are not shown: your role cannot see one of the sources.')}</p> : null}
      {notice ? <p className={`rv-note rv-note--${notice.tone}`} role={notice.tone === 'error' ? 'alert' : 'status'}>{notice.text}</p> : null}

      <div aria-labelledby={`reviews-tab-${tab}`} id="reviews-panel" role="tabpanel">
        {rows.length === 0 ? <ReviewEmpty tab={tab} /> : <ReviewCards onCheck={(row) => { setNotice(null); setOpen(row); }} rows={rows} />}
      </div>

      {open ? <ReviewWindow onClose={() => setOpen(null)} onDone={async (next) => { setOpen(null); setNotice(next); await refresh(); }} onError={setNotice} row={open} /> : null}
    </div>
  );
}

export function AdminReviewsPage() {
  const { t } = useTranslation();
  const navItems: AdminNavItem[] = [
    { label: t('admin.navLink', 'Admin'), href: '/admin' },
    { label: t('admin.reviews.title', 'Review of works'), href: '/admin/reviews', isCurrent: true },
  ];
  return (
    <AdminPageLayout brandLabel={t('admin.navLink', 'Admin')} navItems={navItems} sidebarLabel={t('admin.sidebarLabel', 'Admin navigation')}>
      <div className="hd-page lr-page as-page">
        <AdminPageHeader
          eyebrow={t('admin.reviews.eyebrow', 'Management')}
          subtitle={t('admin.reviews.subtitle', 'Practical tasks, photos and workplace checks that wait for your decision.')}
          title={t('admin.reviews.title', 'Review of works')}
        />
        <ReviewQueueContent />
      </div>
    </AdminPageLayout>
  );
}

export function InstructorReviewsPage(): ReactNode {
  const { t } = useTranslation();
  return (
    <InstructorPageLayout>
      <h1>{t('admin.reviews.title', 'Review of works')}</h1>
      <ReviewQueueContent />
    </InstructorPageLayout>
  );
}
