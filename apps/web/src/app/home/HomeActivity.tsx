import type { TFunction } from 'i18next';
import { Trans, useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

import type { AdminHome } from '../../shared/api/adminHome.js';
import { LineIcon, type LineIconName } from '../../shared/lineIcons.js';
import { Tabs } from '../../shared/ui.js';
import { monthShort } from './homeGeometry.js';
import { ACTIVITY_GROUP, ACTIVITY_TABS, type ActivityTab } from './model.js';

const DAY_MS = 86_400_000;
const MINUTE_MS = 60_000;

/** «через 3 дня», «завтра» for a deadline that has not passed. */
function dueText(dueAt: string, now: number, t: TFunction): string {
  const days = Math.ceil((new Date(dueAt).getTime() - now) / DAY_MS);
  if (days <= 0) return t('admin.home.deadlines.today');
  return days === 1 ? t('admin.home.deadlines.tomorrow') : t('admin.home.deadlines.inDays', { count: days });
}

/** «5 мин назад», «вчера» for an event of the feed. */
function agoText(date: string, now: number, t: TFunction): string {
  const minutes = Math.max(0, Math.round((now - new Date(date).getTime()) / MINUTE_MS));
  if (minutes < 1) return t('admin.home.activity.justNow');
  if (minutes < 60) return t('admin.home.activity.minutesAgo', { count: minutes });
  if (minutes < 1440) return t('admin.home.activity.hoursAgo', { count: Math.floor(minutes / 60) });
  const days = Math.floor(minutes / 1440);
  return days === 1 ? t('admin.home.activity.yesterday') : t('admin.home.activity.daysAgo', { count: days });
}

const ICONS: Record<AdminHome['activity'][number]['type'], { icon: LineIconName; tone: 'ok' | 'info' | 'warn' | 'bad' }> = {
  user_added: { icon: 'userPlus', tone: 'info' },
  certificate_issued: { icon: 'award', tone: 'warn' },
  assignment_created: { icon: 'calendar', tone: 'info' },
  course_completed: { icon: 'checkCircle', tone: 'ok' },
};

type ActivityProps = { items: AdminHome['activity']; tab: ActivityTab; onTab: (tab: ActivityTab) => void; now: number };

/** «Последняя активность»: the newest events with a filter by kind; every row has an icon and says how long ago it happened. */
export function HomeActivity({ items, tab, onTab, now }: ActivityProps) {
  const { t } = useTranslation();
  const shown = items.filter((item) => tab === 'all' || ACTIVITY_GROUP[item.type] === tab).slice(0, 7);
  return (
    <section aria-labelledby="hm-activity" className="hd-card">
      <div className="hd-card__head">
        <h2 className="hd-card__title" id="hm-activity">{t('admin.home.activity.title', 'Recent activity')}</h2>
        <span className="hd-spacer" />
        <Tabs className="hd-chips" idPrefix="hm-activity" label={t('admin.home.activity.tabs', 'Kind of events')} onChange={(key) => onTab(key as ActivityTab)} tabs={ACTIVITY_TABS.map((key) => ({ key, label: t(`admin.home.activity.tab.${key}`, key) }))} value={tab} />
      </div>
      <div aria-labelledby={`hm-activity-tab-${tab}`} id="hm-activity-panel" role="tabpanel">
        {shown.length === 0 ? <p className="hd-empty">{t('admin.home.activity.empty', 'No recent activity.')}</p> : (
          <ul className="hd-feed">
            {shown.map((item) => (
              <li key={`${item.type}:${item.id}`}>
                <span aria-hidden="true" className={`hd-tone hd-tone--${ICONS[item.type].tone}`}><LineIcon name={ICONS[item.type].icon} size={18} /></span>
                <div><span><Trans components={{ b: <b /> }} i18nKey={`admin.home.activity.${item.type}`} values={{ name: item.name, course: item.course ?? '' }} /></span><small>{agoText(item.date, now, t)}</small></div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

type DeadlinesProps = { items: AdminHome['deadlines']; lang: string; now: number };

/** «Ближайшие сроки»: a tile with the day (red when it has passed), the person and the course, the progress and how soon. */
export function HomeDeadlines({ items, lang, now }: DeadlinesProps) {
  const { t } = useTranslation();
  return (
    <section aria-labelledby="hm-deadlines" className="hd-card">
      <div className="hd-card__head">
        <div><h2 className="hd-card__title" id="hm-deadlines">{t('admin.home.deadlines.title', 'Upcoming deadlines')}</h2><small>{t('admin.home.deadlines.hint')}</small></div>
        <span className="hd-spacer" />
        <Link className="ds-button ds-button--ghost ds-button--sm" to="/admin/assignments">{t('admin.home.deadlines.all', 'All')}<LineIcon name="chevronRight" size={16} /></Link>
      </div>
      {items.length === 0 ? <p className="hd-empty">{t('admin.home.deadlines.empty', 'No deadlines in the next 14 days.')}</p> : (
        <div className="hd-deadlines">
          {items.map((item) => {
            const date = new Date(item.dueAt);
            return (
              <div className="hd-deadlines__row" key={`${item.userId}:${item.courseId}`}>
                <time className={`hd-tile${item.overdue ? ' hd-tile--late' : ''}`} dateTime={item.dueAt}><small>{monthShort(date, lang)}</small><b>{date.getUTCDate()}</b></time>
                <div><b>{item.name}</b><small>{item.course}</small></div>
                <span aria-hidden="true" className={`hd-bar${item.overdue ? ' hd-bar--bad' : ''}`}><i style={{ width: `${item.percent}%` }} /></span>
                <span className={`hd-badge ${item.overdue ? 'hd-badge--bad' : 'hd-badge--info'}`}>{item.overdue ? t('admin.home.deadlines.overdue', 'Overdue') : dueText(item.dueAt, now, t)}</span>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
