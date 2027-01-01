import type { AssessmentAttemptResult, AssessmentSummary } from '../../shared/apiClient.js';
import type { startAssessmentAttempt } from '../../shared/api/assessments.js';
import type { RecordedAssessmentAnswer } from '../../shared/api/types.js';
import type { QuestionWithOptions, SelectedAnswers } from './model.js';

export type LearnerAssessmentTakingData = { assessment: AssessmentSummary; questions: QuestionWithOptions[]; startedAttempt?: Awaited<ReturnType<typeof startAssessmentAttempt<QuestionWithOptions>>> };

export type TakingResult = Partial<Pick<AssessmentAttemptResult, 'status' | 'id'>> & Pick<AssessmentAttemptResult, 'passed' | 'score' | 'maxScore' | 'percentage' | 'assessment' | 'answers' | 'effectiveResult'>;

export type TakingPreview = LearnerAssessmentTakingData & {
  startIndex: number;
  recordAnswer: (question: QuestionWithOptions, selected: SelectedAnswers) => Promise<RecordedAssessmentAnswer>;
  submit: (questions: QuestionWithOptions[], selected: SelectedAnswers) => Promise<TakingResult>;
};

export type SubmitState =
  | { status: 'idle' }
  | { status: 'submitting' }
  | { status: 'done'; result: TakingResult; certificateId: string | null }
  | { status: 'error'; message: string };

export type TakingProps = { assessmentId: string; token?: string; preview?: TakingPreview };

export const touchTarget = { minHeight: 44 };
