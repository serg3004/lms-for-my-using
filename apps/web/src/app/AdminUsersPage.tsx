import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { AdminPageHeader, AdminPageLayout, type AdminNavItem } from '../shared/adminPage.js';
import type { FormValidationErrors } from '../shared/formValidation.js';
import { hasValidationErrors } from '../shared/formValidation.js';
import { LineIcon } from '../shared/lineIcons.js';
import { SavedViewsRow } from '../shared/savedViewsRow.js';
import { Button, PageState, Pagination } from '../shared/ui.js';
import { useRights, when } from '../shared/rights.js';
import { useUrlParams } from '../shared/urlState.js';
import { PendingInvitations } from '../features/admin-users/PendingInvitations.js';
import { BulkArchiveDialog, BulkMoveDialog, BulkResultDialog } from '../features/admin-users/BulkDialogs.js';
import { BulkUserBar } from '../features/admin-users/BulkUserBar.js';
import { useBulkUserActions } from '../features/admin-users/useBulkUserActions.js';
import { InvitationResultDialog, type InvitationResult } from '../features/admin-users/ResetPasswordDialogs.js';
import { AdminUserDialog } from '../features/admin-users/AdminUserDialog.js';
import { AdminUsersFilters, UserFieldFilter } from '../features/admin-users/AdminUsersFilters.js';
import { AdminUsersTable } from '../features/admin-users/AdminUsersTable.js';
import { EMPLOYEE_NUMBER_KEY, EMPTY_USER_FORM, toEditUserForm, userName, withoutPassword, type AdminUserSummary, type UserForm, type UserFormField, type UserFormMode } from '../features/admin-users/model.js';
import { useAdminUserMutations } from '../features/admin-users/useAdminUserMutations.js';
import { useAdminUsers } from '../features/admin-users/useAdminUsers.js';
import { validateUserForm } from '../features/admin-users/validation.js';
import { openViewAs } from '../shared/api/viewAsApi.js';
import { languageOf, missingRequired } from '../features/user-fields/model.js';
import { useUserFieldViews } from '../features/user-fields/useUserFieldViews.js';
import { useUserCounts } from '../features/admin-users/useUserCounts.js';
import { ExportWindow } from '../features/admin-users/ExportWindow.js';
import { useUserFilterOptions } from '../features/admin-users/useUserFilterOptions.js';
import { useUserRowActions } from '../features/admin-users/useUserRowActions.js';
import { UsersTabs, type UsersTab } from '../features/admin-users/UsersTabs.js';
import { ImportWindow } from '../features/admin-users-import/ImportWindow.js';
import { FieldColumnPicker, UserStatusTiles } from '../features/admin-users/UserListParts.js';
import { AfterConfirmation } from '../shared/AfterConfirmation.js';

const SHOWN_FIELDS_KEY = 'admin.users.shownFields';
function readShownFields(): string[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(SHOWN_FIELDS_KEY) ?? '[]');
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : [];
  } catch {
    return [];
  }
}

/** «Выгрузить», «Импорт», «Добавить»: each only for who may do it. */
function UsersHeaderActions({ onExport, onImport, onAdd }: { onExport: () => void; onImport: () => void; onAdd: () => void }) {
  const { t } = useTranslation();
  const { managePeople, importPeople } = useRights();
  return (
    <div className="td-actions">
      {when(managePeople, <Button onClick={onExport} type="button" variant="secondary"><LineIcon name="download" size={16} /> {t('people.users.export')}</Button>)}
      {when(importPeople, <Button onClick={onImport} type="button" variant="secondary"><LineIcon name="upload" size={16} /> {t('people.users.import')}</Button>)}
      {when(managePeople, <Button onClick={onAdd} type="button"><LineIcon name="userPlus" size={16} /> {t('people.users.add')}</Button>)}
    </div>
  );
}

