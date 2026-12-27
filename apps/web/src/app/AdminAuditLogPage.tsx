import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';

import { formatDate } from '../shared/formatDate.js';
import { auditActionKey } from '../i18n/securityPolicyResources.js';
import { downloadCsvFile } from '../shared/downloadCsv.js';
import { exportAuditLog, getAuditLogFilterOptions, listAuditLog, type AuditLogEntry, type AuditLogFilterOptions } from '../shared/api/auditLog.js';
import { AdminPageHeader, AdminPageLayout, type AdminNavItem } from '../shared/adminPage.js';
import { DataTable, PageState, Pagination, Toolbar, type Column } from '../shared/ui.js';
import { useAsyncData } from '../shared/useAsyncData.js';
import { useKeptText, useUrlPage, useUrlState } from '../shared/urlState.js';

type AdminAuditLogData = {
  entries: AuditLogEntry[];
  total: number;
  pageSize: number;
  filterOptions: AuditLogFilterOptions;
};

function getActorLabel(entry: AuditLogEntry, t: TFunction) {
  if (!entry.actor) return t('admin.auditLog.systemActor', 'System');

  const fullName = [entry.actor.firstName, entry.actor.lastName].filter(Boolean).join(' ');
  return fullName || entry.actor.email;
}

function getActionLabel(action: string, t: TFunction) {
  return t(`admin.auditLog.actions.${action}`, { defaultValue: t(`auditActions.${auditActionKey(action)}`, action) });
}

