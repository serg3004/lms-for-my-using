import type { TFunction } from 'i18next';

import { CHECK_BOX, CHECK_ROW } from '../../shared/checkField.js';
import type { ScaleEditorState } from './ScaleEditor.js';

/** PR 457: the explanation rule set once for the scale; a criterion that picks the scale takes it and it is edited there as usual. */
export function ScaleNoteDefaults({ editor, onChange, t }: { editor: ScaleEditorState; onChange: (value: ScaleEditorState) => void; t: TFunction }) {
  return (
    <fieldset style={{ border: 0, padding: 0, margin: '12px 0' }}>
      <legend><b>{t('admin.checklists.scaleManager.noteTitle', 'Default explanation')}</b></legend>
      <label style={CHECK_ROW}>
        <input checked={editor.noteOn} disabled={editor.readOnly} onChange={(e) => onChange({ ...editor, noteOn: e.target.checked })} style={CHECK_BOX} type="checkbox" />
        {t('admin.checklists.scaleManager.noteOn', 'Show the explanation field for chosen answers')}
      </label>
      {editor.noteOn && (
        <>
          <p className="admin-form__hint">{t('admin.checklists.scaleManager.noteAnswers', 'The field opens when the answer is:')}</p>
          {editor.levels.map((level, index) => (
            <label key={level.key} style={CHECK_ROW}>
              <input
                checked={editor.noteKeys.includes(level.key)}
                disabled={editor.readOnly}
                onChange={(e) => onChange({ ...editor, noteKeys: e.target.checked ? [...editor.noteKeys, level.key] : editor.noteKeys.filter((key) => key !== level.key) })}
                style={CHECK_BOX}
                type="checkbox"
              />
              {level.label.trim() || t('admin.checklists.scaleManager.levelN', 'Level {{n}}', { n: index + 1 })}
            </label>
          ))}
          <label style={CHECK_ROW}>
            <input checked={editor.noteRequired} disabled={editor.readOnly} onChange={(e) => onChange({ ...editor, noteRequired: e.target.checked })} style={CHECK_BOX} type="checkbox" />
            {t('admin.checklists.scaleManager.noteRequired', 'The explanation is required (the answer is not accepted without it)')}
          </label>
        </>
      )}
      <p className="admin-form__hint">{t('admin.checklists.scaleManager.noteHint', 'Criteria that choose this scale get this rule; it can be changed in the criterion. Criteria that already exist are not changed.')}</p>
    </fieldset>
  );
}
