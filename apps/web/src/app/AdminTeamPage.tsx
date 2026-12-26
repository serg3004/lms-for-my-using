import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { TeamTable, type TeamMember } from '../features/admin-people/TeamTable.js';
import { getManagerTeamSummary, sendManagerOverdueReminders, type ManagerTeamSummary } from '../shared/api/manager.js';
import { AdminPageHeader, AdminPageLayout, type AdminNavItem } from '../shared/adminPage.js';
import { KpiRow } from '../shared/learning.js';
import { useRights } from '../shared/rights.js';
import { useOptionalSession } from '../shared/session.js';
import { staffAreaOf } from '../shared/shell/menu.js';
import { PageState } from '../shared/ui.js';
import { ObserverSessionsBlock } from './ObserverSessionsBlock.js';

const nameOf = (member: TeamMember) => [member.lastName, member.firstName].filter(Boolean).join(' ');

type Loaded = { status: 'loading' } | { status: 'error' } | { status: 'loaded'; data: ManagerTeamSummary };

/** Stage 28.4: «Моя команда» of the reference: three numbers and a table with a «Напомнить» button for the people who are late. */
export function AdminTeamPage() {
  const { t } = useTranslation();
  const rights = useRights();
  const roles = useOptionalSession()?.currentUser?.roles;
  const [state, setState] = useState<Loaded>({ status: 'loading' });
  const [note, setNote] = useState<{ tone: 'status' | 'alert'; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const navItems: AdminNavItem[] = [
    { label: t('admin.title', 'Admin dashboard'), href: '/admin' },
    { label: t('people.nav.team'), href: '/admin/team', isCurrent: true },
  ];

  const load = useCallback(() => {
    getManagerTeamSummary().then((data) => setState({ status: 'loaded', data })).catch(() => setState({ status: 'error' }));
  }, []);
  useEffect(() => { load(); }, [load]);

  async function remind(userId: string, name: string, data: ManagerTeamSummary) {
    const ids = data.overdueAssignments.filter((row) => row.userId === userId).map((row) => row.assignmentId);
    if (ids.length === 0) return;
    setBusy(userId);
    setNote(null);
    try {
      const result = await sendManagerOverdueReminders(ids);
      setNote(result.sent > 0 ? { tone: 'status', text: t('people.team.reminded', { name }) } : { tone: 'alert', text: t('people.team.notSent', { name }) });
    } catch {
      setNote({ tone: 'alert', text: t('people.team.notSent', { name }) });
    }
    setBusy(null);
  }

  const data = state.status === 'loaded' ? state.data : null;
  // As in the reference: the people who study, the latest first, then the least advanced.
  const team = data ? data.members.filter((member) => member.learner !== false).sort((a, b) => b.overdueCount - a.overdueCount || a.completionPercent - b.completionPercent) : [];
  const late = team.filter((member) => member.overdueCount > 0).length;
  const average = team.length ? Math.round(team.reduce((sum, member) => sum + member.completionPercent, 0) / team.length) : 0;

  return (
    <AdminPageLayout brandLabel={t('admin.navLink', 'Admin')} navItems={navItems} sidebarLabel={t('admin.sidebarLabel', 'Admin navigation')}>
      <div className="hd-page lr-page">
        <AdminPageHeader eyebrow={t('people.manageEyebrow')} subtitle={t('people.team.subtitle')} title={t('people.nav.team')} />
        {state.status === 'loading' ? <PageState message={t('people.team.loading')} variant="loading" /> : null}
        {state.status === 'error' ? <PageState message={t('people.team.error')} variant="error" /> : null}
        {data ? <>
          <div aria-label={t('people.team.kpiLabel')} role="group">
            <KpiRow items={[
              { key: 'people', icon: 'users', tone: 'info', value: team.length, label: t('people.team.kpiPeople') },
              { key: 'late', icon: 'bell', tone: 'bad', value: late, label: t('people.team.kpiLate') },
              { key: 'progress', icon: 'chart', tone: 'ok', value: `${average}%`, label: t('people.team.kpiProgress') },
            ]} />
          </div>
          {note ? <p className={note.tone === 'alert' ? 'admin-form__error' : undefined} role={note.tone}>{note.text}</p> : null}
          <TeamTable busy={busy} members={team} onRemind={rights.remind ? (member) => void remind(member.userId, nameOf(member), data) : undefined} />
          {staffAreaOf(roles) === 'manager' ? <ObserverSessionsBlock /> : null}
        </> : null}
      </div>
    </AdminPageLayout>
  );
}
