import { longreadLanguageSchema, longreadLanguages, type LongreadLanguage } from '@lms/shared/longread-translations';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

import { downloadLongreadAnalytics, getLongreadAnalytics, type LongreadAnalytics } from '../../shared/api/longreads.js';
import { Badge, Button, DataTable, PageState, Pagination, StatCard, type Column } from '../../shared/ui.js';
import { LongreadEngagement } from './LongreadEngagement.js';
import { LongreadFeedbackInbox } from './LongreadFeedbackInbox.js';
import { useAsyncData } from '../../shared/useAsyncData.js';

type Reader = LongreadAnalytics['readers']['items'][number];

/** PR 553: how a longread is read, by place (all, on its own, each course), with the list of who reads it and an XLSX export. */
export function LongreadAnalyticsView({ longreadId, backHref, showFeedback = false }: { longreadId: string; backHref: string; showFeedback?: boolean }) {
  const { t, i18n } = useTranslation();
  const [place, setPlace] = useState('all');
  const [page, setPage] = useState(1);
  const [exportFailed, setExportFailed] = useState(false);
  const [language, setLanguage] = useState<LongreadLanguage>();
  const error = t('longreadAnalytics.loadError');
  const { state } = useAsyncData<LongreadAnalytics>((signal) => getLongreadAnalytics(longreadId, { place, page, ...(language ? { language } : {}) }, signal), [longreadId, place, page, language, t], { unauthenticated: error, error });
  // Declared after useAsyncData: the page smoke specs mock useState by call order.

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

  if (state.status === 'loading') return <PageState message={t('longreadAnalytics.loading')} variant="loading" />;
  if (state.status !== 'loaded') return <PageState message={error} variant="error" />;
  const data = state.data;
  const placeTitle = (key: string, title: string | null) => key === 'standalone' ? t('longreadAnalytics.standalone') : title ?? '';
  const statusLabel = (status: Reader['status']) => t(`longreadAnalytics.status.${status}`);

  const readerColumns: Column<Reader>[] = [
    { key: 'name', priority: 'primary', label: t('longreadAnalytics.colName'), render: (row) => row.name },
    { key: 'department', priority: 'secondary', label: t('longreadAnalytics.colDepartment'), render: (row) => row.department ?? '—' },
    { key: 'place', priority: 'secondary', label: t('longreadAnalytics.colPlace'), render: (row) => row.place?.title ?? t('longreadAnalytics.standalone') },
    { key: 'status', priority: 'primary', label: t('longreadAnalytics.colStatus'), render: (row) => <Badge variant={row.status === 'completed' ? 'published' : 'draft'}>{statusLabel(row.status)}</Badge> },
    { key: 'percent', priority: 'secondary', label: t('longreadAnalytics.colProgress'), align: 'end', render: (row) => `${row.percent}%` },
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

  return <div className="lr-analytics">
    <Link to={backHref}>← {t('longreadAnalytics.back')}</Link>
    <h1 style={{ margin: '12px 0 4px', fontSize: 'clamp(26px,4vw,34px)', fontWeight: 800 }}>{t('longreadAnalytics.title')}</h1>
    <p style={{ margin: '0 0 16px', color: 'var(--color-text-muted)' }}>{data.longread.title}</p>
    <div className="admin-table-actions" style={{ flexWrap: 'wrap', marginBlockEnd: 16 }}>
      <select aria-label={t('longreadAnalytics.placeLabel')} value={place} onChange={(event) => choose(event.target.value)}>
        <option value="all">{t('longreadAnalytics.placeAll')}</option>
        {data.places.map((item) => <option key={item.key} value={item.key}>{`${placeTitle(item.key, item.title)} (${item.readers})`}</option>)}
      </select>
      <select aria-label={t('longreadTranslations.analyticsLanguage')} value={language ?? ''} onChange={(event) => {
        setLanguage(longreadLanguageSchema.safeParse(event.target.value).data); setPage(1);
      }}>
        <option value="">{t('longreadTranslations.allLanguages')}</option>
        {longreadLanguages.map((value) => <option key={value} value={value}>{t(`longreadTranslations.languages.${value}`)}</option>)}
      </select>
      <Button variant="secondary" type="button" onClick={exportFile}>{t('longreadAnalytics.export')}</Button>
    </div>
    {exportFailed && <p className="admin-form__error" role="alert">{t('longreadAnalytics.exportError')}</p>}
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))', gap: 12, marginBlockEnd: 24 }}>
      <StatCard label={t('longreadAnalytics.readers')} value={summary.readers} />
      <StatCard label={t('longreadAnalytics.completed')} value={summary.completed} />
      <StatCard label={t('longreadAnalytics.inProgress')} value={summary.inProgress} />
      <StatCard label={t('longreadAnalytics.notStarted')} value={summary.notStarted} />
      <StatCard label={t('longreadAnalytics.completion')} value={`${summary.completionPercent}%`} />
      <StatCard label={t('longreadAnalytics.averageProgress')} value={`${summary.averageProgress}%`} />
      <StatCard label={t('longreadAnalytics.medianFinish')} value={minutes(summary.medianSecondsToFinish)} />
      {data.grading && <StatCard label={t('longreadAnalytics.gradeAverage', { title: data.grading.title })} value={`${data.grading.averagePercent}%`} trend={t('longreadAnalytics.gradePassed', { passed: data.grading.passed, graded: data.grading.graded })} />}
    </div>
    <h2>{t('longreadAnalytics.chapters')}</h2>
    <DataTable columns={chapterColumns} density="dense" rows={data.chapters} keyExtractor={(row) => row.anchor} label={t('longreadAnalytics.chapters')} emptyMessage={t('longreadAnalytics.noChapters')} responsiveDetails={details(t('longreadAnalytics.chapters'))} />
    <h2>{t('longreadAnalytics.exercises')}</h2>
    <DataTable columns={exerciseColumns} density="dense" rows={data.exercises} keyExtractor={(row) => row.assessmentId} label={t('longreadAnalytics.exercises')} emptyMessage={t('longreadAnalytics.noExercises')} responsiveDetails={details(t('longreadAnalytics.exercises'))} />
    {data.engagement && <LongreadEngagement engagement={data.engagement} />}
    {showFeedback && <LongreadFeedbackInbox key={`${place}:${language ?? ''}`} id={longreadId} place={place} language={language} data={data} />}
    <h2>{t('longreadAnalytics.readersTitle')}</h2>
    <DataTable columns={readerColumns} density="dense" rows={data.readers.items} keyExtractor={(row) => `${row.userId}:${row.place?.courseId ?? ''}`} label={t('longreadAnalytics.readersTitle')} emptyMessage={t('longreadAnalytics.noReaders')} responsiveDetails={details(t('longreadAnalytics.readersTitle'))} />
    <Pagination page={page} pageSize={data.readers.perPage} total={data.readers.total} onPage={setPage} label={t('longreadAnalytics.pagination')} prevLabel={t('admin.assessmentBuilder.list.previous')} nextLabel={t('admin.assessmentBuilder.list.next')} />
  </div>;
}
