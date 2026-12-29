import { questionDefinitionSchema, type AssessmentAnswer, type QuestionDefinition } from '@lms/shared/assessment-question-types';
import { BadRequestException } from '@nestjs/common';

import { gradeAssessmentAnswers, type QuestionWithOptions } from '../../common/assessment-grading.js';

type Draft = { questionId: string; response?: { type: string } & Record<string, unknown> };
type Type = 'matching' | 'ordering' | 'image_drop' | 'card_sort';
type Response<T extends Type> = Extract<NonNullable<AssessmentAnswer['response']>, { type: T }>;
/** True when the unfinished answer speaks about things this question does not have, or twice about the same one. */
type Checks = { [T in Type]: (definition: Extract<QuestionDefinition, { type: T }>, response: Response<T>) => boolean };

const repeated = (ids: string[]) => new Set(ids).size !== ids.length;
const unknown = (ids: string[], items: { id: string }[]) => ids.some((id) => !items.some((item) => item.id === id));

const checks: Checks = {
  matching(definition, { pairs }) {
    const left = pairs.map((pair) => pair.leftId);
    const right = pairs.map((pair) => pair.rightId);
    return repeated(left) || repeated(right) || unknown(left, definition.left) || unknown(right, definition.right);
  },
  ordering(definition, { itemIds }) {
    const picked = itemIds.filter(Boolean);
    return itemIds.length > definition.items.length || repeated(picked) || unknown(picked, definition.items);
  },
  image_drop(definition, { placements }) {
    const zones = placements.map((placement) => placement.zoneId);
    return repeated(zones) || unknown(zones, definition.zones) || unknown(placements.map((placement) => placement.objectId), definition.objects);
  },
  card_sort(definition, { placements }) {
    const cards = placements.map((placement) => placement.cardId);
    return repeated(cards) || unknown(cards, definition.cards) || unknown(placements.map((placement) => placement.categoryId), definition.categories);
  },
};

const MESSAGES: Record<Type, string> = {
  matching: 'Invalid matching draft', ordering: 'Invalid ordering draft', image_drop: 'Invalid image drop draft', card_sort: 'Invalid card sort draft',
};

/** An answer kept while the test goes on may be unfinished, but it must speak about this question only. */
export function assertDraftAnswer(question: QuestionWithOptions, input: AssessmentAnswer | Draft, survey: boolean, partialMultiple: boolean) {
  const definition = questionDefinitionSchema.safeParse(question.definition).data;
  const response = (input as AssessmentAnswer).response;
  if (!response || response.type !== definition?.type || !(response.type in checks)) {
    gradeAssessmentAnswers([question], [input as AssessmentAnswer], survey, partialMultiple);
    return;
  }
  const type = response.type as Type;
  const wrong = (checks[type] as (definition: QuestionDefinition, response: unknown) => boolean)(definition, response);
  if (wrong) throw new BadRequestException(MESSAGES[type]);
}
