import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { getUnreadNotificationCount, listNotifications, markAllNotificationsAsRead, markNotificationAsRead } from './api/notifications.js';
import type { NotificationSummary } from './apiClient.js';
import { ThemeToggle } from './ThemeToggle.js';
import { describeNotification, markAllReadLocally, markReadLocally, NOTIFICATION_COUNT_EVENT } from './notifications.js';
import { supportedLocales } from '../i18n/index.js';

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
    <ThemeToggle />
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
