import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';

import { LineIcon } from '../../shared/lineIcons.js';
import { useRights } from '../../shared/rights.js';
import { formatAgo } from '../../shared/relativeTime.js';

import type { ReactNode } from 'react';
import { Avatar, DataTable, MoreMenu, StatusBadge, type Column, type DataTableSelection } from '../../shared/ui.js';

import type { UserFieldView } from '../../shared/api/userFields.js';
import { displayValue, fieldLabel, languageOf } from '../user-fields/model.js';
import { isNoEmail, userName, type AdminUserSummary, type UserStatus } from './model.js';

function statusTone(status: UserStatus) {
  if (status === 'active') return 'success';
  if (status === 'invited') return 'neutral';
  return 'danger';
}

function roleLabel(t: TFunction, role: string) {
  return t(`admin.roles.options.${role}`, role);
}

/** The list names the main role only, as the reference does; the others are in the tooltip and are read out after it. */
function RoleCell({ roles }: { roles: string[] }) {
  const { t } = useTranslation();
  const [main, ...others] = [...roles].sort((a, b) => Number(b === 'admin' || b === 'manager') - Number(a === 'admin' || a === 'manager'));
  if (!main) return <>—</>;
  const rest = others.map((role) => roleLabel(t, role)).join(', ');
  return <span className="role-chip" title={rest ? [roleLabel(t, main), rest].join(', ') : undefined}>{roleLabel(t, main)}{rest ? <span className="ui-visually-hidden">, {rest}</span> : null}</span>;
}

/** «Отключить», «Включить» or «Восстановить», for who may switch the access of a person. */
function StatusItem({ user, live, onToggle, onRestore }: { user: AdminUserSummary; live: boolean; onToggle: (u: AdminUserSummary) => void; onRestore?: (u: AdminUserSummary) => void }) {
  const { t } = useTranslation();
  if (!useRights().userStatus) return null;
  if (user.status === 'archived') return onRestore ? <button onClick={() => onRestore(user)} role="menuitem" type="button">{t('security.restoreAction')}</button> : null;
  return <button className={live ? 'ds-menu__danger' : undefined} onClick={() => onToggle(user)} role="menuitem" type="button">{live ? t('admin.users.deactivate', 'Deactivate') : t('admin.users.activate', 'Activate')}</button>;
}

/** Plan 28.17: temporary access and the personal data of one person. */
function GuardedItems({ user, live, onAccessTerm, onPersonData }: { user: AdminUserSummary; live: boolean; onAccessTerm?: (u: AdminUserSummary) => void; onPersonData?: (u: AdminUserSummary) => void }) {
  const { t } = useTranslation('common');
  return <>
    {live && onAccessTerm ? <button onClick={() => onAccessTerm(user)} role="menuitem" type="button">{t('accessTerm.action')}</button> : null}
    {onPersonData ? <button onClick={() => onPersonData(user)} role="menuitem" type="button">{t('personData.action')}</button> : null}
  </>;
}

