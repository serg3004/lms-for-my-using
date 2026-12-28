import { apiRequest } from '../apiClient.js';

export type CourseRating = { average: number | null; count: number; mine: { score: number; comment: string | null } | null; canRate: boolean };
export type LessonQuestion = { id: string; question: string; answer: string | null; createdAt: string; answeredAt: string | null };
export type CourseFeedback = {
  average: number | null;
  count: number;
  ratings: { id: string; score: number; comment: string | null; updatedAt: string; name: string }[];
  questions: (LessonQuestion & { lesson: string; name: string })[];
};

const course = (courseId: string) => `/courses/${encodeURIComponent(courseId)}`;
const lesson = (lessonId: string) => `/lessons/${encodeURIComponent(lessonId)}/questions`;

export const getCourseRating = (courseId: string) => apiRequest<CourseRating>(`${course(courseId)}/rating`);
export const rateCourse = (courseId: string, input: { score: number; comment: string }) =>
  apiRequest<CourseRating>(`${course(courseId)}/rating`, { method: 'PUT', body: JSON.stringify(input) });
export const getCourseFeedback = (courseId: string) => apiRequest<CourseFeedback>(`${course(courseId)}/feedback`);
export const listLessonQuestions = (lessonId: string) => apiRequest<{ items: LessonQuestion[] }>(lesson(lessonId));
export const askLessonQuestion = (lessonId: string, question: string) =>
  apiRequest<LessonQuestion>(lesson(lessonId), { method: 'POST', body: JSON.stringify({ question }) });
export const answerLessonQuestion = (id: string, answer: string) =>
  apiRequest<{ answered: true }>(`/lesson-questions/${encodeURIComponent(id)}/answer`, { method: 'PUT', body: JSON.stringify({ answer }) });
