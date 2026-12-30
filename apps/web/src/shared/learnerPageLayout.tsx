import { useEffect } from 'react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { AdminPageLayout } from './adminPage.js';
import { SESSION_ENDED_EVENT } from './apiClient.js';
import { useOptionalSession } from './session.js';

/* ── LearnerPageLayout ────────────────────────────────────────────────────── */

/** Stage 27.22: the menu of the portal as in the reference: «System» (profile) and «User portal» (the learner's pages). The assignments page is left out (owner, 2026-12-30): it repeats «My courses» and opens by its address and from the deadlines. */
const PORTAL_NAV_DEFS = [
  { key: 'portal.nav.home', href: '/learn', exact: true, id: 'portalHome' },
  { key: 'portal.nav.courses', href: '/learn/courses', id: 'portalCourses' },
  { key: 'portal.nav.tests', href: '/learn/assessments', id: 'portalTests' },
  { key: 'portal.nav.checklists', href: '/learn/checklists' },
  { key: 'portal.nav.progress', href: '/learn/progress' },
  { key: 'portal.nav.certificates', href: '/learn/certificates', id: 'portalCertificates' },
  { key: 'portal.nav.materials', href: '/learn/materials' },
  { key: 'portal.nav.notifications', href: '/learn/notifications' },
] as const;

/** PR 506: a session opened by a badge reaches only assigned work, so the menu shows only that. */
const KIOSK_NAV_HREFS: readonly string[] = ['/learn', '/learn/courses', '/learn/assessments', '/learn/checklists'];

type LearnerPageLayoutProps = {
  children: ReactNode;
  currentPath?: string;
};

export function LearnerPageLayout({ children, currentPath }: LearnerPageLayoutProps) {
  const { t } = useTranslation();
  const session = useOptionalSession();
  const currentUser = session?.currentUser;

  const path = currentPath ?? (typeof window !== 'undefined' ? window.location.pathname : '');

  const kiosk = currentUser?.kiosk === true;

  // A kiosk session ends by itself (work handed in, idle, lost badge): the next call fails and the screen returns to the scan.
  useEffect(() => {
    if (!kiosk) return;
    const back = () => { window.location.assign('/badge'); };
    window.addEventListener(SESSION_ENDED_EVENT, back);
    return () => window.removeEventListener(SESSION_ENDED_EVENT, back);
  }, [kiosk]);

  const portalItems = PORTAL_NAV_DEFS.filter((item) => !kiosk || KIOSK_NAV_HREFS.includes(item.href)).map((item) => ({ label: t(item.key), href: item.href, ...('id' in item ? { id: item.id } : {}), ...('exact' in item ? { exact: true } : {}) }));
  const sections = [
    { id: 'learner-system', label: t('portal.nav.system'), defaultOpen: true, items: kiosk ? [] : [{ label: t('portal.nav.profile'), href: '/profile' }] },
    { id: 'learner-portal', label: t('portal.nav.portal'), defaultOpen: true, items: portalItems },
  ].filter((section) => section.items.length > 0);

  return (
    <AdminPageLayout
      brandLabel={t('admin.roles.options.learner', 'Learner')}
      currentPath={path}
      currentUser={currentUser ? { firstName: currentUser.firstName, lastName: currentUser.lastName ?? undefined, email: currentUser.email } : undefined}
      navItems={[]}
      portal={{ sections, homeHref: '/learn', roleLabel: t('portal.eyebrow'), settingsHref: '/profile', kiosk }}
      sidebarLabel={t('a11y.mainNavigation', 'Main navigation')}
    >
      {children}
    </AdminPageLayout>
  );
}
