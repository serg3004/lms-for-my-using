import { useTranslation } from 'react-i18next';

import type { FolderColor } from '@lms/shared/constants/folder-colors';

import type { ItemKind, NewItem, ProjectDetail, ProjectItem } from '../../shared/api/materialProjects.js';
import { gradientOf } from '../../shared/learning.js';
import { LineIcon } from '../../shared/lineIcons.js';
import { Button, Menu } from '../../shared/ui.js';
import { KIND_ICON } from './ItemsTable.js';
import { ManageDialog, NameDialog, PickerDialog, initialsOf } from './projectDialogs.js';

const CREATE_KINDS: readonly ItemKind[] = ['folder', 'course', 'path', 'longread', 'checklist', 'test', 'task', 'link'];

export type ProjectDialog = { type: 'create'; kind: ItemKind } | { type: 'rename'; item: ProjectItem } | 'manage' | 'pick' | null;

function CreateMenu({ label, onPick, primary, plain }: { label: string; onPick: (kind: ItemKind) => void; primary?: boolean; plain?: boolean }) {
  const { t } = useTranslation();
  return (
    <Menu align="end" buttonClassName={`ds-button ${primary ? 'ds-button--primary' : 'ds-button--secondary'} ds-button--md`} label={plain ? label : <><LineIcon name="plus" size={16} /> {label} <LineIcon name="chevronDown" size={16} /></>}>
      {CREATE_KINDS.map((kind) => <button key={kind} onClick={() => onPick(kind)} role="menuitem" type="button"><LineIcon name={KIND_ICON[kind]} size={16} /> {t(`admin.mp.kind.${kind}`, kind)}</button>)}
    </Menu>
  );
}

/** The name of the project, its members and the buttons to add and to create. */
export function ProjectHead({ project, canEdit, onDialog }: { project: ProjectDetail; canEdit: boolean; onDialog: (next: ProjectDialog) => void }) {
  const { t } = useTranslation();
  const addMembers = t('admin.mp.addMembers', 'Add members');
  return (
    <div className="lm-head">
      <div>
        <h2 id="mp-project-title">{project.name}</h2>
        <div className="lm-tools">
          <ul aria-label={t('admin.mp.members', 'Project members')} className="lm-avatars">
            {project.members.slice(0, 4).map((member) => <li key={member.userId} style={{ background: gradientOf(member.userId) }} title={`${member.name} — ${t(`admin.mp.role.${member.role}`, member.role)}`}>{initialsOf(member.name)}</li>)}
          </ul>
          {project.role === 'owner' ? <button aria-label={addMembers} className="lr-iconbtn" onClick={() => onDialog('manage')} title={addMembers} type="button"><LineIcon name="plus" size={18} /></button> : null}
          <button aria-label={t('learn.lm.projectActions')} className="lr-iconbtn" onClick={() => onDialog('manage')} type="button"><LineIcon name="more" size={18} /></button>
          <span className="lm-role">{t(`admin.mp.role.${project.role}`, project.role)}</span>
        </div>
      </div>
      {canEdit ? (
        <div className="lm-actions">
          <button aria-label={t('admin.mp.addExisting', 'Add existing')} className="ds-button ds-button--secondary ds-button--md" onClick={() => onDialog('pick')} title={t('admin.mp.addExisting', 'Add existing')} type="button"><LineIcon name="upload" size={18} /></button>
          <CreateMenu label={t('admin.mp.create', 'Create')} onPick={(kind) => onDialog({ type: 'create', kind })} primary />
        </div>
      ) : null}
    </div>
  );
}

export function ProjectSearch({ value, onChange }: { value: string; onChange: (next: string) => void }) {
  const { t } = useTranslation();
  const label = t('admin.mp.search', 'Search by name');
  return <div className="lm-search"><div className="lr-search"><LineIcon name="search" size={18} /><input aria-label={label} onChange={(event) => onChange(event.target.value)} placeholder={label} type="search" value={value} /></div></div>;
}

