import { BadRequestException } from '@nestjs/common';
import { projectQuestionDefinition, questionDefinitionSchema, questionResponseSchema, normalizeQuestionText, type QuestionDefinition, type QuestionType, type QuestionScoringMode, type PublicQuestionDefinition, type QuestionResponse } from '@lms/shared/assessment-question-types';
import { zoneContains } from '@lms/shared/assessment-zones';
import { seededShuffle } from './seeded-shuffle.js';

export function validateQuestionDefinition(type: QuestionType, raw: unknown): QuestionDefinition | null {
  if (raw === undefined || raw === null) {
    if (['single_choice', 'multiple_choice', 'true_false'].includes(type)) return null;
    throw new BadRequestException('This question type requires a definition');
  }
  const parsed = questionDefinitionSchema.safeParse(raw);
  if (!parsed.success || parsed.data.type !== type) throw new BadRequestException('Invalid question definition for this type');
  return parsed.data;
}

export function publicQuestionDefinition(definition: QuestionDefinition, seed: string): PublicQuestionDefinition {
  return projectQuestionDefinition(definition, (items, group) => seededShuffle(items, `${seed}:${group}`));
}

/** A question with one right-or-wrong answer (no partial credit); null for the questions that are made of several items. */
function atomicAnswer(definition: QuestionDefinition, response: QuestionResponse): boolean | null {
  if (definition.type === 'true_false' && response.type === 'true_false') return response.value === definition.correctAnswer;
  if (definition.type === 'short_answer' && response.type === 'short_answer') return definition.acceptedAnswers.some((answer) => normalizeQuestionText(answer, definition) === normalizeQuestionText(response.text, definition));
  if (definition.type === 'hotspot' && response.type === 'hotspot') return definition.zones.some((zone) => zoneContains(zone, response.point));
  if (definition.type !== 'numeric' || response.type !== 'numeric') return null;
  // A hair of room for decimals that have no exact binary form (0.3 - 0.1 against a tolerance of 0.2).
  return Math.abs(response.value - definition.answer) <= definition.tolerance + Number.EPSILON * 8 * Math.max(1, Math.abs(definition.answer));
}

export function gradeDefinedQuestion(type: QuestionType, rawDefinition: unknown, rawResponse: unknown, points: number, mode: QuestionScoringMode) {
  const definition = validateQuestionDefinition(type, rawDefinition);
  const parsed = questionResponseSchema.safeParse(rawResponse);
  if (!definition || !parsed.success || parsed.data.type !== type) throw new BadRequestException('Response does not match question type');
  const response = parsed.data;
  if (definition.type === 'short_answer' && definition.manualReview) {
    return { response, isCorrect: false, score: 0, reviewPending: true };
  }
  const fullSet = (actual: string[], expected: string[]) => actual.length === expected.length && new Set(actual).size === actual.length && actual.every((id) => expected.includes(id));
  const invalid = () => { throw new BadRequestException('Response must contain every question item exactly once'); };
  let correct: number; let total = 1;
  const atomic = atomicAnswer(definition, response);
  if (atomic !== null) correct = Number(atomic);
  else if (definition.type === 'matching' && response.type === 'matching') {
    // PR 539: extra right-hand answers exist, so only the left side must be complete; each answer is used at most once.
    const used = response.pairs.map((pair) => pair.rightId);
    if (!fullSet(response.pairs.map((pair) => pair.leftId), definition.left.map((item) => item.id)) || new Set(used).size !== used.length || used.some((id) => !definition.right.some((item) => item.id === id))) invalid();
    total = definition.left.length;
    correct = response.pairs.filter((pair) => definition.correctPairs.some((key) => key.leftId === pair.leftId && key.rightId === pair.rightId)).length;
  } else if (definition.type === 'ordering' && response.type === 'ordering') {
    if (!fullSet(response.itemIds, definition.items.map((item) => item.id))) invalid();
    total = definition.items.length;
    correct = response.itemIds.filter((id, index) => id === definition.correctOrder[index]).length;
  } else if (definition.type === 'image_drop' && response.type === 'image_drop') {
    if (!fullSet(response.placements.map((placement) => placement.zoneId), definition.zones.map((zone) => zone.id)) || response.placements.some((placement) => !definition.objects.some((object) => object.id === placement.objectId))) invalid();
    total = definition.zones.length;
    correct = response.placements.filter((placement) => definition.correctPairs.some((key) => key.zoneId === placement.zoneId && key.objectId === placement.objectId)).length;
  } else if (definition.type === 'card_sort' && response.type === 'card_sort') {
    if (!fullSet(response.placements.map((placement) => placement.cardId), definition.cards.map((card) => card.id)) || response.placements.some((placement) => !definition.categories.some((category) => category.id === placement.categoryId))) invalid();
    total = definition.cards.length;
    correct = response.placements.filter((placement) => definition.correctPlacements.some((key) => key.cardId === placement.cardId && key.categoryId === placement.categoryId)).length;
  } else if (definition.type === 'fill_blank' && response.type === 'fill_blank') {
    if (!fullSet(response.blanks.map((blank) => blank.blankId), definition.blanks.map((blank) => blank.id))) invalid();
    total = definition.blanks.length;
    correct = response.blanks.filter((blank) => definition.blanks.find((key) => key.id === blank.blankId)!.acceptedAnswers.some((answer) => normalizeQuestionText(answer, definition) === normalizeQuestionText(blank.value, definition))).length;
  } else throw new BadRequestException('Response does not match definition');
  const isCorrect = correct === total;
  // Atomic questions never receive partial credit, matching legacy single/boolean grading.
  const score = total === 1 || mode === 'all_or_nothing' ? isCorrect ? points : 0
    : Math.round(points * (mode === 'proportional_with_penalty' ? Math.max(0, correct - (total - correct)) : correct) / total);
  return { response, isCorrect, score };
}
