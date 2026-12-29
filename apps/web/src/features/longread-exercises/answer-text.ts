import type { AttemptAnswerResult } from '../../shared/api/types.js';
import type { TFunction } from 'i18next';
import type { PublicExerciseQuestion, ExerciseResult } from '@lms/shared/longread-exercises';
type Zoned = { zones: { id: string }[] };
const zoneLabel = (d: Zoned, zoneId: string, t: TFunction) => t('longreadExercises.zone', { number: d.zones.findIndex((zone) => zone.id === zoneId) + 1 });
const cardLabel = (card: { text: string } | undefined) => card?.text || '🖼';
const objectName = (d: { objects: { id: string; text: string }[] }, id: string) => cardLabel(d.objects.find((v) => v.id === id));
type Definition = NonNullable<ExerciseResult['correctDefinition']>;
const truth = (value: boolean, t: TFunction) => t(value ? 'longreadExercises.true' : 'longreadExercises.false');
const withUnit = (text: string, unit?: string) => (unit ? `${text} ${unit}` : text);
function oneValueRight(d: Extract<Definition, { type: 'true_false' | 'hotspot' | 'numeric' }>, t: TFunction) {
  if (d.type === 'true_false') return truth(d.correctAnswer, t);
  // The place is shown on the picture itself.
  if (d.type === 'hotspot') return t('longreadExercises.hotspotRight');
  return withUnit(d.tolerance ? `${d.answer} ± ${d.tolerance}` : `${d.answer}`, d.unit);
}
type OneValue = Extract<NonNullable<AttemptAnswerResult['response']>, { type: 'true_false' | 'short_answer' | 'hotspot' | 'numeric' }>;
function oneValueGiven(r: OneValue, d: AttemptAnswerResult['question']['definition'], t: TFunction) {
  if (r.type === 'true_false') return truth(r.value, t);
  if (r.type === 'short_answer') return r.text;
  if (r.type === 'hotspot') return t('longreadExercises.hotspotMarked', { x: Math.round(r.point.x), y: Math.round(r.point.y) });
  return withUnit(`${r.value}`, d?.type === 'numeric' ? d.unit : undefined);
}
export function correctAnswerText(question: Pick<PublicExerciseQuestion, 'options'>, result: Pick<ExerciseResult, 'correctDefinition' | 'correctOptionIds'>, t: TFunction): string {
  const d = result.correctDefinition;
  if (!d) return question.options.filter((o) => result.correctOptionIds?.includes(o.id)).map((o) => o.text ?? o.imageUrl ?? o.id).join(', ');
  if (d.type === 'true_false' || d.type === 'hotspot' || d.type === 'numeric') return oneValueRight(d, t);
  if (d.type === 'matching') return d.correctPairs.map((p) => `${d.left.find((v) => v.id === p.leftId)?.text} → ${d.right.find((v) => v.id === p.rightId)?.text}`).join('\n');
  if (d.type === 'ordering') return d.correctOrder.map((id) => d.items.find((v) => v.id === id)?.text).join(' → ');
  if (d.type === 'image_drop') return d.correctPairs.map((p) => `${zoneLabel(d, p.zoneId, t)} → ${objectName(d, p.objectId)}`).join('\n');
  if (d.type === 'card_sort') return d.categories.map((c) => `${c.text}: ${d.correctPlacements.filter((p) => p.categoryId === c.id).map((p) => cardLabel(d.cards.find((v) => v.id === p.cardId))).join(', ')}`).join('\n');
  if (d.type === 'fill_blank') return d.blanks.map((b) => `${b.id}: ${b.acceptedAnswers.join(' / ')}`).join('\n');
  return d.acceptedAnswers.join(' / ');
}

export function ownAnswerText(answer: AttemptAnswerResult, t: TFunction): string {
  const r = answer.response, d = answer.question.definition;
  if (answer.timedOut) return t('longreadExercises.timedOut');
  if (!r) {
    if (answer.selectedOption) return answer.selectedOption.text ?? answer.selectedOption.imageUrl ?? answer.selectedOption.id;
    return Array.isArray(answer.selectedOptionIds) ? answer.selectedOptionIds.map((id) => { const option = answer.question.options?.find((o) => o.id === id); return option?.text ?? option?.imageUrl ?? id; }).join(', ') : '—';
  }
  if (r.type === 'true_false' || r.type === 'short_answer' || r.type === 'hotspot' || r.type === 'numeric') return oneValueGiven(r, d, t);
  if (r.type === 'fill_blank') return r.blanks.map((b) => `${b.blankId}: ${b.value}`).join('; ');
  if (r.type === 'image_drop') return r.placements.map((p) => d?.type === 'image_drop' ? `${zoneLabel(d, p.zoneId, t)} → ${objectName(d, p.objectId)}` : `${p.zoneId} → ${p.objectId}`).join('; ');
  if (r.type === 'card_sort') return r.placements.map((p) => d?.type === 'card_sort' ? `${cardLabel(d.cards.find((v) => v.id === p.cardId))} → ${d.categories.find((v) => v.id === p.categoryId)?.text ?? p.categoryId}` : `${p.cardId} → ${p.categoryId}`).join('; ');
  if (r.type === 'ordering') return r.itemIds.map((id) => d?.type === 'ordering' ? d.items.find((v) => v.id === id)?.text ?? id : id).join(' → ');
  return r.pairs.map((p) => d?.type === 'matching' ? `${d.left.find((v) => v.id === p.leftId)?.text} → ${d.right.find((v) => v.id === p.rightId)?.text}` : `${p.leftId} → ${p.rightId}`).join('; ');
}
export function reviewedCorrectText(answer: AttemptAnswerResult, t: TFunction): string {
  return correctAnswerText({ options: answer.correctOptions ?? [] }, { correctDefinition: answer.correctDefinition, correctOptionIds: answer.correctOptions?.map((o) => o.id) }, t);
}
