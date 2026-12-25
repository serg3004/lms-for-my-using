import type { TFunction } from 'i18next';

import type { FolderForm } from './useFolderForm.js';

/** «Видно всем ролям, кроме ученика» and the roles to choose instead. */
export function StaffVisibilityFields({ form, roleOptions, t }: { form: FolderForm; roleOptions: readonly string[]; t: TFunction }) {
  const { visibleToStaff, roles, setRoles } = form;
  return (
    <>
      <label className="admin-checkbox-field">
        <input checked={visibleToStaff} onChange={(event) => form.setVisibleToStaff(event.target.checked)} type="checkbox" />
        {t('admin.checklists.folders.visibleToStaff', 'Visible to all roles except the learner')}
      </label>
      {!visibleToStaff && roleOptions.length > 0 && <fieldset className="folder-roles">
        <legend>{t('admin.checklists.folders.rolesTitle', 'Or only these roles')}</legend>
        {roleOptions.map((role) => <label className="admin-checkbox-field" key={role}>
          <input checked={roles.includes(role)} onChange={(event) => setRoles(event.target.checked ? [...roles, role] : roles.filter((value) => value !== role))} type="checkbox" />
          {t(`admin.checklists.folders.roles.${role}`, role)}
        </label>)}
      </fieldset>}
      <p className="admin-form__hint">{t('admin.checklists.folders.visibleHint', 'Without the flag the folder is visible only to its creator and administrators. A learner never sees folders.')}</p>
    </>
  );
}

/** «Открыть сотрудникам по имени»: the chosen people and the search for more. */
export function ShareFields({ form, t }: { form: FolderForm; t: TFunction }) {
  const { shared, setShared, term, setTerm, setFound } = form;
  const candidates = form.found.filter((user) => !shared.some((entry) => entry.id === user.id));
  return (
    <fieldset className="folder-share">
      <legend>{t('admin.checklists.folders.shareTitle', 'Open to employees by name')}</legend>
      <p className="admin-form__hint">{t('admin.checklists.folders.shareHint', 'These employees see the folder and its checklists even when it is not visible to all roles. Only staff of the organization can be added.')}</p>
      {shared.length > 0 && <ul className="folder-share__chosen">
        {shared.map((user) => <li key={user.id}>
          <span>{user.name}</span>
          <button aria-label={t('admin.checklists.folders.shareRemove', 'Remove: {{name}}', { name: user.name })} className="folder-share__remove" onClick={() => setShared(shared.filter((entry) => entry.id !== user.id))} type="button">×</button>
        </li>)}
      </ul>}
      <input aria-label={t('admin.checklists.folders.shareSearch', 'Find an employee')} onChange={(event) => setTerm(event.target.value)} placeholder={t('admin.checklists.folders.shareSearch', 'Find an employee')} type="search" value={term} />
      {candidates.length > 0 && <ul className="folder-share__found">
        {candidates.map((user) => <li key={user.id}>
          <button className="ds-button ds-button--secondary ds-button--sm" onClick={() => { setShared([...shared, user]); setTerm(''); setFound([]); }} type="button">{t('admin.checklists.folders.shareAdd', 'Add: {{name}}', { name: user.name })}</button>
        </li>)}
      </ul>}
    </fieldset>
  );
}
