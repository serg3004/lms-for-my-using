import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { AdminPageHeader, AdminPageLayout, type AdminNavItem } from '../shared/adminPage.js';
import { CHANNEL_KEYS, getNotificationPreferences, saveNotificationPreferences, type ChannelKey, type PreferenceMatrix } from '../shared/api/escalation.js';
import { listNotifications, markAllNotificationsAsRead, markNotificationAsRead } from '../shared/api/notifications.js';
import type { NotificationSummary } from '../shared/api/types.js';
import { describeNotification, markAllReadLocally, markReadLocally, NOTIFICATION_COUNT_EVENT } from '../shared/notifications.js';
import { Button, Tabs } from '../shared/ui.js';

const COLUMNS = ['assigned', 'due', 'result'] as const;
const CHANNEL_FALLBACK: Record<ChannelKey, string> = { mail: 'Email', tg: 'Telegram', wa: 'WhatsApp', sms: 'SMS', app: 'In the app' };
const COLUMN_FALLBACK: Record<(typeof COLUMNS)[number], string> = { assigned: 'Course assigned', due: 'Deadline near', result: 'Result of a check' };

type Tone = 'ok' | 'warn' | 'info';
/** The colour of the round mark: done things green, trouble amber, the rest blue. */
function toneOf(type: string): Tone {
  if (/(passed|completed|ready|accepted)/.test(type)) return 'ok';
  if (/(overdue|failed|lost|viol|expir|series|deactivated|unavailable|missed|returned)/.test(type)) return 'warn';
  return 'info';
}

function ago(iso: string, lang: string): string {
  const minutes = Math.round((new Date(iso).getTime() - Date.now()) / 60_000);
  const formatter = new Intl.RelativeTimeFormat(lang, { numeric: 'auto' });
  const abs = Math.abs(minutes);
  if (abs < 60) return formatter.format(minutes, 'minute');
  if (abs < 60 * 24) return formatter.format(Math.round(minutes / 60), 'hour');
  return formatter.format(Math.round(minutes / 1440), 'day');
}

function publishUnread(count: number) {
  window.dispatchEvent(new CustomEvent<number>(NOTIFICATION_COUNT_EVENT, { detail: count }));
}