export function AdminUsersTable({ readOnly = false, extraFields = [], selection, batchActions, users, onEdit, onToggleStatus, onResetPassword, onTemporaryPassword, onResetTwoFactor, onTelegram, onLink, onRights, onArchive, onRestore, onViewAs, onPersonData, onAccessTerm }: { /** A person who may only look: a row opens the card, nothing is changed. */ readOnly?: boolean; /** Stage 27.7: an administrator opens a view-only look at this person's screens. */ onViewAs?: (u: AdminUserSummary) => void; /** PR 500: custom fields shown as extra columns. */ extraFields?: UserFieldView[]; selection?: DataTableSelection<AdminUserSummary>; batchActions?: ReactNode; users: AdminUserSummary[]; onArchive?: (u: AdminUserSummary) => void; onRestore?: (u: AdminUserSummary) => void; onEdit: (u: AdminUserSummary) => void; onToggleStatus: (u: AdminUserSummary) => void; onResetPassword: (u: AdminUserSummary) => void; onTemporaryPassword?: (u: AdminUserSummary) => void; onResetTwoFactor?: (u: AdminUserSummary) => void; onTelegram?: (u: AdminUserSummary) => void; /** PR 572: the install link by e-mail or Telegram. */ onLink?: (u: AdminUserSummary) => void; onRights?: (u: AdminUserSummary) => void; /** Plan 28.17: download or take away the data of the person. */ onPersonData?: (u: AdminUserSummary) => void; onAccessTerm?: (u: AdminUserSummary) => void }) {
  const { t, i18n } = useTranslation();
  const language = languageOf(i18n.language);
  const fieldColumns: Column<AdminUserSummary>[] = extraFields.map((field) => ({ key: `field:${field.key}`, label: fieldLabel(field, language), priority: 'secondary' as const, render: (u: AdminUserSummary) => displayValue(field, u.customFields?.[field.key], language, t('userFields.yes'), t('userFields.no')) || '—' }));
  const columns: Column<AdminUserSummary>[] = [
    { key: 'name', label: t('people.users.colUser'), priority: 'primary', render: (u) => (
      <div className="user-cell">
        <Avatar firstName={u.firstName} lastName={u.lastName} size="md" />
        <div className="user-cell__text">
          <b>{userName(u)}</b>
          <span>{isNoEmail(u.email) ? t('identity.admin.noEmailLabel') : u.email}</span>
        </div>
      </div>
    ) },
    { key: 'role', label: t('admin.users.col.role', 'Role'), priority: 'secondary', render: (u) => <RoleCell roles={u.memberships.map((m) => m.role)} /> },
    { key: 'department', label: t('people.users.colDepartment'), priority: 'secondary', render: (u) => <span className="dept-cell">{u.department?.name ?? '—'}{u.position ? <small>{u.position}</small> : null}</span> },
    { key: 'lastLogin', label: t('people.users.colLogin'), priority: 'tertiary', render: (u) => u.lastLoginAt ? formatAgo(u.lastLoginAt, i18n.language) : t('admin.users.never', 'Never') },
    { key: 'status', label: t('admin.users.col.status', 'Status'), priority: 'primary', render: (u) => <StatusBadge tone={statusTone(u.status)}>{t(`admin.users.status.${u.status}`, u.status)}</StatusBadge> },
    ...fieldColumns,
    { key: 'actions', label: t('admin.users.col.actions', 'Actions'), priority: 'secondary', render: readOnly ? (u) => <div className="td-actions"><a className="ds-button ds-button--ghost ds-button--sm" href={`/admin/employee-card?user=${u.id}`}>{t('people.users.openCard')}</a></div> : (u) => {
      const live = u.status === 'active', reachable = live || u.status === 'invited';
      // Visual rule 2: the two everyday actions stay on the row, the rest sits in the "⋯" menu, so the row fits at any width and zoom.
      return <div className="td-actions">
        <button aria-label={`${t('people.users.change')}: ${userName(u)}`} className="ds-button ds-button--ghost ds-button--sm" onClick={() => onEdit(u)} type="button"><LineIcon name="pen" size={16} /> {t('people.users.change')}</button>
        <MoreMenu label={t('admin.users.moreActions', { name: userName(u), defaultValue: 'More actions: {{name}}' })}>
          <a href={`/admin/employee-card?user=${u.id}`} role="menuitem">{t('people.users.openCard')}</a>
          {onRights ? <button onClick={() => onRights(u)} role="menuitem" type="button">{t('admin.users.rights', 'Rights')}</button> : null}
          {live ? <button onClick={() => onResetPassword(u)} role="menuitem" type="button">{t('admin.users.resetPassword', 'Reset password')}</button> : null}
          {reachable && onTelegram ? <button onClick={() => onTelegram(u)} role="menuitem" type="button">{t('telegram.action')}</button> : null}
          {reachable && onLink ? <button onClick={() => onLink(u)} role="menuitem" type="button">{t('pwa.send.action')}</button> : null}
          {live && onTemporaryPassword ? <button onClick={() => onTemporaryPassword(u)} role="menuitem" type="button">{t('security.tempAction')}</button> : null}
          {live && onResetTwoFactor ? <button onClick={() => onResetTwoFactor(u)} role="menuitem" type="button">{t('securityPage.resetTwoFactor')}</button> : null}
          {onViewAs && reachable ? <button onClick={() => onViewAs(u)} role="menuitem" type="button">{t('viewAs.action')}</button> : null}
          <a href={`/admin/users/${u.id}/logins`} role="menuitem">{t('security.journalLink')}</a>
          <a href={`/admin/results/courses/user/${u.id}`} role="menuitem">{t('courseAnalytics.userLink', 'Course report')}</a>
          <GuardedItems live={live} onAccessTerm={onAccessTerm} onPersonData={onPersonData} user={u} />
          <StatusItem live={live} onRestore={onRestore} onToggle={onToggleStatus} user={u} />
          {u.status !== 'archived' && onArchive ? <button className="ds-menu__danger" onClick={() => onArchive(u)} role="menuitem" type="button">{t('security.archiveAction')}</button> : null}
        </MoreMenu>
      </div>;
    } },
  ];
  return <DataTable selection={selection} batchActions={batchActions} label={t('admin.users.title', 'Users')} columns={columns} density="dense" rows={users} keyExtractor={(u) => u.id} emptyMessage={t('admin.users.empty', 'No users match the current filters.')} responsiveDetails={{ label: t('courses.details'), expandLabel: (u) => `${t('courses.details')}: ${userName(u)}`, collapseLabel: (u) => `${t('courses.details')}: ${userName(u)}` }} />;
}
