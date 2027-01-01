import type { QuestionDefinition, QuestionScoringMode, QuestionType } from '@lms/shared/assessment-question-types';

export type EditorOption = {
  id: string;
  text: string | null;
  imageUrl: string | null;
  material?: string | null;
  isCorrect: boolean;
};

export type EditorQuestion = {
  bankEntryId?: string | null;
  id: string;
  type: QuestionType;
  title: string;
  text: string | null;
  imageUrl: string | null;
  material?: string | null;
  points: number;
  definition: QuestionDefinition | null;
  scoringMode: QuestionScoringMode;
  options: EditorOption[];
  correctFeedback?: string | null;
  incorrectFeedback?: string | null;
  /** Stage 28.11: what the question checks; results are summed up by topic. */
  topic?: string | null;
};
