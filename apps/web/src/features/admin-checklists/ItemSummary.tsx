import type { TFunction } from 'i18next';

import type { ChecklistItemSummary } from '../../shared/api/types.js';
import type { NoteAnswerOption } from './ItemDetailsDialog.js';

/** The limits of a measured number, as «2 – 6 °C», «from 2» or «up to 6»; empty for a plain measurement. */
function limits(item: ChecklistItemSummary, t: TFunction) {
  const { numberMin: min, numberMax: max } = item;
  const unit = item.unit ? ` ${item.unit}` : '';
  if (min != null && max != null) return `${min} – ${max}${unit}`;
  if (min != null) return t('checklists.summary.from', 'from {{value}}', { value: `${min}${unit}` });
  if (max != null) return t('checklists.summary.upTo', 'up to {{value}}', { value: `${max}${unit}` });
  return item.unit ?? '';
}

function partsOf(item: ChecklistItemSummary, options: NoteAnswerOption[], t: TFunction) {
  const parts: string[] = [];
  if (item.remedialLongreadId) parts.push(t('remediation.itemChip', 'Own lesson for a mistake'));
  if (item.descriptionEnabled) parts.push(t('admin.checklists.itemDetails.summaryDescription', 'Description'));
  if (item.noteRule === 'always') parts.push(t('admin.checklists.itemDetails.summaryAlways', 'Explanation: always'));
  if (item.noteRule === 'on_answers') {
    const answers = options.filter((option) => item.noteAnswers?.includes(option.value)).map((option) => option.label).join(', ');
    parts.push(t('admin.checklists.itemDetails.summaryOnAnswers', 'Explanation: {{answers}}', { answers }));
  }
  if (item.noteRule && item.noteRule !== 'off') {
    if (item.noteQuestion) parts.push(t('checklists.summary.question', 'Follow-up: {{question}}', { question: item.noteQuestion }));
    if (item.noteRequired) parts.push(t('admin.checklists.itemDetails.summaryRequired', 'required'));
  }
  return parts;
}

/** How the criterion is answered: a measured number with its limits, the levels of a scale or yes / no. */
function answerText(item: ChecklistItemSummary, scaled: boolean, t: TFunction) {
  if (item.answerKind === 'number') return [t('checklists.summary.number', 'Number'), limits(item, t)].filter(Boolean).join(' ');
  return scaled ? t('checklists.summary.scale', 'a scale') : t('checklists.summary.yesNo', 'yes / no');
}

type Props = { item: ChecklistItemSummary; options: NoteAnswerOption[]; scaled: boolean; disabled: boolean; onOpen: () => void; t: TFunction };

/**
 * What is set up in a criterion, visible in its row without opening the dialog. The first tag says how it is answered and opens
 * the settings of the criterion (numbers, follow-up question, explanation).
 */
export function ItemSummary({ item, options, scaled, disabled, onOpen, t }: Props) {
  return <p className="admin-criteria-row__meta">
    <button type="button" className="admin-criteria-answer" disabled={disabled} onClick={onOpen}>{t('checklists.summary.answer', 'Answer: {{answer}}', { answer: answerText(item, scaled, t) })}</button>
    {partsOf(item, options, t).map((part) => <span key={part} className="admin-criteria-chip">{part}</span>)}
  </p>;
}
