import type { QuestionType as ApiQuestionType, QuestionDefinition } from '@lms/shared/assessment-question-types';
import { ApiClientError } from '../../shared/apiClient.js';
import { slugify } from '../../shared/slugify.js';
import { getAssessmentOptionLabel, type QuestionWithOptions } from '../assessment-taking/model.js';

export type Course = { id: string; organizationId: string; title: string; status: string };
export type Lesson = { id: string; title: string; order: number };
export type AssessmentStatus = 'draft' | 'published' | 'archived';
export type AssessmentMode = 'graded' | 'survey';
export type Assessment = { id: string; mode?: AssessmentMode; courseId?: string | null; folderId?: string | null; isLongreadExercise?: boolean; title: string; slug: string; description: string | null; passingScore: number; maxAttempts: number | null; timeLimitMinutes?: number | null; availableAfterCourseCompletion: boolean; passMessage: string | null; failMessage: string | null; showCorrectAnswers: boolean; randomizeOrder: boolean; status: string };
type QuestionType = ApiQuestionType;
export type Question = { id: string; organizationId: string; type: QuestionType; definition?: QuestionDefinition | null; title: string; text: string | null; points: number; order: number };
export type AnswerOption = { id: string; text: string | null; imageUrl: string | null; isCorrect: boolean; order: number };
export type SaveState = { status: 'idle' | 'saving' | 'error'; message?: string };

export type AssessmentPreviewAnswer = {
  questionId: string;
  selectedOptionId?: string;
  selectedOptionIds?: string[];
  isCorrect: boolean;
  score: number;
};
export type AssessmentPreviewResult = { score: number; maxScore: number; percentage: number; passed: boolean; answers: AssessmentPreviewAnswer[] };

export function buildPreviewQuestionsWithOptions(questions: Question[], options: Record<string, AnswerOption[]>): QuestionWithOptions[] {
  return questions.map((question) => ({
    ...question,
    options: (options[question.id] ?? []).map((option) => ({ ...option, questionId: question.id })),
  }));
}

/** Renders a graded preview answer's selection back to a human-readable label, for the result breakdown. */
export function describePreviewAnswerSelection(answer: AssessmentPreviewAnswer, questionOptions: AnswerOption[]): string {
  if (answer.selectedOptionIds) {
    const labels = answer.selectedOptionIds
      .map((id) => questionOptions.find((option) => option.id === id))
      .filter((option): option is AnswerOption => Boolean(option))
      .map((option) => getAssessmentOptionLabel(option));
    return labels.length > 0 ? labels.join(', ') : '—';
  }

  if (answer.selectedOptionId) {
    const option = questionOptions.find((o) => o.id === answer.selectedOptionId);
    return option ? getAssessmentOptionLabel(option) : '—';
  }

  return '—';
}
export type AssessmentForm = { mode: AssessmentMode; title: string; description: string; passingScore: string; maxAttempts: string; timeLimitMinutes: string; availableAfterCourseCompletion: boolean; passMessage: string; failMessage: string; showCorrectAnswers: boolean; randomizeOrder: boolean; status: AssessmentStatus };

export const ASSESSMENT_STATUSES: AssessmentStatus[] = ['draft', 'published', 'archived'];
export const emptyAssessmentForm = (): AssessmentForm => ({ mode: 'graded', title: '', description: '', passingScore: '70', maxAttempts: '', timeLimitMinutes: '', availableAfterCourseCompletion: true, passMessage: '', failMessage: '', showCorrectAnswers: false, randomizeOrder: false, status: 'draft' });
export const assessmentToForm = (assessment: Assessment): AssessmentForm => ({ mode: assessment.mode ?? 'graded', title: assessment.title, description: assessment.description ?? '', passingScore: String(assessment.passingScore), maxAttempts: assessment.maxAttempts === null ? '' : String(assessment.maxAttempts), timeLimitMinutes: String(assessment.timeLimitMinutes ?? ''), availableAfterCourseCompletion: assessment.availableAfterCourseCompletion, passMessage: assessment.passMessage ?? '', failMessage: assessment.failMessage ?? '', showCorrectAnswers: assessment.showCorrectAnswers, randomizeOrder: assessment.randomizeOrder, status: assessment.status as AssessmentStatus });

export type FormAction = { type: 'change'; field: keyof AssessmentForm; value: string | boolean } | { type: 'reset'; value?: AssessmentForm };
export function assessmentFormReducer(state: AssessmentForm, action: FormAction): AssessmentForm {
  if (action.type === 'reset') return action.value ?? emptyAssessmentForm();
  return { ...state, [action.field]: action.value };
}

export type ValidAssessmentForm = { mode: AssessmentMode; title: string; slug: string; description: string | null; passingScore: number; maxAttempts: number | null; timeLimitMinutes?: number | null; availableAfterCourseCompletion: boolean; passMessage: string | null; failMessage: string | null; showCorrectAnswers: boolean; randomizeOrder: boolean; status: AssessmentStatus };
const isPositiveLimit = (value: number) => Number.isInteger(value) && value >= 1;

/** The numbers of the form, or null when one of them is out of its range. */
function formNumbers(form: AssessmentForm) {
  const passingScore = Number(form.passingScore);
  const maxAttempts = form.maxAttempts.trim() ? Number(form.maxAttempts) : null;
  const timeLimitMinutes = form.timeLimitMinutes?.trim() ? Number(form.timeLimitMinutes) : null;
  if (timeLimitMinutes !== null && (!isPositiveLimit(timeLimitMinutes) || timeLimitMinutes > 2147483647)) return null;
  if (!Number.isInteger(passingScore) || passingScore < 0 || passingScore > 100) return null;
  if (maxAttempts !== null && !isPositiveLimit(maxAttempts)) return null;
  return { passingScore, maxAttempts, timeLimitMinutes };
}

export function mapAssessmentForm(form: AssessmentForm, fallbackSlug = ''): ValidAssessmentForm | null {
  const title = form.title.trim();
  const slug = slugify(title, 120) || fallbackSlug;
  const numbers = formNumbers(form);
  if (!numbers || !title || !slug) return null;
  const { passingScore, maxAttempts, timeLimitMinutes } = numbers;
  return { mode: form.mode, title, slug, description: form.description.trim() || null, passingScore, maxAttempts, ...(timeLimitMinutes !== null ? { timeLimitMinutes } : {}), availableAfterCourseCompletion: form.availableAfterCourseCompletion, passMessage: form.passMessage.trim() || null, failMessage: form.failMessage.trim() || null, showCorrectAnswers: form.showCorrectAnswers, randomizeOrder: form.randomizeOrder, status: form.status };
}

/** Extracts the user-facing message from an ApiClientError, falling back to a generic message for any other error. */
export function resolveApiErrorMessage(error: unknown, fallback: string): string {
  return error instanceof ApiClientError ? error.message : fallback;
}

export function getAssessmentBuilderLoadErrorKey(error: unknown): string {
  return error instanceof ApiClientError && error.status === 401 ? 'admin.assessmentBuilder.sessionExpired' : 'admin.assessmentBuilder.loadError';
}
