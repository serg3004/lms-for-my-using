import { useId, useRef, useState } from 'react';
import type { TFunction } from 'i18next';
import type { Appearance } from '@lms/shared/checklist-appearance';

import { itemCardStyle } from '../../shared/AppearanceBlock.js';
import type { ChecklistItemSummary, ChecklistScaleLevel, ChecklistScoringMode } from '../../shared/api/types.js';
import { CHECKLIST_PHOTO_ACCEPT, checklistPhotoErrorMessage, validateChecklistPhoto } from '../../shared/checklistPhoto.js';
import { CriterionOptions, yesNoOptions, type CriterionOption } from '../../shared/CriterionOptions.js';
import { Button } from '../../shared/ui.js';
import { CriterionHeading } from '../checklist-conduct/ChecklistConductFields.js';
import { ChecklistItemDescription, ChecklistNoteField } from '../checklist-conduct/ChecklistItemNote.js';
import { isNoteOffered, isNoteRequired } from '../checklist-conduct/checklistItemNote.js';
import type { PreviewAnswer } from './domain.js';

/** The preview marks a measured number the way the server does: inside the limits it passes. */
function previewMeasure(item: ChecklistItemSummary, answer: PreviewAnswer | undefined, onChange: (patch: PreviewAnswer) => void) {
  if (item.answerKind !== 'number') return undefined;
  return { min: item.numberMin, max: item.numberMax, unit: item.unit, value: answer?.numberValue ?? null, onSave: (numberValue: number, checked: boolean) => onChange({ numberValue, checked, skipped: false, answered: true }) };
}

/** PR 425: the patch that takes an answer back (the preview keeps only what was typed in the note). */
const CLEARED_ANSWER: PreviewAnswer = { answered: false, skipped: false, checked: false, scaleLevel: undefined, numberValue: null };

function selectedOptionKey(answer: PreviewAnswer | undefined, scaled: boolean) {
  if (answer?.skipped || !answer?.answered) return null;
  if (scaled) return answer.scaleLevel ?? null;
  return answer.checked ? 1 : 0;
}

export function PreviewCriterion({ item, number, answer, levels, scoringMode, allowSkip, cameraOnly, appearance, onChange, t }: {
  appearance?: Appearance | null;
  item: ChecklistItemSummary; number: string; answer: PreviewAnswer | undefined; levels: ChecklistScaleLevel[] | null;
  scoringMode: ChecklistScoringMode; allowSkip: boolean; cameraOnly: boolean; onChange: (patch: PreviewAnswer) => void; t: TFunction;
}) {
  const id = useId();
  // PR 448: the answer area is the one shared component (also used by the learner's sheet and the observer's session).
  const options: CriterionOption[] = levels
    ? levels.map((level) => ({ key: level.level, label: level.label, description: level.description, points: level.points ?? 0, color: level.color }))
    : yesNoOptions(t, scoringMode === 'all_required' ? 1 : item.points ?? 0);
  const selectedKey = selectedOptionKey(answer, levels !== null);
  const noteShown = isNoteOffered(item, answer && !answer.skipped ? answer : undefined, levels !== null);
  return <div data-criterion={item.id} style={itemCardStyle(appearance, item.id, { padding: '20px 0', borderBottom: '1px solid var(--color-border)' }, '#166534', answer?.answered === true)}>
    <CriterionHeading text={item.text} number={number} required={item.isRequired} t={t} />
    <ChecklistItemDescription item={item} t={t} />
    <CriterionOptions text={item.text} number={number} required={item.isRequired} options={options} selectedKey={selectedKey} scoringMode={scoringMode}
      canClear={answer?.answered === true && !answer.skipped} clearLabel={t('checklistPreview.clearAnswer', 'Clear answer')}
      onChoose={(key) => onChange(levels ? { scaleLevel: key, skipped: false, answered: true } : { checked: key === 1, skipped: false, answered: true })}
      onClear={() => onChange(CLEARED_ANSWER)}
      measure={previewMeasure(item, answer, onChange)} />
    {noteShown && <ChecklistNoteField question={item.noteQuestion} id={`${id}-note`} onChange={(value) => onChange({ comment: value })} required={isNoteRequired(item, answer, levels !== null)} t={t} value={answer?.comment ?? ''} />}
    {allowSkip && <Button type="button" size="sm" variant="ghost" aria-pressed={answer?.skipped === true}
      onClick={() => onChange({ skipped: !answer?.skipped })}>{t('checklistSessions.conduct.skip', 'Skip')}</Button>}
    {item.photoRequired && <PreviewPhoto cameraOnly={cameraOnly} onAttach={() => onChange({ hasPhoto: true })} t={t} />}
  </div>;
}

/** The photo of a criterion is only checked and named here; nothing is uploaded. */
function PreviewPhoto({ cameraOnly, onAttach, t }: { cameraOnly: boolean; onAttach: () => void; t: TFunction }) {
  const photoInput = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState('');
  const [error, setError] = useState<string | null>(null);
  return <div>
    <input ref={photoInput} type="file" accept={CHECKLIST_PHOTO_ACCEPT} capture={cameraOnly ? 'environment' : undefined} hidden
      onChange={(event) => {
        const file = event.target.files?.[0];
        if (!file) return;
        const issue = validateChecklistPhoto(file);
        if (issue) { setError(checklistPhotoErrorMessage(issue, t)); event.target.value = ''; return; }
        setError(null); setFileName(file.name); onAttach();
      }} />
    <Button type="button" size="sm" variant="secondary" onClick={() => photoInput.current?.click()}>{t('checklistPreview.attachPhoto', 'Attach photo (local preview)')}</Button>
    {fileName && <p className="admin-form__hint">{fileName}</p>}
    {error && <p role="alert">{error}</p>}
  </div>;
}
