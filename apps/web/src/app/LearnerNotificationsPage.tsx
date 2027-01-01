import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { listNotifications, markAllNotificationsAsRead, markNotificationAsRead } from '../shared/api/notifications.js';
import type { NotificationSummary } from '../shared/apiClient.js';
import { AdminPageHeader } from '../shared/adminPage.js';
import { CARD, PortalIcon } from '../shared/portalUi.js';
import { describeNotification, markAllReadLocally, markReadLocally, NOTIFICATION_COUNT_EVENT } from '../shared/notifications.js';

type LoadState =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'loaded'; notifications: NotificationSummary[] };

function publishUnreadCount(count: number) {
  window.dispatchEvent(new CustomEvent<number>(NOTIFICATION_COUNT_EVENT, { detail: count }));
}

export function LearnerNotificationsPage() {
  const { t, i18n } = useTranslation();
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [mutationError, setMutationError] = useState(false);

  const load = useCallback(async () => {
    setState({ status: 'loading' });
    try {
      const notifications = await listNotifications();
      setState({ status: 'loaded', notifications });
      publishUnreadCount(notifications.filter((item) => !item.readAt).length);
    } catch {
      setState({ status: 'error' });
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function markOne(notification: NotificationSummary) {
    setMutationError(false);
    if (!notification.readAt) {
      try {
        await markNotificationAsRead(notification.id);
        setState((current) => {
          if (current.status !== 'loaded') return current;
          const notifications = markReadLocally(current.notifications, notification.id);
          publishUnreadCount(notifications.filter((item) => !item.readAt).length);
          return { status: 'loaded', notifications };
        });
      } catch {
        setMutationError(true);
        return;
      }
    }
    if (notification.link) window.location.href = notification.link;
  }

  async function markAll() {
    setMutationError(false);
    try {
      await markAllNotificationsAsRead();
      setState((current) => current.status === 'loaded'
        ? { status: 'loaded', notifications: markAllReadLocally(current.notifications) }
        : current);
      publishUnreadCount(0);
    } catch {
      setMutationError(true);
    }
  }

  const tone = (type: string) => /overdue|expired|escalat|missed|violation|revoked|returned/.test(type)
    ? { icon: 'bell' as const, bg: 'var(--color-danger-bg)', fg: 'var(--color-danger)' }
    : /passed|complete|certificate|done|approved/.test(type)
      ? { icon: 'check' as const, bg: 'var(--color-success-bg)', fg: 'var(--color-success)' }
      : /assign|course|material|longread|checklist/.test(type)
        ? { icon: 'book' as const, bg: 'var(--color-accent-soft)', fg: 'var(--color-primary)' }
        : { icon: 'bell' as const, bg: 'var(--color-surface-muted)', fg: 'var(--color-text-muted)' };
  const note = { padding: 24, textAlign: 'center', color: 'var(--color-text-muted)' } as const;

  return (
    <section aria-labelledby="notification-center-title">
      <AdminPageHeader
        action={state.status === 'loaded' && state.notifications.some((item) => !item.readAt) ? (
          <button className="ds-button ds-button--secondary ds-button--sm" onClick={() => { void markAll(); }} type="button">{t('portal.notifications.markAll')}</button>
        ) : undefined}
        eyebrow={t('portal.eyebrow')}
        subtitle={t('portal.notifications.subtitle')}
        title={<span id="notification-center-title">{t('portal.notifications.title')}</span>}
      />

      {mutationError ? <p role="alert" style={{ color: 'var(--color-danger)' }}>{t('portal.notifications.updateError')}</p> : null}
      <div style={{ ...CARD, padding: 8 }}>
        {state.status === 'loading' ? <div role="status" style={note}>{t('portal.notifications.loading')}</div> : null}
        {state.status === 'error' ? (
          <div role="alert" style={note}>
            <p>{t('portal.notifications.loadError')}</p>
            <button className="ds-button ds-button--secondary ds-button--sm" onClick={() => { void load(); }} type="button">{t('portal.notifications.retry')}</button>
          </div>
        ) : null}
        {state.status === 'loaded' && state.notifications.length === 0 ? <div style={note}>{t('portal.notifications.empty')}</div> : null}
        {state.status === 'loaded' && state.notifications.length > 0 ? (
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid' }}>
            {state.notifications.map((notification) => {
              const copy = describeNotification(notification, t);
              const look = tone(notification.type);
              const when = new Intl.DateTimeFormat(i18n.resolvedLanguage ?? i18n.language, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(notification.createdAt));
              return (
                <li data-unread={notification.readAt ? undefined : 'true'} key={notification.id}>
                  <button
                    onClick={() => { void markOne(notification); }}
                    style={{ display: 'flex', alignItems: 'center', gap: 14, width: '100%', padding: '10px 12px', border: 0, borderRadius: 12, background: notification.readAt ? 'transparent' : 'var(--color-accent-soft)', color: 'var(--color-text)', textAlign: 'left', cursor: 'pointer', font: 'inherit' }}
                    type="button"
                  >
                    <span aria-hidden="true" style={{ flexShrink: 0, width: 36, height: 36, borderRadius: 10, display: 'grid', placeItems: 'center', background: look.bg, color: look.fg }}><PortalIcon name={look.icon} size={18} /></span>
                    <span style={{ display: 'grid', gap: 2, flex: 1, minWidth: 0 }}>
                      <strong style={{ fontSize: 14 }}>{copy.title}</strong>
                      <span style={{ color: 'color-mix(in srgb, var(--color-text-muted) 60%, var(--color-text))', fontSize: 12 }}>{copy.message ? `${copy.message} · ` : ''}<time dateTime={notification.createdAt}>{when}</time></span>
                    </span>
                    {notification.readAt ? null : <span style={{ color: 'var(--color-primary)', fontSize: 12, fontWeight: 700 }}>{t('portal.notifications.unread')}</span>}
                  </button>
                </li>
              );
            })}
          </ul>
        ) : null}
      </div>
    </section>
  );
}
