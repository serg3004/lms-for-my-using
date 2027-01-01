import { useTranslation } from 'react-i18next';
import type { Department } from '../../shared/api/departments.js';
import type { Position } from '../../shared/api/positions.js';
import type { UserSummary } from '../../shared/api/types.js';
import { formatMembershipUserName } from './model.js';
import type { useAddMembership } from './useMembershipActions.js';

type Props = { add: ReturnType<typeof useAddMembership>; department: Department; candidates: UserSummary[]; positions: Position[] };

function AddFields({ add, department, candidates, positions }: Props) {
  const { t } = useTranslation();
  const archived = department.status !== 'active';
  return <div className="admin-membership-add">
    <input
      type="search"
      value={add.search.term}
      placeholder={t('admin.groups.searchPlaceholder', 'Search by name or email…')}
      aria-label={t('admin.groups.searchPlaceholder', 'Search by name or email…')}
      disabled={archived}
      onChange={(e) => { add.setSearchTerm(e.target.value); add.setUserId(''); }}
    />
    <select value={add.userId} aria-label={t('admin.groups.selectUser', 'Select a user…')} disabled={archived} onChange={(e) => add.setUserId(e.target.value)}>
      <option value="">{t('admin.groups.selectUser', 'Select a user…')}</option>
      {candidates.map((user) => <option key={user.id} value={user.id}>{formatMembershipUserName(user)}</option>)}
    </select>
    <label>
      <input checked={add.primary} disabled={archived} onChange={(e) => add.setPrimary(e.target.checked)} type="checkbox" />
      {' '}{t('admin.departmentUsers.primary', 'Primary')}
    </label>
    <select aria-label={t('admin.departmentUsers.selectPosition', 'Select a position (optional)…')} disabled={archived} onChange={(e) => add.setPositionId(e.target.value)} value={add.positionId}>
      <option value="">{t('admin.departmentUsers.selectPosition', 'Select a position (optional)…')}</option>
      {positions.map((position) => <option key={position.id} value={position.id}>{position.title}</option>)}
    </select>
    <button className="admin-btn admin-btn--sm admin-btn--primary" disabled={!add.userId || archived || add.state.status === 'saving'} onClick={() => void add.add()} type="button">
      {t('admin.departments.add', 'Add')}
    </button>
  </div>;
}

export function AddMembershipSection(props: Props) {
  const { t } = useTranslation();
  const { add, department } = props;
  return <section className="admin-membership-section">
    <h3>{t('admin.departmentUsers.addTitle', 'Add additional membership')}</h3>
    {department.status !== 'active' ? (
      <p className="admin-form__hint">{t('admin.departmentUsers.addDisabledArchived', 'This department is archived; restore it before adding members.')}</p>
    ) : null}
    <AddFields {...props} />
    {add.state.status === 'error' ? <p className="admin-form__error" role="alert">{add.state.message}</p> : null}
  </section>;
}