export function Crumbs({ name, path, onOpen }: { name: string; path: Array<{ id: string; title: string }>; onOpen: (id: string | null) => void }) {
  const { t } = useTranslation();
  return (
    <nav aria-label={t('admin.mp.breadcrumbs', 'Folder path')} className="lm-crumbs">
      <button onClick={() => onOpen(null)} type="button">{name}</button>
      {path.map((step) => <span key={step.id}> › <button onClick={() => onOpen(step.id)} type="button">{step.title}</button></span>)}
    </nav>
  );
}

/** The bar over the table while records are ticked. */
export function BulkBar({ count, canEdit, onFavorite, onDelete, onClear }: { count: number; canEdit: boolean; onFavorite: () => void; onDelete: () => void; onClear: () => void }) {
  const { t } = useTranslation();
  return (
    <div className="lr-card lm-bulk">
      <b>{t('learn.lm.selected', { count })}</b>
      <Button onClick={onFavorite} size="sm" type="button" variant="secondary"><LineIcon name="star" size={15} /> {t('learn.lm.toFavorites')}</Button>
      {canEdit ? <Button onClick={onDelete} size="sm" type="button" variant="danger"><LineIcon name="trash" size={15} /> {t('learn.lm.delete')}</Button> : null}
      <Button onClick={onClear} size="sm" type="button" variant="secondary">{t('learn.lm.clear')}</Button>
    </div>
  );
}

export function EmptyProject({ searching, canEdit, onCreate }: { searching: boolean; canEdit: boolean; onCreate: (kind: ItemKind) => void }) {
  const { t } = useTranslation();
  const text = searching ? t('admin.mp.nothingFound', 'Nothing found.')
    : canEdit ? t('admin.mp.emptyEdit', 'Press «Create» to add a folder, course, test or link. You fill it yourself.') : t('admin.mp.emptyRead', 'There is nothing in this project yet.');
  return (
    <div className="lm-empty" role="status">
      {searching ? null : <LineIcon name="folder" size={44} />}
      {searching ? null : <b>{t('admin.mp.empty', 'It is empty here yet')}</b>}
      <p>{text}</p>
      {canEdit && !searching ? <CreateMenu label={t('admin.mp.create', 'Create')} onPick={onCreate} plain primary /> : null}
    </div>
  );
}

/** The windows of a project: create, rename, add existing, members. */
export function ProjectDialogs({ dialog, project, onClose, onCreate, onRename, onPick, onChanged, onGone }: {
  dialog: ProjectDialog;
  project: ProjectDetail;
  onClose: () => void;
  onCreate: (kind: ItemKind, name: string, url: string, color: FolderColor) => Promise<void>;
  onRename: (item: ProjectItem, name: string) => Promise<void>;
  onPick: (inputs: NewItem[]) => Promise<void>;
  onChanged: () => void;
  onGone: () => void;
}) {
  const { t } = useTranslation();
  const creating = typeof dialog === 'object' && dialog !== null && dialog.type === 'create' ? dialog : null;
  const renaming = typeof dialog === 'object' && dialog !== null && dialog.type === 'rename' ? dialog : null;
  return (
    <>
      <NameDialog
        label={t('learn.lm.itemNamePh')} onClose={onClose} open={creating !== null}
        onSubmit={(name, url, color) => onCreate(creating?.kind ?? 'folder', name, url, color)}
        placeholder={creating?.kind === 'link' ? t('learn.lm.linkNamePh') : t('learn.lm.itemNamePh')}
        submitLabel={t('learn.lm.createBtn')} title={creating ? t('learn.lm.createKind', { kind: t(`admin.mp.kind.${creating.kind}`, creating.kind) }) : ''}
        withColor={creating?.kind === 'folder'} withUrl={creating?.kind === 'link'}
      />
      <NameDialog
        initial={renaming?.item.title ?? ''} label={t('admin.mp.name', 'Name')} onClose={onClose} open={renaming !== null}
        onSubmit={async (name) => { if (renaming) await onRename(renaming.item, name); }}
        submitLabel={t('admin.mp.save', 'Save')} title={t('admin.mp.renameItem', 'Rename')}
      />
      <PickerDialog onClose={onClose} onPick={onPick} open={dialog === 'pick'} />
      <ManageDialog onChanged={onChanged} onClose={onClose} onDeleted={onGone} open={dialog === 'manage'} project={project} />
    </>
  );
}
