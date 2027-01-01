import type { TFunction } from 'i18next';
import type { ChecklistVoiceNote, ChecklistVoiceSettings } from '../../shared/api/checklists.js';
import type { ChecklistInstanceSummary, ChecklistItemResultSummary, ChecklistItemSummary, ChecklistScoringMode } from '../../shared/api/types.js';
import { ChecklistItemDescription, RichFillField } from '../../features/checklist-conduct/ChecklistItemNote.js';
import { CriterionHeading } from '../../features/checklist-conduct/ChecklistConductFields.js';
import { measureOf } from '../../features/checklist-conduct/checklistNumber.js';
import { ChecklistVoiceNotes } from '../../features/checklist-conduct/ChecklistVoiceNotes.js';
import { useSitePhotoRequired } from '../../features/checklists-self/selfCheckPlace.js';
import { CriterionOptions, yesNoOptions } from '../../shared/CriterionOptions.js';
import { Button } from '../../shared/ui.js';
import { conductVoiceApi } from '../conductVoiceApi.js';
import { criterionLevels, type ScaleLevel } from './criterionLevels.js';
import { PhotoAttachment } from './PhotoAttachment.js';
import { useCriterionAnswer } from './useCriterionAnswer.js';

type Props = {
  instanceId: string;
  voiceNotes: ChecklistVoiceNote[];
  voiceSettings: ChecklistVoiceSettings;
  onVoiceChanged: () => void;
  item: ChecklistItemSummary;
  number?: string;
  result: ChecklistItemResultSummary | undefined;
  comment: string;
  onCommentChange: (comment: string) => void;
  scoringMode: string;
  scaleLevels: ScaleLevel[] | null;
  cameraOnly: boolean;
  editable: boolean;
  onSaved: (instance: ChecklistInstanceSummary) => void;
  onBusyChange: (busy: boolean) => void;
  onConflict: () => void;
  t: TFunction;
};

type PartProps = { card: Props; answer: ReturnType<typeof useCriterionAnswer> };

const answered = (result: ChecklistItemResultSummary | undefined) => result?.answerState === 'answered' || (result?.answerState === undefined && (result?.checked === true || result?.scaleLevel != null));

/** PR 448: the answer area is the one shared component, the same as in the preview and in the learner's sheet. */
function AnswerOptions({ card, answer }: PartProps) {
  const { item, result, scoringMode, number, t } = card;
  const levels = criterionLevels(item, scoringMode, card.scaleLevels);
  const yesNoKey = result?.checked ? 1 : result?.answerState === 'answered' ? 0 : null;
  return <>
    <CriterionOptions
      text={item.text} number={number ?? ''} required={item.isRequired} scoringMode={scoringMode as ChecklistScoringMode}
      options={levels ?? yesNoOptions(t, scoringMode === 'all_required' ? 1 : item.points ?? 0)}
      selectedKey={levels ? result?.scaleLevel ?? null : yesNoKey}
      disabled={!card.editable || answer.busy} canClear={answered(result)} clearLabel={t('checklistSessions.conduct.clearAnswer', 'Clear answer')}
      onChoose={(key) => answer.choose(levels ? { scaleLevel: key } : { checked: key === 1 })}
      onClear={answer.clear} measure={measureOf(item, result, answer.choose)}
    />
    {answer.cleared && !answered(result) && <p role="status" className="admin-form__hint">{t('checklistSessions.conduct.answerCleared', 'Answer cleared: the criterion is unanswered again.')}</p>}
  </>;
}

/** The comment, its «save» button and the voice notes. */
function CommentBlock({ card, answer }: PartProps) {
  const { item, result, comment, voiceNotes, voiceSettings, instanceId, t } = card;
  const { noteRequired, held } = answer;
  const canAct = card.editable && !answer.busy;
  const unchanged = comment === (result?.comment ?? '') && !held;
  const missing = noteRequired && !comment.trim() && !voiceNotes.length;
  return <div style={{ marginTop: 12 }}>
    <RichFillField
      id={`conduct-comment-${item.id}`}
      label={item.noteQuestion || (noteRequired ? t('checklists.noteRequired', 'Explanation (required)') : t('checklistSessions.conduct.comment', 'Comment'))}
      hint={held ? t('checklists.notePending', 'Fill in the explanation and save it: your answer is saved together with it.') : undefined}
      required={noteRequired}
      value={comment}
      disabled={!card.editable}
      onChange={card.onCommentChange}
      maxLength={1000}
      dictation={voiceSettings.dictation}
    />
    <Button type="button" size="sm" variant="secondary" disabled={!canAct || unchanged || missing} onClick={answer.saveNote} style={{ marginTop: 6, minHeight: 44 }}>
      {noteRequired ? t('checklists.noteSave', 'Save explanation') : t('checklistSessions.conduct.saveComment', 'Save comment')}
    </Button>
    <ChecklistVoiceNotes api={conductVoiceApi} editable={canAct} instanceId={instanceId} itemId={item.id} notes={voiceNotes} onChanged={card.onVoiceChanged} settings={voiceSettings} t={t} />
  </div>;
}

// PR 415: a click on an answer that needs a required explanation waits until the explanation is filled.
export function CriterionCard(card: Props) {
  const { instanceId, item, result, number, editable, t } = card;
  const sitePhoto = useSitePhotoRequired(instanceId, true);
  const answer = useCriterionAnswer({ ...card, hasVoice: card.voiceNotes.length > 0 });
  return (
    <div>
      <CriterionHeading text={item.text} number={number} required={item.isRequired} t={t} />
      <ChecklistItemDescription item={item} t={t} />
      {answer.error && (
        <p role="alert" style={{ color: 'var(--color-danger)', fontSize: 12.5 }}>
          {answer.error}
        </p>
      )}
      <AnswerOptions card={card} answer={answer} />
      <CommentBlock card={card} answer={answer} />
      {(item.photoRequired || sitePhoto) && (
        <PhotoAttachment instanceId={instanceId} item={item} result={result} cameraOnly={card.cameraOnly} editable={editable} busy={answer.saving}
          onUploadingChange={answer.setUploading} onUploaded={card.onSaved} onError={answer.setError} onConflict={card.onConflict} t={t} />
      )}
      {item.allowSkip && (
        <Button type="button" size="sm" variant="ghost" disabled={!editable || answer.busy} onClick={answer.skip} style={{ marginTop: 10, minHeight: 44 }}>
          {t('checklistSessions.conduct.skip', 'Skip')}
        </Button>
      )}
    </div>
  );
}
