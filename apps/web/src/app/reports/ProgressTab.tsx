import { useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  createSavedReport,
  exportReport,
  getProgress,
  PROGRESS_DIMENSIONS,
  PROGRESS_STATES,
  type ProgressDimension,
  type ProgressResponse,
  type ProgressRow,
  type ReportConfig,
  type SortKey,
} from '../../shared/api/reportLibrary.js';
import { FilterChips, type FilterDefinition } from '../../shared/filterChips.js';
import { Button, Dialog, EmptyState, Menu, PageState, Pagination, StatCard, Tabs, TableWrap } from '../../shared/ui.js';
import { useAsyncData } from '../../shared/useAsyncData.js';
import { saveReportFile } from './download.js';
import { activeFilters, clearFilters, filterValue, periodProblem, setFilter, share, withDimension, type FilterKey } from './model.js';
import { PeriodSelect } from './PeriodSelect.js';
import { ScheduleDialog } from './ScheduleDialog.js';

const PAGE_SIZE = 25;
const DIMENSION_FALLBACK: Record<ProgressDimension, string> = { users: 'Employees', departments: 'Departments', groups: 'Groups', courses: 'Courses', tests: 'Tests' };
const STATE_FALLBACK = { passed: 'Passed', failed: 'Failed', inProgress: 'In progress', notStarted: 'Not started', overdue: 'Overdue' } as const;
const NUMBER_COLUMNS = new Set(['assigned', 'passed', 'failed', 'inProgress', 'notStarted', 'overdue', 'percent', 'avgScore']);

type Props = { config: ReportConfig; onConfig: (config: ReportConfig) => void };

/** The ring «Обученность»: the share of passed among all assigned. */
function Ring({ percent, label }: { percent: number; label: string }) {
  const radius = 42;
  const length = 2 * Math.PI * radius;
  return (
    <svg aria-label={`${label}: ${percent}%`} className="rp-ring" role="img" viewBox="0 0 100 100">
      <circle className="rp-ring__track" cx="50" cy="50" fill="none" r={radius} strokeWidth="10" />
      <circle className="rp-ring__value" cx="50" cy="50" fill="none" r={radius} strokeDasharray={`${(percent / 100) * length} ${length}`} strokeLinecap="round" strokeWidth="10" transform="rotate(-90 50 50)" />
      <text className="rp-ring__text" dominantBaseline="central" textAnchor="middle" x="50" y="50">{percent}%</text>
    </svg>
  );
}

