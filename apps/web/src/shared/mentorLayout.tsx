import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { AdminPageLayout } from './adminPage.js';
import { useOptionalSession } from './session.js';

type MentorPageLayoutProps = {
  children: ReactNode;
  firstName?: string;
  lastName?: string;
  currentPath?: string;
};

/** The mentor's cabinet on the common shell (stage 28.1): the sidebar, the top bar and the dialogs are those of every role. */
export function MentorPageLayout({ children, currentPath, firstName, lastName }: MentorPageLayoutProps) {
  const { t } = useTranslation();
  const currentUser = useOptionalSession()?.currentUser;
  return (
    <AdminPageLayout
      area="mentor"
      brandLabel={t('admin.roles.options.mentor', 'Mentor')}
      {...(currentPath ? { currentPath } : {})}
      {...(currentUser ? { currentUser: { firstName: firstName ?? currentUser.firstName, lastName: lastName ?? currentUser.lastName ?? undefined, email: currentUser.email, organizationId: currentUser.organizationId } } : {})}
      navItems={[]}
      sidebarLabel={t('a11y.mainNavigation', 'Main navigation')}
    >
      {children}
    </AdminPageLayout>
  );
}
