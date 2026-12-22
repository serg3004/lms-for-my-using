import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { AccountSwitcher } from './accountSwitcher.js';
import { SESSION_ENDED_EVENT, getUnreadNotificationCount, listNotifications, markAllNotificationsAsRead, markNotificationAsRead } from './apiClient.js';
import type { NotificationSummary } from './apiClient.js';
import { logout } from './logout.js';
import { ThemeToggle } from './ThemeToggle.js';
import { describeNotification, markAllReadLocally, markReadLocally, NOTIFICATION_COUNT_EVENT } from './notifications.js';
import { supportedLocales } from '../i18n/index.js';
import { useOptionalSession } from './session.js';
import { HelperButtons } from '../features/helper/HelperButtons.js';
import { WorkspaceLayout } from './workspaceLayout.js';

type LearnerShellProps = {
  children: ReactNode;
};

export function LearnerShell({ children }: LearnerShellProps) {
  return <main className="learner-shell" id="main-content" tabIndex={-1}>{children}</main>;
}

/* ── Language switcher ───────────────────────────────────────────────────── */

const LANG_LABELS: Record<string, string> = { ru: 'RU', en: 'EN', kk: 'KK', zh: 'ZH' };

export function LanguageSwitcher() {
  const { i18n } = useTranslation();
  const [open, setOpen] = useState(false);
  const current = LANG_LABELS[i18n.language] ?? 'RU';

  return (
    <>
    <ThemeToggle />
    <div className="lang-switcher">
      <button
        className="lang-switcher__btn"
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <svg aria-hidden="true" className="lang-switcher__globe" fill="none" height="18" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" viewBox="0 0 24 24" width="18"><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c2.8 3 2.8 15 0 18M12 3c-2.8 3-2.8 15 0 18" /></svg>
        {current}
      </button>
      {open && (
        <div className="lang-switcher__menu">
          {supportedLocales.map((lang) => (
            <button
              key={lang}
              className={`lang-switcher__option${i18n.language === lang ? ' lang-switcher__option--active' : ''}`}
              type="button"
              onClick={() => { void i18n.changeLanguage(lang); setOpen(false); }}
            >
              {LANG_LABELS[lang]}
            </button>
          ))}
        </div>
      )}
    </div>
    </>
  );
}

/* ── Notification bell ───────────────────────────────────────────────────── */

