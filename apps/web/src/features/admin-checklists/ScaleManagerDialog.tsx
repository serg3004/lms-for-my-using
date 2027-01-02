import { useId, useState } from 'react';
import type { TFunction } from 'i18next';

import type { ChecklistScaleSummary } from '../../shared/api/types.js';
import { ConfirmDialog } from '../../shared/adminPage.js';
import { Button, Dialog } from '../../shared/ui.js';
import { ScaleList } from './ScaleList.js';
import { useScaleManager } from './useScaleManager.js';
import { ScaleEditor, newScaleEditor as newEditor, scaleEditorFor as editorFor, type ScaleEditorState as EditorState } from './ScaleEditor.js';

function EditorActions({ editor, saving, onCancel, onCopy, onSave, t }: {
  editor: EditorState; saving: boolean; onCancel: () => void; onCopy: () => void; onSave: () => void; t: TFunction;
}) {
  return (
    <div className="ds-dialog__actions">
      <Button disabled={saving} onClick={onCancel} type="button" variant="secondary">
        {t('admin.checklists.cancel', 'Cancel')}
      </Button>
      {editor.readOnly && editor.scaleId && (
        <Button disabled={saving} onClick={onCopy} type="button" variant="primary">
          {t('admin.checklists.scaleManager.makeCopy', 'Make a copy')}
        </Button>
      )}
      {!editor.readOnly && (
        <Button disabled={saving} onClick={onSave} type="button" variant="primary">
          {editor.scaleId === null ? t('admin.checklists.scaleManager.create', 'Create') : t('admin.checklists.save', 'Save')}
        </Button>
      )}
    </div>
  );
}

/**
 * "Оценочные шкалы" -- a secondary/contextual dialog reached from the builder (not a top-level
 * nav item): a list of scales with archive and (unused scales only) delete, and (PR 343) a full
 * editor for the name and the levels (name + points each). A scale used by assigned checklists
 * stays editable (PR 369, with a warning); the default and archived scales are read-only and offer
 * "Make a copy" instead.
 * `startCreating` opens the editor for a new scale straight away (the builder's "Create scale"
 * option); `onSaved` hands the saved scale back to the caller.
 */
export function ScaleManagerDialog({ open, onClose, onChanged, onSaved, startCreating = false, t }: {
  open: boolean;
  onClose: () => void;
  onChanged: () => void;
  onSaved?: (scale: ChecklistScaleSummary) => void;
  startCreating?: boolean;
  t: TFunction;
}) {
  const titleId = useId();
  const [scaleToDelete, setScaleToDelete] = useState<ChecklistScaleSummary | null>(null);
  const { scales, editor, setEditor, error, setError, saving, saveEditor, makeCopy, removeScale, archiveScale } = useScaleManager({ open, startCreating, onChanged, onSaved, t });

  if (editor) {
    return (
      <Dialog labelledBy={titleId} onClose={onClose} open={open}>
        <h2 id={titleId}>
          {editor.scaleId === null
            ? t('admin.checklists.scaleManager.newTitle', 'New scale')
            : t('admin.checklists.scaleManager.editTitle', 'Edit scale')}
        </h2>
        <ScaleEditor editor={editor} onChange={setEditor} error={error} t={t} />
        <EditorActions editor={editor} saving={saving} t={t}
          onCancel={() => { setError(null); if (startCreating && editor.scaleId === null) onClose(); else setEditor(null); }}
          onCopy={() => void makeCopy()} onSave={() => void saveEditor()} />
      </Dialog>
    );
  }

  return (
    <Dialog labelledBy={titleId} onClose={onClose} open={open}>
      <h2 id={titleId}>{t('admin.checklists.scaleManager.title', 'Evaluation scales')}</h2>
      {error && <p className="learner-quiz__submit-error" role="alert">{error}</p>}
      <ScaleList scales={scales} onOpen={(scale) => setEditor(editorFor(scale))} onArchive={(id) => void archiveScale(id)} onDelete={setScaleToDelete} t={t} />
      {scales.length === 0 && <p className="admin-form__hint">{t('admin.checklists.scaleManager.empty', 'No evaluation scales yet.')}</p>}
      <div className="ds-dialog__actions">
        <Button onClick={onClose} type="button" variant="secondary">{t('admin.checklists.close', 'Close')}</Button>
        <Button onClick={() => setEditor(newEditor())} type="button" variant="primary">+ {t('admin.checklists.scaleManager.addScale', 'New scale')}</Button>
      </div>
      <ConfirmDialog
        open={scaleToDelete !== null}
        title={t('admin.checklists.scaleManager.deleteTitle', 'Delete scale')}
        message={t('admin.checklists.scaleManager.deleteConfirm', 'Delete the scale "{{name}}"? This cannot be undone. If the scale is used by checklist criteria the deletion is rejected; archive it instead.', { name: scaleToDelete?.name ?? '' })}
        confirmLabel={t('admin.checklists.scaleManager.delete', 'Delete')}
        cancelLabel={t('admin.checklists.cancel', 'Cancel')}
        variant="danger"
        onConfirm={() => {
          const target = scaleToDelete;
          setScaleToDelete(null);
          if (target) void removeScale(target);
        }}
        onCancel={() => setScaleToDelete(null)}
      />
    </Dialog>
  );
}
