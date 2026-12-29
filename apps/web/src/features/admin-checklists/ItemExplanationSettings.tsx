import type { TFunction } from 'i18next';

import type { ChecklistItemSummary } from '../../shared/api/types.js';
import { Select } from '../../shared/ui.js';
import { CHECK_BOX, CHECK_ROW } from '../../shared/checkField.js';

/** One answer that can open the explanation: a level of the criterion's scale, or "not ticked" for a tick box. */
export type NoteAnswerOption = { value: string; label: string };

/** PR 415: when the explanation field is offered; plan 28.11 (9): a follow-up question can name it. */
export type NoteDraft = { rule: 'off' | 'always' | 'on_answers'; answers: string[]; required: boolean; question: string };

export const noteDraft = (item: ChecklistItemSummary): NoteDraft => ({
  rule: item.noteRule ?? 'off', answers: item.noteAnswers ?? [], required: item.noteRequired === true, question: item.noteQuestion ?? '',
});

/** Only the answers the criterion still has are kept (changing how it is answered changes them). */
const chosenAnswers = (draft: NoteDraft, options: NoteAnswerOption[]) => draft.answers.filter((value) => options.some((option) => option.value === value));

export const noteIncomplete = (draft: NoteDraft, options: NoteAnswerOption[]) => draft.rule === 'on_answers' && chosenAnswers(draft, options).length === 0;

export const notePatch = (draft: NoteDraft, options: NoteAnswerOption[], item: ChecklistItemSummary) => {
  const question = draft.rule === 'off' ? null : draft.question.trim() || null;
  return {
    noteRule: draft.rule,
    noteAnswers: draft.rule === 'on_answers' ? chosenAnswers(draft, options) : null,
    noteRequired: draft.rule === 'off' ? false : draft.required,
    ...(question !== null || item.noteQuestion ? { noteQuestion: question } : {}),
  };
};

export function ItemExplanationSettings({ draft, options, onChange, t }: { draft: NoteDraft; options: NoteAnswerOption[]; onChange: (draft: NoteDraft) => void; t: TFunction }) {
  return <>
    <Select label={t('admin.checklists.itemDetails.ruleLabel', 'Explanation field')} value={draft.rule} onChange={(event) => onChange({ ...draft, rule: event.target.value as NoteDraft['rule'] })}>
      <option value="off">{t('admin.checklists.itemDetails.ruleOff', 'Not needed')}</option>
      <option value="always">{t('admin.checklists.itemDetails.ruleAlways', 'Always show')}</option>
      <option value="on_answers">{t('admin.checklists.itemDetails.ruleOnAnswers', 'Show for chosen answers')}</option>
    </Select>
    {draft.rule === 'on_answers' && (
      <fieldset style={{ border: 0, padding: 0, margin: '12px 0' }}>
        <legend>{t('admin.checklists.itemDetails.answersLegend', 'Show the field when the answer is')}</legend>
        {options.map((option) => (
          <label style={CHECK_ROW} key={option.value}>
            <input checked={draft.answers.includes(option.value)} style={CHECK_BOX} type="checkbox"
              onChange={(event) => onChange({ ...draft, answers: event.target.checked ? [...draft.answers, option.value] : draft.answers.filter((value) => value !== option.value) })} />
            {option.label}
          </label>
        ))}
        {noteIncomplete(draft, options) && <p className="admin-form__hint" role="alert">{t('admin.checklists.itemDetails.chooseAnswer', 'Choose at least one answer.')}</p>}
      </fieldset>
    )}
    {draft.rule !== 'off' && <>
      <label style={{ display: 'grid', gap: 4, margin: '10px 0' }}>{t('checklists.answerKind.question')}
        <input maxLength={300} value={draft.question} onChange={(event) => onChange({ ...draft, question: event.target.value })} placeholder={t('checklists.answerKind.questionExample')} style={{ minHeight: 44 }} />
      </label>
      <label style={CHECK_ROW}>
        <input checked={draft.required} onChange={(event) => onChange({ ...draft, required: event.target.checked })} style={CHECK_BOX} type="checkbox" />
        {t('admin.checklists.itemDetails.required', 'The explanation is required (the answer is not accepted without it)')}
      </label>
    </>}
  </>;
}
