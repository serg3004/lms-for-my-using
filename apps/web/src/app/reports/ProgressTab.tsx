import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { getProgress, PROGRESS_DIMENSIONS, type ProgressDimension, type ProgressResponse, type ReportConfig, type ReportFormat, type SavedReport } from '../../shared/api/reportLibrary.js';
import { Segmented } from '../../shared/learning.js';
import { LineIcon } from '../../shared/lineIcons.js';
import { NameWindow } from '../../shared/nameWindow.js';
import { EmptyState, PageState } from '../../shared/ui.js';
import { useAsyncData } from '../../shared/useAsyncData.js';
import { ColumnsWindow } from './ColumnsWindow.js';
import { DEFAULT_PROGRESS_CONFIG, periodProblem, withDimension, type FilterKey } from './model.js';
import { ProgressKpi } from './ProgressKpi.js';
import { ProgressTable } from './ProgressTable.js';
import { ProgressToolbar } from './ProgressToolbar.js';
import { useKept, useUrlPage, useUrlState } from '../../shared/urlState.js';

const ICONS = { users: 'user', departments: 'sitemap', groups: 'users', courses: 'book', tests: 'task' } as const;

type Views = { items: SavedReport[]; save: (name: string, config: ReportConfig) => void; remove: (item: SavedReport) => void };
type Props = {
  config: ReportConfig;
  onConfig: (config: ReportConfig) => void;
  onExport?: (config: ReportConfig, format: ReportFormat) => void;
  /** Saved views are kept for administrators. */
  views?: Views;
  onReset: () => void;
};

function SavedViews({ views, onOpen }: { views: Views; onOpen: (config: ReportConfig) => void }) {
  const { t } = useTranslation();
  if (views.items.length === 0) return null;
  return (
    <div className="an-views">
      <small>{t('admin.reportsPage.savedViews')}</small>
      {views.items.map((item) => (
        <span key={item.id}>
          <button onClick={() => onOpen(item.config)} type="button">{item.name}</button>
          <button aria-label={t('admin.reportsPage.deleteView', { name: item.name })} onClick={() => views.remove(item)} type="button"><LineIcon name="x" size={14} /></button>
        </span>
      ))}
    </div>
  );
}

function useProgress(config: ReportConfig, page: number, perPage: number) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? i18n.language ?? 'en').slice(0, 2);
  const { state } = useAsyncData<ProgressResponse | null>(
    (signal) => (periodProblem(config) ? Promise.resolve(null) : getProgress(config, page, perPage, lang, signal)),
    [JSON.stringify(config), page, perPage, lang],
    { unauthenticated: t('admin.reportsPage.sessionExpired'), error: t('admin.reportsPage.loadError') },
  );
  return state;
}

/** «Анализ прогресса»: a slice, its filters and period, the numbers and the table. */
export function ProgressTab({ config, onConfig, onExport, views, onReset }: Props) {
  const { t } = useTranslation();
  const [page, setPage] = useUrlPage();
  const [perPageValue, setPerPageValue] = useUrlState('perPage', '20');
  const perPage = Number(perPageValue) || 20;
  const setPerPage = (next: number) => setPerPageValue(String(next));
  const [shown, setShown] = useKept<FilterKey[]>('shownFilters', []);
  const [dialog, setDialog] = useState<'columns' | 'view' | null>(null);
  const dimension = config.dimension ?? 'users';
  const problem = periodProblem(config);
  const state = useProgress(config, page, perPage);
  const data = state.status === 'loaded' ? state.data : null;
  const picked = config.columns ?? data?.columns.filter((column) => column.defaultOn).map((column) => column.key) ?? [];
  const columns = data?.columns.filter((column) => column.key === 'name' || picked.includes(column.key)) ?? [];
  const chosen: ReportConfig = { ...config, dimension, ...(data ? { columns: columns.map((column) => column.key) } : {}) };
  const update = (next: ReportConfig) => { setPage(1); onConfig(next); };

  return (
    <>
      <div className="an-tabs">
        <Segmented
          label={t('admin.reportsPage.dimensionLabel')}
          onChange={(key: ProgressDimension) => update(withDimension(config, key))}
          options={PROGRESS_DIMENSIONS.map((key) => ({ value: key, label: t(`admin.reportsPage.dimension.${key}`), icon: ICONS[key] }))}
          value={dimension}
        />
      </div>
      <ProgressToolbar
        config={config}
        data={data}
        onChange={update}
        onExport={onExport ? (format) => onExport(chosen, format) : undefined}
        onReset={() => { setShown([]); update({ ...DEFAULT_PROGRESS_CONFIG, dimension }); onReset(); }}
        onSaveView={views ? () => setDialog('view') : undefined}
        onShown={setShown}
        shown={shown}
      />
      {views && <SavedViews onOpen={(next) => update({ ...DEFAULT_PROGRESS_CONFIG, ...next })} views={views} />}
      {problem && <p className="an-note" role="alert">{t(problem === 'order' ? 'admin.reportsPage.periodOrder' : 'admin.reportsPage.periodIncomplete')}</p>}
      {state.status === 'loading' && !problem && <PageState message={t('admin.reportsPage.loading')} variant="loading" />}
      {(state.status === 'error' || state.status === 'unauthenticated') && <PageState message={state.message} title={t('admin.reportsPage.title')} variant="error" />}
      {data && <>
        {data.truncated && <p className="an-note" role="status">{t('admin.reportsPage.truncated')}</p>}
        <ProgressKpi
          failed={data.columns.some((column) => column.key === 'failed') ? { shown: picked.includes('failed'), toggle: () => onConfig({ ...config, columns: picked.includes('failed') ? picked.filter((key) => key !== 'failed') : [...picked, 'failed'] }) } : undefined}
          kpi={data.kpi}
        />
        {data.rows.length === 0
          ? <EmptyState message={t('admin.reportsPage.emptyMessage')} title={t('admin.reportsPage.emptyTitle')} />
          : <ProgressTable columns={columns} config={config} data={data} onChange={update} onColumns={() => setDialog('columns')} onPage={setPage} onPerPage={(size) => { setPage(1); setPerPage(size); }} page={page} perPage={perPage} title={t(`admin.reportsPage.dimension.${dimension}`)} />}
      </>}
      {dialog === 'columns' && data && <ColumnsWindow columns={data.columns} onChange={(next) => onConfig({ ...config, columns: next })} onClose={() => setDialog(null)} picked={picked} />}
      {dialog === 'view' && views && (
        <NameWindow
          saveIcon="save"
          hint={t('admin.reportsPage.viewHint')}
          label={t('admin.reportsPage.name')}
          onClose={() => setDialog(null)}
          onSave={(name) => { views.save(name, chosen); setDialog(null); }}
          required={t('admin.reportsPage.viewNameRequired')}
          saveLabel={t('admin.reportsPage.save')}
          title={t('admin.reportsPage.saveView')}
        />
      )}
    </>
  );
}
