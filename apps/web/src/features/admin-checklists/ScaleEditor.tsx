import type { TFunction } from 'i18next';
import { levelPaint } from '../../shared/levelPaint.js';
import { Button, Input } from '../../shared/ui.js';
import type { ChecklistScaleSummary } from '../../shared/api/types.js';
import { ScaleLevelList } from './ScaleLevelList.js';
import { ScaleNoteDefaults } from './ScaleNoteDefaults.js';
import { NO_SCALE_NOTE, SCALE_MAX_LEVELS, SCALE_MIN_LEVELS, createScaleLevelDraft, scaleNoteDraftFrom, type ScaleNoteDraft, newScaleLevelDrafts, scaleLevelDraftsFromLevels, type ScaleDraftError, type ScaleLevelDraft } from './domain.js';

const SCALE_NAME_MAX = 255;

export type ScaleEditorState = {
  /** null while creating a new scale. */
  scaleId: string | null;
  /** The scale is archived or the default one: shown read-only, "Make a copy" is the way to change it. */
  readOnly: boolean;
  isDefault: boolean;
  viewOnly?: boolean;
  /** PR 369: used by assigned checklists -- still editable, with a warning. */
  inUse: boolean;
  name: string;
  levels: ScaleLevelDraft[];
} & ScaleNoteDraft;

export function newScaleEditor(): ScaleEditorState {
  return { scaleId: null, readOnly: false, isDefault: false, inUse: false, name: '', levels: newScaleLevelDrafts(), ...NO_SCALE_NOTE };
}

export function scaleEditorFor(scale: ChecklistScaleSummary): ScaleEditorState {
  const levels = scaleLevelDraftsFromLevels(scale.levels);
  return { scaleId: scale.id, readOnly: scale.isDefault || scale.status === 'archived', isDefault: scale.isDefault, inUse: scale.inUse, name: scale.name, levels, ...scaleNoteDraftFrom(scale, levels) };
}

export function scaleDraftErrorText(error: ScaleDraftError, t: TFunction) {
  switch (error) {
    case 'name':
      return t('admin.checklists.scaleManager.errorName', 'Enter a scale name.');
    case 'tooFewLevels':
      return t('admin.checklists.scaleManager.errorMinLevels', 'A scale needs at least {{count}} levels.', { count: SCALE_MIN_LEVELS });
    case 'tooManyLevels':
      return t('admin.checklists.scaleManager.errorMaxLevels', 'A scale can have at most {{count}} levels.', { count: SCALE_MAX_LEVELS });
    case 'label':
      return t('admin.checklists.scaleManager.errorLabel', 'Every level needs a name.');
    case 'score':
      return t('admin.checklists.scaleManager.errorScore', 'Points must be a whole number from 0 to 1000.');
    case 'color':
      return t('admin.checklists.scaleManager.errorColor', 'Every level colour must be a code like #2E7D32.');
    case 'noteAnswers':
      return t('admin.checklists.scaleManager.errorNoteAnswers', 'Choose at least one answer that opens the explanation.');
  }
}


type EditorProps = { editor: ScaleEditorState; onChange: (value: ScaleEditorState) => void; t: TFunction };

function ScaleNotices({ editor, error, t }: { editor: ScaleEditorState; error?: string | null; t: TFunction }) {
  return (
    <>
      {editor.readOnly && (
        <p className="admin-form__hint" role="note">
          {editor.isDefault
            ? t('admin.checklists.scaleManager.defaultNote', 'This is the default scale and cannot be changed. Make a copy and edit the copy.')
            : editor.viewOnly ? t('admin.checklists.scaleLibrary.readOnly') : t('admin.checklists.scaleManager.readOnlyNote', 'This scale is archived and cannot be changed. Make a copy and edit the copy.')}
        </p>
      )}
      {editor.inUse && !editor.readOnly && (
        <p className="admin-form__hint" role="note">
          {t('admin.checklists.scaleManager.usedWarning', 'This scale is already used in observation sheets. The updated scale will be used for sessions that have not started yet; the rest stay unchanged.')}
        </p>
      )}
      {error && <p className="learner-quiz__submit-error" role="alert">{error}</p>}
    </>
  );
}

/** The levels, with the button that adds one. */
function ScaleLevels({ editor, onChange, t }: EditorProps) {
  return (
    <div className="scale-editor__levels">
      {!editor.readOnly && <p className="admin-form__hint">{t('admin.checklists.scaleManager.dragHint', 'Drag levels by the handle on the left; the up and down buttons work from the keyboard.')}</p>}
      <div aria-hidden="true" className="scale-levels__head">
        <span /><span>{t('admin.checklists.scaleManager.colName', 'Name')}</span><span>{t('admin.checklists.scaleManager.colScore', 'Points')}</span>
      </div>
      <ScaleLevelList levels={editor.levels} onChange={(levels) => onChange({ ...editor, levels })} readOnly={editor.readOnly} t={t} />
      {!editor.readOnly && (
        <Button
          disabled={editor.levels.length >= SCALE_MAX_LEVELS}
          onClick={() => onChange({ ...editor, levels: [...editor.levels, createScaleLevelDraft()] })}
          type="button"
          variant="secondary"
        >
          + {t('admin.checklists.scaleManager.addLevel', 'Add level')}
        </Button>
      )}
    </div>
  );
}

function ScalePreview({ levels, t }: { levels: ScaleLevelDraft[]; t: TFunction }) {
  return (
    <section aria-label={t('admin.checklists.scaleLibrary.preview')} className="scale-preview">
      <h3>{t('admin.checklists.scaleLibrary.preview')}</h3>
      <p className="admin-form__hint">{t('admin.checklists.scaleManager.previewHint', 'This is how the levels look in a session.')}</p>
      <ul>
        {levels.map((level) => (
          <li key={level.key} style={levelPaint(level.color)}>
            <span>{level.label.trim() || '—'}</span><b>{level.score}</b>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** One form for the standalone library and the existing builder dialog. */
export function ScaleEditor({ editor, onChange, error, t }: EditorProps & { error?: string | null }) {
  return <>
    <ScaleNotices editor={editor} error={error} t={t} />
    <Input
      disabled={editor.readOnly}
      hint={t('admin.checklists.scaleManager.nameHint', 'The scale name is shown when a sheet picks a scale.')}
      label={t('admin.checklists.scaleManager.name', 'Scale name')}
      maxLength={SCALE_NAME_MAX}
      onChange={(e) => onChange({ ...editor, name: e.target.value })}
      value={editor.name}
    />
    <p aria-live="off" className="admin-form__hint">{editor.name.length}/{SCALE_NAME_MAX}</p>
    <h3>{t('admin.checklists.scaleManager.levels', 'Levels')}</h3>
    <div className="scale-editor">
      <ScaleLevels editor={editor} onChange={onChange} t={t} />
      <ScalePreview levels={editor.levels} t={t} />
    </div>
    <ScaleNoteDefaults editor={editor} onChange={onChange} t={t} />
    <p className="admin-form__hint">
      {t('admin.checklists.scaleManager.appliesToNew', 'Changes apply to new and not yet started sessions; sessions already started keep their own copy.')}
    </p>
  </>;
}