export function AdminUsersPage() {
  const { t, i18n } = useTranslation();
  const language = languageOf(i18n.language);
  const navItems: AdminNavItem[] = [{ label: t('admin.title', 'Admin dashboard'), href: '/admin' }, { label: t('admin.users.title', 'Users'), href: '/admin/users', isCurrent: true }];
  const usersQuery = useAdminUsers();
  const { managePeople, peopleToolbar, archives } = useRights();
  const mutations = useAdminUserMutations(usersQuery.reload);
  const userFields = useUserFieldViews('users');
  const counts = useUserCounts(usersQuery.state.status === 'loaded' ? usersQuery.state.total : null);
  const options = useUserFilterOptions(usersQuery.state.status === 'loaded');
  const [params, patchParams] = useUrlParams();
  const tab: UsersTab = when(managePeople, params.get('tab')) === 'invitations' ? 'invitations' : 'users';
  const [shownFields, setShownFields] = useState<string[]>(readShownFields);
  const [popup, setPopup] = useState<'export' | 'import' | null>(null);
  const bulk = useBulkUserActions({ users: usersQuery.users, filters: usersQuery.filters, resetKey: `${usersQuery.page}|${usersQuery.filters.query}|${usersQuery.filters.role}|${usersQuery.filters.status}|${usersQuery.filters.departmentId}|${usersQuery.filters.groupId}|${usersQuery.filters.fieldKey}|${usersQuery.filters.fieldValue}`, reload: usersQuery.reload });
  const [form, setForm] = useState<UserForm>(EMPTY_USER_FORM);
  const [mode, setMode] = useState<UserFormMode | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [errors, setErrors] = useState<FormValidationErrors<UserFormField>>({});
  const [inviteResult, setInviteResult] = useState<InvitationResult | null>(null);
  const isAdmin = usersQuery.state.status === 'loaded' && usersQuery.state.currentUser.roles.includes('admin');
  const rows = useUserRowActions({ mutations, organizationId: usersQuery.state.status === 'loaded' ? usersQuery.state.currentUser.organizationId : null, canArchive: archives(isAdmin), canRestore: isAdmin, canEnableTelegram: isAdmin, canPersonData: isAdmin, say: setMessage });

  function open(next: UserFormMode, user?: AdminUserSummary) {
    setForm(user ? toEditUserForm(user) : { ...EMPTY_USER_FORM, role: 'learner' });
    setErrors({}); setMessage(null); setMode(next);
  }
  function close() {
    setForm({ ...EMPTY_USER_FORM }); setErrors({}); setMessage(null); setMode(null);
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!mode || usersQuery.state.status !== 'loaded') return;
    const nextErrors = validateUserForm(form, mode, t);
    setErrors(nextErrors);
    if (hasValidationErrors(nextErrors)) return;
    if (mode === 'create' && form.noEmail && !(form.customFields?.[EMPLOYEE_NUMBER_KEY] ?? '').trim()) { setMessage(t('identity.admin.employeeNumberRequired')); return; }
    const missing = missingRequired(userFields.fields, form.customFields, language);
    if (missing.length > 0) { setMessage(t('userFields.requiredMissing', { fields: missing.join(', ') })); return; }
    setMessage(null);
    const result = await mutations.saveUser(form, mode, usersQuery.state.currentUser.organizationId, userFields.fields);
    setForm((current) => withoutPassword(current));
    if (result.ok) { close(); setInviteResult(result.invitation ?? null); rows.showTemporary(result.temporary ?? null); }
    else {
      if (result.formErrors) setErrors(result.formErrors);
      setMessage(result.message ?? null);
    }
  }

  if (usersQuery.state.status === 'loading') return <main className="admin-state"><PageState message={t('admin.users.loading', 'Loading users...')} variant="loading" /></main>;
  if (usersQuery.state.status === 'unauthenticated' || usersQuery.state.status === 'error') return <main className="admin-state"><PageState title={t('admin.users.title', 'Users')} message={usersQuery.state.message} variant="error" /></main>;
  if (usersQuery.state.status !== 'loaded') return null;
  const loadedState = usersQuery.state;
  const columnFields = userFields.fields.filter((field) => shownFields.includes(field.key));
  function toggleField(key: string) {
    const next = shownFields.includes(key) ? shownFields.filter((item) => item !== key) : [...shownFields, key];
    setShownFields(next);
    try { localStorage.setItem(SHOWN_FIELDS_KEY, JSON.stringify(next)); } catch { /* a remembered choice is a convenience only */ }
  }

  return <AdminPageLayout brandLabel={t('admin.navLink', 'Admin')} sidebarLabel={t('admin.sidebarLabel', 'Admin navigation')} navItems={navItems}>
    <div className="hd-page lr-page">
    <AdminPageHeader
      eyebrow={t('people.users.eyebrow')}
      title={t('admin.users.title', 'Users')}
      subtitle={t('people.users.subtitle', { count: counts?.all ?? loadedState.total })}
      action={when(peopleToolbar, <UsersHeaderActions onAdd={() => open('create')} onExport={() => setPopup('export')} onImport={() => setPopup('import')} />)}
    />
    {when(managePeople, <UsersTabs counts={{ users: counts?.all ?? null, invitations: counts?.invited ?? null }} onChange={(next) => patchParams({ tab: next === 'users' ? null : next })} value={tab} />)}
    <div aria-labelledby={`users-tabs-tab-${tab}`} className="hd-page" id="users-tabs-panel" role="tabpanel">
    {tab === 'invitations' ? <PendingInvitations canEnableTelegram={isAdmin} inline organizationId={loadedState.currentUser.organizationId} /> : <>
    <UserStatusTiles counts={counts} filters={usersQuery.filters} onChange={usersQuery.setFilters} />
    <SavedViewsRow onApply={usersQuery.setFilters} scope="admin.users" section={t('admin.users.title')} state={usersQuery.filters} />
    <AdminUsersFilters departments={options.departments} filters={usersQuery.filters} groups={options.groups} onChange={usersQuery.setFilters} />
    {message && mode === null ? <p className="admin-form__error" role="alert">{message}</p> : null}
    <div className="people-users"><AdminUsersTable readOnly={!managePeople} extraFields={columnFields} selection={when(managePeople, { selectedKeys: bulk.selectedKeys, onChange: bulk.setSelectedKeys, selectedLabel: (count: number) => t('common.selectedCount', { count }), selectAllLabel: t('people.users.selectAll'), rowLabel: (user: AdminUserSummary) => t('people.users.selectRow', { name: userName(user) }) })} batchActions={<BulkUserBar badgeUserIds={[...bulk.selectedKeys]} scope={bulk.scope} canArchive={archives(isAdmin)} canSelectAll={bulk.canSelectAll} matching={bulk.matching} busy={bulk.busy} onAction={(action) => void bulk.start(action)} onSelectAll={bulk.selectAllMatching} onClear={bulk.clear} />} users={usersQuery.users} onEdit={(user) => open('edit', user)} onViewAs={isAdmin ? (user) => void openViewAs(user.id).catch(() => setMessage(t('viewAs.failed'))) : undefined} {...rows.rowProps} />
    <Pagination label={t('people.users.pagination')} nextLabel={t('people.users.next')} prevLabel={t('people.users.prev')} page={usersQuery.page} pageSize={loadedState.pageSize} total={loadedState.total} onPage={usersQuery.setPage} /></div>
    <UserFieldFilter fields={userFields.fields} filters={usersQuery.filters} onChange={usersQuery.setFilters} /><FieldColumnPicker fields={userFields.fields} onToggle={toggleField} shown={shownFields} />
    </>}
    </div>
    </div>
    <BulkArchiveDialog pending={bulk.pendingArchive} error={bulk.error} onCancel={bulk.cancelArchive} onConfirm={() => void bulk.confirmArchive()} />
    {bulk.moveOpen ? <BulkMoveDialog open count={bulk.count} busy={bulk.busy} error={bulk.error} onCancel={bulk.cancelMove} onConfirm={(id) => void bulk.confirmMove(id)} /> : null}
    <BulkResultDialog report={bulk.report} names={bulk.names} onClose={bulk.closeReport} />
    <InvitationResultDialog result={inviteResult} onClose={() => setInviteResult(null)} />
    {rows.dialogs}
    {popup === 'export' ? <AfterConfirmation onRefused={() => setPopup(null)}><ExportWindow fields={columnFields} filters={usersQuery.filters} onClose={() => setPopup(null)} /></AfterConfirmation> : null}
    {popup === 'import' ? <ImportWindow onClose={() => setPopup(null)} onDone={() => { setPopup(null); void usersQuery.reload(); patchParams({ tab: 'invitations' }); }} organizationId={loadedState.currentUser.organizationId} /> : null}
    <AdminUserDialog badgeUserId={mode === 'edit' ? usersQuery.users.find((user) => user.id === form.id && user.status === 'active' && user.memberships.length > 0 && user.memberships.every(({ role }) => role === 'learner' || role === 'mentor' || role === 'instructor'))?.id : undefined} activationQrUserId={mode === 'edit' ? usersQuery.users.find((user) => user.id === form.id && user.status === 'invited')?.id : undefined} fields={userFields.fields} open={mode !== null} mode={mode ?? 'create'} form={form} errors={errors} message={message} isSaving={mutations.isSaving} onChange={setForm} onErrorsChange={setErrors} onSubmit={(event) => void submit(event)} onClose={close} />
  </AdminPageLayout>;
}
