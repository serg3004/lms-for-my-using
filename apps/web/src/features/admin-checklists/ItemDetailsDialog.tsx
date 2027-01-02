import { RichText } from '../../shared/RichText.js';
import { RichDescriptionEditor } from '../../shared/RichDescriptionEditor.js';
import { useId, useState } from 'react';
import type { TFunction } from 'i18next';

import type { ChecklistItemSummary } from '../../shared/api/types.js';
import { ConfirmDialog } from '../../shared/adminPage.js';
import { Button, Dialog } from '../../shared/ui.js';
import { apiErrorText } from '../../shared/apiValidationMessage.js';
import { NOTE_ANSWER_UNCHECKED } from '../checklist-conduct/checklistItemNote.js';
import { CHECK_ROW } from '../../shared/checkField.js';
import { answerDraft, answerPatch, ItemAnswerSettings, limitsReversed } from './ItemAnswerSettings.js';
import { ItemExplanationSettings, noteDraft, noteIncomplete, notePatch, type NoteAnswerOption } from './ItemExplanationSettings.js';
import { ItemLesson } from '../remediation/ItemLesson.js';

export type { NoteAnswerOption };

type Patch = Pick<ChecklistItemSummary, 'description' | 'descriptionEnabled' | 'noteRule' | 'noteAnswers' | 'noteRequired' | 'noteQuestion' | 'answerKind' | 'numberMin' | 'numberMax' | 'unit' | 'remedialLongreadId'>;

export function noteAnswerOptions(levels: { value: number; label: string }[] | null, t: TFunction): NoteAnswerOption[] {
  if (levels && levels.length > 0) return levels.map((level) => ({ value: String(level.value), label: level.label }));
  return [{ value: NOTE_ANSWER_UNCHECKED, label: t('admin.checklists.itemDetails.notTicked', 'Not ticked') }];
}

type FormOptions = {
  item: ChecklistItemSummary;
  options: NoteAnswerOption[];
  onClose: () => void;
  onSave: (patch: Patch) => Promise<void>;
  onApplyAll?: (patch: Patch) => Promise<number>;
  t: TFunction;
};

/** The typed settings of the criterion and the patch they make. */
function useItemDraft(item: ChecklistItemSummary, options: NoteAnswerOption[], t: TFunction) {
  const [descriptionEnabled, setDescriptionEnabled] = useState(item.descriptionEnabled === true);
  const [description, setDescription] = useState(item.description ?? '');
  const [note, setNote] = useState(() => noteDraft(item));
  const [answer, setAnswer] = useState(() => answerDraft(item));
  const [lesson, setLesson] = useState(item.remedialLongreadId ?? null);
  // A measured number has one outcome that may ask for words: it is outside its limits (stored as "not ticked").
  const noteOptions = answer.kind === 'number' ? [{ value: NOTE_ANSWER_UNCHECKED, label: t('checklists.answerKind.outside') }] : options;
  const needAnswer = noteIncomplete(note, noteOptions) || limitsReversed(answer);

  const buildPatch = (): Patch => ({
    descriptionEnabled,
    description: description.trim() === '' ? null : description.trim(),
    ...notePatch(note, noteOptions, item),
    ...answerPatch(answer, item),
    ...(lesson === (item.remedialLongreadId ?? null) ? {} : { remedialLongreadId: lesson }),
  });

  return { descriptionEnabled, setDescriptionEnabled, description, setDescription, note, setNote, noteOptions, answer, setAnswer, lesson, setLesson, needAnswer, buildPatch };
}

/** Saving the criterion, and copying its rule to the others with the same scale. */
function useItemSave({ onClose, onSave, onApplyAll, t }: Omit<FormOptions, 'item' | 'options'>, buildPatch: () => Patch) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmApply, setConfirmApply] = useState(false);
  const [applied, setApplied] = useState<number | null>(null);

  async function save() {
    setSaving(true);
    setError(null);
    try {
      await onSave(buildPatch());
      onClose();
    } catch (cause) {
      setError(cause instanceof Error && cause.message ? cause.message : t('admin.checklists.itemDetails.saveFailed', 'Unable to save.'));
    } finally {
      setSaving(false);
    }
  }

  async function applyAll() {
    if (!onApplyAll) return;
    setConfirmApply(false);
    setSaving(true);
    setError(null);
    setApplied(null);
    try {
      setApplied(await onApplyAll(buildPatch()));
    } catch (cause) {
      setError(apiErrorText(cause, t('admin.checklists.itemDetails.applyFailed', 'Unable to apply the rule to the other criteria.')));
    } finally {
      setSaving(false);
    }
  }

  return { saving, error, confirmApply, setConfirmApply, applied, save, applyAll };
}

