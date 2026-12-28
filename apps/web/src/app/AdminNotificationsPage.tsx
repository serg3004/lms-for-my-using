import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';

import { AdminPageHeader, AdminPageLayout, type AdminNavItem } from '../shared/adminPage.js';
import { listNotifications, markAllNotificationsAsRead, markNotificationAsRead } from '../shared/api/notifications.js';
import type { NotificationSummary } from '../shared/api/types.js';
import { LineIcon, type LineIconName } from '../shared/lineIcons.js';
import { describeNotification, markAllReadLocally, markReadLocally, NOTIFICATION_COUNT_EVENT } from '../shared/notifications.js';
import { Button, Tabs } from '../shared/ui.js';
import { ChannelsCard } from '../features/notification-channels/ChannelsCard.js';
import { NotificationTextsWindow } from '../features/notification-texts/NotificationTextsWindow.js';
import { useOptionalSession } from '../shared/session.js';
import { useUrlState } from '../shared/urlState.js';

type Tone = 'ok' | 'warn' | 'bad' | 'info';
/** The colour of the round mark: done things green, trouble amber, refusals red, the rest blue. */
function toneOf(type: string): Tone {
  if (type === 'invitation_accepted') return 'info';
  if (/(failed|viol|lost|locked|series)/.test(type)) return 'bad';
  if (/(overdue|expir|returned|missed|deactivated|unavailable)/.test(type)) return 'warn';
  if (/(passed|completed|ready|accepted)/.test(type)) return 'ok';
  return 'info';
}

const MARK_ICON: Record<Tone, LineIconName> = { ok: 'check', warn: 'bell', bad: 'alert', info: 'bell' };

/** «2 ч назад», «вчера», «3 дня назад». */
function ago(iso: string, lang: string, t: TFunction): string {
  const minutes = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));
  if (minutes < 1) return t('admin.home.activity.justNow', 'just now');
  if (minutes < 60) return t('admin.home.activity.minutesAgo', { count: minutes });
  if (minutes < 1440) return t('admin.home.activity.hoursAgo', { count: Math.floor(minutes / 60) });
  const days = Math.floor(minutes / 1440);
  return days === 1 ? t('admin.home.activity.yesterday', 'yesterday') : new Intl.RelativeTimeFormat(lang).format(-days, 'day');
}

function publishUnread(count: number) {
  window.dispatchEvent(new CustomEvent<number>(NOTIFICATION_COUNT_EVENT, { detail: count }));
}

