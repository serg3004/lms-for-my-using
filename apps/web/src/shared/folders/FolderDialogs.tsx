import { useEffect, useId, useRef, useState } from 'react';
import type { TFunction } from 'i18next';

import type { FolderColor } from '@lms/shared/constants/folder-colors';
import { Button, Dialog } from '../ui.js';
import { ContextMenu, useContextMenu } from '../ContextMenu.js';
import { MAX_FOLDER_DEPTH, folderAndDescendantIds, type FolderNode } from './folderTree.js';
import { ShareFields, StaffVisibilityFields } from './FolderFormParts.js';
import { PlainFolderWindow, PlainMoveWindow } from './PlainFolderWindows.js';
import { useFolderForm } from './useFolderForm.js';
import { FolderGlyph, FolderTreeRows } from './FolderTree.js';

export type FolderShareUser = { id: string; name: string };
export type DialogFolder = FolderNode & { visibleToStaff?: boolean; accessRoles?: string[]; color?: FolderColor; canManage?: boolean; sharedUsers?: FolderShareUser[] };
export type FolderDialogTarget<F extends DialogFolder = DialogFolder> =
  | { kind: 'create'; parent: F | null }
  | { kind: 'edit'; folder: F };

const LEGACY_COLORS: readonly FolderColor[] = ['purple', 'green', 'blue', 'orange', 'pink', 'gray'];

/** Creates or renames a folder with the settings available in its library. */
export function FolderDialog<F extends DialogFolder>({ target, onClose, onSubmit, t, rootLabel, colors = false, colorChoice = false, access = false, plain = false, plainColors = true, roleOptions = [], shareSearch }: {
  target: FolderDialogTarget<F> | null;
  rootLabel?: string;
  /** Assessment folders: a colour and no "visible to staff" flag. */
  colors?: boolean;
  /** PR 515: checklist folders keep the flag and get a colour as well. */
  colorChoice?: boolean;
  /** PR 576: sections with a colour only (tests, courses, assignments, materials) also show who the folder is open to. */
  access?: boolean;
  /** Stage 28.3: the look of the reference window (name, 12 colours, a preview); who may see the folder is set in «Доступ…» and in the settings of an existing folder. */
  plain?: boolean;
  /** With `plain`: false hides the colour choice and the preview (the material folders of the reference have only a name). */
  plainColors?: boolean;
  /** PR 576: roles that can be chosen instead of "all employees". */
  roleOptions?: readonly string[];
  /** PR 515: with it the dialog lets the manager open the folder to named employees; it searches them. */
  shareSearch?: (term: string) => Promise<FolderShareUser[]>;
  onClose: () => void;
  onSubmit: (values: { name: string; visibleToStaff: boolean; accessRoles: string[]; color: FolderColor; sharedUsers: FolderShareUser[] }) => Promise<void>;
  t: TFunction;
}) {
  const titleId = useId();
  const nameRef = useRef<HTMLInputElement>(null);
  const form = useFolderForm(target, { plain, shareSearch, onSubmit });
  const { name, color, visibleToStaff, busy, error } = form;

  const title = !target ? '' : target.kind === 'edit'
    ? t('admin.checklists.folders.editTitle', 'Folder settings')
    : t('admin.checklists.folders.createTitle', 'Create folder');

  if (plain) return <PlainFolderWindow colors={plainColors} editing={target?.kind === 'edit'} form={form} onClose={onClose} open={target !== null} roleOptions={roleOptions} t={t} />;

  return (
    <Dialog initialFocusRef={nameRef} labelledBy={titleId} onClose={onClose} open={target !== null}>
      <form onSubmit={(event) => void form.submit(event)}>
        <h2 id={titleId}>{title}</h2>
        {target?.kind === 'create' && <p className="admin-form__hint">{target.parent ? t('admin.checklists.folders.createIn', 'The folder will be created in "{{name}}".', { name: target.parent.name }) : rootLabel ? t('admin.assessmentBuilder.folders.createInRoot', { root: rootLabel }) : t('admin.checklists.folders.createInRoot', 'The folder will be created at the top level (All checklists).')}</p>}
        {error && <p className="learner-quiz__submit-error" role="alert">{error}</p>}
        <div className="admin-form__field">
          <label htmlFor={`${titleId}-name`}>{t('admin.checklists.folders.name', 'Folder name')}</label>
          <input id={`${titleId}-name`} maxLength={colors ? 200 : 255} onChange={(event) => form.setName(event.target.value)} ref={nameRef} required value={name} />
        </div>
        {(!colors || access) && <StaffVisibilityFields form={form} roleOptions={roleOptions} t={t} />}
        {shareSearch && <ShareFields form={form} t={t} />}
        {(colors || colorChoice) && <fieldset className="folder-colors">
          <legend>{t('admin.assessmentBuilder.folders.color')}</legend>
          {LEGACY_COLORS.map((value) => <label className="folder-colors__option" key={value}>
            <input checked={color === value} name={`${titleId}-color`} onChange={() => form.setColor(value)} type="radio" />
            <FolderGlyph color={value} />
            <span className="ui-visually-hidden">{t(`admin.assessmentBuilder.folders.colors.${value}`)}</span>
          </label>)}
        </fieldset>}
        <div className="ds-dialog__actions">
          <Button onClick={onClose} type="button" variant="secondary">{t('admin.checklists.cancel', 'Cancel')}</Button>
          <Button disabled={busy || !name.trim()} type="submit" variant="primary">{target?.kind === 'create' ? t('admin.checklists.folders.createSubmit', 'Create') : t('admin.checklists.folders.save', 'Save')}</Button>
        </div>
      </form>
    </Dialog>
  );
}

