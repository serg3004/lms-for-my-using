import { normalizeQuestionText, questionDefinitionSchema, questionResponseSchema, type QuestionDefinition, type QuestionResponse } from '@lms/shared/assessment-question-types';
import { frozenAnswerQuestionSchema } from '../../common/assessment-frozen.js';

/** A value of one comparison row: text, a yes or no of a true or false question, or nothing when the employee gave no answer. */
export type ReportValue = string | boolean | null;
export type ReportRow = { index: number; label: string | null; given: ReportValue; expected: ReportValue; right: boolean | null };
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

const text = (value: string | null | undefined) => value ?? null;

function parseResponse(value: unknown): QuestionResponse | null {
  const parsed = questionResponseSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/** Rows of a question with a typed definition: the answer of the employee next to the right one. */
function definedRows(definition: QuestionDefinition, response: QuestionResponse | null, answer: { isCorrect: boolean; reviewPending: boolean }): ReportRow[] {
  const typed = response && response.type === definition.type ? response : null;
  switch (definition.type) {
    case 'true_false': {
      const given = typed?.type === 'true_false' ? typed.value : null;
      return [{ index: 1, label: null, given, expected: definition.correctAnswer, right: given === null ? false : given === definition.correctAnswer }];
    }
    case 'matching': {
      const given = new Map(typed?.type === 'matching' ? typed.pairs.map((pair) => [pair.leftId, pair.rightId] as const) : []);
      const right = new Map(definition.right.map((item) => [item.id, item.text] as const));
      const correct = new Map(definition.correctPairs.map((pair) => [pair.leftId, pair.rightId] as const));
      return definition.left.map((item, index) => ({
        index: index + 1, label: item.text, given: text(right.get(given.get(item.id) ?? '')), expected: text(right.get(correct.get(item.id) ?? '')),
        right: given.get(item.id) !== undefined && given.get(item.id) === correct.get(item.id),
      }));
    }
    case 'ordering': {
      const items = new Map(definition.items.map((item) => [item.id, item.text] as const));
      const given = typed?.type === 'ordering' ? typed.itemIds : [];
      return definition.correctOrder.map((id, index) => ({
        index: index + 1, label: null, given: text(items.get(given[index] ?? '')), expected: text(items.get(id)), right: given[index] === id,
      }));
    }
    case 'fill_blank': {
      const given = new Map(typed?.type === 'fill_blank' ? typed.blanks.map((blank) => [blank.blankId, blank.value] as const) : []);
      return definition.blanks.map((blank, index) => {
        const value = given.get(blank.id);
        const accepted = blank.acceptedAnswers.map((variant) => normalizeQuestionText(variant, definition));
        return {
          index: index + 1, label: null, given: value ?? null, expected: blank.acceptedAnswers.join(' / '),
          right: value !== undefined && accepted.includes(normalizeQuestionText(value, definition)),
        };
      });
    }
    case 'short_answer': {
      const given = typed?.type === 'short_answer' ? typed.text : null;
      return [{
        index: 1, label: null, given, expected: definition.manualReview ? null : definition.acceptedAnswers.join(' / '),
        right: answer.reviewPending ? null : answer.isCorrect,
      }];
    }
    case 'image_drop': {
      const objects = new Map(definition.objects.map((item) => [item.id, item.text || null] as const));
      const given = new Map(typed?.type === 'image_drop' ? typed.placements.map((pair) => [pair.zoneId, pair.objectId] as const) : []);
      return definition.correctPairs.map((pair, index) => ({
        index: index + 1, label: null, given: text(objects.get(given.get(pair.zoneId) ?? '')), expected: text(objects.get(pair.objectId)),
        right: given.get(pair.zoneId) === pair.objectId,
      }));
    }
    case 'card_sort': {
      const categories = new Map(definition.categories.map((item) => [item.id, item.text] as const));
      const given = new Map(typed?.type === 'card_sort' ? typed.placements.map((placement) => [placement.cardId, placement.categoryId] as const) : []);
      const cards = new Map(definition.cards.map((card) => [card.id, card.text || null] as const));
      return definition.correctPlacements.map((placement, index) => ({
        index: index + 1, label: cards.get(placement.cardId) ?? null, given: text(categories.get(given.get(placement.cardId) ?? '')), expected: text(categories.get(placement.categoryId)),
        right: given.get(placement.cardId) === placement.categoryId,
      }));
    }
  }
}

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
