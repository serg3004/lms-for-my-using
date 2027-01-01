import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

import { ActivationQrSheet } from '../features/admin-users/ActivationQrSheet.js';
import { AdminPageHeader, AdminPageLayout, type AdminNavItem } from '../shared/adminPage.js';
import type { Department } from '../shared/api/departments.js';
import type { DepartmentUserRow } from '../shared/api/department-memberships.js';
import { PageState, Pagination } from '../shared/ui.js';
import { AddMembershipSection } from './admin-department-users/AddMembershipSection.js';
import { MembershipTable } from './admin-department-users/MembershipTable.js';
import { membershipCandidatesAvailableToAdd } from './admin-department-users/model.js';
import { TransferDialog } from './admin-department-users/TransferDialog.js';
import { PAGE_SIZE, useDepartmentData } from './admin-department-users/useDepartmentData.js';
import { useAddMembership, useCloseMembership } from './admin-department-users/useMembershipActions.js';
import { useTransfer } from './admin-department-users/useTransfer.js';

type Data = ReturnType<typeof useDepartmentData>;

/** Loading, an ended session or a failure, shown instead of the page. */
function NotLoaded({ data }: { data: Data }) {
  const { t } = useTranslation();
  const { departmentState, usersState } = data;
  if (departmentState.status === 'loading' || usersState.status === 'loading') {
    return <main className="admin-state"><PageState message={t('admin.departmentUsers.loading', 'Loading department users...')} variant="loading" /></main>;
  }
  if (departmentState.status === 'unauthenticated' || usersState.status === 'unauthenticated') {
    return (
      <main className="admin-state">
        <PageState
          title={t('admin.departmentUsers.title', 'Department users')}
          message={t('admin.departmentUsers.sessionExpired', 'Your session expired. Sign in again.')}
          variant="error"
          action={<a href="/login">{t('login.navLink')}</a>}
        />
      </main>
    );
  }
  return (
    <main className="admin-state">
      <PageState title={t('admin.departmentUsers.title', 'Department users')} message={t('admin.departmentUsers.loadError', 'Unable to load department users.')} variant="error" />
    </main>
  );
}

function SearchField({ data }: { data: Data }) {
  const { t } = useTranslation();
  return <div className="admin-form__field">
    <label htmlFor="department-users-search">{t('admin.departmentUsers.search', 'Search users')}</label>
    <input
      id="department-users-search"
      type="search"
      value={data.searchTerm}
      placeholder={t('admin.groups.searchPlaceholder', 'Search by name or email…')}
      onChange={(e) => data.setSearchTerm(e.target.value)}
    />
  </div>;
}

type ContentProps = { data: Data; department: Department; rows: DepartmentUserRow[]; total: number; actions: ReturnType<typeof useDepartmentActions> };

/** Adding, closing and transferring memberships, with the rows that are selected and opened. */
function useDepartmentActions(departmentId: string, data: Data) {
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const [expandedKeys, setExpandedKeys] = useState<Set<string>>(new Set());
  const organizationId = data.departmentState.status === 'loaded' ? data.departmentState.data.organizationId : undefined;
  const add = useAddMembership(departmentId, organizationId, data.refresh);
  const closing = useCloseMembership(data.refresh);
  const transfer = useTransfer(() => {
    setSelectedKeys(new Set());
    return data.refresh();
  });
  return { selectedKeys, setSelectedKeys, expandedKeys, setExpandedKeys, add, closing, transfer };
}

function Members({ data, department, rows, total, actions }: ContentProps) {
  const { t } = useTranslation();
  const { add, closing, transfer } = actions;
  const memberIds = data.allMembersState.status === 'loaded' ? data.allMembersState.data.items.map((row) => row.userId) : rows.map((row) => row.userId);
  return <div className="admin-card">
    {department.status === 'active' && <ActivationQrSheet key={department.id} shared departmentId={department.id} />}
    <SearchField data={data} />
    {closing.state.status === 'error' ? <p className="admin-form__error" role="alert">{closing.state.message}</p> : null}
    <MembershipTable rows={rows} selectedKeys={actions.selectedKeys} onSelect={actions.setSelectedKeys} expandedKeys={actions.expandedKeys} onExpand={actions.setExpandedKeys}
      onTransfer={transfer.open} onClose={(id) => void closing.close(id)} />
    <Pagination label={t('admin.departmentUsers.paginationLabel', 'Department users pagination')} onPage={data.setPage} page={data.page} pageSize={PAGE_SIZE} total={total} />
    <AddMembershipSection add={add} department={department} candidates={membershipCandidatesAvailableToAdd(add.search.results, memberIds)} positions={data.positions} />
  </div>;
}

export function AdminDepartmentUsersPage() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const departmentId = id ?? '';
  const data = useDepartmentData(departmentId);
  const actions = useDepartmentActions(departmentId, data);
  const { departmentState, usersState } = data;

  if (departmentState.status !== 'loaded' || usersState.status !== 'loaded') return <NotLoaded data={data} />;

  const department = departmentState.data;
  const navItems: AdminNavItem[] = [
    { label: t('admin.departments.title', 'Departments'), href: '/admin/departments' },
    { label: department.name, href: `/admin/departments/${departmentId}/users`, isCurrent: true },
  ];

  return (
    <AdminPageLayout brandLabel={t('admin.navLink', 'Admin')} sidebarLabel={t('admin.sidebarLabel', 'Admin navigation')} navItems={navItems}>
      <AdminPageHeader
        eyebrow={t('admin.departmentUsers.eyebrow', 'Department users')}
        title={department.name}
        subtitle={t('admin.departmentUsers.subtitle', 'Current members, transfers, and membership history.')}
      />
      <Members data={data} department={department} rows={usersState.data.items} total={usersState.data.total} actions={actions} />
      <TransferDialog transfer={actions.transfer} departmentId={departmentId} positions={data.positions} />
    </AdminPageLayout>
  );
}
