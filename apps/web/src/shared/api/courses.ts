import { apiDownloadRequest, apiRequest } from '../apiClient.js';

import type { CourseCompletion, CourseSummary, InstructorCourseSummary, PaginatedResponse } from './types.js';

const coursesPath = '/courses';

export function getCoursePath(courseId: string) {
  return `${coursesPath}/${encodeURIComponent(courseId)}`;
}

export function listCourses(params?: { page?: number; pageSize?: number; folderId?: string; stats?: '1' }) {
  const qs = params ? `?${new URLSearchParams(Object.fromEntries(Object.entries(params).map(([k, v]) => [k, String(v)]))).toString()}` : '';
  return apiRequest<PaginatedResponse<CourseSummary>>(`${coursesPath}${qs}`);
}

/** Plan 28.12: the person's own courses — assigned or already started. */
export function listMyCourses() {
  return apiRequest<PaginatedResponse<CourseSummary>>('/my-courses?page=1&pageSize=100');
}

export function listCourseSummaries(params?: { page?: number; pageSize?: number }) {
  const qs = params ? `?${new URLSearchParams(Object.fromEntries(Object.entries(params).map(([k, v]) => [k, String(v)]))).toString()}` : '';
  return apiRequest<PaginatedResponse<InstructorCourseSummary>>(`${coursesPath}/summary${qs}`);
}

export function getCourseCompletion(courseId: string) {
  return apiRequest<CourseCompletion>(`${getCoursePath(courseId)}/completion`);
}

export function getCourse(courseId: string) {
  return apiRequest<CourseSummary>(getCoursePath(courseId));
}

export type CreateCourseInput = {
  organizationId: string;
  title: string;
  slug: string;
  description?: string;
  category?: string;
  durationMinutes?: number;
  status?: string;
  color?: string | null;
  coverIcon?: string | null;
  /** PR 581: the folder of the course list the course is created in. */
  folderId?: string | null;
};

export type UpdateCourseInput = {
  title?: string;
  slug?: string;
  description?: string;
  category?: string;
  durationMinutes?: number;
  status?: string;
  color?: string | null;
  coverIcon?: string | null;
  strictOrder?: boolean;
  certValidMonths?: number | null;
  selfEnrollmentEnabled?: boolean;
};

export function createCourse(input: CreateCourseInput) {
  return apiRequest<CourseSummary>(coursesPath, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

/** Stage 28.4: the course's own picture (the server keeps it private; the page shows it through `getCourseCoverBlob`). */
export function uploadCourseCover(courseId: string, file: File) {
  const body = new FormData();
  body.append('file', file);
  return apiRequest<{ id: string; coverUpdatedAt: string | null }>(`${getCoursePath(courseId)}/cover`, { method: 'POST', body });
}

export function deleteCourseCover(courseId: string) {
  return apiRequest<{ id: string; coverUpdatedAt: string | null }>(`${getCoursePath(courseId)}/cover`, { method: 'DELETE' });
}

export async function getCourseCoverBlob(courseId: string) {
  return (await apiDownloadRequest(`${getCoursePath(courseId)}/cover/file`)).blob;
}

export function updateCourse(courseId: string, input: UpdateCourseInput) {
  return apiRequest<CourseSummary>(getCoursePath(courseId), {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

export type RequiredCourse = { id: string; title: string };
export type CourseLockState = { open: boolean; strictOrder: boolean; missing: RequiredCourse[] };

export function listCoursePrerequisites(courseId: string) {
  return apiRequest<RequiredCourse[]>(`${getCoursePath(courseId)}/prerequisites`);
}

export function setCoursePrerequisites(courseId: string, courseIds: string[]) {
  return apiRequest<RequiredCourse[]>(`${getCoursePath(courseId)}/prerequisites`, { method: 'PUT', body: JSON.stringify({ courseIds }) });
}

export function getCourseLock(courseId: string) {
  return apiRequest<CourseLockState>(`${getCoursePath(courseId)}/lock`);
}

export function deleteCourse(courseId: string) {
  return apiRequest<void>(getCoursePath(courseId), { method: 'DELETE' });
}

export type CourseInstructor = { id: string; firstName: string; lastName: string | null; email: string };

export function listCourseInstructors(courseId: string) {
  return apiRequest<CourseInstructor[]>(`${getCoursePath(courseId)}/instructors`);
}

export function addCourseInstructor(courseId: string, instructorId: string) {
  return apiRequest<CourseInstructor[]>(`${getCoursePath(courseId)}/instructors`, {
    method: 'POST',
    body: JSON.stringify({ instructorId }),
  });
}

export function removeCourseInstructor(courseId: string, instructorId: string) {
  return apiRequest<CourseInstructor[]>(`${getCoursePath(courseId)}/instructors/${encodeURIComponent(instructorId)}`, {
    method: 'DELETE',
  });
}

export function setCourseStatus(courseId: string, status: 'draft' | 'published' | 'archived') {
  return apiRequest<CourseSummary>(`${getCoursePath(courseId)}/status`, { method: 'PATCH', body: JSON.stringify({ status }) });
}

/** Stage 28.10: a course that allows self-enrollment and is not yet the person's. */
export type EnrollableCourse = { id: string; title: string; description: string | null; lessons: number };

export const listSelfEnrollment = () => apiRequest<EnrollableCourse[]>(`${coursesPath}/self-enrollment`);
export const enrollSelf = (courseId: string) => apiRequest<{ enrolled: true }>(`${getCoursePath(courseId)}/self-enrollment`, { method: 'POST' });
