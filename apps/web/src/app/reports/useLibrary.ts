import { useCallback, useEffect, useState } from 'react';

import { listReportHistory, listSavedReports, listSchedules, listTemplates, type ReportRunItem, type ReportScheduleItem, type SavedReport, type TemplateInfo } from '../../shared/api/reportLibrary.js';

/** One list of the library: its rows (null while the first read runs), whether the read failed and how to read it again. */
function useList<T>(load: () => Promise<T[]>, enabled: boolean, key: string) {
  const [items, setItems] = useState<T[] | null>(null);
  const [failed, setFailed] = useState(false);
  const reload = useCallback(() => {
    if (!enabled) return Promise.resolve();
    return load().then((value) => { setItems(value); setFailed(false); }).catch(() => setFailed(true));
    // `key` stands for what `load` depends on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, key]);
  useEffect(() => { void reload(); }, [reload]);
  return { items, setItems, failed, reload };
}

/** Ready reports, saved ones, timetables and history (all for administrators). */
export function useLibrary(lang: string, enabled: boolean) {
  const templates = useList<TemplateInfo>(() => listTemplates(lang), enabled, lang);
  const saved = useList<SavedReport>(listSavedReports, enabled, '');
  const schedules = useList<ReportScheduleItem>(listSchedules, enabled, '');
  const history = useList<ReportRunItem>(listReportHistory, enabled, '');
  return { templates, saved, schedules, history };
}

export type Library = ReturnType<typeof useLibrary>;