function Mark({ tone }: { tone: Tone }) {
  return (
    <span aria-hidden="true" className={`nt-mark nt-mark--${tone}`}>
      <svg fill="none" height="18" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.9" viewBox="0 0 24 24" width="18">
        {tone === 'ok' ? <path d="m5 12 5 5 9-10" /> : tone === 'warn' ? <path d="M12 4 3 20h18L12 4Zm0 6v5m0 3v.01" /> : <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9Zm-8 12h4" />}
      </svg>
    </span>
  );
}

function NotificationList({ items, unreadOnly, onOpen, lang }: { items: NotificationSummary[]; unreadOnly: boolean; onOpen: (item: NotificationSummary) => void; lang: string }) {
  const { t } = useTranslation();
  const shown = unreadOnly ? items.filter((item) => !item.readAt) : items;
  if (shown.length === 0) return <p className="hm-muted nt-empty">{unreadOnly ? t('admin.notifications.emptyUnread', 'Everything is read.') : t('admin.notifications.empty', 'No notifications yet.')}</p>;
  return (
    <ul className="nt-list">
      {shown.map((item) => {
        const copy = describeNotification(item, t);
        return (
          <li key={item.id}>
            <button className={item.readAt ? 'nt-row' : 'nt-row nt-row--unread'} onClick={() => onOpen(item)} type="button">
              <Mark tone={toneOf(item.type)} />
              <span className="nt-row__text">
                <strong>{copy.title}</strong>
                <span>{copy.message ? `${copy.message} · ` : ''}<time dateTime={item.createdAt}>{ago(item.createdAt, lang)}</time></span>
              </span>
              {item.readAt ? null : <span className="nt-dot" role="img" aria-label={t('notifications.unread', 'Unread')} />}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function Channels() {
  const { t } = useTranslation();
  const [matrix, setMatrix] = useState<PreferenceMatrix | null>(null);
  const [failed, setFailed] = useState<'load' | 'save' | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    getNotificationPreferences(controller.signal).then(setMatrix).catch(() => { if (!controller.signal.aborted) setFailed('load'); });
    return () => controller.abort();
  }, []);

  async function toggle(channel: ChannelKey, column: number) {
    if (!matrix) return;
    const row = [...matrix[channel]] as [number, number, number];
    row[column] = row[column] ? 0 : 1;
    const next = { ...matrix, [channel]: row };
    setMatrix(next);
    setFailed(null);
    try {
      setMatrix(await saveNotificationPreferences(next));
    } catch {
      setMatrix(matrix);
      setFailed('save');
    }
  }

  return (
    <section aria-labelledby="nt-channels" className="nt-card">
      <h2 id="nt-channels">{t('admin.notifications.channels', 'Channels')}</h2>
      {failed === 'load' ? <p role="alert">{t('admin.notifications.channelsLoadError', 'Unable to load the channels.')}</p> : null}
      {matrix ? (
        <div className="nt-matrix-wrap">
          <table className="nt-matrix">
            <thead>
              <tr>
                <td />
                {COLUMNS.map((column) => <th key={column} scope="col">{t(`admin.notifications.column.${column}`, COLUMN_FALLBACK[column])}</th>)}
              </tr>
            </thead>
            <tbody>
              {CHANNEL_KEYS.map((channel) => (
                <tr key={channel}>
                  <th scope="row">{t(`admin.notifications.channel.${channel}`, CHANNEL_FALLBACK[channel])}</th>
                  {COLUMNS.map((column, index) => (
                    <td key={column}>
                      <label className="nt-sw">
                        <input
                          aria-label={t('admin.notifications.switchLabel', '{{channel}}, {{kind}}', {
                            channel: t(`admin.notifications.channel.${channel}`, CHANNEL_FALLBACK[channel]),
                            kind: t(`admin.notifications.column.${column}`, COLUMN_FALLBACK[column]),
                          })}
                          checked={matrix[channel][index] === 1}
                          className="admin-switch"
                          onChange={() => { void toggle(channel, index); }}
                          role="switch"
                          type="checkbox"
                        />
                      </label>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : failed ? null : <p className="hm-muted" role="status">{t('admin.notifications.loading', 'Loading...')}</p>}
      {failed === 'save' ? <p role="alert">{t('admin.notifications.channelsSaveError', 'Unable to save the choice. Try again.')}</p> : null}
      <p className="hm-muted">{t('admin.notifications.channelsHint', 'Your choice is used when the system sends you a notice. WhatsApp and SMS are saved, but are not sent yet: the gateways are not connected.')}</p>
    </section>
  );
}

function Content({ items, onOpen, lang, loadError }: { items: NotificationSummary[] | null; onOpen: (item: NotificationSummary) => void; lang: string; loadError: boolean }) {
  const { t } = useTranslation();
  const [tab, setTab] = useState<'all' | 'unread'>('all');
  const unread = items ? items.filter((item) => !item.readAt).length : 0;
  return (
    <div className="nt-layout">
      <section aria-label={t('admin.notifications.listLabel', 'Notifications')} className="nt-card">
        <Tabs
          idPrefix="nt"
          label={t('admin.notifications.tabsLabel', 'Show')}
          onChange={(key) => setTab(key as 'all' | 'unread')}
          tabs={[
            { key: 'all', label: t('admin.notifications.tabAll', 'All') },
            { key: 'unread', label: t('admin.notifications.tabUnread', 'Unread ({{n}})', { n: unread }) },
          ]}
          value={tab}
        />
        <div id="nt-panel" role="tabpanel">
          {loadError ? <p role="alert">{t('notifications.loadError', 'Unable to load notifications.')}</p> : null}
          {items === null && !loadError ? <p className="hm-muted" role="status">{t('notifications.loading', 'Loading...')}</p> : null}
          {items ? <NotificationList items={items} lang={lang} onOpen={onOpen} unreadOnly={tab === 'unread'} /> : null}
        </div>
      </section>
      <Channels />
    </div>
  );
}

export function AdminNotificationsPage(): ReactNode {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? i18n.language ?? 'en').slice(0, 2);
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

  const navItems: AdminNavItem[] = [
    { label: t('admin.navLink', 'Admin'), href: '/admin' },
    { label: t('admin.notifications.title', 'Notifications'), href: '/admin/notifications', isCurrent: true },
  ];
  return (
    <AdminPageLayout brandLabel={t('admin.navLink', 'Admin')} navItems={navItems} sidebarLabel={t('admin.sidebarLabel', 'Admin navigation')}>
      <AdminPageHeader
        action={items?.some((item) => !item.readAt) ? <Button onClick={() => { void markAll(); }} type="button" variant="secondary">{t('admin.notifications.markAll', 'Mark all read')}</Button> : undefined}
        eyebrow={t('admin.notifications.eyebrow', 'Management')}
        subtitle={t('admin.notifications.subtitle', 'Everything that needs attention, and where to send reminders.')}
        title={t('admin.notifications.title', 'Notifications')}
      />
      {problem ? <p className="rp-note rp-note--error" role="alert">{t('notifications.updateError', 'Unable to update the notification.')}</p> : null}
      <Content items={items} lang={lang} loadError={loadError && items === null} onOpen={(item) => { void open(item); }} />
    </AdminPageLayout>
  );
}