/** "Move to folder…": the root and the tree as a list of choices. */
export function MoveToFolderDialog<F extends DialogFolder>({ rootLabel, busy, open, count, folders, currentFolderId, title, excludeFolderIds, onRenameFolder, onCreateFolder, onClose, onMove, plain, t }: {
  open: boolean;
  /** Stage 28.3: the reference window, a chooser of one line («Куда» / «Папка»), with an optional note above it. */
  plain?: { title: string; label: string; noneLabel: string; note?: string | null };
  rootLabel?: string;
  busy?: boolean;
  count: number;
  /** PR 408/410: replaces the default "Move N checklist(s)" title (folders are being moved too). */
  title?: string;
  /** The moved folders: neither they nor anything below them can be the target. */
  excludeFolderIds?: readonly string[];
  folders: F[];
  /** PR 411: the context menu of the list (right button, menu key, Shift+F10, long press); deleting is deliberately absent here. */
  onRenameFolder?: (folder: F) => void;
  onCreateFolder?: (parent: F | null) => void;
  /** Preselected: the folder all the moved sheets share, or null (root). */
  currentFolderId: string | null;
  onClose: () => void;
  onMove: (folderId: string | null) => void;
  t: TFunction;
}) {
  const titleId = useId();
  const [choice, setChoice] = useState<string | null>(currentFolderId);
  useEffect(() => { if (open) setChoice(currentFolderId); }, [open, currentFolderId]);
  const menu = useContextMenu<{ kind: 'folder'; folder: F; level: number } | { kind: 'root' }>();
  const blocked = new Set((excludeFolderIds ?? []).flatMap((id) => [...folderAndDescendantIds(folders, id)]));

  if (plain) return <PlainMoveWindow blocked={blocked} busy={busy} choice={choice} folders={folders} onChoice={setChoice} onClose={onClose} onMove={onMove} open={open} plain={plain} t={t} />;

  return (
    <Dialog labelledBy={titleId} onClose={onClose} open={open}>
      <h2 id={titleId}>{title ?? t('admin.checklists.folders.moveTitle', 'Move {{count}} checklist(s) to a folder', { count })}</h2>
      <div role="radiogroup" aria-labelledby={titleId} onContextMenu={onCreateFolder ? menu.triggerProps({ kind: 'root' }).onContextMenu : undefined}>
        <label className="admin-checkbox-field" {...(onCreateFolder ? menu.triggerProps({ kind: 'root' }) : {})}>
          <input checked={choice === null} name={`${titleId}-folder`} onChange={() => setChoice(null)} type="radio" />
          {rootLabel ?? t('admin.checklists.folders.all', 'All checklists')}
        </label>
        <FolderTreeRows folders={folders} hidden={blocked} render={({ folder, level }) => (
          <label className="admin-checkbox-field" key={folder.id} style={{ paddingInlineStart: `${level * 16}px` }} {...(onRenameFolder || onCreateFolder ? menu.triggerProps({ kind: 'folder', folder, level }) : {})}>
            <input checked={choice === folder.id} name={`${titleId}-folder`} onChange={() => setChoice(folder.id)} type="radio" />
            {folder.color && <FolderGlyph color={folder.color} />}{folder.name}
          </label>
        )} />
      </div>
      <ContextMenu
        label={menu.state?.target.kind === 'folder'
          ? t('admin.checklists.contextMenu.rowLabel', 'Actions: {{name}}', { name: menu.state.target.folder.name })
          : t('admin.checklists.contextMenu.treeLabel', 'Folder list actions')}
        onClose={menu.close}
        state={menu.state}
      >
        {menu.state?.target.kind === 'folder' ? (() => {
          const { folder, level } = menu.state.target;
          return (
            <>
              <button onClick={() => setChoice(folder.id)} role="menuitem" type="button">{t('admin.checklists.contextMenu.choose', 'Choose this folder')}</button>
              {folder.canManage && onRenameFolder && <button onClick={() => onRenameFolder(folder)} role="menuitem" type="button">{t('admin.checklists.folders.renameFolder', 'Rename folder')}</button>}
              {onCreateFolder && <button disabled={level >= MAX_FOLDER_DEPTH} onClick={() => onCreateFolder(folder)} role="menuitem" type="button">{t('admin.checklists.contextMenu.newInside', 'New folder inside')}</button>}
            </>
          );
        })() : onCreateFolder ? <button onClick={() => onCreateFolder(null)} role="menuitem" type="button">{t('admin.checklists.contextMenu.newFolder', 'New folder')}</button> : null}
      </ContextMenu>
      <div className="ds-dialog__actions">
        <Button onClick={onClose} type="button" variant="secondary">{t('admin.checklists.cancel', 'Cancel')}</Button>
        <Button disabled={busy || (choice !== null && (blocked.has(choice) || !folders.some(({ id }) => id === choice)))} onClick={() => onMove(choice)} type="button" variant="primary">{t('admin.checklists.folders.moveHere', 'Move')}</Button>
      </div>
    </Dialog>
  );
}
