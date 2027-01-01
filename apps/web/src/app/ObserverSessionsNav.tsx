import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

import { InstallHint } from '../shared/InstallHint.js';
import { useOptionalSession } from '../shared/session.js';
import { WorkplaceChecksOffNotice } from '../shared/WorkplaceChecksOff.js';

type SessionsNavUser = { roles: readonly string[] } | null | undefined;

/**
 * PR 360б: where an instructor or mentor manages every session of the organization. The widest role
 * wins for a combined role; null for anyone without the scheduling rights (their API calls would 403).
 */
export function allSessionsPath(user: SessionsNavUser): string | null {
  if (user?.roles.includes('instructor')) return '/instructor/checklists/sessions/all';
  if (user?.roles.includes('mentor')) return '/mentor/sessions';
  return null;
}

/** Where the same user conducts the sessions assigned to them. */
export function conductSessionsPath(user: SessionsNavUser): string {
  return user?.roles.includes('instructor') ? '/instructor/checklists/sessions' : '/mentor';
}

/** PR 362: where an instructor or mentor builds checklists (a manager and an admin use /admin/checklists). */
export function libraryPath(user: SessionsNavUser): string | null {
  if (user?.roles.includes('instructor')) return '/instructor/checklists/library';
  if (user?.roles.includes('mentor')) return '/mentor/library';
  return null;
}

/** PR 363: the employee analytics of an instructor or a mentor (a manager and an admin use their own routes). */
export function analyticsPath(user: SessionsNavUser): string | null {
  if (user?.roles.includes('instructor')) return '/instructor/checklists/analytics';
  if (user?.roles.includes('mentor')) return '/mentor/analytics';
  return null;
}

/** PR 461: the analytics over several sheets of an instructor or a mentor. */
export function sheetAnalyticsPath(user: SessionsNavUser): string | null {
  if (user?.roles.includes('instructor')) return '/instructor/checklists/sheet-analytics';
  if (user?.roles.includes('mentor')) return '/mentor/sheet-analytics';
  return null;
}

/** In-page tabs between "to conduct", "all sessions" and the checklist library -- no new menu item (PR 360б, 362). */
export function ObserverSessionsNav({ current }: { current: 'conduct' | 'all' | 'library' | 'analytics' | 'sheetAnalytics' | 'scales' }) {
  const { t } = useTranslation();
  const user = useOptionalSession()?.currentUser;
  const allPath = allSessionsPath(user);
  if (!allPath) return null;
  const tabs = [
    { key: 'conduct' as const, href: conductSessionsPath(user), label: t('checklistSessions.nav.conduct', 'To conduct') },
    { key: 'all' as const, href: allPath, label: t('checklistSessions.nav.all', 'All sessions') },
    { key: 'library' as const, href: libraryPath(user) ?? allPath, label: t('checklistSessions.nav.library', 'Checklists') },
    { key: 'scales' as const, href: user?.roles.includes('instructor') ? '/instructor/checklists/scales' : '/mentor/scales', label: t('admin.checklists.scaleManager.title', 'Evaluation scales') },
    { key: 'analytics' as const, href: analyticsPath(user) ?? allPath, label: t('checklistSessions.nav.analytics', 'Analytics') },
    { key: 'sheetAnalytics' as const, href: sheetAnalyticsPath(user) ?? allPath, label: t('sheetAnalytics.navTab', 'Analytics by checklist') },
  ];
  return (
    <>
      <nav aria-label={t('checklistSessions.nav.label', 'Session sections')} className="admin-org-tabs">
        {tabs.map((tab) => (
          <Link aria-current={tab.key === current ? 'page' : undefined} className="admin-org-tabs__tab" key={tab.key} to={tab.href}>{tab.label}</Link>
        ))}
      </nav>
      {current === 'conduct' ? <InstallHint /> : null}
      {current === 'conduct' || current === 'all' ? <WorkplaceChecksOffNotice /> : null}
    </>
  );
}
