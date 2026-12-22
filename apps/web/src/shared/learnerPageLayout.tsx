import { useEffect } from 'react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { AdminPageLayout } from './adminPage.js';
import { SESSION_ENDED_EVENT } from './apiClient.js';
import { useOptionalSession } from './session.js';

/* ── LearnerPageLayout ────────────────────────────────────────────────────── */

/** Stage 27.22: the menu of the portal as in the reference: «System» (profile) and «User portal» (the learner's pages). */
const PORTAL_NAV_DEFS = [
  { key: 'portal.nav.home', href: '/learn', exact: true },
  { key: 'portal.nav.courses', href: '/learn/courses' },
  { key: 'portal.nav.assignments', href: '/learn/assignments' },
  { key: 'portal.nav.tests', href: '/learn/assessments' },
  { key: 'portal.nav.checklists', href: '/learn/checklists' },
  { key: 'portal.nav.progress', href: '/learn/progress' },
  { key: 'portal.nav.certificates', href: '/learn/certificates' },
  { key: 'portal.nav.materials', href: '/learn/materials' },
  { key: 'portal.nav.notifications', href: '/learn/notifications' },
] as const;

/** PR 506: a session opened by a badge reaches only assigned work, so the menu shows only that. */
const KIOSK_NAV_HREFS: readonly string[] = ['/learn', '/learn/courses', '/learn/assignments', '/learn/assessments', '/learn/checklists'];

const LEARNER_MOBILE_NAV_DEFS = [
  { key: 'nav.home', href: '/learn', icon: 'home' },
  { key: 'courses.title', href: '/learn/courses', icon: 'courses' },
  { key: 'notifications.bell', href: '/learn/notifications', icon: 'notifications' },
  { key: 'learner.profileTitle', href: '/profile', icon: 'profile' },
] as const;

function MobileNavIcon({ icon }: { icon: (typeof LEARNER_MOBILE_NAV_DEFS)[number]['icon'] }) {
  const paths = {
    home: <path d="M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3V10.5Z" />,
    courses: <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H11v17H6.5A2.5 2.5 0 0 0 4 22V5.5Zm16 0A2.5 2.5 0 0 0 17.5 3H13v17h4.5a2.5 2.5 0 0 1 2.5 2V5.5Z" />,
    notifications: <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9Zm-8 12h4" />,
    profile: <path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 9a7 7 0 0 1 14 0" />,
  };

  return <svg aria-hidden="true" className="learner-mobile-nav__icon" viewBox="0 0 24 24">{paths[icon]}</svg>;
}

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

  const mobileNavigation = (
    <nav className="learner-mobile-nav" aria-label={t('learner.mobileNavigation')}>
      {LEARNER_MOBILE_NAV_DEFS.filter((item) => !kiosk || KIOSK_NAV_HREFS.includes(item.href)).map((item) => {
        const isCurrent = item.href.startsWith('/')
          && (path === item.href || (item.href !== '/learn' && path.startsWith(`${item.href}/`)));
        return (
          <a aria-current={isCurrent ? 'page' : undefined} className="learner-mobile-nav__link" href={item.href} key={item.href}>
            <MobileNavIcon icon={item.icon} />
            <span>{t(item.key)}</span>
          </a>
        );
      })}
    </nav>
  );

  const portalItems = PORTAL_NAV_DEFS.filter((item) => !kiosk || KIOSK_NAV_HREFS.includes(item.href)).map((item) => ({ label: t(item.key), href: item.href, ...('exact' in item ? { exact: true } : {}) }));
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
      portal={{ sections, homeHref: '/learn', roleLabel: t('portal.eyebrow'), settingsHref: '/profile', kiosk, below: mobileNavigation }}
      sidebarLabel={t('a11y.mainNavigation', 'Main navigation')}
    >
      {children}
    </AdminPageLayout>
  );
}