function NotificationList({ items, unreadOnly, onOpen, lang }: { items: NotificationSummary[]; unreadOnly: boolean; onOpen: (item: NotificationSummary) => void; lang: string }) {
  const { t } = useTranslation();
  const shown = unreadOnly ? items.filter((item) => !item.readAt) : items;
  if (shown.length === 0) return <p className="lr-empty nt-empty">{unreadOnly ? t('admin.notifications.emptyUnread', 'Everything is read.') : t('admin.notifications.empty', 'No notifications yet.')}</p>;
  return (
    <ul className="nt-list">
      {shown.map((item) => {
        const copy = describeNotification(item, t);
        const tone = toneOf(item.type);
        return (
          <li key={item.id}>
            <button className={item.readAt ? 'nt-row' : 'nt-row nt-row--unread'} onClick={() => onOpen(item)} type="button">
              <span aria-hidden="true" className={`nt-mark nt-mark--${tone}`}><LineIcon name={MARK_ICON[tone]} size={18} /></span>
              <span className="nt-row__text">
                <strong>{copy.title}</strong>
                <span>{copy.message ? `${copy.message} · ` : ''}<time dateTime={item.createdAt}>{ago(item.createdAt, lang, t)}</time></span>
              </span>
              {item.readAt ? null : <span className="rp-sr">{t('notifications.unread', 'Unread')}</span>}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function Content({ items, onOpen, lang, loadError, onTexts }: { items: NotificationSummary[] | null; onOpen: (item: NotificationSummary) => void; lang: string; loadError: boolean; onTexts?: () => void }) {
  const { t } = useTranslation();
  const [tab, setTab] = useUrlState<'all' | 'unread'>('show', 'all', ['all', 'unread']);
  const unread = items ? items.filter((item) => !item.readAt).length : 0;
  return (
    <div className="lr-page nt-layout">
      <section aria-label={t('admin.notifications.listLabel', 'Notifications')} className="lr-card">
        <div className="lr-ch">
          <Tabs
            className="nt-seg"
            idPrefix="nt"
            label={t('admin.notifications.tabsLabel', 'Show')}
            onChange={(key) => setTab(key as 'all' | 'unread')}
            tabs={[
              { key: 'all', label: t('admin.notifications.tabAll', 'All') },
              { key: 'unread', label: t('admin.notifications.tabUnread', 'Unread ({{n}})', { n: unread }) },
            ]}
            value={tab}
          />
          {onTexts ? (
            <>
              <span className="lr-sp" />
              <button aria-label={t('noticeTexts.window')} className="nt-about" onClick={onTexts} title={t('noticeTexts.window')} type="button"><LineIcon name="edit" size={18} /></button>
            </>
          ) : null}
        </div>
        <div className="lr-cb" id="nt-panel" role="tabpanel">
          {loadError ? <p role="alert">{t('notifications.loadError', 'Unable to load notifications.')}</p> : null}
          {items === null && !loadError ? <p className="hm-muted" role="status">{t('notifications.loading', 'Loading...')}</p> : null}
          {items ? <NotificationList items={items} lang={lang} onOpen={onOpen} unreadOnly={tab === 'unread'} /> : null}
        </div>
      </section>
      <ChannelsCard />
    </div>
  );
}

/** The person's notices with the two ways to mark them read. */
function useNotices() {
  const [items, setItems] = useState<NotificationSummary[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [problem, setProblem] = useState(false);

  const load = useCallback(async () => {
    try {
      const list = await listNotifications();
      setItems(list);
      setLoadError(false);
      publishUnread(list.filter((item) => !item.readAt).length);
    } catch {
      setLoadError(true);
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function open(item: NotificationSummary) {
    setProblem(false);
    if (!item.readAt) {
      try {
        await markNotificationAsRead(item.id);
        setItems((current) => {
          if (!current) return current;
          const next = markReadLocally(current, item.id);
          publishUnread(next.filter((entry) => !entry.readAt).length);
          return next;
        });
      } catch {
        setProblem(true);
        return;
      }
    }
    if (item.link) window.location.href = item.link;
  }

  async function markAll() {
    setProblem(false);
    try {
      await markAllNotificationsAsRead();
      setItems((current) => (current ? markAllReadLocally(current) : current));
      publishUnread(0);
    } catch {
      setProblem(true);
    }
  }

  return { items, loadError, problem, load, open, markAll };
}

export function AdminNotificationsPage(): ReactNode {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? i18n.language ?? 'en').slice(0, 2);
  const { items, loadError, problem, load, open, markAll } = useNotices();
  const isAdmin = useOptionalSession()?.currentUser?.roles.includes('admin') ?? false;
  const [textsOpen, setTextsOpen] = useState(false);

  const navItems: AdminNavItem[] = [
    { label: t('admin.navLink', 'Admin'), href: '/admin' },
    { label: t('admin.notifications.title', 'Notifications'), href: '/admin/notifications', isCurrent: true },
  ];
  return (
    <AdminPageLayout brandLabel={t('admin.navLink', 'Admin')} navItems={navItems} sidebarLabel={t('admin.sidebarLabel', 'Admin navigation')}>
      <AdminPageHeader
        primary={<Button className="lr-btn" disabled={items === null} onClick={() => { void markAll(); }} type="button" variant="secondary">{t('admin.notifications.markAll', 'Mark all read')}</Button>}
        eyebrow={t('admin.notifications.eyebrow', 'Management')}
        subtitle={t('admin.notifications.subtitle', 'Everything that needs attention, and where to send reminders.')}
        title={t('admin.notifications.title', 'Notifications')}
      />
      {problem ? <p className="rp-note rp-note--error" role="alert">{t('notifications.updateError', 'Unable to update the notification.')}</p> : null}
      <Content items={items} lang={lang} loadError={loadError && items === null} onOpen={(item) => { void open(item); }} onTexts={isAdmin ? () => setTextsOpen(true) : undefined} />
      {textsOpen ? <NotificationTextsWindow onClose={() => { setTextsOpen(false); void load(); }} /> : null}
    </AdminPageLayout>
  );
}
