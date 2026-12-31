import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

import { formatShortDate } from '../../shared/formatDate.js';
import { LineIcon } from '../../shared/lineIcons.js';
import { NumberPager } from '../../shared/numberPager.js';
import { Button, EmptyState, SearchInput } from '../../shared/ui.js';
import { attemptMinutes } from './model.js';
import { ResultPerson, ScoreBar } from './resultsCells.js';
import { downloadAssessmentResultsXlsx, findUserLabel } from './resultsExport.js';
import type { AssessmentResult, ResultsData } from './types.js';
import { useUrlPage } from '../../shared/urlState.js';
import { afterConfirmation } from '../../shared/api/confirmation.js';

const PER_PAGE = 12;

export type AttemptFilters = { q: string; test: string; result: '' | 'passed' | 'failed' };
export const NO_ATTEMPT_FILTERS: AttemptFilters = { q: '', test: '', result: '' };

const doneAt = (attempt: AssessmentResult) => new Date(attempt.completedAt ?? 0).getTime();

/** The attempts the filters leave, the newest first. */
export function filterAttempts(data: ResultsData, filters: AttemptFilters): AssessmentResult[] {
  const q = filters.q.trim().toLowerCase();
  return data.attempts
    .filter((item) => (!filters.test || item.assessmentId === filters.test)
      && (!filters.result || (filters.result === 'passed') === item.passed)
      && (!q || findUserLabel(data.users, item.userId).toLowerCase().includes(q)))
    .sort((a, b) => doneAt(b) - doneAt(a));
}

type ToolbarProps = { data: ResultsData; filters: AttemptFilters; rows: AssessmentResult[]; onChange: (next: AttemptFilters) => void };

function Toolbar({ data, filters, rows, onChange }: ToolbarProps) {
  const { t } = useTranslation();
  const results = [['', t('admin.resultsView.attempts.all', 'All')], ['passed', t('admin.resultsView.attempts.passed', 'Passed')], ['failed', t('admin.resultsView.attempts.failed', 'Failed')]] as const;
  const dirty = filters.q || filters.test || filters.result;
  return (
    <div className="lib-toolbar">
      <SearchInput label={t('admin.resultsView.attempts.search', 'Find a learner')} onChange={(q) => onChange({ ...filters, q })} placeholder={t('admin.resultsView.attempts.search', 'Find a learner')} value={filters.q} />
      <select aria-label={t('admin.results.assessment', 'Assessment')} className="lib-select rs-select" onChange={(event) => onChange({ ...filters, test: event.target.value })} value={filters.test}>
        <option value="">{t('admin.resultsView.attempts.allTests', 'All tests')}</option>
        {data.assessments.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
      </select>
      <div aria-label={t('admin.resultsView.attempts.resultLabel', 'Result')} className="lib-switch" role="group">
        {results.map(([key, label]) => <button aria-pressed={filters.result === key} key={key} onClick={() => onChange({ ...filters, result: key })} type="button">{label}</button>)}
      </div>
      {dirty ? <Button onClick={() => onChange(NO_ATTEMPT_FILTERS)} size="sm" type="button" variant="text"><LineIcon name="x" size={16} /> {t('admin.resultsView.attempts.reset', 'Reset')}</Button> : null}
      <Button disabled={rows.length === 0} onClick={() => afterConfirmation(() => downloadAssessmentResultsXlsx(rows, data.users, t))} size="sm" type="button" variant="text"><LineIcon name="download" size={16} /> {t('admin.results.exportXlsx', 'Export Excel')}</Button>
    </div>
  );
}

function AttemptRow({ attempt, data, locale }: { attempt: AssessmentResult; data: ResultsData; locale: string }) {
  const { t } = useTranslation();
  const test = data.assessments.find((item) => item.id === attempt.assessmentId);
  const minutes = attemptMinutes(attempt);
  return (
    <tr>
      <td><ResultPerson link userId={attempt.userId} users={data.users} /></td>
      <td className="rs-wide">{test && attempt.reportAvailable ? <Link className="rs-report-link" to={`/admin/assessments/attempts/${encodeURIComponent(attempt.id)}`}>{test.title}</Link> : test?.title ?? '—'}{test ? <small>{t('admin.resultsView.passingScore', 'pass mark {{score}}%', { score: test.passingScore })}</small> : null}</td>
      <td className="rs-share"><ScoreBar tone={attempt.passed ? 'ok' : 'bad'} value={attempt.percentage} /></td>
      <td><span className={`as-badge as-badge--${attempt.passed ? 'done' : 'overdue'}`}>{attempt.passed ? t('admin.results.passed', 'Passed') : t('admin.results.failed', 'Failed')}</span></td>
      <td className="rs-wide">{minutes === null ? '—' : t('admin.resultsView.attempts.minutes', '{{count}} min', { count: minutes })}</td>
      <td>{attempt.completedAt ? formatShortDate(attempt.completedAt, locale) : '—'}</td>
    </tr>
  );
}

/** «Попытки»: every attempt of every test, with a search and filters. */
export function ResultsAttempts({ data, filters, onFilters }: { data: ResultsData; filters: AttemptFilters; onFilters: (next: AttemptFilters) => void }) {
  const { t, i18n } = useTranslation();
  const [page, setPage] = useUrlPage('attemptsPage');
  const rows = filterAttempts(data, filters);
  const current = Math.min(page, Math.max(1, Math.ceil(rows.length / PER_PAGE)));
  const change = (next: AttemptFilters) => { setPage(1); onFilters(next); };
  return (
    <div className="rs-overview">
      <Toolbar data={data} filters={filters} onChange={change} rows={rows} />
      {rows.length === 0 ? (
        <div className="lr-card"><EmptyState message={`${t('admin.resultsView.attempts.empty', 'No attempts found')}. ${t('admin.resultsView.attempts.emptyHint', 'Change the filters.')}`} /></div>
      ) : (
        <div className="lr-card">
          <table aria-label={t('admin.resultsView.assessmentReport', 'Assessment results')} className="lr-table rs-table">
            <thead><tr>
              <th>{t('admin.results.col.learner', 'Learner')}</th><th className="rs-wide">{t('admin.resultsView.col.test', 'Test')}</th><th>{t('admin.results.col.score', 'Score')}</th>
              <th>{t('admin.resultsView.attempts.resultLabel', 'Result')}</th><th className="rs-wide">{t('admin.resultsView.attempts.time', 'Time')}</th><th>{t('admin.results.col.date', 'Date')}</th>
            </tr></thead>
            <tbody>{rows.slice((current - 1) * PER_PAGE, current * PER_PAGE).map((item) => <AttemptRow attempt={item} data={data} key={item.id} locale={i18n.language} />)}</tbody>
          </table>
          <NumberPager onPage={setPage} page={current} perPage={PER_PAGE} total={rows.length} />
        </div>
      )}
    </div>
  );
}
