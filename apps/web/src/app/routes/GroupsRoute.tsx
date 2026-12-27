import { lazy } from 'react';
import { Navigate } from 'react-router-dom';

import { useSession } from '../../shared/session.js';

const AdminGroupsPage = lazy(() => import('../AdminGroupsPage.js').then((m) => ({ default: m.AdminGroupsPage })));

/** Stage 28.8: the administrator finds groups on the organisation screen; a manager, who has no such screen, keeps the page. */
export function GroupsRoute() {
  const { currentUser } = useSession();
  return currentUser?.roles.includes('admin') ? <Navigate replace to="/admin/departments?tab=groups" /> : <AdminGroupsPage />;
}
