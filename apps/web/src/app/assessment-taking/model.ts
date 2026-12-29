import { publicQuestionDefinitionSchema, type QuestionType, type PublicQuestionDefinition, type QuestionResponse } from '@lms/shared/assessment-question-types';
import { exerciseAnswerComplete } from '../../features/longread-exercises/QuestionResponseFields.js';
import { ApiClientError } from '../../shared/apiClient.js';

export type AssessmentQuestion = {
  id: string;
  type: QuestionType;
  definition?: PublicQuestionDefinition | null;
  title: string;
  text: string | null;
  material?: string | null;
  imageUrl?: string | null;
  points: number;
  order: number;
};

export type AssessmentOption = {
  id: string;
  questionId: string;
  text: string | null;
  material?: string | null;
  imageUrl: string | null;
  order: number;
};

export type QuestionWithOptions = AssessmentQuestion & { options: AssessmentOption[] };
export type SelectedAnswer = string | string[] | QuestionResponse;
export type SelectedAnswers = Record<string, SelectedAnswer>;

/** Stands for the answer of a question whose time ran out. */
export const TIMED_OUT = 'timed_out';

export function selectedIds(value: SelectedAnswer | undefined): string[] {
  return Array.isArray(value) ? value : [];
}

export function supportsOptionQuestion(question: { type: string; definition?: unknown }): boolean {
  return ['single_choice', 'multiple_choice', 'true_false'].includes(question.type) && !question.definition;
}

export function supportsTakingQuestion(question: QuestionWithOptions): boolean {
  if (supportsOptionQuestion(question)) return true;
  const parsed = publicQuestionDefinitionSchema.safeParse(question.definition);
  return parsed.success && parsed.data.type === question.type;
}

export function isQuestionAnswered(question: QuestionWithOptions, value: SelectedAnswer | undefined): boolean {
  if (value === TIMED_OUT) return true;
  if (question.definition) {
    return typeof value === 'object' && !Array.isArray(value)
      && exerciseAnswerComplete(question, { questionId: question.id, response: value });
  }
  return question.type === 'multiple_choice' ? selectedIds(value).length > 0 : typeof value === 'string';
}

export function buildAssessmentAnswers(questions: QuestionWithOptions[], selected: SelectedAnswers) {
  return questions.map((question) => {
    const value = selected[question.id];
    if (value === TIMED_OUT) return { questionId: question.id, timedOut: true as const };
    if (!supportsOptionQuestion(question)) {
      if (!question.definition || typeof value !== 'object' || Array.isArray(value) || !isQuestionAnswered(question, value)) {
        throw new Error('This question requires a typed response');
      }
      return { questionId: question.id, response: value };
    }
    if (question.type === 'multiple_choice') {
      return { questionId: question.id, selectedOptionIds: selectedIds(value) };
    }
    return { questionId: question.id, selectedOptionId: typeof value === 'string' ? value : undefined };
  });
}

export function countAnsweredQuestions(questions: QuestionWithOptions[], selected: SelectedAnswers): number {
  return questions.filter((question) => isQuestionAnswered(question, selected[question.id])).length;
}

export function getAssessmentSubmitErrorKey(error: unknown): string {
  if (error instanceof ApiClientError) {
    if (error.status === 401) return 'assessments.sessionExpired';
    if (error.status === 400) {
      const message = error.message.toLowerCase();
      if (message.includes('retry cooldown')) return 'assessments.policy.cooldownActive';
      if (message.includes('not open yet')) return 'assessments.policy.notOpen';
      if (message.includes('availability has ended')) return 'assessments.policy.closed';
      if (message.includes('attempts limit')) return 'assessments.errorAttemptsLimit';
      if (message.includes('course must be completed')) return 'assessments.errorCourseNotComplete';
      if (message.includes('must be published')) return 'assessments.errorNotPublished';
    }
  }
  return 'assessments.errorSubmit';
}

export function getAssessmentOptionLabel(
  option: Pick<AssessmentOption, 'id' | 'text' | 'imageUrl'>,
): string {
  return option.text ?? option.imageUrl ?? option.id;
}

/**
 * A multiple_choice answer can score partial credit (0 < score < points) without an exact
 * match, so `isCorrect` alone would misreport it as an outright wrong answer to the learner.
 */
export function getAnswerOutcome(answer: { isCorrect: boolean; score: number }): 'correct' | 'partial' | 'incorrect' {
  if (answer.isCorrect) return 'correct';
  return answer.score > 0 ? 'partial' : 'incorrect';
}

/** Seconds remaining in a timed attempt's window, based on the server-trusted startedAt — never negative. */
export function computeSecondsLeft(startedAtIso: string, timeLimitMinutes: number, now: number = Date.now()): number {
  const elapsedSeconds = Math.floor((now - new Date(startedAtIso).getTime()) / 1000);
  return Math.max(0, timeLimitMinutes * 60 - elapsedSeconds);
}

/** PR 630: an answer of a "short answer" question that a person grades, so it has no score until the review is done. */
export function isManualAnswer(answer: { question: { definition?: { type: string; manualReview?: boolean } | null } }): boolean {
  const definition = answer.question.definition;
  return definition?.type === 'short_answer' && definition.manualReview === true;
}

/** PR 630: whole minutes between the start and the end of an attempt, at least one. */
export function attemptMinutes(startedAt: string | null, completedAt: string | null): number | null {
  if (!startedAt || !completedAt) return null;
  const spent = Date.parse(completedAt) - Date.parse(startedAt);
  return Number.isFinite(spent) && spent >= 0 ? Math.max(1, Math.round(spent / 60_000)) : null;
}
