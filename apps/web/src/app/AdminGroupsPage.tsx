import { type FormEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { ApiClientError, apiRequest } from '../shared/apiClient.js';
import { useSession } from '../shared/session.js';
import { useAsyncData } from '../shared/useAsyncData.js';
import {
  buildCreateGroupPayload,
  buildUpdateGroupPayload,
  computeGroupStats,
  formatManagerCell,
  managerNames,
  initialCreateFormState,
  initialEditFormState,
  resolveGroupSaveErrorMessage,
  validateGroupName,
} from '../features/admin-groups/model.js';
import { EMPTY_RULE_FORM, ruleFormFromGroup, ruleFromForm } from '../features/admin-groups/GroupRuleFields.js';
import { GroupFormDialog, useGroupForm } from '../features/admin-groups/GroupFormDialog.js';
import { GroupMembersDialog } from '../features/admin-groups/GroupMembersDialog.js';
import type { Group } from '../features/admin-groups/types.js';
import { syncDynamicGroup } from '../shared/api/org-structure-admin.js';
import { slugify } from '../shared/slugify.js';
import { AdminPageHeader, AdminPageLayout, AdminSectionCard, type AdminNavItem } from '../shared/adminPage.js';
import { hasValidationErrors } from '../shared/formValidation.js';
import { renderLoadGate } from '../shared/listPage.js';
import { Avatar, Badge, Button, DataTable, EmptyState, InlineFeedback, StatCard, StatsGrid, type Column } from '../shared/ui.js';

type AdminGroupsData = { organizationId: string; groups: Group[]; employeeCount: number };

/** Manager initials next to their names; the avatars are decorative because the names are visible. */
function GroupManagersCell({ group }: { group: Group }) {
  if (group.managers.length === 0) return <>{formatManagerCell(group)}</>;
  return (
    <span className="admin-person-cell">
      <span aria-hidden="true" className="admin-person-cell__avatars">
        {group.managers.slice(0, 3).map(({ manager }) => (
          <Avatar firstName={manager.firstName} key={manager.id} lastName={manager.lastName} size="sm" />
        ))}
      </span>
      <span>{managerNames(group)}</span>
    </span>
  );
}

export function AdminGroupsPage() {
  const { t } = useTranslation();
  const { currentUser } = useSession();

  const [showCreate, setShowCreate] = useState(false);
  const createForm = useGroupForm();
  const [editGroup, setEditGroup] = useState<Group | null>(null);
  const editForm = useGroupForm();
  const [membersGroup, setMembersGroup] = useState<Group | null>(null);

  const { state: loadState, reload: load } = useAsyncData<AdminGroupsData>(
    async () => {
      const [groups, { total }] = await Promise.all([
        apiRequest<Group[]>('/groups'),
        apiRequest<{ total: number }>('/users?pageSize=1'),
      ]);
      return { organizationId: currentUser!.organizationId, groups, employeeCount: total };
    },
    [currentUser, t],
    {
      unauthenticated: t('admin.groups.sessionExpired', 'Your session expired. Sign in again.'),
      error: t('admin.groups.loadError', 'Unable to load groups.'),
    },
  );

  function openCreateDialog() {
    const initial = initialCreateFormState();
    createForm.reset({ ...initial, status: 'active' }, EMPTY_RULE_FORM);
    setShowCreate(true);
  }

  async function handleCreateGroup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loadState.status !== 'loaded') return;

    const { form, rule } = createForm;
    const errors = validateGroupName(form.name.trim(), t('admin.groups.nameRequired', 'Name is required.'));
    if (hasValidationErrors(errors)) { createForm.setErrors(errors); return; }
    createForm.setErrors({});

    createForm.setState({ status: 'saving' });

    try {
      await apiRequest<Group>('/groups', {
        method: 'POST',
        body: JSON.stringify({
          ...buildCreateGroupPayload(loadState.data.organizationId, slugify(form.name.trim()), form),
          ...(rule.dynamic ? { isDynamic: true, rule: ruleFromForm(rule) } : {}),
        }),
      });
      setShowCreate(false);
      await load();
    } catch (error) {
      const status = error instanceof ApiClientError ? error.status : undefined;
      const message = resolveGroupSaveErrorMessage(
        status,
        t('admin.groups.groupExists', 'A group with this slug already exists.'),
        t('admin.groups.saveError', 'Unable to save the group.'),
      );
      createForm.setState({ status: 'error', message });
    }
  }

  function openEditDialog(group: Group) {
    editForm.reset(initialEditFormState(group), ruleFormFromGroup(group));
    setEditGroup(group);
  }

  async function handleUpdateGroup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editGroup) return;

    const { form, rule } = editForm;
    const errors = validateGroupName(form.name.trim(), t('admin.groups.nameRequired', 'Name is required.'));
    if (hasValidationErrors(errors)) { editForm.setErrors(errors); return; }
    editForm.setErrors({});

    editForm.setState({ status: 'saving' });

    try {
      await apiRequest<Group>(`/groups/${encodeURIComponent(editGroup.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({
          ...buildUpdateGroupPayload(form),
          isDynamic: rule.dynamic,
          rule: rule.dynamic ? ruleFromForm(rule) : null,
        }),
      });
      setEditGroup(null);
      await load();
    } catch {
      editForm.setState({ status: 'error', message: t('admin.groups.saveError', 'Unable to save the group.') });
    }
  }

  if (loadState.status !== 'loaded') {
    return renderLoadGate(loadState, t, { title: t('admin.groups.title', 'Groups'), loadingMessage: t('admin.groups.loading', 'Loading groups...') });
  }

  const { groups, employeeCount } = loadState.data;
  const stats = computeGroupStats(groups, employeeCount);

  const navItems: AdminNavItem[] = [
    { label: t('admin.groups.title', 'Groups'), href: '/admin/groups', isCurrent: true },
  ];

  return (
    <AdminPageLayout
      brandLabel={t('admin.navLink', 'Admin')}
      sidebarLabel={t('admin.sidebarLabel', 'Admin navigation')}
      navItems={navItems}
    >
      <AdminPageHeader eyebrow={t('org.eyebrow')} title={t('admin.groups.title', 'Groups')} />

      <InlineFeedback className="admin-org-note">{t('admin.groups.note', 'A group is a learning team or cohort, not a staff department. Group membership does not affect managers or the organizational structure.')}</InlineFeedback>

      <StatsGrid>
        <StatCard label={t('admin.groups.statUnits', 'Groups')} value={stats.groups} />
        <StatCard label={t('admin.groups.statEmployees', 'Members')} value={stats.employees} />
        <StatCard label={t('admin.groups.statManagers', 'Managers')} value={stats.managers} />
        <StatCard label={t('admin.groups.statLocations', 'Locations')} value={stats.locations} />
      </StatsGrid>

      <AdminSectionCard
        title={t('admin.groups.cardTitle', 'Learning groups')}
        subtitle={t('admin.groups.cardSubtitle', { count: groups.length, defaultValue: '{{count}} groups · for assigning courses to a cohort' })}
        action={
          <Button variant="primary" type="button" onClick={openCreateDialog}>
            + {t('admin.groups.add', 'Add group')}
          </Button>
        }
      >
        {groups.length === 0 ? (
          <EmptyState message={t('admin.groups.empty', 'No groups found.')} />
        ) : (
          <DataTable<Group>
            label={t('admin.groups.title', 'Groups')}
            columns={[
              { key: 'name', label: t('admin.groups.colUnit', 'Group'), priority: 'primary', render: (g) => <><strong>{g.name}</strong>{g.isDynamic ? <> <Badge variant="info">{t('admin.groupRule.badge', 'Auto')}</Badge></> : null}</> },
              { key: 'members', label: t('admin.groups.colPeople', 'Members'), priority: 'primary', align: 'end', render: (g) => g._count.members },
              { key: 'manager', label: t('admin.groups.colHead', 'Manager'), priority: 'secondary', render: (g) => <GroupManagersCell group={g} /> },
              { key: 'actions', label: '', priority: 'secondary', render: (g) => (
                <span className="admin-table-actions">
                  <button className="admin-btn admin-btn--sm admin-btn--secondary" type="button" onClick={() => setMembersGroup(g)}>
                    {t('admin.groups.members', 'Members')}
                  </button>
                  {g.isDynamic ? (
                    <button className="admin-btn admin-btn--sm admin-btn--secondary" type="button" onClick={() => void syncDynamicGroup(g.id).then(load)}>
                      {t('admin.groupRule.recalculate', 'Recalculate')}
                    </button>
                  ) : null}
                  <button className="admin-btn admin-btn--sm admin-btn--secondary" type="button" onClick={() => openEditDialog(g)}>
                    {t('admin.groups.edit', 'Edit')}
                  </button>
                </span>
              )},
            ] satisfies Column<Group>[]}
            rows={groups}
            keyExtractor={(g) => g.id}
            responsiveDetails={{ label: t('courses.details'), expandLabel: (g) => `${t('courses.details')}: ${g.name}`, collapseLabel: (g) => `${t('courses.details')}: ${g.name}` }}
            emptyMessage={t('admin.groups.empty', 'No groups found.')}
          />
        )}
      </AdminSectionCard>

      <GroupFormDialog
        open={showCreate}
        title={t('admin.groups.createDialogTitle', 'Add group')}
        idPrefix="group-create"
        fields={createForm}
        withStatus={false}
        submitLabel={t('admin.groups.create', 'Create')}
        onSubmit={handleCreateGroup}
        onClose={() => setShowCreate(false)}
      />

      <GroupFormDialog
        open={editGroup !== null}
        title={t('admin.groups.editDialogTitle', 'Edit group')}
        idPrefix="group-edit"
        fields={editForm}
        withStatus
        submitLabel={t('admin.groups.save', 'Save')}
        onSubmit={handleUpdateGroup}
        onClose={() => setEditGroup(null)}
      />

      <GroupMembersDialog group={membersGroup} onClose={() => setMembersGroup(null)} onChanged={load} />
    </AdminPageLayout>
  );
}
