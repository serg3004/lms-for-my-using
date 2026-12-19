import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { listDepartments } from '../../shared/api/departments.js';
import {
  createSavedReport,
  exportReport,
  listTemplates,
  runReport,
  type ReportConfig,
  type ReportTable,
  type TemplateInfo,
} from '../../shared/api/reportLibrary.js';
import { Button, Dialog, EmptyState, Menu, PageState, TableWrap } from '../../shared/ui.js';
import { useAsyncData } from '../../shared/useAsyncData.js';
import { saveReportFile } from './download.js';
import { periodProblem } from './model.js';
import { PeriodSelect } from './PeriodSelect.js';
import { ScheduleDialog } from './ScheduleDialog.js';

type Request = { kind: string; config: ReportConfig };
type Props = { request: Request | null; onRequestHandled: () => void };

/** Stage 27.12: the library of ready reports (14 templates). A template opens with a period, a department and columns, shows a preview and can be downloaded, saved or scheduled. */
export function TemplatesTab({ request, onRequestHandled }: Props) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? i18n.language ?? 'en').slice(0, 2);
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState<Request | null>(null);

  const { state } = useAsyncData<TemplateInfo[]>(() => listTemplates(lang), [lang], {
    unauthenticated: t('admin.reportsPage.sessionExpired', 'Your session expired. Sign in again.'),
    error: t('admin.reportsPage.templatesError', 'Unable to load the report templates.'),
  });

  useEffect(() => {
    if (request) { setOpen(request); onRequestHandled(); }
  }, [request, onRequestHandled]);

  const groups = useMemo(() => {
    if (state.status !== 'loaded') return [];
    const needle = search.trim().toLowerCase();
    const found = state.data.filter((item) => !needle || `${item.title} ${item.description}`.toLowerCase().includes(needle));
    const map = new Map<string, { label: string; items: TemplateInfo[] }>();
    for (const item of found) {
      const group = map.get(item.area) ?? { label: item.areaLabel, items: [] };
      group.items.push(item);
      map.set(item.area, group);
    }
    return [...map.values()];
  }, [state, search]);

  if (state.status === 'loading') return <PageState message={t('admin.reportsPage.loading', 'Building the report...')} variant="loading" />;
  if (state.status !== 'loaded') return <PageState message={state.message} title={t('admin.reportsPage.title', 'Reports')} variant="error" />;
  const template = open ? state.data.find((item) => item.id === open.kind) : undefined;

  return (
    <div className="rp-templates">
      <label className="rp-field rp-search">
        <span>{t('admin.reportsPage.search', 'Search')}</span>
        <input onChange={(event) => setSearch(event.target.value)} placeholder={t('admin.reportsPage.templateSearch', 'Name of a report')} type="search" value={search} />
      </label>
      {groups.length === 0 ? (
        <EmptyState message={t('admin.reportsPage.templatesEmptyMessage', 'Try another word.')} title={t('admin.reportsPage.templatesEmpty', 'No such report')} />
      ) : groups.map((group) => (
        <section className="rp-group" key={group.label}>
          <h2>{group.label}</h2>
          <ul className="rp-cards">
            {group.items.map((item) => (
              <li className="rp-card" key={item.id}>
                <b>{item.title}</b>
                <p>{item.description}</p>
                <Button onClick={() => setOpen({ kind: item.id, config: { period: '90' } })} size="sm" variant="secondary">{t('admin.reportsPage.open', 'Open')}</Button>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {open && template && <TemplateDialog key={open.kind} lang={lang} onClose={() => setOpen(null)} request={open} template={template} />}
    </div>
  );
}

function TemplateDialog({ template, request, lang, onClose }: { template: TemplateInfo; request: Request; lang: string; onClose: () => void }) {
  const { t } = useTranslation();
  const id = useId();
  const nameRef = useRef<HTMLInputElement>(null);
  const [config, setConfig] = useState<ReportConfig>(request.config);
  const [departments, setDepartments] = useState<Array<{ id: string; name: string }>>([]);
  const [table, setTable] = useState<ReportTable | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [scheduling, setScheduling] = useState(false);
  const problem = periodProblem(config);
  const pickedKeys = config.columns ?? template.columns.filter((column) => column.defaultOn).map((column) => column.key);
  const effective: ReportConfig = { ...config, columns: pickedKeys };
  const key = JSON.stringify(effective);

  useEffect(() => {
    listDepartments({ pageSize: 200, status: 'active' }).then((result) => setDepartments(result.items.map((item) => ({ id: item.id, name: item.name })))).catch(() => undefined);
  }, []);

  useEffect(() => {
    if (problem) { setTable(null); return undefined; }
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    runReport(template.id, effective, lang, controller.signal)
      .then((result) => { if (!controller.signal.aborted) setTable(result); })
      .catch(() => { if (!controller.signal.aborted) { setTable(null); setError(t('admin.reportsPage.runError', 'Unable to build the report.')); } })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
    // `key` stands for the whole config.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, template.id, lang]);

  async function download(format: 'csv' | 'xlsx') {
    setError(null);
    try {
      const file = await exportReport(template.id, effective, format, lang);
      await saveReportFile(file, format);
      setNotice(t('admin.reportsPage.exported', 'The file is ready: {{count}} rows.', { count: file.rowCount }));
    } catch {
      setError(t('admin.reportsPage.exportError', 'Unable to make the file. Narrow the period or the filters and try again.'));
    }
  }

  async function save() {
    const name = nameRef.current?.value.trim() ?? '';
    if (!name || saving) return;
    setSaving(true);
    try {
      await createSavedReport(name, template.id, effective);
      setNotice(t('admin.reportsPage.saved', 'The view is saved. Find it on the «Saved» tab.'));
    } catch {
      setError(t('admin.reportsPage.saveError', 'Unable to save the view.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog className="rp-dialog" labelledBy={`${id}-title`} onClose={onClose} open>
      <div className="rp-dialog__head">
        <div>
          <h2 id={`${id}-title`}>{template.title}</h2>
          <p className="rp-muted">{template.description}</p>
        </div>
        <Button onClick={onClose} variant="ghost">{t('common.close', 'Close')}</Button>
      </div>
      <div className="rp-filters">
        <PeriodSelect config={config} onChange={setConfig} />
        <label className="rp-field">
          <span>{t('admin.reportsPage.filter.department', 'Department')}</span>
          <select onChange={(event) => setConfig({ ...config, departmentId: event.target.value || undefined })} value={config.departmentId ?? ''}>
            <option value="">{t('admin.reportsPage.allDepartments', 'All departments')}</option>
            {departments.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>
        <Menu buttonClassName="ds-button ds-button--secondary ds-button--sm" label={t('admin.reportsPage.columns', 'Columns')}>
          {template.columns.map((column) => (
            <label className="rp-check" key={column.key} role="menuitem">
              <input checked={pickedKeys.includes(column.key)} onChange={() => setConfig({ ...config, columns: pickedKeys.includes(column.key) ? pickedKeys.filter((item) => item !== column.key) : [...pickedKeys, column.key] })} type="checkbox" />
              {column.label}
            </label>
          ))}
        </Menu>
      </div>
      <div className="rp-actions">
        <Menu buttonClassName="ds-button ds-button--secondary ds-button--sm" label={t('admin.reportsPage.export', 'Export')}>
          <button onClick={() => void download('csv')} role="menuitem" type="button">CSV</button>
          <button onClick={() => void download('xlsx')} role="menuitem" type="button">Excel (.xlsx)</button>
        </Menu>
        <Button onClick={() => setScheduling(true)} size="sm" variant="secondary">{t('admin.reportsPage.schedule', 'Send on schedule')}</Button>
        <span className="rp-save">
          <input aria-label={t('admin.reportsPage.name', 'Name')} maxLength={120} placeholder={t('admin.reportsPage.name', 'Name')} ref={nameRef} type="text" />
          <Button disabled={saving} onClick={() => void save()} size="sm" variant="secondary">{t('admin.reportsPage.saveView', 'Save view')}</Button>
        </span>
      </div>
      {notice && <p className="rp-note rp-note--ok" role="status">{notice}</p>}
      {error && <p className="rp-note rp-note--error" role="alert">{error}</p>}
      {problem && <p className="rp-note rp-note--error" role="alert">{problem === 'order' ? t('admin.reportsPage.periodOrder', 'The start day is after the end day.') : t('admin.reportsPage.periodIncomplete', 'Choose both days.')}</p>}
      {loading && <p className="rp-muted" role="status">{t('admin.reportsPage.loading', 'Building the report...')}</p>}
      {table && !loading && (
        <>
          {table.truncated && <p className="rp-note" role="status">{t('admin.reportsPage.previewTruncated', 'Only the first rows are shown. The file holds all of them (up to 5000).')}</p>}
          {table.rows.length === 0 ? (
            <EmptyState message={t('admin.reportsPage.emptyMessage', 'Change the period or the filters.')} title={t('admin.reportsPage.emptyTitle', 'No data for this view')} />
          ) : (
            <TableWrap>
              <table className="rp-table">
                <thead><tr>{table.head.map((cell) => <th key={cell} scope="col">{cell}</th>)}</tr></thead>
                <tbody>{table.rows.slice(0, 50).map((row, index) => <tr key={index}>{row.map((cell, column) => <td key={column}>{cell}</td>)}</tr>)}</tbody>
              </table>
            </TableWrap>
          )}
        </>
      )}
      {scheduling && (
        <ScheduleDialog
          config={effective}
          defaultName={template.title}
          kind={template.id}
          onClose={() => setScheduling(false)}
          onDone={() => { setScheduling(false); setNotice(t('admin.reportsPage.scheduled', 'The schedule is created. See it on the «Schedule» tab.')); }}
        />
      )}
    </Dialog>
  );
}
