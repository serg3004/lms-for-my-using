import type { TFunction } from 'i18next';

import { downloadCsvFile } from '../../shared/downloadCsv.js';
import { formatNullableDate } from '../../shared/formatDate.js';
import { userLabel } from '../certificates/IssueCertificateWindow.js';
import type { AssessmentResult, Course, Progress, User } from './types.js';

export function findCourseTitle(courses: Course[], courseId: string) {
  return courses.find((course) => course.id === courseId)?.title ?? courseId;
}

export function findUserLabel(users: User[], userId: string) {
  const user = users.find((item) => item.id === userId);
  return user ? userLabel(user) : userId;
}

export function findUserEmail(users: User[], userId: string) {
  return users.find((item) => item.id === userId)?.email ?? '';
}

export function progressPercent(progress: Progress) {
  return progress.longread?.percentage ?? (progress.status === 'completed' ? 100 : (progress.score ?? 0));
}

export function serializeCsv(rows: string[][]) {
  return rows.map((row) => row.map((value) => `"${value.replace(/"/g, '""')}"`).join(',')).join('\r\n');
}

const today = () => new Date().toISOString().slice(0, 10);

function chapterText(progress: Progress, t: TFunction) {
  return progress.longread?.chapters.map((chapter) => {
    const why = chapter.reasons.length ? ` (${[...new Set(chapter.reasons.map((reason) => t(`longreadProgress.reasons.${reason.code}`, { count: reason.remainingSeconds ?? 0 })))].join('; ')})` : '';
    return `${chapter.title ?? chapter.anchor}: ${t(chapter.completedAt ? 'longreadProgress.done' : 'longreadProgress.incomplete')}${why}`;
  }).join(' | ') ?? '';
}

function longreadCells(progress: Progress, t: TFunction) {
  const read = progress.longread;
  return [progress.lesson?.title ?? '', read ? String(read.version) : '', read ? t(read.completed ? 'longreadProgress.done' : 'longreadProgress.incomplete') : '', chapterText(progress, t)];
}

export function buildProgressExportRows(courses: Course[], users: User[], progressItems: Progress[], t: TFunction, fieldColumn?: string) {
  const header = [t('admin.results.col.learner', 'Learner'), t('admin.results.col.course', 'Course'), t('admin.results.col.progress', 'Progress'), t('admin.results.col.score', 'Score')];
  const withLongreads = progressItems.some((progress) => !!progress.longread);
  if (withLongreads) header.push(t('longreadProgress.lesson'), t('longreadProgress.versionLabel'), t('longreadProgress.status'), t('longreadProgress.chapters'));
  if (fieldColumn) header.push(fieldColumn);
  const rows = progressItems.map((progress) => [
    findUserLabel(users, progress.userId),
    findCourseTitle(courses, progress.courseId),
    `${progressPercent(progress)}%`,
    progress.score != null ? `${progress.score}%` : '',
    ...(withLongreads ? longreadCells(progress, t) : []),
    ...(fieldColumn ? [progress.fieldLabel ?? ''] : []),
  ]);
  if (fieldColumn) {
    // Custom labels are supplied by administrators and may start with a spreadsheet formula prefix.
    for (const row of [header, ...rows]) {
      const index = row.length - 1;
      if (/^[=+@-]/.test(row[index] ?? '')) row[index] = "'" + row[index];
    }
  }
  return [header, ...rows];
}

export function downloadResultsCsv(data: { courses: Course[]; users: User[]; progressItems: Progress[]; fieldColumn?: string }, t: TFunction) {
  downloadCsvFile(`results-${today()}.csv`, serializeCsv(buildProgressExportRows(data.courses, data.users, data.progressItems, t, data.fieldColumn)));
}

export function buildAssessmentResultsExportRows(results: AssessmentResult[], users: User[], t: TFunction): string[][] {
  const header = [t('admin.results.col.learner', 'Learner'), t('admin.results.col.score', 'Score'), t('admin.results.col.status', 'Status'), t('admin.results.col.date', 'Date')];
  const rows = results.map((result) => [
    findUserLabel(users, result.userId),
    `${result.score}/${result.maxScore} (${result.percentage}%)`,
    result.passed ? t('admin.results.passed', 'Passed') : t('admin.results.failed', 'Failed'),
    formatNullableDate(result.completedAt, '—'),
  ]);
  return [header, ...rows];
}

export function downloadAssessmentResultsCsv(results: AssessmentResult[], users: User[], t: TFunction) {
  downloadCsvFile(`assessment-results-${today()}.csv`, serializeCsv(buildAssessmentResultsExportRows(results, users, t)));
}

export async function downloadAssessmentResultsXlsx(results: AssessmentResult[], users: User[], t: TFunction) {
  const rows = buildAssessmentResultsExportRows(results, users, t);
  const { Workbook } = await import('exceljs');
  const workbook = new Workbook();
  workbook.addWorksheet('Results').addRows(rows);
  const buffer = await workbook.xlsx.writeBuffer();

  const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `assessment-results-${today()}.xlsx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
