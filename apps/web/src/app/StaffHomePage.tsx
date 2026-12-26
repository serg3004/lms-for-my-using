import { lazy } from 'react';

import { useOptionalSession } from '../shared/session.js';
import { staffAreaOf } from '../shared/shell/menu.js';

const AdminDashboardPage = lazy(() => import('./AdminDashboardPage.js').then((m) => ({ default: m.AdminDashboardPage })));
const ManagerDashboardPage = lazy(() => import('./ManagerDashboardPage.js').then((m) => ({ default: m.ManagerDashboardPage })));
const InstructorDashboardPage = lazy(() => import('./InstructorDashboardPage.js').then((m) => ({ default: m.InstructorDashboardPage })));
const MentorChecklistReviewsPage = lazy(() => import('./MentorChecklistReviewsPage.js').then((m) => ({ default: m.MentorChecklistReviewsPage })));

/** Stage 28.2: «Дашборд» is one address for the staff, as in the reference; each role sees its own start page there. */
export function StaffHomePage() {
  const area = staffAreaOf(useOptionalSession()?.currentUser?.roles);
  if (area === 'manager') return <ManagerDashboardPage />;
  if (area === 'instructor') return <InstructorDashboardPage />;
  if (area === 'mentor') return <MentorChecklistReviewsPage />;
  return <AdminDashboardPage />;
}
