import { useTranslation } from 'react-i18next';

import { apiRequest } from '../../shared/apiClient.js';
import { listCertificates } from '../../shared/api/certificates.js';
import type { PaginatedResponse } from '../../shared/api/types.js';
import { useOptionalSession } from '../../shared/session.js';
import { useAsyncData } from '../../shared/useAsyncData.js';
import type { Assessment, AssessmentResult, Assignment, Course, Progress, ReportsSummary, ResultsData, User } from './types.js';

const page = <T,>(path: string) => apiRequest<PaginatedResponse<T>>(path).then((response) => response.items);

async function loadAttempts(assessments: Assessment[]) {
  const perTest = await Promise.all(assessments.slice(0, 30).map((assessment) => apiRequest<AssessmentResult[]>(`/assessments/${encodeURIComponent(assessment.id)}/results`).catch(() => [] as AssessmentResult[])));
  return perTest.flat();
}

/** The report (with the custom fields) for those who may read it, the plain lists for the others. */
async function loadProgress(wide: boolean, query: string) {
  if (!wide) {
    const progressItems = await page<Progress>('/progress?pageSize=200').catch(() => [] as Progress[]);
    return { hasReport: false, progressItems, overdueAssignments: [], fieldColumn: undefined };
  }
  const report = await apiRequest<ReportsSummary>(query ? `/reports/summary?${query}` : '/reports/summary');
  const progressItems = report.progress.map((item) => ({ ...item, courseId: item.course.id, userId: item.user.id }));
  return { hasReport: true, progressItems, overdueAssignments: report.overdueAssignments, fieldColumn: report.fieldColumn };
}

async function loadResults(wide: boolean, query: string): Promise<ResultsData> {
  const [courses, users, assessments, assignments, certificates, progress] = await Promise.all([
    page<Course>('/courses?pageSize=200'),
    page<User>('/users?pageSize=200'),
    apiRequest<Assessment[]>('/assessments'),
    page<Assignment>('/assignments?pageSize=200').catch(() => [] as Assignment[]),
    listCertificates({ pageSize: 200, view: 'staff' }).then((response) => response.items),
    loadProgress(wide, query),
  ]);
  return { courses, users, assessments, assignments, certificates, attempts: await loadAttempts(assessments), ...progress };
}

export function useResultsData(fieldFilters: string, groupByField: string) {
  const { t } = useTranslation();
  const roles = useOptionalSession()?.currentUser?.roles;
  // Without a session (a test of the markup) the page behaves as for the administrator, like the rights of the buttons.
  const wide = roles === undefined || roles.includes('admin') || roles.includes('manager');
  const params = new URLSearchParams();
  if (fieldFilters) params.set('fieldFilters', fieldFilters);
  if (groupByField) params.set('groupByField', groupByField);
  return useAsyncData<ResultsData>(
    () => loadResults(wide, params.toString()),
    [fieldFilters, groupByField, wide],
    {
      unauthenticated: t('admin.results.sessionExpired', 'Your session expired. Sign in again.'),
      error: t('admin.results.loadError', 'Unable to load results dashboard.'),
    },
  );
}
