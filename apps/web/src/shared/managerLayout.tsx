import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { AdminPageLayout } from './adminPage.js';
import { useOptionalSession } from './session.js';

type ManagerPageLayoutProps = {
  children: ReactNode;
  currentPath?: string;
};

/** The manager's cabinet on the common shell (stage 28.1): the sidebar, the top bar and the dialogs are those of every role. */
export function ManagerPageLayout({ children, currentPath }: ManagerPageLayoutProps) {
  const { t } = useTranslation();
  const currentUser = useOptionalSession()?.currentUser;
  return (
    <AdminPageLayout
      area="manager"
      brandLabel={t('admin.roles.options.manager', 'Manager')}
      {...(currentPath ? { currentPath } : {})}
      {...(currentUser ? { currentUser: { firstName: currentUser.firstName, lastName: currentUser.lastName ?? undefined, email: currentUser.email, organizationId: currentUser.organizationId } } : {})}
      navItems={[]}
      sidebarLabel={t('a11y.mainNavigation', 'Main navigation')}
    >
      {children}
    </AdminPageLayout>
  );
}
