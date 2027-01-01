import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { CardViewsCard } from '../features/badge/CardViewsCard.js';
import { MyBadgeCard } from '../features/badge/MyBadgeCard.js';
import { ChannelsCard } from '../features/notification-channels/ChannelsCard.js';
import { ProfileSummaryCard } from '../features/profile/ProfileSummaryCard.js';
import { TwoFactorCard } from '../features/two-factor/TwoFactorCard.js';
import { listOwnSessions } from '../shared/api/auth.js';
import { ChangePasswordForm } from '../shared/ChangePasswordForm.js';
import { MyDevicesCard } from '../shared/MyDevicesCard.js';
import { OwnProfileCard } from '../features/own-profile/OwnProfileCard.js';
import { useSession } from '../shared/session.js';
import { useUrlState } from '../shared/urlState.js';

const TABS = ['me', 'security', 'notifications', 'sessions'] as const;
type Tab = (typeof TABS)[number];

/** Stage 28.10: the profile as in the reference: the person's card on the side and four tabs. */
export function LearnerProfilePage() {
  const { t } = useTranslation();
  const { currentUser, status } = useSession();
  const [tab, setTab] = useUrlState<Tab>('tab', 'me', TABS);
  const [sessions, setSessions] = useState<number | null>(null);
  const own = currentUser?.id;

  useEffect(() => {
    if (!own) return;
    listOwnSessions().then((items) => setSessions(items.length)).catch(() => setSessions(null));
  }, [own, tab]);

  if (status === 'loading' || status === 'idle') return <div className="learner-profile__state" role="status">{t('profile.loading')}</div>;
  if (!currentUser) return <div className="learner-profile__state" role="alert">{t('profile.loadError')}</div>;

  return (
    <div className="learner-profile pp-page lk-page" aria-labelledby="learner-profile-title" role="region">
      <header className="admin-topbar">
        <div>
          <p className="admin-topbar__eyebrow">{t('profilePage.eyebrow')}</p>
          <h1 id="learner-profile-title">{t('profile.title')}</h1>
          <p>{t('profilePage.subtitle')}</p>
        </div>
      </header>
      <div aria-label={t('profile.title')} className="as-seg lk-tabs" role="tablist">
        {TABS.map((id) => (
          <button aria-controls="profile-panel" aria-selected={tab === id} className={tab === id ? 'as-seg__on' : undefined} id={`profile-tab-${id}`} key={id} onClick={() => setTab(id)} role="tab" type="button">
            {t(`profilePage.tab.${id}`)}{id === 'sessions' && sessions !== null ? <em className="pf-count"> {sessions}</em> : null}
          </button>
        ))}
      </div>
      <div className="pf-split">
        <ProfileSummaryCard user={currentUser} />
        <div aria-labelledby={`profile-tab-${tab}`} className="pf-main" id="profile-panel" role="tabpanel">
          {tab === 'me' ? <><OwnProfileCard /><MyBadgeCard /><CardViewsCard className="learner-profile__card" /></> : null}
          {tab === 'security' ? <><ChangePasswordForm showTerm /><TwoFactorCard /></> : null}
          {tab === 'notifications' ? <ChannelsCard /> : null}
          {tab === 'sessions' ? <MyDevicesCard /> : null}
        </div>
      </div>
    </div>
  );
}