function ApplyToAll({ applied, disabled, onAsk, t }: { applied: number | null; disabled: boolean; onAsk: () => void; t: TFunction }) {
  return (
    <div style={{ margin: '12px 0' }}>
      <Button disabled={disabled} onClick={onAsk} type="button" variant="secondary">
        {t('admin.checklists.itemDetails.applyAll', 'Apply to all criteria of the sheet with this scale')}
      </Button>
      {applied !== null && <p className="admin-form__hint" role="status">{t('admin.checklists.itemDetails.applied', 'The rule is applied. Criteria changed: {{count}}.', { count: applied })}</p>}
    </div>
  );
}

/** PR 415: the two independent switches of a criterion: its description (a hint) and the explanation rule. */
export function ItemDetailsDialog({ item, options, open, onClose, onSave, applyCount = 0, onApplyAll, t }: {
  item: ChecklistItemSummary;
  options: NoteAnswerOption[];
  open: boolean;
  onClose: () => void;
  onSave: (patch: Patch) => Promise<void>;
  /** PR 457: how many other criteria of the sheet use the same scale (the button "Apply to all" is offered when there are any). */
  applyCount?: number;
  /** Saves this criterion, then copies its explanation rule to the others; resolves with how many were changed. */
  onApplyAll?: (patch: Patch) => Promise<number>;
  t: TFunction;
}) {
  const titleId = useId();
  const draft = useItemDraft(item, options, t);
  const { descriptionEnabled, setDescriptionEnabled, description, setDescription, note, setNote, noteOptions, answer, setAnswer, lesson, setLesson, needAnswer } = draft;
  const { saving, error, confirmApply, setConfirmApply, applied, save, applyAll } = useItemSave({ onClose, onSave, onApplyAll, t }, draft.buildPatch);

  return (
    <Dialog labelledBy={titleId} onClose={onClose} open={open}>
      <h2 id={titleId}>{t('admin.checklists.itemDetails.title', 'Criterion: description and explanation')}</h2>
      <p className="admin-form__hint"><RichText value={item.text} /></p>
      {error && <p className="learner-quiz__submit-error" role="alert">{error}</p>}
      <ItemAnswerSettings draft={answer} onChange={setAnswer} t={t} />
      <label style={CHECK_ROW}>
        <input checked={descriptionEnabled} className="admin-switch" onChange={(event) => setDescriptionEnabled(event.target.checked)} role="switch" style={{ marginTop: 2, minHeight: 19, padding: 0 }} type="checkbox" />
        {t('admin.checklists.itemDetails.descriptionSwitch', 'Description (a hint for whoever fills the sheet)')}
      </label>
      {descriptionEnabled && (
        <RichDescriptionEditor label={t('admin.checklists.itemDetails.descriptionLabel', 'What to check and how to assess it')} value={description} onChange={setDescription} />
      )}
      <ItemExplanationSettings draft={note} options={noteOptions} onChange={setNote} t={t} />
      <ItemLesson value={lesson} onChange={setLesson} />
      {onApplyAll && applyCount > 0 && <ApplyToAll applied={applied} disabled={saving || needAnswer} onAsk={() => setConfirmApply(true)} t={t} />}
      <ConfirmDialog
        open={confirmApply}
        title={t('admin.checklists.itemDetails.applyAllTitle', 'Apply the rule to all')}
        message={t('admin.checklists.itemDetails.applyAllConfirm', 'Criteria with this scale: {{count}}. They will get this explanation rule instead of their own. Sessions already started do not change.', { count: applyCount })}
        confirmLabel={t('admin.checklists.itemDetails.applyAllConfirmButton', 'Apply')}
        cancelLabel={t('admin.checklists.cancel', 'Cancel')}
        onConfirm={() => void applyAll()}
        onCancel={() => setConfirmApply(false)}
      />
      <div className="ds-dialog__actions">
        <Button disabled={saving} onClick={onClose} type="button" variant="secondary">{t('admin.checklists.cancel', 'Cancel')}</Button>
        <Button disabled={saving || needAnswer} onClick={() => void save()} type="button" variant="primary">{t('admin.checklists.save', 'Save')}</Button>
      </div>
    </Dialog>
  );
}
