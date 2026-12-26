import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { AnalyticsFieldFilter } from '../../features/user-fields/AnalyticsFieldFilter.js';
import { CourseCover } from '../../features/course-cover/CourseCover.js';
import { EmptyState } from '../../shared/ui.js';
import { courseResults, type CourseResult } from './model.js';
import { ScoreBar } from './resultsCells.js';
import { ProgressReport } from './ResultsProgress.js';
import type { Course, ResultsData } from './types.js';

export type FieldFilter = { filters: string; groupBy: string; onFilters: (next: string) => void; onGroupBy: (next: string) => void };

/** The final score of an assignment: the best score in the progress of this person in this course. */
function withScores(data: ResultsData) {
  const best = new Map<string, number>();
  for (const item of data.progressItems) {
    if (item.score === null || item.longread) continue;
    const key = `${item.userId}:${item.courseId}`;
    best.set(key, Math.max(best.get(key) ?? 0, item.score));
  }
  return data.assignments.map((item) => ({ ...item, score: item.userId ? best.get(`${item.userId}:${item.courseId}`) ?? null : null }));
}

function CourseRow({ row, course }: { row: CourseResult; course: Course }) {
  const { t } = useTranslation();
  const status = course.status ?? 'published';
  return (
    <tr>
      <td>
        <div className="lr-person as-coursecell">
          <span aria-hidden="true" className="as-cover"><CourseCover color={course.color} height={44} icon={course.coverIcon} large picture={{ courseId: course.id, updatedAt: course.coverUpdatedAt }} /></span>
          <span><b>{course.title}</b><small>{t(`admin.courses.status.${status}`, status)}</small></span>
        </div>
      </td>
      <td>{row.assigned}</td>
      <td className="rs-share"><ScoreBar tone={row.percent >= 70 ? 'ok' : row.percent < 35 ? 'bad' : undefined} value={row.percent} /></td>
      <td className={row.overdue ? 'rs-wide rs-bad' : 'rs-wide'}>{row.overdue}</td>
      <td className="rs-wide">{row.score === null ? '—' : `${row.score}%`}</td>
      <td className="lr-end"><a className="rs-link" href={`/admin/courses/${encodeURIComponent(course.id)}`}>{t('admin.resultsView.courses.open', 'Open course')}</a></td>
    </tr>
  );
}

/** «Курсы»: how each assigned course goes; under it the progress of the learners and the overdue assignments. */
export function ResultsCourses({ data, field }: { data: ResultsData; field: FieldFilter }) {
  const { t } = useTranslation();
  const [now] = useState(() => Date.now());
  const rows = courseResults(withScores(data), now).flatMap((row) => {
    const course = data.courses.find((item) => item.id === row.courseId);
    return course ? [{ row, course }] : [];
  });
  return (
    <div className="rs-overview">
      <div className="lr-card">
        {rows.length === 0 ? <EmptyState message={t('admin.resultsView.courses.empty', 'No course is assigned yet.')} /> : (
          <table aria-label={t('admin.resultsView.tab.courses', 'Courses')} className="lr-table rs-table">
            <thead><tr>
              <th>{t('admin.results.col.course', 'Course')}</th><th>{t('admin.resultsView.courses.assigned', 'Assigned')}</th><th>{t('admin.resultsView.courses.done', 'Completed')}</th>
              <th className="rs-wide">{t('admin.resultsView.courses.overdue', 'Overdue')}</th><th className="rs-wide">{t('admin.resultsView.courses.average', 'Average score')}</th><th />
            </tr></thead>
            <tbody>{rows.map(({ row, course }) => <CourseRow course={course} key={course.id} row={row} />)}</tbody>
          </table>
        )}
      </div>
      {data.hasReport ? (
        <>
          <p className="rs-more"><a className="rs-link" href="/admin/results/courses">{t('courseAnalytics.title', 'Course analytics')}</a></p>
          <AnalyticsFieldFilter groupBy={field.groupBy} onChange={field.onFilters} onGroupBy={field.onGroupBy} value={field.filters} />
        </>
      ) : null}
      <ProgressReport data={data} />
    </div>
  );
}
