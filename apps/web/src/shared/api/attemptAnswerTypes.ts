import type { QuestionResponse, QuestionDefinition, PublicQuestionDefinition } from '@lms/shared/assessment-question-types';

export type CreateAttemptAnswerInput = {
  questionId: string;
  response?: QuestionResponse;
  selectedOptionId?: string;
  selectedOptionIds?: string[];
  timedOut?: true;
};

export type RecordedAssessmentAnswer = Pick<AttemptAnswerResult, 'correctDefinition' | 'correctOptions' | 'feedback'> & {
  answer: CreateAttemptAnswerInput;
  isCorrect?: boolean;
};

export type AttemptAnswerResult = {
  reviewComment?: string;
  feedback?: string | null;
  id: string;
  response?: QuestionResponse;
  correctDefinition?: QuestionDefinition;
  questionId: string;
  /** Stage 28.11: the time of the question ran out before it was answered. */
  timedOut?: boolean;
  selectedOptionId: string | null;
  selectedOptionIds: unknown;
  isCorrect: boolean;
  score: number;
  question: { id: string; title: string; type: string; points: number; order: number; topic?: string | null; material?: string | null; definition?: PublicQuestionDefinition; options?: { id: string; text: string | null; imageUrl: string | null; material?: string | null }[] };
  selectedOption: { id: string; text: string | null; imageUrl: string | null; material?: string | null } | null;
  /** Only present when the assessment author enabled showCorrectAnswers. */
  correctOptions?: { id: string; text: string | null; imageUrl: string | null; material?: string | null }[];
};
