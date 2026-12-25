import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  deleteSavedReport,
  deleteSchedule,
  exportReport,
  listReportHistory,
  listSavedReports,
  listSchedules,
  runScheduleNow,
  updateSavedReport,
  updateSchedule,
  type ReportConfig,
  type ReportRunItem,
  type ReportScheduleItem,
  type SavedReport,
} from '../../shared/api/reportLibrary.js';
import { formatDate } from '../../shared/formatDate.js';
import { Button, EmptyState, MoreMenu, PageState, TableWrap } from '../../shared/ui.js';
import { useAsyncData } from '../../shared/useAsyncData.js';
import { useSaveThenRefresh } from '../../shared/useSaveThenRefresh.js';
import { saveReportFile } from './download.js';
import { ScheduleDialog } from './ScheduleDialog.js';

const messages = (t: (key: string, fallback: string) => string) => ({
  unauthenticated: t('admin.reportsPage.sessionExpired', 'Your session expired. Sign in again.'),
  error: t('admin.reportsPage.listError', 'Unable to load the list.'),
});

function useLang() {
  const { i18n } = useTranslation();
  return (i18n.resolvedLanguage ?? i18n.language ?? 'en').slice(0, 2);
}

/** «Saved»: views of the analysis and templates with their settings, owned by the administrator who saved them. */
export function SavedTab({ onOpen }: { onOpen: (item: SavedReport) => void }) {
  const { t } = useTranslation();
  const lang = useLang();
  const { state, reload } = useAsyncData(() => listSavedReports(), [], messages(t));
  const [notice, setNotice] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [scheduling, setScheduling] = useState<SavedReport | null>(null);

  if (state.status === 'loading') return <PageState message={t('admin.reportsPage.loading', 'Building the report...')} variant="loading" />;
  if (state.status !== 'loaded') return <PageState message={state.message} title={t('admin.reportsPage.title', 'Reports')} variant="error" />;
  if (state.data.length === 0) return <EmptyState message={t('admin.reportsPage.savedEmptyMessage', 'Save a view on the «Progress» tab or a ready report: it will appear here.')} title={t('admin.reportsPage.savedEmpty', 'Nothing saved yet')} />;

  async function download(item: SavedReport, format: 'csv' | 'xlsx') {
    try {
      const file = await exportReport(item.kind, item.config, format, lang);
      await saveReportFile(file, format);
    } catch {
      setNotice(t('admin.reportsPage.exportError', 'Unable to make the file. Narrow the period or the filters and try again.'));
    }
  }

  async function rename(item: SavedReport) {
    const next = name.trim();
    setRenaming(null);
    if (!next || next === item.name) return;
    await updateSavedReport(item.id, { name: next });
    await reload();
  }

  return (
    <div>
      {notice && <p className="rp-note rp-note--error" role="alert">{notice}</p>}
      <TableWrap>
        <table className="rp-table">
          <thead><tr>
            <th scope="col">{t('admin.reportsPage.name', 'Name')}</th>
            <th scope="col">{t('admin.reportsPage.kind', 'Report')}</th>
            <th scope="col">{t('admin.reportsPage.updated', 'Changed')}</th>
            <th scope="col"><span className="rp-sr">{t('admin.reportsPage.actions', 'Actions')}</span></th>
          </tr></thead>
          <tbody>
            {state.data.map((item) => (
              <tr key={item.id}>
                <td>
                  {renaming === item.id
                    ? <input aria-label={t('admin.reportsPage.name', 'Name')} autoFocus onBlur={() => void rename(item)} onChange={(event) => setName(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') void rename(item); if (event.key === 'Escape') setRenaming(null); }} value={name} />
                    : <button className="rp-link" onClick={() => onOpen(item)} type="button">{item.name}</button>}
                </td>
                <td>{item.kind === 'progress' ? t('admin.reportsPage.kindProgress', 'Progress analysis') : t('admin.reportsPage.kindTemplate', 'Ready report')}</td>
                <td>{formatDate(item.updatedAt, lang)}</td>
                <td>
                  <MoreMenu label={t('admin.reportsPage.actionsFor', 'Actions: {{name}}', { name: item.name })}>
                    <button onClick={() => onOpen(item)} role="menuitem" type="button">{t('admin.reportsPage.open', 'Open')}</button>
                    <button onClick={() => void download(item, 'csv')} role="menuitem" type="button">{t('admin.reportsPage.downloadCsv', 'Download CSV')}</button>
                    <button onClick={() => void download(item, 'xlsx')} role="menuitem" type="button">{t('admin.reportsPage.downloadXlsx', 'Download Excel')}</button>
                    <button onClick={() => setScheduling(item)} role="menuitem" type="button">{t('admin.reportsPage.schedule', 'Send on schedule')}</button>
                    <button onClick={() => { setName(item.name); setRenaming(item.id); }} role="menuitem" type="button">{t('admin.reportsPage.rename', 'Rename')}</button>
                    <button onClick={() => void deleteSavedReport(item.id).then(reload)} role="menuitem" type="button">{t('admin.reportsPage.delete', 'Delete')}</button>
                  </MoreMenu>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableWrap>
      {scheduling && <ScheduleDialog config={scheduling.config as ReportConfig} defaultName={scheduling.name} kind={scheduling.kind} onClose={() => setScheduling(null)} onDone={() => setScheduling(null)} />}
    </div>
  );
}

/** «Schedule»: reports made automatically, with the people who get the notification. */
export function SchedulesTab() {
  const { t } = useTranslation();
  const lang = useLang();
  const { state, reload, refresh, mutate } = useAsyncData(() => listSchedules(), [], messages(t));
  const [editing, setEditing] = useState<ReportScheduleItem | null>(null);
  const [notice, setNotice] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const saveSwitch = useSaveThenRefresh(refresh);

  if (state.status === 'loading') return <PageState message={t('admin.reportsPage.loading', 'Building the report...')} variant="loading" />;
  if (state.status !== 'loaded') return <PageState message={state.message} title={t('admin.reportsPage.title', 'Reports')} variant="error" />;
  if (state.data.length === 0) return <EmptyState message={t('admin.reportsPage.schedulesEmptyMessage', 'Open a report and press «Send on schedule».')} title={t('admin.reportsPage.schedulesEmpty', 'No schedules yet')} />;

  /** The switch moves at once; when the server refuses, the list is read again and shows the truth. */
  async function toggle(item: ReportScheduleItem) {
    const enabled = !item.enabled;
    mutate((items) => items.map((entry) => (entry.id === item.id ? { ...entry, enabled } : entry)));
    await saveSwitch(() => updateSchedule(item.id, { enabled }), () => setNotice({ tone: 'error', text: t('admin.reportsPage.scheduleError', 'Unable to save the schedule.') }));
  }

  async function runNow(item: ReportScheduleItem) {
    try {
      const result = await runScheduleNow(item.id, lang);
      setNotice({ tone: 'ok', text: t('admin.reportsPage.ranNow', 'Done: {{count}} rows. The notification is sent; see the «History» tab.', { count: result.rowCount }) });
      await reload();
    } catch {
      setNotice({ tone: 'error', text: t('admin.reportsPage.runNowError', 'Unable to run the schedule.') });
    }
  }

  return (
    <div>
      {notice && <p className={`rp-note rp-note--${notice.tone}`} role={notice.tone === 'error' ? 'alert' : 'status'}>{notice.text}</p>}
      <TableWrap>
        <table className="rp-table">
          <thead><tr>
            <th scope="col">{t('admin.reportsPage.name', 'Name')}</th>
            <th scope="col">{t('admin.reportsPage.frequency', 'How often')}</th>
            <th scope="col">{t('admin.reportsPage.recipients', 'Who gets the notification')}</th>
            <th scope="col">{t('admin.reportsPage.nextRun', 'Next run')}</th>
            <th scope="col">{t('admin.reportsPage.lastRun', 'Last run')}</th>
            <th scope="col">{t('admin.reportsPage.on', 'On')}</th>
            <th scope="col"><span className="rp-sr">{t('admin.reportsPage.actions', 'Actions')}</span></th>
          </tr></thead>
          <tbody>
            {state.data.map((item) => (
              <tr key={item.id}>
                <td>{item.name}</td>
                <td>{t(`admin.reportsPage.frequencyOption.${item.frequency}`, item.frequency)} · {item.format === 'xlsx' ? 'Excel' : 'CSV'}</td>
                <td>{item.recipients.map((person) => person.name).join(', ') || '—'}</td>
                <td>{item.enabled ? formatDate(item.nextRunAt, lang) : '—'}</td>
                <td>{item.lastRunAt ? formatDate(item.lastRunAt, lang) : '—'}</td>
                <td>
                  <input aria-label={t('admin.reportsPage.enabledFor', 'Schedule is on: {{name}}', { name: item.name })} checked={item.enabled} onChange={() => void toggle(item)} type="checkbox" />
                </td>
                <td>
                  <MoreMenu label={t('admin.reportsPage.actionsFor', 'Actions: {{name}}', { name: item.name })}>
                    <button onClick={() => void runNow(item)} role="menuitem" type="button">{t('admin.reportsPage.runNow', 'Run now')}</button>
                    <button onClick={() => setEditing(item)} role="menuitem" type="button">{t('admin.reportsPage.edit', 'Edit')}</button>
                    <button onClick={() => void deleteSchedule(item.id).then(reload)} role="menuitem" type="button">{t('admin.reportsPage.delete', 'Delete')}</button>
                  </MoreMenu>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableWrap>
      {editing && <ScheduleDialog config={editing.config} kind={editing.kind} onClose={() => setEditing(null)} onDone={() => { setEditing(null); void reload(); }} schedule={editing} />}
    </div>
  );
}

/** «History»: the last made reports; the file is made again from the stored settings. */
export function HistoryTab() {
  const { t } = useTranslation();
  const lang = useLang();
  const { state } = useAsyncData(() => listReportHistory(), [], messages(t));
  const [notice, setNotice] = useState<string | null>(null);

  if (state.status === 'loading') return <PageState message={t('admin.reportsPage.loading', 'Building the report...')} variant="loading" />;
  if (state.status !== 'loaded') return <PageState message={state.message} title={t('admin.reportsPage.title', 'Reports')} variant="error" />;
  if (state.data.length === 0) return <EmptyState message={t('admin.reportsPage.historyEmptyMessage', 'Made and scheduled reports will appear here.')} title={t('admin.reportsPage.historyEmpty', 'No reports yet')} />;

  async function again(item: ReportRunItem, format: 'csv' | 'xlsx') {
    try {
      const file = await exportReport(item.kind, item.config, format, lang);
      await saveReportFile(file, format);
    } catch {
      setNotice(t('admin.reportsPage.exportError', 'Unable to make the file. Narrow the period or the filters and try again.'));
    }
  }

  return (
    <div>
      {notice && <p className="rp-note rp-note--error" role="alert">{notice}</p>}
      <TableWrap>
        <table className="rp-table">
          <thead><tr>
            <th scope="col">{t('admin.reportsPage.when', 'When')}</th>
            <th scope="col">{t('admin.reportsPage.name', 'Name')}</th>
            <th scope="col">{t('admin.reportsPage.rows', 'Rows')}</th>
            <th scope="col">{t('admin.reportsPage.how', 'How')}</th>
            <th scope="col">{t('admin.reportsPage.by', 'Who')}</th>
            <th scope="col"><span className="rp-sr">{t('admin.reportsPage.actions', 'Actions')}</span></th>
          </tr></thead>
          <tbody>
            {state.data.map((item) => (
              <tr key={item.id}>
                <td>{formatDate(item.at, lang)}</td>
                <td>{item.name}</td>
                <td className="rp-num">{item.rowCount}</td>
                <td>{item.trigger === 'schedule' ? t('admin.reportsPage.bySchedule', 'On schedule') : t('admin.reportsPage.manual', 'By hand')}</td>
                <td>{item.by ?? '—'}</td>
                <td>
                  <Button onClick={() => void again(item, item.format === 'csv' ? 'csv' : 'xlsx')} size="sm" variant="secondary">{t('admin.reportsPage.download', 'Download')}</Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableWrap>
    </div>
  );
}
