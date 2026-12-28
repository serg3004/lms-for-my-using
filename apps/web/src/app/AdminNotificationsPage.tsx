import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';

import { AdminPageHeader, AdminPageLayout, type AdminNavItem } from '../shared/adminPage.js';
import { CHANNEL_KEYS, getNotificationPreferences, saveNotificationPreferences, type ChannelKey, type PreferenceMatrix } from '../shared/api/escalation.js';
import { listNotifications, markAllNotificationsAsRead, markNotificationAsRead } from '../shared/api/notifications.js';
import type { NotificationSummary } from '../shared/api/types.js';
import { LineIcon, type LineIconName } from '../shared/lineIcons.js';
import { describeNotification, markAllReadLocally, markReadLocally, NOTIFICATION_COUNT_EVENT } from '../shared/notifications.js';
import { Button, Tabs } from '../shared/ui.js';
import { NotificationTextsWindow } from '../features/notification-texts/NotificationTextsWindow.js';
import { useOptionalSession } from '../shared/session.js';
import { useUrlState } from '../shared/urlState.js';

const COLUMNS = ['assigned', 'due', 'result'] as const;
const CHANNEL_FALLBACK: Record<ChannelKey, string> = { mail: 'Email', tg: 'Telegram', wa: 'WhatsApp', sms: 'SMS', app: 'In the app' };
const COLUMN_FALLBACK: Record<(typeof COLUMNS)[number], string> = { assigned: 'Course assigned', due: 'Deadline near', result: 'Result of a check' };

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

/** The switches: a channel in every row, a kind of notice in every column. */
function ChannelTable({ matrix, onToggle }: { matrix: PreferenceMatrix; onToggle: (channel: ChannelKey, index: number) => void }) {
  const { t } = useTranslation();
  const channelName = (channel: ChannelKey) => t(`admin.notifications.channel.${channel}`, CHANNEL_FALLBACK[channel]);
  const columnName = (column: (typeof COLUMNS)[number]) => t(`admin.notifications.column.${column}`, COLUMN_FALLBACK[column]);
  return (
    <div className="nt-matrix-wrap">
      <table className="lr-table nt-matrix">
        <thead>
          <tr>
            <td />
            {COLUMNS.map((column) => <th key={column} scope="col">{columnName(column)}</th>)}
          </tr>
        </thead>
        <tbody>
          {CHANNEL_KEYS.map((channel) => (
            <tr key={channel}>
              <th scope="row">{channelName(channel)}</th>
              {COLUMNS.map((column, index) => (
                <td key={column}>
                  <label className="nt-sw">
                    <input
                      aria-label={t('admin.notifications.switchLabel', '{{channel}}, {{kind}}', { channel: channelName(channel), kind: columnName(column) })}
                      checked={matrix[channel][index] === 1}
                      className="admin-switch"
                      onChange={() => onToggle(channel, index)}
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
  );
}

function Channels() {
  const { t } = useTranslation();
  const [matrix, setMatrix] = useState<PreferenceMatrix | null>(null);
  const [failed, setFailed] = useState<'load' | 'save' | null>(null);
  const [hint, setHint] = useState(false);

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
    <section aria-labelledby="nt-channels" className="lr-card">
      <div className="lr-ch">
        <h2 id="nt-channels">{t('admin.notifications.channels', 'Channels')}</h2>
        <span className="lr-sp" />
        <button aria-controls="nt-hint" aria-expanded={hint} aria-label={t('admin.notifications.channelsAbout', 'How the channels work')} className="nt-about" onClick={() => setHint((open) => !open)} type="button"><LineIcon name="info" size={18} /></button>
      </div>
      <p className="hm-muted nt-hint" hidden={!hint} id="nt-hint">{t('admin.notifications.channelsHint', 'Your choice is used when the system sends you a notice. WhatsApp and SMS are saved, but are not sent yet: the gateways are not connected.')}</p>
      <div className="nt-matrix-body">
        {failed === 'load' ? <p role="alert">{t('admin.notifications.channelsLoadError', 'Unable to load the channels.')}</p> : null}
        {matrix ? (
          <ChannelTable matrix={matrix} onToggle={(channel, index) => { void toggle(channel, index); }} />
        ) : failed ? null : <p className="hm-muted" role="status">{t('admin.notifications.loading', 'Loading...')}</p>}
        {failed === 'save' ? <p role="alert">{t('admin.notifications.channelsSaveError', 'Unable to save the choice. Try again.')}</p> : null}
      </div>
    </section>
  );
}

function Content({ items, onOpen, lang, loadError }: { items: NotificationSummary[] | null; onOpen: (item: NotificationSummary) => void; lang: string; loadError: boolean }) {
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
        </div>
        <div className="lr-cb" id="nt-panel" role="tabpanel">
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

  const isAdmin = useOptionalSession()?.currentUser?.roles.includes('admin') ?? false;
  const [textsOpen, setTextsOpen] = useState(false);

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
        primary={<Button className="lr-btn" disabled={items === null} onClick={() => { void markAll(); }} type="button" variant="secondary">{t('admin.notifications.markAll', 'Mark all read')}</Button>}
        more={isAdmin ? { label: t('noticeTexts.more'), children: <button onClick={() => setTextsOpen(true)} role="menuitem" type="button">{t('noticeTexts.window')}</button> } : undefined}
        eyebrow={t('admin.notifications.eyebrow', 'Management')}
        subtitle={t('admin.notifications.subtitle', 'Everything that needs attention, and where to send reminders.')}
        title={t('admin.notifications.title', 'Notifications')}
      />
      {problem ? <p className="rp-note rp-note--error" role="alert">{t('notifications.updateError', 'Unable to update the notification.')}</p> : null}
      <Content items={items} lang={lang} loadError={loadError && items === null} onOpen={(item) => { void open(item); }} />
      {textsOpen ? <NotificationTextsWindow onClose={() => { setTextsOpen(false); void load(); }} /> : null}
    </AdminPageLayout>
  );
}
