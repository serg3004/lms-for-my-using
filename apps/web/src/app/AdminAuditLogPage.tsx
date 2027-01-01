import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';

import { BackgroundJobsBlock } from '../features/background-jobs/BackgroundJobsBlock.js';
import { formatDate } from '../shared/formatDate.js';
import { auditActionKey } from '../i18n/auditActionKey.js';
import { downloadCsvFile } from '../shared/downloadCsv.js';
import { exportAuditLog, getAuditLogFilterOptions, listAuditLog, type AuditLogEntry, type AuditLogFilterOptions } from '../shared/api/auditLog.js';
import { AdminPageHeader, AdminPageLayout, type AdminNavItem } from '../shared/adminPage.js';
import { LineIcon } from '../shared/lineIcons.js';
import { Avatar, PageState, Pagination } from '../shared/ui.js';
import { useAsyncData } from '../shared/useAsyncData.js';
import { useKeptText, useUrlPage, useUrlState } from '../shared/urlState.js';
import { toCsv } from '../shared/csv.js';

type AdminAuditLogData = {
  entries: AuditLogEntry[];
  total: number;
  pageSize: number;
  filterOptions: AuditLogFilterOptions;
};

function getActorLabel(entry: AuditLogEntry, t: TFunction) {
  if (!entry.actor) return t('admin.auditLog.systemActor', 'System');

  const fullName = [entry.actor.lastName, entry.actor.firstName].filter(Boolean).join(' ');
  return fullName || entry.actor.email;
}

function getActionLabel(action: string, t: TFunction) {
  return t(`admin.auditLog.actions.${action}`, { defaultValue: t(`auditActions.${auditActionKey(action)}`, action) });
}

/** One list for both ways to narrow the journal: a single action, or everything done to one kind of object. */
function ActionFilter({ action, actions, targetType, targetTypes, onPick }: { action: string; actions: string[]; targetType: string; targetTypes: string[]; onPick: (action: string, targetType: string) => void }) {
  const { t } = useTranslation();
  const kind = 'type:';
  return (
    <select aria-label={t('admin.auditLog.filters.action', 'Action')} onChange={({ target: { value } }) => (value.startsWith(kind) ? onPick('', value.slice(kind.length)) : onPick(value, ''))} value={action || (targetType ? kind + targetType : '')}>
      <option value="">{t('admin.auditLog.filters.allActions', 'All actions')}</option>
      <optgroup label={t('auditPage.typesGroup')}>
        {targetTypes.map((type) => <option key={type} value={kind + type}>{type}</option>)}
      </optgroup>
      <optgroup label={t('auditPage.actionsGroup')}>
        {actions.map((item) => <option key={item} value={item}>{getActionLabel(item, t)}</option>)}
      </optgroup>
    </select>
  );
}

