import type { EffectiveAssessmentResult } from '@lms/shared/assessment-policy';
import { questionDefinitionSchema } from '@lms/shared/assessment-question-types';
import type { Prisma } from '@prisma/client';

import { frozenAnswerQuestionSchema, longreadResultMetadataSchema, publicLongreadContext } from '../../common/assessment-frozen.js';
import { readAssessmentPolicy, withRaisedLimit } from '../../common/assessment-policy.js';
import { publicQuestionDefinition } from '../../common/assessment-question-definition.js';
import { answerMarks, type AttemptResultInput } from './assessment-result-input.js';

/* How a stored attempt is shown to a person: which questions, which answers and whether the right ones are revealed. */

export const attemptResultSummarySelect = {
  longreadRevisionId: true,
  longreadMetadata: true,
  id: true,
  organizationId: true,
  assessmentId: true,
  placementId: true,
  courseId: true,
  userId: true,
  status: true,
  score: true,
  maxScore: true,
  percentage: true,
  passed: true,
  startedAt: true,
  completedAt: true,
  createdAt: true,
  updatedAt: true,
  assessment: {
    select: {
      id: true,
      title: true,
      slug: true,
      mode: true,
      passingScore: true,
      passMessage: true,
      failMessage: true,
      presentation: true,
      showCorrectAnswers: true,
      policy: true,
      maxAttempts: true,
    },
  },
  user: {
    select: {
      id: true,
      email: true,
      firstName: true,
      lastName: true,
    },
  },
} as const satisfies Prisma.AssessmentAttemptSelect;

export const attemptResultDetailSelect = {
  ...attemptResultSummarySelect,
  answers: {
    where: { deletedAt: null },
    orderBy: { createdAt: 'asc' },
    select: {
      id: true,
      questionId: true,
      selectedOptionId: true,
      selectedOptionIds: true,
      frozenQuestion: true,
      response: true,
      reviewPending: true,
      reviewComment: true,
      isCorrect: true,
      score: true,
      timedOut: true,
      createdAt: true,
      updatedAt: true,
      question: {
        select: {
          id: true,
          title: true,
          type: true,
          definition: true,
          correctFeedback: true,
          incorrectFeedback: true,
          points: true,
          order: true,
          topic: true,
          options: {
            where: { deletedAt: null, isCorrect: true },
            select: { id: true, text: true, imageUrl: true, material: true },
          },
        },
      },
      selectedOption: {
        select: {
          id: true,
          text: true,
          imageUrl: true, material: true,
        },
      },
    },
  },
} as const satisfies Prisma.AssessmentAttemptSelect;

/** The test as the learner saw it, when the answers kept a copy of it. */
export function resultAssessment(attempt: AttemptResultInput) {
  const frozen = frozenAnswerQuestionSchema.safeParse(attempt.answers?.[0]?.frozenQuestion);
  if (!frozen.success || 'blockId' in frozen.data) return attempt.assessment;
  return { ...attempt.assessment, ...frozen.data.question.assessment, ...frozen.data.resultSettings };
}

type Answer = NonNullable<AttemptResultInput['answers']>[number];
type Rules = { status: string; longread: boolean; revealAll: boolean; policy: Partial<ReturnType<typeof readAssessmentPolicy>> };

/** The copy of the question kept with the answer; a longread answer and a test answer keep different copies. */
function frozenCopy(answer: Answer, longread: boolean) {
  const snapshot = frozenAnswerQuestionSchema.safeParse(answer.frozenQuestion);
  return snapshot.success && longread === ('blockId' in snapshot.data) ? snapshot.data : null;
}
type Frozen = ReturnType<typeof frozenCopy>;

function reveals(rules: Rules, frozen: Frozen, answer: Answer) {
  if (rules.status !== 'completed') return false;
  if (rules.longread) return Boolean(frozen && 'revealAnswers' in frozen && frozen.revealAnswers);
  return rules.revealAll || (!answer.isCorrect && rules.policy.incorrectAnswer === 'review');
}

function correctOptionsOf(frozen: Frozen, answer: Answer) {
  if (!frozen) return answer.question.options;
  return frozen.question.options.filter((option) => option.isCorrect).map(({ id, text, imageUrl, material }) => ({ id, text, imageUrl, material }));
}

