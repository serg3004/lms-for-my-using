import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import type { DepartmentUserRow } from '../../shared/api/department-memberships.js';
import { Badge, Button, DataTable, type Column } from '../../shared/ui.js';
import { MembershipHistory } from './MembershipHistory.js';
import { formatMembershipUserName } from './model.js';

type Props = {
  rows: DepartmentUserRow[];
  selectedKeys: Set<string>;
  onSelect: (keys: Set<string>) => void;
  expandedKeys: Set<string>;
  onExpand: (keys: Set<string>) => void;
  onTransfer: (userIds: string[]) => void;
  onClose: (membershipId: string) => void;
};

const rowName = (row: DepartmentUserRow) => formatMembershipUserName(row.user);

function columns(t: TFunction, { onTransfer, onClose }: Pick<Props, 'onTransfer' | 'onClose'>): Column<DepartmentUserRow>[] {
  return [
    { key: 'name', label: t('admin.departmentUsers.colName', 'Name'), priority: 'primary', render: rowName },
    { key: 'email', label: t('admin.departmentUsers.colEmail', 'Email'), render: (row) => row.user.email, priority: 'secondary' },
    {
      key: 'membershipType',
      priority: 'secondary',
      label: t('admin.departmentUsers.colMembership', 'Membership'),
      render: (row) => (
        <Badge variant="neutral">{row.isPrimary ? t('admin.departmentUsers.primary', 'Primary') : t('admin.departmentUsers.additional', 'Additional')}</Badge>
      ),
    },
    {
      key: 'actions',
      priority: 'secondary',
      label: t('admin.departmentUsers.colActions', 'Actions'),
      render: (row) => (
        <span className="admin-table-actions">
          {/* Transfer moves a user's PRIMARY department (POST /users/:id/department-transfer) --
              offering it on an additional-membership row would silently move a department
              unrelated to the row the admin clicked, so it's primary-only. */}
          {row.isPrimary ? (
            <button className="admin-btn admin-btn--sm admin-btn--secondary" type="button" onClick={() => onTransfer([row.userId])}>
              {t('admin.departmentUsers.transfer', 'Transfer')}
            </button>
          ) : (
            <button className="admin-btn admin-btn--sm admin-btn--secondary" type="button" onClick={() => onClose(row.id)}>
              {t('admin.departments.close', 'Close')}
            </button>
          )}
        </span>
      ),
    },
  ];
}

/** The people of the department with their history under each row. */
export function MembershipTable(props: Props) {
  const { t } = useTranslation();
  const named = (key: string, fallback: string) => (row: DepartmentUserRow) => t(key, fallback, { name: rowName(row) });
  const details = (row: DepartmentUserRow) => `${t('courses.details')}: ${rowName(row)}`;
  return <DataTable<DepartmentUserRow>
    label={t('admin.departmentUsers.tableLabel', 'Department users')}
    columns={columns(t, props)}
    rows={props.rows}
    keyExtractor={(row) => row.id}
    responsiveDetails={{ label: t('courses.details'), expandLabel: details, collapseLabel: details }}
    emptyMessage={t('admin.departmentUsers.empty', 'No current users.')}
    selection={{
      selectedKeys: props.selectedKeys,
      onChange: props.onSelect,
      // Bulk transfer moves each selected user's PRIMARY department, same reasoning as the
      // single-row Transfer action above -- only primary rows are selectable.
      isRowSelectable: (row) => row.isPrimary,
      selectedLabel: (count) => t('common.selectedCount', { count }),
      selectAllLabel: t('admin.departmentUsers.selectAll', 'Select all rows'),
      rowLabel: named('admin.departmentUsers.selectRow', 'Select {{name}}'),
    }}
    batchActions={(selectedRows) => (
      <Button onClick={() => props.onTransfer(selectedRows.map((row) => row.userId))} size="sm" type="button" variant="secondary">
        {t('admin.departmentUsers.bulkTransfer', 'Transfer selected')}
      </Button>
    )}
    expansion={{
      expandedKeys: props.expandedKeys,
      onChange: props.onExpand,
      render: (row) => <MembershipHistory t={t} userId={row.userId} />,
      expandLabel: named('admin.departmentUsers.showHistory', 'Show history for {{name}}'),
      collapseLabel: named('admin.departmentUsers.hideHistory', 'Hide history for {{name}}'),
    }}
  />;
}