export function AdminAuditLogPage() {
  const { t } = useTranslation();
  const [page, setPage] = useUrlPage();
  const [actionFilter, setActionFilter] = useUrlState('action', '');
  const [targetTypeFilter, setTargetTypeFilter] = useUrlState('object', '');
  const [actorFilter, setActorFilter] = useUrlState('actor', '');
  const [period, setPeriod] = useUrlState<'7' | '30' | 'all'>('period', 'all', ['7', '30', 'all']);
  const [search, setSearch] = useKeptText('q');
  const [exportState, setExportState] = useState<'idle' | 'busy' | 'error'>('idle');

  const query = () => ({
    action: actionFilter || undefined,
    targetType: targetTypeFilter || undefined,
    actorId: actorFilter || undefined,
    q: search.trim() || undefined,
    from: period === 'all' ? undefined : new Date(Date.now() - Number(period) * 86_400_000).toISOString(),
  });

  async function exportFile() {
    setExportState('busy');
    try {
      const { items } = await exportAuditLog(query());
      const cell = (value: string) => `"${value.replace(/"/g, '""').replace(/^([=+\-@])/, "'$1")}"`;
      const header = [t('admin.auditLog.columns.timestamp'), t('auditPage.actor'), t('admin.auditLog.columns.action'), t('auditPage.object'), t('admin.auditLog.columns.summary'), t('auditPage.ip')].map(cell).join(',');
      const lines = items.map((row) => [row.createdAt, getActorLabel(row, t), getActionLabel(row.action, t), row.targetType, row.summary, row.ipMasked ?? ''].map(cell).join(','));
      downloadCsvFile('audit-log.csv', `\uFEFF${[header, ...lines].join('\r\n')}`);
      setExportState('idle');
    } catch {
      setExportState('error');
    }
  }

  const navItems: AdminNavItem[] = [
    { label: t('admin.title', 'Admin dashboard'), href: '/admin' },
    { label: t('admin.auditLog.title', 'Audit log'), href: '/admin/audit-log', isCurrent: true },
  ];

  const { state: loadState } = useAsyncData<AdminAuditLogData>(
    async () => {
      const [result, filterOptions] = await Promise.all([
        listAuditLog({ page, pageSize: 20, ...query() }),
        getAuditLogFilterOptions(),
      ]);
      return { entries: result.items, total: result.total, pageSize: result.pageSize, filterOptions };
    },
    [page, actionFilter, targetTypeFilter, actorFilter, period, search, t],
    {
      unauthenticated: t('admin.auditLog.sessionExpired', 'Your session expired. Sign in again.'),
      error: t('admin.auditLog.loadError', 'Unable to load the audit log. Try again later.'),
    },
  );

  if (loadState.status === 'loading') {
    return (
      <main className="admin-state">
        <PageState message={t('admin.auditLog.loading', 'Loading audit log...')} variant="loading" />
      </main>
    );
  }

  if (loadState.status === 'unauthenticated' || loadState.status === 'notFound' || loadState.status === 'error') {
    return (
      <main className="admin-state">
        <PageState title={t('admin.auditLog.title', 'Audit log')} message={loadState.message} variant="error" />
      </main>
    );
  }

  const { entries, total, pageSize, filterOptions } = loadState.data;

  const columns: Column<AuditLogEntry>[] = [
    {
      key: 'createdAt',
      label: t('admin.auditLog.columns.timestamp', 'Time'),
      render: (row) => formatDate(row.createdAt, undefined, { dateStyle: 'medium', timeStyle: 'short' }),
      priority: 'primary',
    },
    {
      key: 'actor',
      label: t('admin.auditLog.columns.actor', 'Actor'),
      render: (row) => getActorLabel(row, t),
      priority: 'primary',
    },
    {
      key: 'action',
      label: t('admin.auditLog.columns.action', 'Action'),
      render: (row) => getActionLabel(row.action, t),
      priority: 'primary',
    },
    {
      key: 'ip',
      label: t('auditPage.ip'),
      render: (row) => row.ipMasked ?? '—',
      priority: 'secondary',
    },
    {
      key: 'summary',
      label: t('admin.auditLog.columns.summary', 'Details'),
      render: (row) => row.summary,
      priority: 'secondary',
    },
  ];

  return (
    <AdminPageLayout
      brandLabel={t('admin.navLink', 'Admin')}
      sidebarLabel={t('admin.sidebarLabel', 'Admin navigation')}
      navItems={navItems}
    >
      <AdminPageHeader
        eyebrow={t('admin.auditLog.eyebrow', 'Security')}
        title={t('admin.auditLog.title', 'Audit log')}
        subtitle={t('admin.auditLog.subtitle', 'A read-only record of who changed what, and when.')}
      />

      <Toolbar
        left={
          <>
          <input
            aria-label={t('auditPage.search')}
            className="admin-status-select"
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            placeholder={t('auditPage.searchPlaceholder')}
            type="search"
            value={search}
          />
          <select
            aria-label={t('auditPage.actor')}
            className="admin-status-select"
            onChange={(e) => { setActorFilter(e.target.value); setPage(1); }}
            value={actorFilter}
          >
            <option value="">{t('auditPage.allActors')}</option>
            {filterOptions.actors.map((actor) => <option key={actor.id} value={actor.id}>{actor.name}</option>)}
          </select>
          <select
            aria-label={t('auditPage.period')}
            className="admin-status-select"
            onChange={(e) => { setPeriod(e.target.value as '7' | '30' | 'all'); setPage(1); }}
            value={period}
          >
            <option value="7">{t('auditPage.period7')}</option>
            <option value="30">{t('auditPage.period30')}</option>
            <option value="all">{t('auditPage.periodAll')}</option>
          </select>
          <select
            className="admin-status-select"
            value={actionFilter}
            onChange={(e) => { setActionFilter(e.target.value); setPage(1); }}
            aria-label={t('admin.auditLog.filters.action', 'Action')}
          >
            <option value="">{t('admin.auditLog.filters.allActions', 'All actions')}</option>
            {filterOptions.actions.map((action) => (
              <option key={action} value={action}>{getActionLabel(action, t)}</option>
            ))}
          </select>
          </>
        }
        right={
          <>
          <button className="admin-btn admin-btn--secondary" disabled={exportState === 'busy'} onClick={() => void exportFile()} title={t('auditPage.exportNote')} type="button">{exportState === 'busy' ? t('auditPage.exporting') : t('auditPage.export')}</button>
          <select
            className="admin-status-select"
            value={targetTypeFilter}
            onChange={(e) => { setTargetTypeFilter(e.target.value); setPage(1); }}
            aria-label={t('admin.auditLog.filters.targetType', 'Target type')}
          >
            <option value="">{t('admin.auditLog.filters.allTargetTypes', 'All target types')}</option>
            {filterOptions.targetTypes.map((targetType) => (
              <option key={targetType} value={targetType}>{targetType}</option>
            ))}
          </select>
          </>
        }
      />
      {exportState === 'error' ? <p className="rp-note rp-note--error" role="alert">{t('auditPage.exportError')}</p> : null}

      <DataTable
        label={t('admin.auditLog.title', 'Audit log')}
        columns={columns}
        rows={entries}
        keyExtractor={(row) => row.id}
        responsiveDetails={{ label: t('courses.details'), expandLabel: (row) => `${t('courses.details')}: ${getActionLabel(row.action, t)}`, collapseLabel: (row) => `${t('courses.details')}: ${getActionLabel(row.action, t)}` }}
        emptyMessage={t('admin.auditLog.empty', 'No audit events match these filters.')}
      />

      <Pagination page={page} pageSize={pageSize} total={total} onPage={setPage} label={t('admin.auditLog.paginationLabel', 'Audit log pages')} />
    </AdminPageLayout>
  );
}