function selectedOptionOf(frozen: Frozen, answer: Answer) {
  if (!frozen) return answer.selectedOption;
  const selected = frozen.question.options.find((option) => option.id === answer.selectedOptionId);
  return selected ? { id: selected.id, text: selected.text, imageUrl: selected.imageUrl, material: selected.material } : null;
}

function feedbackOf(question: { correctFeedback?: string | null; incorrectFeedback?: string | null }, answer: Answer) {
  const key = answer.isCorrect ? 'correctFeedback' : 'incorrectFeedback';
  return question[key] === undefined ? answer.question[key] : question[key];
}

function shownQuestion(frozen: Frozen, answer: Answer) {
  const question = frozen ? frozen.question : answer.question;
  const definition = questionDefinitionSchema.safeParse(question.definition);
  return { question, definition: definition.success && definition.data.type === question.type ? definition.data : null, parsed: definition };
}

/** A hand-checked text answer has no "right answer" to reveal. */
const revealsDefinition = (parsed: ReturnType<typeof shownQuestion>['parsed']) =>
  !(parsed.success && parsed.data.type === 'short_answer' && parsed.data.manualReview);

function answerView(answer: Answer, rules: Rules) {
  const frozen = frozenCopy(answer, rules.longread);
  const { question, definition, parsed } = shownQuestion(frozen, answer);
  const reveal = reveals(rules, frozen, answer);
  return {
    id: answer.id, questionId: answer.questionId, selectedOptionId: answer.selectedOptionId, selectedOptionIds: answer.selectedOptionIds,
    ...answerMarks(answer), isCorrect: answer.isCorrect, score: answer.score,
    createdAt: answer.createdAt, updatedAt: answer.updatedAt,
    question: { id: question.id, title: question.title, type: question.type, points: question.points, material: question.material, order: question.order, topic: question.topic ?? answer.question.topic,
      ...(frozen ? { options: frozen.question.options.map(({ id, text, imageUrl, material }) => ({ id, text, imageUrl, material })) } : {}),
      ...(definition ? { definition: publicQuestionDefinition(definition, `result:${answer.id}`) } : {}) },
    ...(rules.status === 'completed' && rules.policy.showFeedback ? { feedback: feedbackOf(question, answer) } : {}),
    selectedOption: selectedOptionOf(frozen, answer),
    ...(reveal && question.definition && revealsDefinition(parsed) ? { correctDefinition: question.definition } : {}),
    correctOptions: reveal ? correctOptionsOf(frozen, answer) : undefined,
  };
}

type Shown = { effectiveResult?: EffectiveAssessmentResult; attemptsUsed?: number; extra?: number };

export function toAttemptResult(attempt: AttemptResultInput, { effectiveResult, attemptsUsed = 0, extra = 0 }: Shown = {}) {
  const context = longreadResultMetadataSchema.safeParse(attempt.longreadMetadata);
  const assessment = withRaisedLimit(resultAssessment(attempt), extra);
  const policy = context.success || attempt.longreadRevisionId ? {} : readAssessmentPolicy(assessment.policy);
  const visibility = policy.answerVisibility ?? (assessment.showCorrectAnswers ? 'submitted' : 'never');
  const revealAll = visibility === 'submitted' || (visibility === 'last' && !!assessment.maxAttempts && attemptsUsed >= assessment.maxAttempts);
  const rules = { status: attempt.status, longread: context.success, revealAll, policy };
  return {
    id: attempt.id,
    ...(effectiveResult ? { effectiveResult } : {}),
    organizationId: attempt.organizationId,
    assessmentId: attempt.assessmentId,
    placementId: attempt.placementId,
    courseId: attempt.courseId,
    userId: attempt.userId,
    status: attempt.status,
    score: attempt.score,
    maxScore: attempt.maxScore,
    percentage: attempt.percentage,
    passed: attempt.passed,
    startedAt: attempt.startedAt,
    completedAt: attempt.completedAt,
    createdAt: attempt.createdAt,
    updatedAt: attempt.updatedAt,
    assessment: context.success ? { ...attempt.assessment, title: context.data.title, passingScore: context.data.passingScore } : assessment,
    ...(context.success ? { longread: publicLongreadContext(context.data) } : {}),
    user: attempt.user,
    answers: attempt.answers?.map((answer) => answerView(answer, rules)) ?? [],
  };
}
