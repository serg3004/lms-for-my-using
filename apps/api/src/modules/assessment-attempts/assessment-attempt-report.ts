import { questionDefinitionSchema } from '@lms/shared/assessment-question-types';
import { frozenAnswerQuestionSchema } from '../../common/assessment-frozen.js';
import { definedRows, parseResponse, type ReportRow, type ReportValue } from './assessment-attempt-report-rows.js';

export type { ReportRow, ReportValue };
export type ReportOption = { id: string; text: string | null; correct: boolean; selected: boolean };
export type ReportQuestionStatus = 'correct' | 'partial' | 'incorrect' | 'pending';
export type ReportQuestion = {
  id: string; number: number; type: string; title: string; text: string | null; points: number; score: number;
  status: ReportQuestionStatus;
  /** Choice questions: every option with the marks "correct" and "chosen by the employee". */
  options: ReportOption[];
  /** The other question types: the answer given next to the right one, row by row. */
  rows: ReportRow[];
  comment: string | null;
};

export type ReportAnswerInput = {
  questionId: string;
  selectedOptionId: string | null;
  selectedOptionIds: unknown;
  response: unknown;
  frozenQuestion: unknown;
  reviewPending: boolean;
  reviewComment: string | null;
  isCorrect: boolean;
  score: number;
  question: {
    id: string; type: string; title: string; text: string | null; points: number; order: number; definition: unknown;
    options: { id: string; text: string | null; isCorrect: boolean; order: number }[];
  };
};

type QuestionView = ReportAnswerInput['question'];

/** The question as the employee saw it: the snapshot kept with the answer, or (for an old attempt without one) the current question. */
function viewOf(answer: ReportAnswerInput): QuestionView {
  const frozen = frozenAnswerQuestionSchema.safeParse(answer.frozenQuestion);
  if (!frozen.success) return answer.question;
  const { id, type, title, text: body, points, order, definition, options } = frozen.data.question;
  return { id, type, title, text: body, points, order, definition, options: options.map(({ id: optionId, text: label, isCorrect, order: position }) => ({ id: optionId, text: label, isCorrect, order: position })) };
}

export function buildReportQuestions(answers: ReportAnswerInput[]): ReportQuestion[] {
  return answers
    .map((answer) => ({ answer, question: viewOf(answer) }))
    .sort((a, b) => a.question.order - b.question.order || a.question.id.localeCompare(b.question.id))
    .map(({ answer, question }, index) => {
      const definition = questionDefinitionSchema.safeParse(question.definition);
      const chosen = new Set<string>([
        ...(answer.selectedOptionId ? [answer.selectedOptionId] : []),
        ...(Array.isArray(answer.selectedOptionIds) ? answer.selectedOptionIds.filter((id): id is string => typeof id === 'string') : []),
      ]);
      const status: ReportQuestionStatus = answer.reviewPending ? 'pending' : answer.isCorrect ? 'correct' : answer.score > 0 ? 'partial' : 'incorrect';
      return {
        id: question.id, number: index + 1, type: question.type, title: question.title, text: question.text, points: question.points, score: answer.score, status,
        options: definition.success ? [] : [...question.options].sort((a, b) => a.order - b.order || a.id.localeCompare(b.id))
          .map((option) => ({ id: option.id, text: option.text, correct: option.isCorrect, selected: chosen.has(option.id) })),
        rows: definition.success ? definedRows(definition.data, parseResponse(answer.response), answer) : [],
        comment: answer.reviewComment,
      };
    });
}
