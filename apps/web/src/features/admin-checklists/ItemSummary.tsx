import type { CSSProperties } from 'react';
import type { TFunction } from 'i18next';

import type { ChecklistItemSummary } from '../../shared/api/types.js';
import type { NoteAnswerOption } from './ItemDetailsDialog.js';

const chip: CSSProperties = { padding: '2px 8px', borderRadius: 999, background: 'var(--color-surface-muted)', overflowWrap: 'anywhere', minWidth: 0 };

/** The limits of a measured number, as «2 – 6 °C», «from 2» or «up to 6»; empty for a plain measurement. */
function limits(item: ChecklistItemSummary, t: TFunction) {
  const { numberMin: min, numberMax: max } = item;
  const unit = item.unit ? ` ${item.unit}` : '';
  if (min != null && max != null) return `${min} – ${max}${unit}`;
  if (min != null) return t('checklists.summary.from', { value: `${min}${unit}` });
  if (max != null) return t('checklists.summary.upTo', { value: `${max}${unit}` });
  return item.unit ?? '';
}

function partsOf(item: ChecklistItemSummary, options: NoteAnswerOption[], t: TFunction) {
  const parts: string[] = [];
  if (item.answerKind === 'number') parts.push([t('checklists.summary.number'), limits(item, t)].filter(Boolean).join(' '));
  if (item.descriptionEnabled) parts.push(t('admin.checklists.itemDetails.summaryDescription', 'Description'));
  if (item.noteRule === 'always') parts.push(t('admin.checklists.itemDetails.summaryAlways', 'Explanation: always'));
  if (item.noteRule === 'on_answers') {
    const answers = options.filter((option) => item.noteAnswers?.includes(option.value)).map((option) => option.label).join(', ');
    parts.push(t('admin.checklists.itemDetails.summaryOnAnswers', 'Explanation: {{answers}}', { answers }));
  }
  if (item.noteRule && item.noteRule !== 'off') {
    if (item.noteQuestion) parts.push(t('checklists.summary.question', { question: item.noteQuestion }));
    if (item.noteRequired) parts.push(t('admin.checklists.itemDetails.summaryRequired', 'required'));
  }
  return parts;
}

/** What is set up in a criterion, visible in its row without opening the dialog. */
export function ItemSummary({ item, options, t }: { item: ChecklistItemSummary; options: NoteAnswerOption[]; t: TFunction }) {
  const parts = partsOf(item, options, t);
  if (parts.length === 0) return null;
  return <p className="admin-criteria-row__meta" style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
    {parts.map((part) => <span key={part} style={chip}>{part}</span>)}
  </p>;
}
