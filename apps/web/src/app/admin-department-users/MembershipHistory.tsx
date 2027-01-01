import type { TFunction } from 'i18next';
import { listUserDepartmentMemberships, type UserMembershipRow } from '../../shared/api/department-memberships.js';
import { useAsyncData } from '../../shared/useAsyncData.js';

/** Fetched only when its row is expanded -- current + historical memberships for one user. */
export function MembershipHistory({ userId, t }: { userId: string; t: TFunction }) {
  const { state } = useAsyncData<UserMembershipRow[]>(
    () => listUserDepartmentMemberships(userId),
    [userId],
    {
      unauthenticated: t('admin.departmentUsers.sessionExpired', 'Your session expired. Sign in again.'),
      error: t('admin.departmentUsers.historyError', 'Unable to load history.'),
    },
  );

  if (state.status === 'loading') return <p className="admin-form__hint" role="status">{t('admin.departments.childrenLoading', 'Loading…')}</p>;
  if (state.status !== 'loaded') return <p className="admin-form__error" role="alert">{'message' in state ? state.message : ''}</p>;
  if (state.data.length === 0) return <p className="admin-form__hint">{t('admin.departmentUsers.noHistory', 'No history yet.')}</p>;

  return (
    <ul className="admin-membership-list">
      {state.data.map((row) => (
        <li key={row.id}>
          <span>
            {row.department.name} — {row.isPrimary ? t('admin.departmentUsers.primary', 'Primary') : t('admin.departmentUsers.additional', 'Additional')}
            {' '}({new Date(row.effectiveFrom).toLocaleDateString()} – {row.effectiveTo ? new Date(row.effectiveTo).toLocaleDateString() : t('admin.departmentUsers.current', 'current')})
          </span>
        </li>
      ))}
    </ul>
  );
}
