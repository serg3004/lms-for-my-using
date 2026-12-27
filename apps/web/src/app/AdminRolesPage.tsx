import { RIGHT_KEYS } from '@lms/shared/role-rights';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { RoleDialog, type RoleDialogMode } from '../features/access/RoleDialog.js';
import { RolePeopleDialog } from '../features/access/RolePeopleDialog.js';
import { roleColor, roleName } from '../features/access/model.js';
import { CustomRolesSwitch } from '../features/admin-custom-roles/CustomRolesSwitch.js';
import { ApiClientError } from '../shared/apiClient.js';
import { archiveCustomRole } from '../shared/api/customRoles.js';
import { getRoleMatrix, type RoleColumn, type RoleMatrix } from '../shared/api/roleRights.js';
import { AdminPageHeader, AdminPageLayout, type AdminNavItem } from '../shared/adminPage.js';
import { ConfirmDialog } from '../shared/ConfirmDialog.js';
import { LineIcon } from '../shared/lineIcons.js';
import { useSession } from '../shared/session.js';
import { Button, MoreMenu, PageState } from '../shared/ui.js';

type State = { status: 'loading' } | { status: 'error'; forbidden: boolean } | { status: 'ready'; roles: RoleColumn[] };

function RoleCard({ role, onPeople, onDialog, onRemove }: { role: RoleColumn; onPeople: () => void; onDialog: (mode: RoleDialogMode) => void; onRemove: () => void }) {
  const { t } = useTranslation();
  const name = roleName(t, role);
  const count = role.rights.length;
  const total = RIGHT_KEYS.length;
  return (
    <section aria-label={name} className="hd-card ac-role">
      <div className="ac-role__head">
        <span aria-hidden="true" className="ac-role__icon" style={{ background: roleColor(role) }}><LineIcon name={role.key === 'admin' ? 'shield' : 'users'} size={20} /></span>
        <div>
          <h2>{name}</h2>
          <span className={`ds-badge ds-badge--${role.system ? 'neutral' : 'accent'}`}>{t(role.system ? 'access.cards.system' : 'access.cards.own')}</span>
        </div>
      </div>
      <div className="ac-role__body">
        <p>{role.system ? t(`access.roleText.${role.key}`) : role.description || t('access.cards.noText')}</p>
        <div className="ac-role__bar">
          <span className="ac-bar"><i style={{ width: `${(count / total) * 100}%` }} /></span>
          <b>{count}/{total}</b>
        </div>
        <dl>
          <dt>{t('access.cards.users')}</dt><dd>{role.userCount}</dd>
          <dt>{t('access.cards.granted')}</dt><dd>{t('access.cards.of', { n: count, total })}</dd>
        </dl>
        <div className="ac-role__actions">
          <Button onClick={() => window.location.assign(`/admin/custom-roles?hl=${encodeURIComponent(role.key)}`)} size="sm" type="button"><LineIcon name="key" size={16} /> {t('access.cards.rights')}</Button>
          <Button onClick={onPeople} size="sm" type="button" variant="secondary"><LineIcon name="users" size={16} /> {t('access.cards.people')}</Button>
          {role.system ? null : <button aria-label={t('access.cards.edit')} className="hd-iconbtn" onClick={() => onDialog({ kind: 'edit', role })} type="button"><LineIcon name="pen" size={16} /></button>}
          <MoreMenu label={t('access.cards.more')}>
            <button onClick={() => onDialog({ kind: 'copy', role })} role="menuitem" type="button">{t('access.cards.duplicate')}</button>
            {role.system ? null : <>
              <button onClick={() => onDialog({ kind: 'edit', role })} role="menuitem" type="button">{t('access.cards.edit')}</button>
              <button onClick={() => window.location.assign(`/admin/custom-roles?role=${encodeURIComponent(role.key)}`)} role="menuitem" type="button">{t('access.cards.fine')}</button>
              <button onClick={onRemove} role="menuitem" type="button">{t('access.cards.remove')}</button>
            </>}
          </MoreMenu>
        </div>
      </div>
    </section>
  );
}

/** Own roles give nothing while the organization has them switched off: the screen says so. */
function OwnRolesWarning({ roles }: { roles: RoleColumn[] }) {
  const { currentUser } = useSession();
  return currentUser && roles.some((role) => !role.system) ? <CustomRolesSwitch onlyWhenOff organizationId={currentUser.organizationId} /> : null;
}

/** Stage 28.9: «Роли» — a card for every role with its rights and people, as in the reference. Administrator only. */
export function AdminRolesPage() {
  const { t } = useTranslation();
  const [state, setState] = useState<State>({ status: 'loading' });
  const [dialog, setDialog] = useState<RoleDialogMode | null>(null);
  const [people, setPeople] = useState<RoleColumn | null>(null);
  const [removing, setRemoving] = useState<RoleColumn | null>(null);
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    try {
      setState({ status: 'ready', roles: (await getRoleMatrix()).roles });
    } catch (error) {
      setState({ status: 'error', forbidden: error instanceof ApiClientError && error.status === 403 });
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const navItems: AdminNavItem[] = [{ label: t('access.cards.title'), href: '/admin/roles', isCurrent: true }];
  const roles = state.status === 'ready' ? state.roles : [];
  function saved(matrix: RoleMatrix, text: string) {
    setState({ status: 'ready', roles: matrix.roles });
    setDialog(null);
    setMessage(text);
  }

  async function remove(role: RoleColumn) {
    setRemoving(null);
    try {
      await archiveCustomRole(role.key, role.version ?? 1);
      setMessage(t('access.cards.removed'));
    } catch {
      setMessage(t('access.cards.who.failed'));
    }
    await load();
  }

  return (
    <AdminPageLayout brandLabel={t('admin.navLink', 'Admin')} navItems={navItems} sidebarLabel={t('admin.sidebarLabel', 'Admin navigation')}>
      <div className="ac-page">
        <AdminPageHeader
          eyebrow={t('access.eyebrow')}
          primary={<Button disabled={state.status !== 'ready'} onClick={() => setDialog({ kind: 'create' })} type="button"><LineIcon name="plus" size={18} /> {t('access.cards.create')}</Button>}
          subtitle={t('access.cards.subtitle')}
          title={t('access.cards.title')}
        />
        {message ? <p className="ac-muted" role="status">{message}</p> : null}
        {state.status === 'loading' ? <p role="status">{t('access.matrix.loading')}</p> : null}
        {state.status === 'error' ? <PageState message={t(state.forbidden ? 'access.matrix.forbidden' : 'access.matrix.loadError')} variant="error" /> : null}
        <OwnRolesWarning roles={roles} />
        <div className="ac-grid">
          {roles.map((role) => <RoleCard key={role.key} onDialog={setDialog} onPeople={() => setPeople(role)} onRemove={() => setRemoving(role)} role={role} />)}
        </div>
      </div>
      {dialog ? <RoleDialog mode={dialog} onClose={() => setDialog(null)} onSaved={saved} roles={roles} /> : null}
      {people ? <RolePeopleDialog onChanged={() => void load()} onClose={() => setPeople(null)} role={people} /> : null}
      <ConfirmDialog
        cancelLabel={t('access.cards.form.cancel')}
        confirmLabel={t('access.cards.remove')}
        danger
        message={removing ? t('access.cards.removeText', { name: roleName(t, removing), n: removing.userCount }) : ''}
        onCancel={() => setRemoving(null)}
        onConfirm={() => { if (removing) void remove(removing); }}
        open={Boolean(removing)}
        title={t('access.cards.removeTitle')}
      />
    </AdminPageLayout>
  );
}
