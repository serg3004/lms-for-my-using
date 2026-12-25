import { apiRequest } from '../apiClient.js';

import type { CreateLessonCompletionInput, LessonSummary, LessonWithCourseSummary, PaginatedResponse, ProgressSummary } from './types.js';

export function getCourseLessonsPath(courseId: string) {
  return `/courses/${encodeURIComponent(courseId)}/lessons`;
}

export function getLessonPath(lessonId: string) {
  return `/lessons/${encodeURIComponent(lessonId)}`;
}

export function listLessons(courseId: string) {
  return apiRequest<LessonSummary[]>(getCourseLessonsPath(courseId));
}

export function listAllLessons(params?: { page?: number; pageSize?: number }) {
  const qs = params ? `?${new URLSearchParams(Object.fromEntries(Object.entries(params).map(([k, v]) => [k, String(v)]))).toString()}` : '';
  return apiRequest<PaginatedResponse<LessonWithCourseSummary>>(`/lessons${qs}`);
}

export function getLesson(lessonId: string) {
  return apiRequest<LessonSummary>(getLessonPath(lessonId));
}

export type CreateLessonInput = {
  organizationId: string;
  title: string;
  slug: string;
  description?: string;
  type?: string;
  order?: number;
  sectionTitle?: string | null;
  durationMinutes?: number | null;
  folderId?: string | null;
  status?: string;
};

export type UpdateLessonInput = {
  title?: string;
  description?: string | null;
  type?: string;
  order?: number;
  sectionTitle?: string | null;
  durationMinutes?: number | null;
  folderId?: string | null;
  status?: string;
};

export function createLesson(courseId: string, input: CreateLessonInput) {
  return apiRequest<LessonSummary>(getCourseLessonsPath(courseId), {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function updateLesson(lessonId: string, input: UpdateLessonInput) {
  return apiRequest<LessonSummary>(getLessonPath(lessonId), {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

export function reorderLessons(courseId: string, lessonIds: string[]) {
  return apiRequest<LessonSummary[]>(`${getCourseLessonsPath(courseId)}/order`, {
    method: 'PATCH',
    body: JSON.stringify({ lessonIds }),
  });
}

export function deleteLesson(lessonId: string) {
  return apiRequest<void>(getLessonPath(lessonId), {
    method: 'DELETE',
  });
}

export function markLessonComplete(input: CreateLessonCompletionInput) {
  return apiRequest<ProgressSummary>('/progress', {
    method: 'POST',
    body: JSON.stringify({
      ...input,
      status: 'completed',
      completedAt: new Date().toISOString(),
    }),
  });
}

export const markLessonCompleted = markLessonComplete;

export type LessonQuery = { page?: number; pageSize?: number; q?: string; courseId?: string; status?: string; type?: string; folderId?: string };
export type LessonList = PaginatedResponse<LessonWithCourseSummary> & { typeCounts: Record<string, number> };
export type LessonBoard = { columns: { status: 'draft' | 'published' | 'archived'; total: number; items: LessonWithCourseSummary[] }[] };

function queryOf(params: LessonQuery) {
  const entries = Object.entries(params).filter(([, value]) => value !== undefined && value !== '').map(([key, value]) => [key, String(value)] as [string, string]);
  return entries.length > 0 ? `?${new URLSearchParams(entries).toString()}` : '';
}

/** Stage 28.3: the task list with the server-side filters and the counters of the types. */
export function listLessonPage(params: LessonQuery) {
  return apiRequest<LessonList>(`/lessons${queryOf(params)}`);
}

export function getLessonBoard(params: Omit<LessonQuery, 'page' | 'pageSize'>) {
  return apiRequest<LessonBoard>(`/lessons/board${queryOf(params)}`);
}
