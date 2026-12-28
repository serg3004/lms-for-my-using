import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { DEFAULT_HOLDERS, RIGHT_KEYS } from '@lms/shared/role-rights';

import { getOwnProfile, type OwnProfile } from '../../shared/api/auth.js';
import type { CurrentUser } from '../../shared/api/types.js';
import { Avatar } from '../../shared/ui.js';

/** How many of the rights of the screen «Роли и права» the person holds: the built-in ones plus what the organization changed. */
function heldRights(user: CurrentUser): number {
  if (user.roles.includes('admin')) return RIGHT_KEYS.length;
  return RIGHT_KEYS.filter((right) => {
    if (user.rights?.granted.includes(right)) return true;
    return !user.rights?.revoked.includes(right) && user.roles.some((role) => (DEFAULT_HOLDERS[right] as readonly string[]).includes(role));
  }).length;
}

/** Stage 28.10: the card beside every tab of the profile: who the person is in this organization. */
export function ProfileSummaryCard({ user }: { user: CurrentUser }) {
  const { t, i18n } = useTranslation();
  const [profile, setProfile] = useState<OwnProfile | null>(null);
  useEffect(() => {
    let alive = true;
    getOwnProfile().then((next) => { if (alive) setProfile(next); }).catch(() => { /* the card shows what the session knows */ });
    return () => { alive = false; };
  }, [user]);
  const name = [user.lastName, user.firstName].filter(Boolean).join(' ');
  const since = profile?.createdAt ? new Intl.DateTimeFormat(i18n.resolvedLanguage ?? i18n.language, { dateStyle: 'medium' }).format(new Date(profile.createdAt)) : null;
  return (
    <aside aria-label={t('profilePage.summary')} className="learner-profile__card pf-side">
      <Avatar decorative firstName={user.firstName} lastName={user.lastName} tone={user.avatarColor} />
      <h2>{name}</h2>
      {user.position ? <p className="rp-muted">{user.position}</p> : null}
      <p className="pf-badges">
        {user.roles.map((role) => <span className="pf-badge pf-badge--role" key={role}>{t(`admin.roles.options.${role}`, role)}</span>)}
        <span className="pf-badge pf-badge--on">{t('profilePage.active')}</span>
      </p>
      <dl>
        <dt>{t('profile.email')}</dt><dd>{user.email}</dd>
        <dt>{t('security.profileDepartment')}</dt><dd>{profile?.department?.name ?? '—'}</dd>
        {since ? <><dt>{t('profilePage.since')}</dt><dd>{since}</dd></> : null}
        <dt>{t('profilePage.rights')}</dt><dd>{t('profilePage.rightsOf', { count: heldRights(user), total: RIGHT_KEYS.length })}</dd>
      </dl>
    </aside>
  );
}
