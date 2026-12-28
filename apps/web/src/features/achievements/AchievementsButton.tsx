import { useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { getAchievements, type Achievements } from '../../shared/api/achievements.js';
import { Dialog } from '../../shared/ui.js';
import './achievements.css';

function Summary({ data }: { data: Achievements }) {
  const { t } = useTranslation();
  const earned = data.badges.filter((badge) => badge.earned).length;
  return <>
    <div className="ach-head">
      <span className="ach-ring" style={{ background: `conic-gradient(var(--color-primary) ${data.levelShare}%, var(--color-border) 0)` }}><b>{data.level}</b></span>
      <div>
        <strong>{t('achievements.level', { level: data.level })} · {t('achievements.xp', { xp: data.xp })}</strong>
        <small>{t('achievements.toNext', { xp: data.toNext })} {t('achievements.streak', { count: data.streak })}</small>
      </div>
    </div>
    <p>{t('achievements.earned', { done: earned, total: data.badges.length })}</p>
    <ul className="ach-list">
      {data.badges.map((badge) => <li key={badge.id} className={badge.earned ? 'ach-on' : undefined}>
        <span aria-hidden="true">{badge.earned ? '🏆' : '🔒'}</span>
        <div><strong>{t(`achievements.badge.${badge.id}.0`)}</strong><small>{t(`achievements.badge.${badge.id}.1`)}</small></div>
        <span className="ui-visually-hidden">{t(badge.earned ? 'achievements.got' : 'achievements.notYet')}</span>
      </li>)}
    </ul>
  </>;
}

function Body() {
  const { t } = useTranslation();
  const [data, setData] = useState<Achievements | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    getAchievements(controller.signal).then((result) => { if (!controller.signal.aborted) setData(result); }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, []);
  if (failed) return <p role="alert">{t('achievements.failed')}</p>;
  return data ? <Summary data={data} /> : <p role="status">{t('achievements.loading')}</p>;
}

/** «Achievements»: the person's level, streak and badges, counted from what they have done. */
export function AchievementsButton({ className = 'admin-btn admin-btn--secondary' }: { className?: string }) {
  const { t } = useTranslation();
  const titleId = useId();
  const [open, setOpen] = useState(false);
  return <>
    <button className={className} type="button" aria-haspopup="dialog" onClick={() => setOpen(true)}>{t('achievements.open')}</button>
    {open && <Dialog className="ach-dialog" labelledBy={titleId} onClose={() => setOpen(false)} open>
      <h2 id={titleId}>{t('achievements.open')}</h2>
      <Body />
      <button className="admin-btn admin-btn--secondary" type="button" onClick={() => setOpen(false)}>{t('longread.close')}</button>
    </Dialog>}
  </>;
}
