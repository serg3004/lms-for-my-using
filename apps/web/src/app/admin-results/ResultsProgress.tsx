import { useTranslation } from 'react-i18next';

import { CompletionStatus } from '../../features/longread-progress/CompletionRuntime.js';
import { formatNullableDate } from '../../shared/formatDate.js';
import { Button, DataTable, StatusBadge, type Column } from '../../shared/ui.js';
import { downloadResultsCsv, findCourseTitle, findUserEmail, findUserLabel, progressPercent } from './resultsExport.js';
import type { OverdueAssignment, Progress, ResultsData } from './types.js';
import { afterConfirmation } from '../../shared/api/confirmation.js';

function progressColumns(data: ResultsData, t: ReturnType<typeof useTranslation>['t']): Column<Progress>[] {
  const columns: Column<Progress>[] = [
    { key: 'learner', priority: 'primary', label: t('admin.results.col.learner', 'Learner'), render: (p) => <><div className="td-title">{findUserLabel(data.users, p.userId)}</div><div className="td-meta">{findUserEmail(data.users, p.userId)}</div></> },
    { key: 'course', label: t('admin.results.col.course', 'Course'), priority: 'secondary', render: (p) => <>{findCourseTitle(data.courses, p.courseId)}{p.longread && p.lesson ? <p>{p.lesson.title}</p> : null}</> },
    { key: 'progress', priority: 'primary', label: t('admin.results.col.progress', 'Progress'), render: (p) => (
      <div className="admin-results-bar">
        <span className="admin-results-bar__track"><span className="admin-results-bar__fill" style={{ width: `${progressPercent(p)}%` }} /></span>
        <span className="admin-results-bar__value">{progressPercent(p)}%</span>
      </div>
    ) },
    { key: 'score', priority: 'secondary', label: t('admin.results.col.score', 'Score'), render: (p) => p.score === null ? <StatusBadge>—</StatusBadge> : <StatusBadge tone={p.longread ? 'neutral' : p.score >= 70 ? 'success' : 'danger'}>{`${p.score}%`}</StatusBadge> },
  ];
  if (!data.fieldColumn) return columns;
  return [{ key: 'userField', label: data.fieldColumn, priority: 'primary', render: (row) => row.fieldLabel || '—' }, ...columns];
}

function LongreadDetails({ data }: { data: ResultsData }) {
  const { t } = useTranslation();
  return data.progressItems.filter((item) => !!item.longread).map((item) => (
    <details className="admin-card" data-longread-progress key={item.id} style={{ minWidth: 0 }}>
      <summary style={{ minHeight: 44, overflowWrap: 'anywhere', whiteSpace: 'normal' }}>{findUserLabel(data.users, item.userId)} · {findCourseTitle(data.courses, item.courseId)} · {item.lesson?.title ?? ''} · {t('longreadProgress.versionLabel')} {item.longread!.version}</summary>
      <CompletionStatus completion={item.longread!} report />
    </details>
  ));
}

function Overdue({ rows }: { rows: OverdueAssignment[] }) {
  const { t } = useTranslation();
  const who = (item: OverdueAssignment) => item.user ? `${item.user.firstName} ${item.user.lastName}`.trim() || item.user.email : item.group?.name ?? '—';
  return (
    <section className="lr-card rs-card">
      <header><h2>{t('admin.resultsView.overdueReport', 'Overdue assignments')}</h2></header>
      <DataTable<OverdueAssignment>
        columns={[
          { key: 'target', label: t('admin.resultsView.col.learnerOrGroup', 'Learner or group'), priority: 'primary', render: who },
          { key: 'course', label: t('admin.results.col.course', 'Course'), priority: 'primary', render: (item) => item.course.title },
          { key: 'due', label: t('admin.resultsView.col.dueDate', 'Due date'), priority: 'secondary', render: (item) => formatNullableDate(item.dueAt, '—') },
        ] satisfies Column<OverdueAssignment>[]}
        emptyMessage={t('admin.resultsView.noOverdue', 'There are no overdue assignments.')}
        keyExtractor={(item) => item.id}
        label={t('admin.resultsView.overdueReport', 'Overdue assignments')}
        responsiveDetails={{ label: t('courses.details'), expandLabel: (item) => `${t('courses.details')}: ${item.course.title}`, collapseLabel: (item) => `${t('courses.details')}: ${item.course.title}` }}
        rows={rows}
      />
    </section>
  );
}

/** The progress of the learners (with the longread chapters) and, for those who read the report, the overdue assignments. */
export function ProgressReport({ data }: { data: ResultsData }) {
  const { t } = useTranslation();
  const name = (row: Progress) => `${t('courses.details')}: ${findUserLabel(data.users, row.userId)}`;
  return (
    <>
      <section className="lr-card rs-card">
        <header className="rs-card__row">
          <h2>{t('admin.resultsView.progressReport', 'Learner progress')}</h2>
          <Button disabled={data.progressItems.length === 0} onClick={() => afterConfirmation(() => downloadResultsCsv(data, t))} size="sm" type="button" variant="secondary">{t('admin.results.exportCsv', 'Export CSV')}</Button>
        </header>
        <DataTable<Progress>
          columns={progressColumns(data, t)}
          emptyMessage={t('admin.results.noProgress', 'No progress records found.')}
          keyExtractor={(p) => p.id}
          label={t('admin.resultsView.progressReport', 'Learner progress')}
          responsiveDetails={{ label: t('courses.details'), expandLabel: name, collapseLabel: name }}
          rows={data.progressItems}
        />
      </section>
      <LongreadDetails data={data} />
      {data.hasReport ? <Overdue rows={data.overdueAssignments} /> : null}
    </>
  );
}
