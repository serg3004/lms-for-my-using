import { longreadLanguageSchema, longreadLanguages, type LongreadLanguage } from '@lms/shared/longread-translations';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

import { downloadLongreadAnalytics, getLongread, getLongreadAnalytics, type LongreadAnalytics, type LongreadReadingStatus } from '../../shared/api/longreads.js';
import { Badge, Button, DataTable, Dialog, PageState, type Column } from '../../shared/ui.js';
import { ResetProgress } from '../longread-progress/ResetProgress.js';
import { LongreadDelays, LongreadExits } from './LongreadEngagement.js';
import { LongreadFeedbackInbox } from './LongreadFeedbackInbox.js';
import { useAsyncData } from '../../shared/useAsyncData.js';
import './analytics.css';

type Reader = LongreadAnalytics['readers']['items'][number];
const statuses: LongreadReadingStatus[] = ['not_started', 'in_progress', 'completed'];

/** PR 553/641: how a longread is read, by place, laid out as in the mockup: numbers, chapters, exercises, engagement, feedback and who reads. */
export function LongreadAnalyticsView({ longreadId, backHref, showFeedback = false, canReset = false }: { longreadId: string; backHref: string; showFeedback?: boolean; canReset?: boolean }) {
  const { t, i18n } = useTranslation();
  const [place, setPlace] = useState('all');
  const [page, setPage] = useState(1);
  const [exportFailed, setExportFailed] = useState(false);
  const [language, setLanguage] = useState<LongreadLanguage>();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<LongreadReadingStatus>();
  const error = t('longreadAnalytics.loadError');
  const { state } = useAsyncData<LongreadAnalytics>((signal) => getLongreadAnalytics(longreadId, { place, page, ...(language ? { language } : {}), ...(search ? { search } : {}), ...(status ? { status } : {}) }, signal), [longreadId, place, page, language, search, status, t], { unauthenticated: error, error });
  const [draft, setDraft] = useState('');
  const [resetOpen, setResetOpen] = useState(false);
  const kept = useRef<LongreadAnalytics | undefined>(undefined);
  // Typing in the search box waits a moment, so the list is asked for once per word and the input never loses focus.
  useEffect(() => {
    const timer = setTimeout(() => { const next = draft.trim(); if (next !== search) { setSearch(next); setPage(1); } }, 300);
    return () => clearTimeout(timer);
  }, [draft, search]);
  if (state.status === 'loaded') kept.current = state.data;

  const minutes = (seconds: number | null) => seconds === null ? '—' : t('longreadAnalytics.minutes', { count: Math.max(1, Math.round(seconds / 60)) });
  const date = (value: string | null) => value ? new Date(value).toLocaleDateString(i18n.language) : '—';
  const choose = (value: string) => { setPlace(value); setPage(1); };
  const exportFile = () => {
    setExportFailed(false);
    void downloadLongreadAnalytics(longreadId, place, i18n.language.slice(0, 2), language).then(({ blob, filename }) => {
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url; link.download = filename ?? 'longread-analytics.xlsx';
      document.body.appendChild(link); link.click(); link.remove(); URL.revokeObjectURL(url);
    }).catch(() => setExportFailed(true));
  };

  const data = state.status === 'loaded' ? state.data : state.status === 'loading' ? kept.current : undefined;
  if (!data) return state.status === 'loading' ? <PageState message={t('longreadAnalytics.loading')} variant="loading" /> : <PageState message={error} variant="error" />;
  const placeTitle = (key: string, title: string | null) => key === 'standalone' ? t('longreadAnalytics.standalone') : title ?? '';
  const statusLabel = (value: Reader['status']) => t(`longreadAnalytics.status.${value}`);
  const pages = Math.max(1, Math.ceil(data.readers.total / data.readers.perPage));

  const readerColumns: Column<Reader>[] = [
    { key: 'name', priority: 'primary', label: t('longreadAnalytics.colName'), render: (row) => row.name },
    { key: 'department', priority: 'secondary', label: t('longreadAnalytics.colDepartment'), render: (row) => row.department ?? '—' },
    { key: 'place', priority: 'secondary', label: t('longreadAnalytics.colPlace'), render: (row) => row.place?.title ?? t('longreadAnalytics.standalone') },
    { key: 'status', priority: 'primary', label: t('longreadAnalytics.colStatus'), render: (row) => <Badge variant={row.status === 'completed' ? 'success' : row.status === 'in_progress' ? 'info' : 'neutral'}>{statusLabel(row.status)}</Badge> },
    { key: 'percent', priority: 'secondary', label: t('longreadAnalytics.colProgress'), render: (row) => <><span className="lr-prog" aria-hidden="true"><i style={{ inlineSize: `${row.percent}%` }} /></span>{row.percent}%</> },
    ...(data.grading ? [{ key: 'grade', priority: 'secondary' as const, label: t('longreadAnalytics.colGrade'), align: 'end' as const, render: (row: Reader) => row.grade ? `${row.grade.percent}%` : '—' }] : []),
    { key: 'updated', priority: 'tertiary', label: t('longreadAnalytics.colUpdated'), render: (row) => date(row.completedAt ?? row.updatedAt) },
  ];
  const chapterColumns: Column<LongreadAnalytics['chapters'][number]>[] = [
    { key: 'title', priority: 'primary', label: t('longreadAnalytics.colChapter'), render: (row) => row.title },
    { key: 'entered', priority: 'primary', label: t('longreadAnalytics.colEntered'), align: 'end', render: (row) => row.entered },
    { key: 'completed', priority: 'primary', label: t('longreadAnalytics.colCompleted'), align: 'end', render: (row) => row.completed },
    { key: 'median', priority: 'secondary', label: t('longreadAnalytics.colMedian'), align: 'end', render: (row) => minutes(row.medianSeconds) },
  ];
  const exerciseColumns: Column<LongreadAnalytics['exercises'][number]>[] = [
    { key: 'title', priority: 'primary', label: t('longreadAnalytics.colExercise'), render: (row) => row.title },
    { key: 'people', priority: 'primary', label: t('longreadAnalytics.colPeople'), align: 'end', render: (row) => row.people },
    { key: 'attempts', priority: 'secondary', label: t('longreadAnalytics.colAttempts'), align: 'end', render: (row) => row.attempts },
    { key: 'passed', priority: 'secondary', label: t('longreadAnalytics.colPassed'), align: 'end', render: (row) => row.passed },
    { key: 'average', priority: 'secondary', label: t('longreadAnalytics.colAverage'), align: 'end', render: (row) => `${row.averagePercent}%` },
  ];
  const details = (label: string) => ({ label: t('courses.details'), expandLabel: () => `${t('courses.details')}: ${label}`, collapseLabel: () => `${t('courses.details')}: ${label}` });
  const summary = data.summary;

  const subtitle = data.longread.version ? `${data.longread.title} · ${t('longreadAnalytics.version', { number: data.longread.version })}` : data.longread.title;
  const kpis: [string, string | number][] = [
    [t('longreadAnalytics.readers'), summary.readers], [t('longreadAnalytics.completed'), summary.completed], [t('longreadAnalytics.inProgress'), summary.inProgress],
    [t('longreadAnalytics.notStarted'), summary.notStarted], [t('longreadAnalytics.completion'), `${summary.completionPercent}%`],
    [t('longreadAnalytics.averageProgress'), `${summary.averageProgress}%`], [t('longreadAnalytics.medianFinish'), minutes(summary.medianSecondsToFinish)],
  ];

  return <div className="lr-analytics" aria-busy={state.status === 'loading'}>
    <div className="lr-an-head">
      <div>
        <h1>{t('longreadAnalytics.title')}</h1>
        <p>{subtitle}</p>
      </div>
      <Link className="ds-button ds-button--secondary ds-button--md" to={backHref}>← {t('longreadAnalytics.back')}</Link>
      {canReset && <Button variant="secondary" type="button" onClick={() => setResetOpen(true)}>{t('longreadAnalytics.reset')}</Button>}
      <Button type="button" onClick={exportFile}>{t('longreadAnalytics.export')}</Button>
    </div>
    {exportFailed && <p className="admin-form__error" role="alert">{t('longreadAnalytics.exportError')}</p>}
    <div className="lr-an-tools">
      <label>{t('longreadAnalytics.placeLabel')}
        <select value={place} onChange={(event) => choose(event.target.value)}>
          <option value="all">{t('longreadAnalytics.placeAll')}</option>
          {data.places.map((item) => <option key={item.key} value={item.key}>{`${placeTitle(item.key, item.title)} (${item.readers})`}</option>)}
        </select>
      </label>
      <label>{t('longreadTranslations.analyticsLanguage')}
        <select value={language ?? ''} onChange={(event) => { setLanguage(longreadLanguageSchema.safeParse(event.target.value).data); setPage(1); }}>
          <option value="">{t('longreadTranslations.allLanguages')}</option>
          {longreadLanguages.map((value) => <option key={value} value={value}>{t(`longreadTranslations.languages.${value}`)}</option>)}
        </select>
      </label>
    </div>
    <div className={`lr-kpis${state.status === 'loading' ? ' lr-an-busy' : ''}`} data-testid="longread-kpis">
      {kpis.map(([label, value]) => <div className="lr-kpi" key={label}><small>{label}</small><b>{value}</b></div>)}
    </div>
    {data.grading && <p className="lr-note"><b>{t('longreadAnalytics.gradeAverage', { title: data.grading.title })} — {data.grading.averagePercent}%.</b> {t('longreadAnalytics.gradePassed', { passed: data.grading.passed, graded: data.grading.graded })}.</p>}
    <div className="lr-two">
      <section className="lr-card" data-testid="longread-chart-1" aria-labelledby="lr-an-chapters">
        <h2 id="lr-an-chapters">{t('longreadAnalytics.chapters')}</h2>
        <DataTable columns={chapterColumns} density="dense" rows={data.chapters} keyExtractor={(row) => row.anchor} label={t('longreadAnalytics.chapters')} emptyMessage={t('longreadAnalytics.noChapters')} responsiveDetails={details(t('longreadAnalytics.chapters'))} />
      </section>
      <section className="lr-card" data-testid="longread-chart-2" aria-labelledby="lr-an-exercises">
        <h2 id="lr-an-exercises">{t('longreadAnalytics.exercises')}</h2>
        <DataTable columns={exerciseColumns} density="dense" rows={data.exercises} keyExtractor={(row) => row.assessmentId} label={t('longreadAnalytics.exercises')} emptyMessage={t('longreadAnalytics.noExercises')} responsiveDetails={details(t('longreadAnalytics.exercises'))} />
      </section>
    </div>
    {(data.engagement || showFeedback) && <div className="lr-two">
      <section className="lr-card">{data.engagement && <LongreadDelays engagement={data.engagement} />}</section>
      <section className="lr-card">
        {data.engagement && <LongreadExits engagement={data.engagement} />}
        {showFeedback && <LongreadFeedbackInbox key={`${place}:${language ?? ''}`} id={longreadId} place={place} language={language} data={data} />}
      </section>
    </div>}
    <section className="lr-card" aria-labelledby="lr-an-readers">
      <div className="lr-readers-bar">
        <h2 id="lr-an-readers">{t('longreadAnalytics.readersTitle')}</h2>
        <input type="search" value={draft} onChange={(event) => setDraft(event.target.value)} placeholder={t('longreadAnalytics.searchReaders')} aria-label={t('longreadAnalytics.searchReaders')} />
        <select aria-label={t('longreadAnalytics.colStatus')} value={status ?? ''} onChange={(event) => { setStatus(statuses.find((value) => value === event.target.value)); setPage(1); }}>
          <option value="">{t('longreadAnalytics.allStatuses')}</option>
          {statuses.map((value) => <option key={value} value={value}>{statusLabel(value)}</option>)}
        </select>
      </div>
      <DataTable columns={readerColumns} density="dense" rows={data.readers.items} keyExtractor={(row) => `${row.userId}:${row.place?.courseId ?? ''}`} label={t('longreadAnalytics.readersTitle')} emptyMessage={t('longreadAnalytics.noReaders')} responsiveDetails={details(t('longreadAnalytics.readersTitle'))} />
      {data.readers.total > data.readers.perPage && <nav className="ds-pagination" aria-label={t('longreadAnalytics.pagination')}>
        <Button variant="secondary" size="sm" type="button" disabled={page <= 1} onClick={() => setPage(page - 1)}>←<span className="ui-visually-hidden"> {t('admin.assessmentBuilder.list.previous')}</span></Button>
        <span className="ds-pagination__info" aria-live="polite">{t('longreadAnalytics.pageOf', { page, pages })}</span>
        <Button variant="secondary" size="sm" type="button" disabled={page >= pages} onClick={() => setPage(page + 1)}>→<span className="ui-visually-hidden"> {t('admin.assessmentBuilder.list.next')}</span></Button>
      </nav>}
    </section>
    {canReset && <Dialog open={resetOpen} onClose={() => setResetOpen(false)} labelledBy="lr-reset-title" style={{ width: 'min(640px, calc(100vw - 32px))' }}>{resetOpen && <ResetDialogBody longreadId={longreadId} onClose={() => setResetOpen(false)} />}</Dialog>}
  </div>;
}

function ResetDialogBody({ longreadId, onClose }: { longreadId: string; onClose: () => void }) {
  const { t } = useTranslation();
  const error = t('longreadAnalytics.loadError');
  const { state } = useAsyncData((signal) => getLongread(longreadId, signal), [longreadId], { unauthenticated: error, error });
  return <>
    {state.status === 'loaded' ? <ResetProgress info={state.data} /> : <PageState message={state.status === 'loading' ? t('longreadAnalytics.loading') : error} variant={state.status === 'loading' ? 'loading' : 'error'} />}
    <div className="admin-table-actions"><Button variant="secondary" type="button" onClick={onClose}>{t('longreadPanel.close')}</Button></div>
  </>;
}
