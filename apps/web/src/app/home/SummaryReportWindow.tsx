import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { getAdminHome, type AdminHome } from '../../shared/api/adminHome.js';
import { getAllTimeOverview, type OverviewResponse } from '../../shared/api/analytics.js';
import { formatDate } from '../../shared/formatDate.js';
import { LineIcon } from '../../shared/lineIcons.js';
import { Button, PageState, TableWrap } from '../../shared/ui.js';
import { useAsyncData } from '../../shared/useAsyncData.js';
import { WindowFrame } from '../../shared/windowFrame.js';

type Summary = { home: AdminHome; overview: OverviewResponse };

/** «Отчёт по обучению» of the home page: the main numbers and the courses, ready to be copied into a spreadsheet (reference `dlg-report`). */
export function SummaryReportWindow({ onClose }: { onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const [note, setNote] = useState<string | null>(null);
  const { state } = useAsyncData<Summary>(
    (signal) => Promise.all([getAdminHome({}, signal), getAllTimeOverview(signal)]).then(([home, overview]) => ({ home, overview })),
    [],
    { unauthenticated: t('admin.home.summary.error'), error: t('admin.home.summary.error') },
  );
  const data = state.status === 'loaded' ? state.data : null;
  const totals = data ? [
    [t('admin.home.summary.metric'), t('admin.home.summary.value')],
    [t('admin.home.summary.users'), String(data.home.kpi.users.total)],
    [t('admin.home.summary.published'), t('admin.home.summary.ofTotal', { published: data.home.kpi.courses.published, total: data.home.kpi.courses.total })],
    [t('admin.home.summary.completion'), `${data.home.kpi.completion.percent}%`],
    [t('admin.home.summary.certificates'), String(data.home.kpi.certificates.total)],
  ] : [];
  const courses = data ? [
    [t('admin.home.summary.course'), t('admin.home.summary.assigned'), t('admin.home.summary.finished'), t('admin.home.summary.score')],
    ...data.overview.courseTable.map((course) => [course.name, String(course.assigned), String(course.passed), course.avgScore === null ? '—' : String(course.avgScore)]),
  ] : [];
  const copy = () => {
    const text = [...totals, [], ...courses].map((row) => row.join('\t')).join('\n');
    Promise.resolve(navigator.clipboard?.writeText(text)).then(() => setNote(t('admin.home.summary.copied')), () => setNote(t('admin.home.summary.copyFailed')));
  };
  const head = (cells: string[] = []) => <tr>{cells.map((cell) => <th key={cell} scope="col">{cell}</th>)}</tr>;
  const body = (rows: string[][]) => rows.slice(1).map((row) => <tr key={row[0]}>{row.map((cell, column) => <td key={column}>{cell}</td>)}</tr>);
  return (
    <WindowFrame
      footer={<>
        <Button onClick={onClose} type="button" variant="secondary">{t('common.close', 'Close')}</Button>
        <Button disabled={!data} onClick={copy} type="button"><LineIcon name="copy" size={16} /> {t('admin.home.summary.copy')}</Button>
      </>}
      onClose={onClose}
      open
      title={t('admin.home.summary.title')}
      wide
    >
      <p className="ds-msg an-lead">{t('admin.home.summary.lead', { date: formatDate(new Date(), i18n.language, { dateStyle: 'short' }) })}</p>
      {state.status === 'loading' && <PageState message={t('admin.home.summary.loading')} variant="loading" />}
      {(state.status === 'error' || state.status === 'unauthenticated') && <p className="an-error" role="alert">{state.message}</p>}
      {data && (
        <div className="an-framed an-framed--card">
          <TableWrap>
            <table className="ds-data-table">
              <thead>{head(totals[0])}</thead>
              <tbody>
                {body(totals)}
                <tr className="an-gap"><td colSpan={4} /></tr>
                {head(courses[0])}
                {body(courses)}
              </tbody>
            </table>
          </TableWrap>
        </div>
      )}
      {note && <p className="an-note" role="status">{note}</p>}
    </WindowFrame>
  );
}
