import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { AdminPageLayout } from './adminPage.js';
import { useOptionalSession } from './session.js';

type InstructorPageLayoutProps = {
  children: ReactNode;
  firstName?: string;
  lastName?: string;
  currentPath?: string;
};

/** The instructor's cabinet on the common shell (stage 28.1): the sidebar, the top bar and the dialogs are those of every role. */
export function InstructorPageLayout({ children, currentPath, firstName, lastName }: InstructorPageLayoutProps) {
  const { t } = useTranslation();
  const currentUser = useOptionalSession()?.currentUser;
  return (
    <AdminPageLayout
      area="instructor"
      brandLabel={t('admin.roles.options.instructor', 'Instructor')}
      {...(currentPath ? { currentPath } : {})}
      {...(currentUser ? { currentUser: { firstName: firstName ?? currentUser.firstName, lastName: lastName ?? currentUser.lastName ?? undefined, email: currentUser.email, organizationId: currentUser.organizationId } } : {})}
      navItems={[]}
      sidebarLabel={t('a11y.mainNavigation', 'Main navigation')}
    >
      {children}
    </AdminPageLayout>
  );
}
