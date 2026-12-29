import { normalizeQuestionText, questionResponseSchema, type QuestionDefinition, type QuestionResponse } from '@lms/shared/assessment-question-types';

/** A value of one comparison row: text, a yes or no of a true or false question, or nothing when the employee gave no answer. */
export type ReportValue = string | boolean | null;
export type ReportRow = { index: number; label: string | null; given: ReportValue; expected: ReportValue; right: boolean | null };

type Marks = { isCorrect: boolean; reviewPending: boolean };
type Type = QuestionDefinition['type'];
type Definition<T extends Type> = Extract<QuestionDefinition, { type: T }>;
type Response<T extends Type> = Extract<QuestionResponse, { type: T }> | null;
type Builders = { [T in Type]: (definition: Definition<T>, response: Response<T>, answer: Marks) => ReportRow[] };

const text = (value: string | null | undefined) => value ?? null;

export function parseResponse(value: unknown): QuestionResponse | null {
  const parsed = questionResponseSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/** One row of a question answered with a single value. */
const single = (given: ReportValue, expected: ReportValue, right: boolean | null): ReportRow[] => [{ index: 1, label: null, given, expected, right }];

const builders: Builders = {
  true_false(definition, response) {
    const given = response?.value ?? null;
    return single(given, definition.correctAnswer, given === null ? false : given === definition.correctAnswer);
  },
  matching(definition, response) {
    const given = new Map(response?.pairs.map((pair) => [pair.leftId, pair.rightId] as const));
    const right = new Map(definition.right.map((item) => [item.id, item.text] as const));
    const correct = new Map(definition.correctPairs.map((pair) => [pair.leftId, pair.rightId] as const));
    return definition.left.map((item, index) => ({
      index: index + 1, label: item.text, given: text(right.get(given.get(item.id) ?? '')), expected: text(right.get(correct.get(item.id) ?? '')),
      right: given.get(item.id) !== undefined && given.get(item.id) === correct.get(item.id),
    }));
  },
  ordering(definition, response) {
    const items = new Map(definition.items.map((item) => [item.id, item.text] as const));
    const given = response?.itemIds ?? [];
    return definition.correctOrder.map((id, index) => ({
      index: index + 1, label: null, given: text(items.get(given[index] ?? '')), expected: text(items.get(id)), right: given[index] === id,
    }));
  },
  fill_blank(definition, response) {
    const given = new Map(response?.blanks.map((blank) => [blank.blankId, blank.value] as const));
    return definition.blanks.map((blank, index) => {
      const value = given.get(blank.id);
      const accepted = blank.acceptedAnswers.map((variant) => normalizeQuestionText(variant, definition));
      return {
        index: index + 1, label: null, given: value ?? null, expected: blank.acceptedAnswers.join(' / '),
        right: value !== undefined && accepted.includes(normalizeQuestionText(value, definition)),
      };
    });
  },
  short_answer(definition, response, answer) {
    return single(response?.text ?? null, definition.manualReview ? null : definition.acceptedAnswers.join(' / '), answer.reviewPending ? null : answer.isCorrect);
  },
  numeric(definition, response, answer) {
    const unit = definition.unit ? ` ${definition.unit}` : '';
    const tolerance = definition.tolerance ? ` ± ${definition.tolerance}` : '';
    return single(response ? `${response.value}${unit}` : null, `${definition.answer}${tolerance}${unit}`, answer.isCorrect);
  },
  hotspot(_definition, response, answer) {
    // The place is told in percent from the left and from the top of the picture.
    return single(response ? `${Math.round(response.point.x)}% / ${Math.round(response.point.y)}%` : null, null, answer.isCorrect);
  },
  image_drop(definition, response) {
    const objects = new Map(definition.objects.map((item) => [item.id, item.text || null] as const));
    const given = new Map(response?.placements.map((pair) => [pair.zoneId, pair.objectId] as const));
    return definition.correctPairs.map((pair, index) => ({
      index: index + 1, label: null, given: text(objects.get(given.get(pair.zoneId) ?? '')), expected: text(objects.get(pair.objectId)),
      right: given.get(pair.zoneId) === pair.objectId,
    }));
  },
  card_sort(definition, response) {
    const categories = new Map(definition.categories.map((item) => [item.id, item.text] as const));
    const given = new Map(response?.placements.map((placement) => [placement.cardId, placement.categoryId] as const));
    const cards = new Map(definition.cards.map((card) => [card.id, card.text || null] as const));
    return definition.correctPlacements.map((placement, index) => ({
      index: index + 1, label: cards.get(placement.cardId) ?? null, given: text(categories.get(given.get(placement.cardId) ?? '')), expected: text(categories.get(placement.categoryId)),
      right: given.get(placement.cardId) === placement.categoryId,
    }));
  },
};

/** Rows of a question with a typed definition: the answer of the employee next to the right one. */
export function definedRows(definition: QuestionDefinition, response: QuestionResponse | null, answer: Marks): ReportRow[] {
  const typed = response?.type === definition.type ? response : null;
  const build = builders[definition.type] as (definition: QuestionDefinition, response: QuestionResponse | null, answer: Marks) => ReportRow[];
  return build(definition, typed, answer);
}
