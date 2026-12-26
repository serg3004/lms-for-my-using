import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { LineIcon } from '../../shared/lineIcons.js';
import { Button } from '../../shared/ui.js';
import { ProgressChart } from '../home/homeSvg.js';
import { dailyScores, needHelp, scoreBuckets, testStats, type NeedHelp } from './model.js';
import { ResultPerson, ScoreBar } from './resultsCells.js';
import { findCourseTitle } from './resultsExport.js';
import type { ResultsData } from './types.js';

type Props = { data: ResultsData; onRemind?: (row: NeedHelp) => void; onShowAttempts: (assessmentId: string) => void };

function Histogram({ data }: { data: ResultsData }) {
  const { t } = useTranslation();
  const buckets = scoreBuckets(data.attempts);
  const max = Math.max(1, ...buckets);
  return (
    <section className="lr-card rs-card">
      <header><h3>{t('admin.resultsView.histogramTitle', 'Score distribution')}</h3><small>{t('admin.resultsView.histogramHint', 'All attempts of all tests')}</small></header>
      <div className="rs-card__body">
        <div aria-label={t('admin.resultsView.histogramTitle', 'Score distribution')} className="rs-hist" role="img">
          {buckets.map((count, index) => (
            <span key={index} title={`${index * 10}–${index === 9 ? 100 : index * 10 + 9}%: ${count}`}>
              <b>{count}</b>
              <i className={index < 7 ? 'rs-hist__low' : undefined} style={{ height: `${Math.max(3, Math.round((count / max) * 110))}px` }} />
              <em>{index * 10}</em>
            </span>
          ))}
        </div>
        <p>{t('admin.resultsView.histogramNote', 'Scores below 70% are red.')}</p>
      </div>
    </section>
  );
}

function NeedsHelp({ data, onRemind }: { data: ResultsData; onRemind?: (row: NeedHelp) => void }) {
  const { t } = useTranslation();
  const rows = needHelp(data.assessments, data.attempts);
  return (
    <section className="lr-card rs-card">
      <header><h3>{t('admin.resultsView.needHelpTitle', 'Needs help')}</h3><small>{t('admin.resultsView.needHelpHint', 'The latest attempt is not passed')}</small></header>
      <div className="rs-card__body">
        {rows.length === 0 ? <p>{t('admin.resultsView.needHelpEmpty', 'All latest attempts are passed.')}</p> : (
          <ul className="rs-help">
            {rows.map((row) => (
              <li key={row.userId}>
                <ResultPerson note={t('admin.resultsView.needHelpLine', 'failed attempts: {{failed}} · last score {{score}}%', { failed: row.failed, score: row.lastPercentage })} userId={row.userId} users={data.users} />
                {onRemind ? <Button onClick={() => onRemind(row)} size="sm" type="button" variant="secondary"><LineIcon name="bell" size={16} /> {t('admin.resultsView.remind', 'Remind')}</Button> : null}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

function Trend({ data }: { data: ResultsData }) {
  const { t, i18n } = useTranslation();
  const [now] = useState(() => Date.now());
  const { dates, values } = useMemo(() => dailyScores(data.attempts, now), [data.attempts, now]);
  const name = t('admin.resultsView.trendSeries', 'Average score');
  return (
    <section className="lr-card rs-card">
      <header><h3>{t('admin.resultsView.trendTitle', 'Average score over 90 days')}</h3></header>
      <div className="rs-card__body">
        {data.attempts.some((attempt) => attempt.completedAt)
          ? <ProgressChart dates={dates} label={t('admin.resultsView.trendTitle', 'Average score over 90 days')} lang={i18n.language} lines={[{ key: 'score', name, color: 'var(--color-primary)', values }]} />
          : <p>{t('admin.resultsView.trendEmpty', 'There are no finished attempts yet.')}</p>}
      </div>
    </section>
  );
}

function TestsTable({ data, onShowAttempts }: { data: ResultsData; onShowAttempts: (assessmentId: string) => void }) {
  const { t } = useTranslation();
  return (
    <section className="lr-card rs-card">
      <header><h3>{t('admin.resultsView.testsTitle', 'Tests')}</h3></header>
      <table aria-label={t('admin.resultsView.testsTitle', 'Tests')} className="lr-table rs-table">
        <thead><tr>
          <th>{t('admin.resultsView.col.test', 'Test')}</th><th className="rs-wide">{t('admin.results.col.course', 'Course')}</th><th>{t('admin.resultsView.col.attempts', 'Attempts')}</th>
          <th>{t('admin.resultsView.col.average', 'Average score')}</th><th>{t('admin.resultsView.col.passRate', 'Passed')}</th><th />
        </tr></thead>
        <tbody>
          {testStats(data.assessments, data.attempts).map((row) => (
            <tr key={row.assessment.id}>
              <td><b>{row.assessment.title}</b><small>{t('admin.resultsView.passingScore', 'pass mark {{score}}%', { score: row.assessment.passingScore })}</small></td>
              <td className="rs-wide">{findCourseTitle(data.courses, row.assessment.courseId)}</td>
              <td>{row.attempts}</td>
              <td>{row.average}%</td>
              <td className="rs-share"><ScoreBar tone={row.passRate < 60 ? 'bad' : row.passRate >= 80 ? 'ok' : undefined} value={row.passRate} /></td>
              <td className="lr-end"><Button onClick={() => onShowAttempts(row.assessment.id)} size="sm" type="button" variant="text">{t('admin.resultsView.showAttempts', 'Attempts')}</Button></td>
            </tr>
          ))}
        </tbody>
      </table>
      {data.assessments.length === 0 ? <p className="rs-card__body">{t('admin.results.noAssessments', 'No assessments found.')}</p> : null}
    </section>
  );
}

/** «Обзор»: how the scores spread, who needs help, the trend of the average and the tests. */
export function ResultsOverview({ data, onRemind, onShowAttempts }: Props) {
  return (
    <div className="rs-overview">
      <div className="rs-pair"><Histogram data={data} /><NeedsHelp data={data} onRemind={onRemind} /></div>
      <Trend data={data} />
      <TestsTable data={data} onShowAttempts={onShowAttempts} />
    </div>
  );
}
