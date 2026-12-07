import { useLocation, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

import { LongreadAnalyticsView } from '../features/longread-analytics/LongreadAnalyticsView.js';
import { AdminPageLayout } from '../shared/adminPage.js';
import { InstructorPageLayout } from '../shared/instructorLayout.js';
import { ManagerPageLayout } from '../shared/managerLayout.js';

/** PR 553: the same analytics in the layout of whoever opened it (administrator, instructor, manager). */
export function LongreadAnalyticsPage() {
  const { t } = useTranslation();
  const { id = '' } = useParams();
  const { pathname } = useLocation();
  const base = pathname.startsWith('/instructor/') ? '/instructor' : pathname.startsWith('/manager/') ? '/manager' : '/admin';
  const body = <LongreadAnalyticsView longreadId={id} showFeedback={base !== '/manager'} canReset={base === '/admin'} backHref={base === '/manager' ? '/manager/longreads' : `${base}/longreads/${encodeURIComponent(id)}`} />;
  if (base === '/instructor') return <InstructorPageLayout>{body}</InstructorPageLayout>;
  if (base === '/manager') return <ManagerPageLayout>{body}</ManagerPageLayout>;
  return <AdminPageLayout brandLabel={t('admin.navLink')} sidebarLabel={t('admin.sidebarLabel')} navItems={[{ label: t('admin.longreadList.title', 'Longreads'), href: '/admin/longreads', isCurrent: true }]}>{body}</AdminPageLayout>;
}