export function AdminAuditLogPage() {
  const { t } = useTranslation();
  const [page, setPage] = useUrlPage();
  const [actionFilter, setActionFilter] = useUrlState('action', '');
  const [targetTypeFilter, setTargetTypeFilter] = useUrlState('object', '');
  const [actorFilter, setActorFilter] = useUrlState('actor', '');
  const [period, setPeriod] = useUrlState<'7' | '30' | 'all'>('period', '30', ['7', '30', 'all']);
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
      const header = [t('admin.auditLog.columns.timestamp'), t('auditPage.actor'), t('admin.auditLog.columns.action'), t('auditPage.object'), t('admin.auditLog.columns.summary'), t('auditPage.ip')];
      const lines = items.map((row) => [row.createdAt, getActorLabel(row, t), getActionLabel(row.action, t), row.targetName ?? row.targetType, row.summary ?? '', row.ipMasked ?? '']);
      downloadCsvFile('audit-log.csv', toCsv([header, ...lines]));
      setExportState('idle');
    } catch {
      setExportState('error');
    }
  }

  const navItems: AdminNavItem[] = [
    { label: t('admin.title', 'Admin dashboard'), href: '/admin' },
    { label: t('admin.auditLog.title', 'Audit log'), href: '/admin/audit-log', isCurrent: true },
  ];

  const { state: loadState, refresh } = useAsyncData<AdminAuditLogData>(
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
  const when = (value: string) => `${formatDate(value, undefined, { dateStyle: 'short' })} ${formatDate(value, undefined, { timeStyle: 'short' })}`;

  return (
    <AdminPageLayout
      brandLabel={t('admin.navLink', 'Admin')}
      sidebarLabel={t('admin.sidebarLabel', 'Admin navigation')}
      navItems={navItems}
    >
      <div className="au-page">
        <AdminPageHeader
          primary={<button className="admin-btn admin-btn--secondary" disabled={exportState === 'busy'} onClick={() => void exportFile()} title={t('auditPage.exportNote')} type="button"><LineIcon name="download" />{exportState === 'busy' ? t('auditPage.exporting') : t('auditPage.export')}</button>}
          eyebrow={t('admin.auditLog.eyebrow', 'Settings')}
          title={t('admin.auditLog.title', 'Audit log')}
          subtitle={t('admin.auditLog.subtitle', 'A read-only record of who changed what, and when.')}
        />

        <BackgroundJobsBlock onChange={() => void refresh()} />
        <label className="au-search">
          <LineIcon name="search" />
          <input aria-label={t('auditPage.search')} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder={t('auditPage.searchPlaceholder')} type="search" value={search} />
        </label>
        <select aria-label={t('auditPage.actor')} onChange={(e) => { setActorFilter(e.target.value); setPage(1); }} value={actorFilter}>
          <option value="">{t('auditPage.allActors')}</option>
          {filterOptions.actors.map((actor) => <option key={actor.id} value={actor.id}>{actor.name}</option>)}
        </select>
        <ActionFilter action={actionFilter} actions={filterOptions.actions} onPick={(action, targetType) => { setActionFilter(action); setTargetTypeFilter(targetType); setPage(1); }} targetType={targetTypeFilter} targetTypes={filterOptions.targetTypes} />
        <div className="au-row">
          <div aria-label={t('auditPage.period')} className="au-seg" role="group">
            {(['7', '30', 'all'] as const).map((value) => (
              <button aria-pressed={period === value} key={value} onClick={() => { setPeriod(value); setPage(1); }} type="button">{t(value === 'all' ? 'auditPage.periodAll' : value === '7' ? 'auditPage.period7' : 'auditPage.period30')}</button>
            ))}
          </div>
        </div>
        {exportState === 'error' ? <p className="rp-note rp-note--error" role="alert">{t('auditPage.exportError')}</p> : null}

        {entries.length ? (
          <>
            <div aria-label={t('admin.auditLog.title', 'Audit log')} className="au-table" role="region" tabIndex={0}>
              <table>
                <thead>
                  <tr>
                    <th scope="col">{t('admin.auditLog.columns.timestamp', 'When')}</th>
                    <th scope="col">{t('auditPage.actor')}</th>
                    <th scope="col">{t('admin.auditLog.columns.action', 'Action')}</th>
                    <th scope="col">{t('auditPage.object')}</th>
                    <th scope="col">{t('auditPage.ip')}</th>
                  </tr>
                </thead>
                <tbody>
                  {entries.map((row) => (
                    <tr key={row.id} title={row.summary}>
                      <td>{when(row.createdAt)}</td>
                      <td><span className="au-who">{row.actor ? <Avatar decorative firstName={row.actor.firstName} lastName={row.actor.lastName} size="sm" /> : null}<b>{getActorLabel(row, t)}</b></span></td>
                      <td>{getActionLabel(row.action, t)}</td>
                      <td>{row.targetName ?? <small>{row.summary}</small>}</td>
                      <td><code>{row.ipMasked ?? '—'}</code></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="au-shown">{t('auditPage.shown', { shown: entries.length, total })}</p>
          </>
        ) : <p className="au-shown" role="status">{t('admin.auditLog.empty', 'No audit events match these filters.')}</p>}

        <Pagination nextLabel={t('people.users.next')} prevLabel={t('people.users.prev')} page={page} pageSize={pageSize} total={total} onPage={setPage} label={t('admin.auditLog.paginationLabel', 'Audit log pages')} />
      </div>
    </AdminPageLayout>
  );
}
