import type { TFunction } from 'i18next';

import { Select } from '../../shared/ui.js';
import type { ChecklistItemSummary } from '../../shared/api/types.js';

/** Plan 28.11 (9): how a criterion is answered -- the usual mark, or a measured number with its limits. */
export type AnswerDraft = { kind: 'mark' | 'number'; min: string; max: string; unit: string };

export const answerDraft = (item: ChecklistItemSummary): AnswerDraft => ({
  kind: item.answerKind ?? 'mark', min: item.numberMin?.toString() ?? '', max: item.numberMax?.toString() ?? '', unit: item.unit ?? '',
});

const limit = (text: string) => {
  const value = Number(text.replace(',', '.'));
  return text.trim() === '' || !Number.isFinite(value) ? null : value;
};

export const limitsReversed = (draft: AnswerDraft) => {
  const min = limit(draft.min);
  const max = limit(draft.max);
  return draft.kind === 'number' && min !== null && max !== null && min > max;
};

/** An ordinary criterion that stays ordinary sends nothing about numbers. */
export const answerPatch = (draft: AnswerDraft, item: ChecklistItemSummary) => {
  if (draft.kind === 'number') return { answerKind: draft.kind, numberMin: limit(draft.min), numberMax: limit(draft.max), unit: draft.unit.trim() || null };
  return item.answerKind === 'number' ? { answerKind: draft.kind, numberMin: null, numberMax: null, unit: null } : {};
};

export function ItemAnswerSettings({ draft, onChange, t }: { draft: AnswerDraft; onChange: (draft: AnswerDraft) => void; t: TFunction }) {
  const field = (key: 'min' | 'max' | 'unit', label: string, maxLength: number) => (
    <label style={{ display: 'grid', gap: 4, flex: '1 1 7rem' }}>{label}
      <input inputMode={key === 'unit' ? 'text' : 'decimal'} maxLength={maxLength} value={draft[key]} onChange={(event) => onChange({ ...draft, [key]: event.target.value })} style={{ minHeight: 44, width: '100%' }} />
    </label>
  );
  return <>
    <Select label={t('checklists.answerKind.label')} value={draft.kind} onChange={(event) => onChange({ ...draft, kind: event.target.value as AnswerDraft['kind'] })}>
      <option value="mark">{t('checklists.answerKind.mark')}</option>
      <option value="number">{t('checklists.answerKind.number')}</option>
    </Select>
    {draft.kind === 'number' && <>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, margin: '10px 0' }}>
        {field('min', t('checklists.answerKind.min'), 12)}
        {field('max', t('checklists.answerKind.max'), 12)}
        {field('unit', t('checklists.answerKind.unit'), 20)}
      </div>
      <p className="admin-form__hint">{t('checklists.answerKind.hint')}</p>
      {limitsReversed(draft) && <p className="admin-form__error" role="alert">{t('checklists.answerKind.reversed')}</p>}
    </>}
  </>;
}