/** Stage 27.12: slices of progress (employees, departments, groups, courses, tests) with filters, period, columns, export, saved view and schedule. */
export function ProgressTab({ config, onConfig }: Props) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? i18n.language ?? 'en').slice(0, 2);
  const nameId = useId();
  const [page, setPage] = useState(1);
  const [picked, setPicked] = useState<string[] | null>(null);
  const [notice, setNotice] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const [saveOpen, setSaveOpen] = useState(false);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const dimension = config.dimension ?? 'users';
  const problem = periodProblem(config);
  const configKey = JSON.stringify(config);

  const { state } = useAsyncData<ProgressResponse | null>(
    (signal) => (problem ? Promise.resolve(null) : getProgress(config, page, PAGE_SIZE, lang, signal)),
    [configKey, page, lang],
    {
      unauthenticated: t('admin.reportsPage.sessionExpired', 'Your session expired. Sign in again.'),
      error: t('admin.reportsPage.loadError', 'Unable to build the report.'),
    },
  );

  const update = (next: ReportConfig) => { setPage(1); onConfig(next); };
  const data = state.status === 'loaded' ? state.data : null;
  const pickedKeys = picked ?? config.columns ?? data?.columns.filter((column) => column.defaultOn).map((column) => column.key) ?? [];
  const columns = data?.columns.filter((column) => column.key === 'name' || pickedKeys.includes(column.key)) ?? [];

  const filters: FilterDefinition[] = [
    { key: 'departmentId', label: t('admin.reportsPage.filter.department', 'Department'), options: (data?.filterOptions.departments ?? []).map((item) => ({ value: item.id, label: item.name })) },
    { key: 'groupId', label: t('admin.reportsPage.filter.group', 'Group'), options: (data?.filterOptions.groups ?? []).map((item) => ({ value: item.id, label: item.name })) },
    { key: 'courseId', label: t('admin.reportsPage.filter.course', 'Course'), options: (data?.courseOptions ?? []).map((item) => ({ value: item.id, label: item.title })) },
    { key: 'state', label: t('admin.reportsPage.filter.state', 'Result'), options: PROGRESS_STATES.map((item) => ({ value: item, label: t(`admin.reportsPage.state.${item}`, STATE_FALLBACK[item]) })) },
  ];
  const [shown, setShown] = useState<string[]>([]);
  const active = [...new Set([...activeFilters(config), ...shown])];
  const values = Object.fromEntries((['departmentId', 'groupId', 'courseId', 'state'] as FilterKey[]).map((key) => [key, filterValue(config, key)]));

  function sortBy(key: SortKey) {
    update({ ...config, sort: key, direction: config.sort === key && config.direction !== 'asc' ? 'asc' : 'desc' });
  }

  async function download(format: 'csv' | 'xlsx') {
    if (busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const file = await exportReport('progress', { ...config, dimension, columns: columns.map((column) => column.key) }, format, lang);
      await saveReportFile(file, format);
      setNotice({ tone: 'ok', text: t('admin.reportsPage.exported', 'The file is ready: {{count}} rows.', { count: file.rowCount }) });
    } catch {
      setNotice({ tone: 'error', text: t('admin.reportsPage.exportError', 'Unable to make the file. Narrow the period or the filters and try again.') });
    } finally {
      setBusy(false);
    }
  }

  async function saveView() {
    const name = nameRef.current?.value.trim() ?? '';
    if (!name || busy) return;
    setBusy(true);
    try {
      await createSavedReport(name, 'progress', { ...config, dimension, columns: columns.map((column) => column.key) });
      setSaveOpen(false);
      setNotice({ tone: 'ok', text: t('admin.reportsPage.saved', 'The view is saved. Find it on the «Saved» tab.') });
    } catch {
      setNotice({ tone: 'error', text: t('admin.reportsPage.saveError', 'Unable to save the view.') });
    } finally {
      setBusy(false);
    }
  }

  const cell = (row: ProgressRow, key: string): string => {
    if (key === 'name') return row.name;
    if (key === 'percent') return `${row.percent}%`;
    if (key === 'avgScore') return row.avgScore === null ? '—' : String(row.avgScore);
    if (NUMBER_COLUMNS.has(key)) return String(row[key as keyof ProgressRow] ?? 0);
    return String(row[key as 'department' | 'position' | 'group'] ?? '—');
  };

  return (
    <div className="rp-progress">
      <div className="rp-bar">
        <Tabs
          idPrefix="rp-dimension"
          label={t('admin.reportsPage.dimensionLabel', 'Slice')}
          onChange={(key) => { setPicked(null); update(withDimension(config, key as ProgressDimension)); }}
          tabs={PROGRESS_DIMENSIONS.map((key) => ({ key, label: t(`admin.reportsPage.dimension.${key}`, DIMENSION_FALLBACK[key]) }))}
          value={dimension}
        />
      </div>

      <FilterChips
        active={active}
        extra={(
          <>
            <PeriodSelect config={config} onChange={update} />
            <label className="rp-field">
              <span>{t('admin.reportsPage.search', 'Search')}</span>
              <input onChange={(event) => update({ ...config, search: event.target.value || undefined })} placeholder={t('admin.reportsPage.searchPlaceholder', 'Name')} type="search" value={config.search ?? ''} />
            </label>
          </>
        )}
        filters={filters}
        onAdd={(key) => setShown((current) => [...current, key])}
        onChange={(key, value) => update(setFilter(config, key as FilterKey, value))}
        onClear={() => { setShown([]); update(clearFilters(config)); }}
        onRemove={(key) => { setShown((current) => current.filter((item) => item !== key)); update(setFilter(config, key as FilterKey, '')); }}
        values={values}
      />

      <div className="rp-actions">
        <Menu buttonClassName="ds-button ds-button--secondary ds-button--sm" label={t('admin.reportsPage.export', 'Export')}>
          <button onClick={() => void download('csv')} role="menuitem" type="button">CSV</button>
          <button onClick={() => void download('xlsx')} role="menuitem" type="button">Excel (.xlsx)</button>
        </Menu>
        <Button onClick={() => setSaveOpen(true)} size="sm" variant="secondary">{t('admin.reportsPage.saveView', 'Save view')}</Button>
        <Button onClick={() => setScheduleOpen(true)} size="sm" variant="secondary">{t('admin.reportsPage.schedule', 'Send on schedule')}</Button>
        {data && (
          <Menu buttonClassName="ds-button ds-button--secondary ds-button--sm" label={t('admin.reportsPage.columns', 'Columns')}>
            {data.columns.map((column) => (
              <label className="rp-check" key={column.key} role="menuitem">
                <input checked={column.key === 'name' || pickedKeys.includes(column.key)} disabled={column.key === 'name'} onChange={() => setPicked(pickedKeys.includes(column.key) ? pickedKeys.filter((key) => key !== column.key) : [...pickedKeys, column.key])} type="checkbox" />
                {column.label}
              </label>
            ))}
          </Menu>
        )}
      </div>

      {notice && <p className={`rp-note rp-note--${notice.tone}`} role={notice.tone === 'error' ? 'alert' : 'status'}>{notice.text}</p>}
      {problem && <p className="rp-note rp-note--error" role="alert">{problem === 'order' ? t('admin.reportsPage.periodOrder', 'The start day is after the end day.') : t('admin.reportsPage.periodIncomplete', 'Choose both days.')}</p>}

      {state.status === 'loading' && !problem && <PageState message={t('admin.reportsPage.loading', 'Building the report...')} variant="loading" />}
      {state.status === 'error' || state.status === 'unauthenticated' ? <PageState message={state.message} title={t('admin.reportsPage.title', 'Reports')} variant="error" /> : null}

      {data && (
        <>
          {data.truncated && <p className="rp-note" role="status">{t('admin.reportsPage.truncated', 'There is too much data: only the first 5000 records are counted. Narrow the period or add a filter.')}</p>}
          <div className="rp-kpi">
            <div className="rp-kpi__ring">
              <Ring label={t('admin.reportsPage.trained', 'Trained')} percent={data.kpi.percent} />
              <div>
                <b>{t('admin.reportsPage.trained', 'Trained')}</b>
                <small>{t('admin.reportsPage.ofAssigned', '{{passed}} of {{assigned}} assigned', { passed: data.kpi.passed, assigned: data.kpi.assigned })}</small>
              </div>
            </div>
            <div className="rp-kpi__tiles">
              {PROGRESS_STATES.map((key) => (
                <StatCard key={key} label={t(`admin.reportsPage.state.${key}`, STATE_FALLBACK[key])} trend={`${share(data.kpi[key], data.kpi.assigned)}%`} value={data.kpi[key]} />
              ))}
            </div>
          </div>

          {data.rows.length === 0 ? (
            <EmptyState message={t('admin.reportsPage.emptyMessage', 'Change the period or the filters.')} title={t('admin.reportsPage.emptyTitle', 'No data for this view')} />
          ) : (
            <>
              <TableWrap>
                <table className="rp-table">
                  <caption className="rp-sr">{t(`admin.reportsPage.dimension.${dimension}`, DIMENSION_FALLBACK[dimension])}</caption>
                  <thead>
                    <tr>
                      {columns.map((column) => {
                        const sortable = column.key === 'name' || NUMBER_COLUMNS.has(column.key);
                        const sorted = (config.sort ?? 'name') === column.key;
                        return (
                          <th aria-sort={sorted ? (config.direction === 'asc' ? 'ascending' : 'descending') : undefined} key={column.key} scope="col">
                            {sortable ? <button onClick={() => sortBy(column.key as SortKey)} type="button">{column.label}{sorted ? (config.direction === 'asc' ? ' ▲' : ' ▼') : ''}</button> : column.label}
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                  <tbody>
                    {data.rows.map((row) => (
                      <tr key={row.id}>
                        {columns.map((column) => <td className={NUMBER_COLUMNS.has(column.key) ? 'rp-num' : undefined} key={column.key}>{cell(row, column.key)}</td>)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableWrap>
              <Pagination label={t('admin.reportsPage.pagination', 'Pages')} nextLabel={t('admin.reportsPage.next', 'Next →')} onPage={setPage} page={page} pageSize={PAGE_SIZE} prevLabel={t('admin.reportsPage.prev', '← Prev')} total={data.total} />
            </>
          )}
        </>
      )}

      <Dialog labelledBy={`${nameId}-title`} onClose={() => setSaveOpen(false)} open={saveOpen}>
        <h2 id={`${nameId}-title`}>{t('admin.reportsPage.saveViewTitle', 'Save this view')}</h2>
        <p>{t('admin.reportsPage.saveViewHint', 'The slice, the filters, the period and the columns are remembered. Open it later from the «Saved» tab.')}</p>
        <label className="rp-field">
          <span>{t('admin.reportsPage.name', 'Name')}</span>
          <input maxLength={120} ref={nameRef} type="text" />
        </label>
        <div className="rp-dialog-actions">
          <Button onClick={() => setSaveOpen(false)} variant="ghost">{t('common.cancel', 'Cancel')}</Button>
          <Button disabled={busy} onClick={() => void saveView()}>{t('admin.reportsPage.save', 'Save')}</Button>
        </div>
      </Dialog>

      {scheduleOpen && (
        <ScheduleDialog
          config={{ ...config, dimension, columns: columns.map((column) => column.key) }}
          kind="progress"
          onClose={() => setScheduleOpen(false)}
          onDone={() => { setScheduleOpen(false); setNotice({ tone: 'ok', text: t('admin.reportsPage.scheduled', 'The schedule is created. See it on the «Schedule» tab.') }); }}
        />
      )}
    </div>
  );
}
