import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  createSavedReport,
  deleteSavedReport,
  deleteSchedule,
  exportReport,
  runScheduleNow,
  updateSavedReport,
  updateSchedule,
  type ReportConfig,
  type ReportFormat,
  type ReportRunItem,
  type ReportScheduleItem,
  type SavedReport,
} from '../../shared/api/reportLibrary.js';
import { saveReportFile } from './download.js';
import type { ReportWindow } from './ReportWindows.js';
import type { Library } from './useLibrary.js';

type Notify = (text: string, tone?: 'error') => void;

/** What the page of reports does with the server, each with its message. */
export function useReportActions(library: Library, notify: Notify) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? i18n.language ?? 'en').slice(0, 2);
  const [current, open] = useState<ReportWindow | null>(null);
  const failed = (key: string) => () => notify(t(`admin.reportsPage.${key}`), 'error');

  /** A file of the analysis: made and handed to the browser at once. */
  const download = (kind: string, config: ReportConfig, format: ReportFormat) => exportReport(kind, config, format, lang)
    .then(async (file) => { await saveReportFile(file, format); notify(t('admin.reportsPage.exported', { count: file.rowCount })); await library.history.reload(); })
    .catch(failed('exportError'));

  /** A ready report: made, shown in its window and written into the history. */
  const make = (kind: string, config: ReportConfig, format: ReportFormat) => exportReport(kind, config, format, lang)
    .then(async (file) => { open({ type: 'result', made: { file, config, format } }); await library.history.reload(); })
    .catch(failed('exportError'));

  return {
    current,
    open,
    download,
    make,
    repeat: (item: ReportRunItem) => (item.kind === 'progress' ? download : make)(item.kind, item.config, item.format as ReportFormat),
    saveReport: (name: string, kind: string, config: ReportConfig) => createSavedReport(name, kind, config)
      .then(async () => { notify(t(kind === 'progress' ? 'admin.reportsPage.viewSaved' : 'admin.reportsPage.reportSaved')); await library.saved.reload(); })
      .catch(failed('saveError')),
    rename: (item: SavedReport, name: string) => updateSavedReport(item.id, { name }).then(library.saved.reload).catch(failed('saveError')),
    removeSaved: (item: SavedReport) => deleteSavedReport(item.id).then(async () => { notify(t('admin.reportsPage.deleted')); await library.saved.reload(); }).catch(failed('saveError')),
    toggle: (item: ReportScheduleItem) => {
      library.schedules.setItems((items) => items?.map((entry) => (entry.id === item.id ? { ...entry, enabled: !item.enabled } : entry)) ?? null);
      return updateSchedule(item.id, { enabled: !item.enabled })
        .then(() => notify(t(item.enabled ? 'admin.reportsPage.scheduleOff' : 'admin.reportsPage.scheduleOn')))
        .catch(failed('scheduleError'))
        .then(library.schedules.reload);
    },
    send: (item: ReportScheduleItem) => runScheduleNow(item.id, lang)
      .then(async (result) => { notify(t('admin.reportsPage.ranNow', { count: result.rowCount })); await Promise.all([library.schedules.reload(), library.history.reload()]); })
      .catch(failed('runNowError')),
    removeSchedule: (item: ReportScheduleItem) => deleteSchedule(item.id).then(async () => { notify(t('admin.reportsPage.deleted')); await library.schedules.reload(); }).catch(failed('scheduleError')),
  };
}
