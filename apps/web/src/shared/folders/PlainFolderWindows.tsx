import { useId, useRef } from 'react';
import type { TFunction } from 'i18next';

import { FOLDER_PALETTE } from '@lms/shared/constants/folder-colors';
import { Button } from '../ui.js';
import { WindowFrame } from '../windowFrame.js';
import { StaffVisibilityFields } from './FolderFormParts.js';
import { FolderGlyph } from './FolderTree.js';
import { folderRows, type FolderNode } from './folderTree.js';
import type { FolderForm } from './useFolderForm.js';

/** Stage 28.3: the window «Создать папку» / «Настройки папки» of the reference: a name, 12 colours, a preview. */
export function PlainFolderWindow({ open, editing, form, colors, roleOptions, onClose, t }: {
  open: boolean; editing: boolean; form: FolderForm; colors: boolean; roleOptions: readonly string[]; onClose: () => void; t: TFunction;
}) {
  const titleId = useId();
  const nameRef = useRef<HTMLInputElement>(null);
  const { name, color, busy, error } = form;
  return (
    <WindowFrame
      footer={<>
        <Button onClick={onClose} type="button" variant="secondary">{t('learn.cancel')}</Button>
        <Button disabled={busy} form={`${titleId}-form`} type="submit" variant="primary">{editing ? t('learn.folderSave') : t('learn.folderCreate')}</Button>
      </>}
      initialFocusRef={nameRef}
      onClose={onClose}
      open={open}
      title={editing ? t('learn.folderEdit') : t('learn.folderNew')}
    >
      <form id={`${titleId}-form`} onSubmit={(event) => void form.submit(event)}>
        {error && <p className="learner-quiz__submit-error" role="alert">{error}</p>}
        <div className="lr-field">
          <label htmlFor={`${titleId}-name`}>{t('learn.folderName')}</label>
          <input className="lr-input" id={`${titleId}-name`} maxLength={255} onChange={(event) => form.setName(event.target.value)} placeholder={t('learn.folderNamePh')} ref={nameRef} required value={name} />
        </div>
        {colors && <div className="lr-field">
          <span>{t('learn.folderColor')}</span>
          <div className="lr-fcols">
            {FOLDER_PALETTE.map((value) => (
              <button aria-label={t(`admin.assessmentBuilder.folders.colors.${value}`)} aria-pressed={color === value} className={`lr-fcb folder-glyph--${value}`} key={value} onClick={() => form.setColor(value)} type="button" />
            ))}
          </div>
        </div>}
        {editing && <StaffVisibilityFields form={form} roleOptions={roleOptions} t={t} />}
        {colors && <div className="lr-fprev"><FolderGlyph color={color} /><b>{name.trim() || t('learn.folderName')}</b></div>}
      </form>
    </WindowFrame>
  );
}

/** Stage 28.3: the window «Переместить» of the reference, a chooser of one line with an optional note above it. */
export function PlainMoveWindow({ open, plain, folders, blocked, choice, onChoice, busy, onMove, onClose, t }: {
  open: boolean;
  plain: { title: string; label: string; noneLabel: string; note?: string | null };
  folders: FolderNode[];
  blocked: ReadonlySet<string>;
  choice: string | null;
  onChoice: (id: string | null) => void;
  busy?: boolean;
  onMove: (folderId: string | null) => void;
  onClose: () => void;
  t: TFunction;
}) {
  const selectId = `${useId()}-select`;
  const selectRef = useRef<HTMLSelectElement>(null);
  const unavailable = choice !== null && (blocked.has(choice) || !folders.some(({ id }) => id === choice));
  return (
    <WindowFrame
      initialFocusRef={selectRef}
      footer={<>
        <Button onClick={onClose} type="button" variant="secondary">{t('learn.cancel')}</Button>
        <Button disabled={busy || unavailable} onClick={() => onMove(choice)} type="button" variant="primary">{t('learn.moveBtn')}</Button>
      </>}
      onClose={onClose}
      open={open}
      title={plain.title}
    >
      {plain.note ? <p className="lr-msg">{plain.note}</p> : null}
      <div className="lr-field">
        <label htmlFor={selectId}>{plain.label}</label>
        <select className="lr-input" id={selectId} ref={selectRef} onChange={(event) => onChoice(event.target.value === '' ? null : event.target.value)} value={choice ?? ''}>
          <option value="">{plain.noneLabel}</option>
          {folderRows(folders, 'all', true).filter(({ folder }) => !blocked.has(folder.id)).map(({ folder, level }) => (
            <option key={folder.id} value={folder.id}>{`${'\u00a0\u00a0'.repeat(level - 1)}${folder.name}`}</option>
          ))}
        </select>
      </div>
    </WindowFrame>
  );
}

/** Stage 28.3: «Удалить папку?» in the window of the reference. */
export function PlainDeleteWindow({ title, message, busy, onDelete, onClose, t }: { title: string; message: string; busy: boolean; onDelete: () => void; onClose: () => void; t: TFunction }) {
  return (
    <WindowFrame
      footer={<>
        <Button disabled={busy} onClick={onClose} type="button" variant="secondary">{t('learn.cancel')}</Button>
        <Button disabled={busy} onClick={onDelete} type="button" variant="danger">{t('learn.deleteBtn')}</Button>
      </>}
      onClose={() => { if (!busy) onClose(); }}
      open
      title={title}
    ><p className="lr-msg">{message}</p></WindowFrame>
  );
}
