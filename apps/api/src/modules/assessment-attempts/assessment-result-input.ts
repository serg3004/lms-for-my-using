/** An attempt as it is read for showing its result. */
export type AttemptResultInput = {
  id: string;
  longreadMetadata?: unknown;
  longreadRevisionId?: string | null;
  organizationId: string;
  assessmentId: string;
  placementId: string | null;
  courseId: string | null;
  userId: string;
  status: string;
  score: number;
  maxScore: number;
  percentage: number;
  passed: boolean;
  startedAt: Date;
  completedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  assessment: {
    id: string;
    title: string;
    slug: string;
    mode?: 'graded' | 'survey';
    passingScore: number;
    passMessage: string | null;
    failMessage: string | null;
    presentation?: unknown;
    showCorrectAnswers: boolean;
    policy?: unknown;
    maxAttempts?: number | null;
  };
  user: {
    id: string;
    email: string;
    firstName: string;
    lastName: string;
  };
  answers?: {
    id: string;
    questionId: string;
    selectedOptionId: string | null;
    selectedOptionIds: unknown;
    response?: unknown;
    frozenQuestion?: unknown;
    reviewPending?: boolean;
    reviewComment?: string | null;
    timedOut?: boolean;
    isCorrect: boolean;
    score: number;
    createdAt: Date;
    updatedAt: Date;
    question: {
      id: string;
      title: string;
      type: string;
      definition?: unknown;
      material?: string | null;
      correctFeedback?: string | null;
      incorrectFeedback?: string | null;
      points: number;
      order: number;
      topic?: string | null;
      options: { id: string; text: string | null; imageUrl: string | null; material?: string | null }[];
    };
    selectedOption: {
      id: string;
      text: string | null;
      imageUrl: string | null;
      material?: string | null;
    } | null;
  }[];
};

type Marked = Pick<NonNullable<AttemptResultInput['answers']>[number], 'response' | 'timedOut' | 'reviewPending' | 'reviewComment'>;

/** What is told about an answer only when there is something to tell. */
export function answerMarks({ response, timedOut, reviewPending, reviewComment }: Marked) {
  return {
    ...(response ? { response } : {}), ...(timedOut ? { timedOut: true } : {}),
    ...(reviewPending ? { reviewPending: true } : {}), ...(reviewComment ? { reviewComment } : {}),
  };
}