export function NotificationBell() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [notifications, setNotifications] = useState<NotificationSummary[] | null>(null);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    let isMounted = true;
    getUnreadNotificationCount()
      .then((result) => { if (isMounted) setUnreadCount(result.count); })
      .catch(() => { /* unread badge is best-effort */ });
    return () => { isMounted = false; };
  }, []);

  useEffect(() => {
    const syncCount = (event: Event) => setUnreadCount((event as CustomEvent<number>).detail);
    window.addEventListener(NOTIFICATION_COUNT_EVENT, syncCount);
    return () => window.removeEventListener(NOTIFICATION_COUNT_EVENT, syncCount);
  }, []);

  async function loadMenu() {
    setLoadError(false);
    setNotifications(null);
    try {
      setNotifications(await listNotifications());
    } catch {
      setLoadError(true);
    }
  }

  async function toggleOpen() {
    const next = !open;
    setOpen(next);
    if (next && notifications === null) {
      await loadMenu();
    }
  }

  async function handleNotificationClick(notification: NotificationSummary) {
    if (!notification.readAt) {
      try {
        await markNotificationAsRead(notification.id);
        setNotifications((current) => (current ? markReadLocally(current, notification.id) : current));
        setUnreadCount((count) => Math.max(0, count - 1));
      } catch {
        /* navigation still proceeds even if marking as read failed */
      }
    }
    if (notification.link) {
      window.location.href = notification.link;
    }
  }

  async function handleMarkAllRead() {
    try {
      await markAllNotificationsAsRead();
      setNotifications((current) => (current ? markAllReadLocally(current) : current));
      setUnreadCount(0);
    } catch {
      /* best-effort */
    }
  }

  // The accessible name must contain the visible badge text (WCAG 2.5.3 Label in Name).
  const badgeText = unreadCount > 9 ? '9+' : String(unreadCount);

  return (
    <div className="notification-bell">
      <button
        className="notification-bell__btn"
        type="button"
        aria-expanded={open}
        aria-label={unreadCount > 0 ? `${t('notifications.bell')}, ${badgeText}` : t('notifications.bell')}
        onClick={() => { void toggleOpen(); }}
      >
        <svg aria-hidden="true" fill="none" height="20" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" viewBox="0 0 24 24" width="20"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 8 3 8H3s3-1 3-8" /><path d="M10.3 20a2 2 0 0 0 3.4 0" /></svg>
        {unreadCount > 0 ? <span className="notification-bell__badge">{badgeText}</span> : null}
      </button>
      {open ? (
        <div className="notification-bell__menu">
          <div className="notification-bell__header">
            <span>{t('notifications.bell')}</span>
            {notifications && notifications.some((item) => !item.readAt) ? (
              <button className="notification-bell__mark-all" type="button" onClick={() => { void handleMarkAllRead(); }}>
                {t('notifications.markAllRead')}
              </button>
            ) : null}
          </div>
          {loadError ? (
            <div className="notification-bell__empty" role="alert">
              <span>{t('notifications.loadError')}</span>
              <button className="notification-bell__retry" type="button" onClick={() => { void loadMenu(); }}>{t('notifications.retry')}</button>
            </div>
          ) : notifications === null ? (
            <div className="notification-bell__empty" role="status">{t('notifications.loading')}</div>
          ) : notifications.length === 0 ? (
            <div className="notification-bell__empty">{t('notifications.empty')}</div>
          ) : (
            <ul className="notification-bell__list">
              {notifications.map((notification) => {
                const { title, message } = describeNotification(notification, t);
                return (
                  <li key={notification.id}>
                    <button
                      className={`notification-bell__item${notification.readAt ? '' : ' notification-bell__item--unread'}`}
                      type="button"
                      onClick={() => { void handleNotificationClick(notification); }}
                    >
                      <span className="notification-bell__item-title">{title}</span>
                      <span className="notification-bell__item-message">{message}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          <a className="notification-bell__all" href="/learn/notifications">{t('notifications.viewAll')}</a>
        </div>
      ) : null}
    </div>
  );
}

/* ── LearnerPageLayout ────────────────────────────────────────────────────── */

const LEARNER_NAV_DEFS = [
  { key: 'nav.home', href: '/learn' },
  { key: 'courses.title', href: '/learn/courses' },
  { key: 'assignments.navLink', href: '/learn/assignments' },
  { key: 'assessments.navLink', href: '/learn/assessments' },
  { key: 'materials.navLink', href: '/learn/materials' },
  { key: 'checklists.navLink', href: '/learn/checklists' },
  { key: 'progress.navLink', href: '/learn/progress' },
  { key: 'certificates.navLink', href: '/learn/certificates' },
  { key: 'notifications.bell', href: '/learn/notifications' },
  { key: 'learner.profileTitle', href: '/profile' },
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

  const firstName = currentUser?.firstName;
  const lastName = currentUser?.lastName ?? undefined;

  const kiosk = currentUser?.kiosk === true;

  async function handleLogout() {
    try { await logout(); } catch { /* ignore */ }
    session?.clearSession();
    window.location.href = kiosk ? '/badge' : '/login';
  }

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

  return (
    <WorkspaceLayout
      brandHref="/learn"
      roleLabel={t('admin.roles.options.learner', 'Learner')}
      contentMode="readable"
      firstName={firstName}
      lastName={lastName}
      email={currentUser?.email}
      mobileNavigation={mobileNavigation}
      navigation={LEARNER_NAV_DEFS.filter((item) => !kiosk || KIOSK_NAV_HREFS.includes(item.href)).map((item) => ({
        href: item.href,
        label: t(item.key),
        isCurrent: path === item.href || (item.href !== '/learn' && path.startsWith(item.href)),
      }))}
      navigationLabel={t('a11y.mainNavigation', 'Main navigation')}
      breadcrumbLabel={t('a11y.breadcrumb', 'Breadcrumb')}
      openNavigationLabel={t('a11y.openNav', 'Open navigation')}
      closeNavigationLabel={t('a11y.closeNav', 'Close navigation')}
      skipLinkLabel={t('a11y.skipToContent')}
      headerActions={kiosk ? <span role="status">{t('badge.kiosk.notice')}</span> : <NotificationBell />}
      accountActions={
        <>
          {kiosk ? null : <AccountSwitcher />}
          {kiosk ? null : <HelperButtons className="learner-topnav__logout" />}
          <LanguageSwitcher />
          <button className="learner-topnav__logout" type="button" style={kiosk ? { minHeight: 56, fontSize: '1.1rem' } : undefined} onClick={() => { void handleLogout(); }}>
            {t(kiosk ? 'badge.kiosk.finish' : 'nav.logout')}
          </button>
        </>
      }
    >
      {children}
    </WorkspaceLayout>
  );
}
