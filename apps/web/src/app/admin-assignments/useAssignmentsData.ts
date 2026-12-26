import { useTranslation } from 'react-i18next';

import { apiRequest } from '../../shared/apiClient.js';
import { listDepartments } from '../../shared/api/departments.js';
import type { PaginatedResponse } from '../../shared/api/types.js';
import { useAsyncData } from '../../shared/useAsyncData.js';
import type { Assignment, Course, Department, Group, Progress, User } from './model.js';

export type AssignmentsData = {
  courses: Course[];
  users: User[];
  groups: Group[];
  departments: Department[];
  assignments: Assignment[];
  progressItems: Progress[];
};

const list = <T,>(path: string) => apiRequest<PaginatedResponse<T>>(path).then((response) => response.items);

async function loadAssignmentsData(): Promise<AssignmentsData> {
  const [courses, users, groups, departments, assignments, progressItems] = await Promise.all([
    list<Course>('/courses?pageSize=200'),
    list<User>('/users?pageSize=200'),
    // Groups and departments are not open to every role that sees this page: the window then offers people only.
    apiRequest<Group[]>('/groups').catch((): Group[] => []),
    listDepartments({ status: 'active', pageSize: 200 }).then((response) => response.items as Department[]).catch((): Department[] => []),
    list<Assignment>('/assignments?pageSize=200'),
    list<Progress>('/progress?pageSize=200'),
  ]);
  return { courses, users, groups, departments, assignments, progressItems };
}

export function useAssignmentsData() {
  const { t } = useTranslation();
  return useAsyncData<AssignmentsData>(loadAssignmentsData, [t], {
    unauthenticated: t('admin.assignments.sessionExpired', 'Your session expired. Sign in again.'),
    error: t('admin.assignments.loadError', 'Unable to load assignment management data.'),
  });
}
