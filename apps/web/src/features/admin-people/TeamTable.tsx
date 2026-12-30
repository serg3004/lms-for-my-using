import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

import type { ManagerTeamSummary } from '../../shared/api/manager.js';
import { StatusBadge } from '../../shared/learning.js';
import { Avatar, Button, ProgressBar } from '../../shared/ui.js';

export type TeamMember = ManagerTeamSummary['members'][number];
const nameOf = (member: TeamMember) => [member.lastName, member.firstName].filter(Boolean).join(' ');

/** The table of «Моя команда»: person, courses, progress, overdue, and «Напомнить» for the people who are late. On a phone it scrolls sideways. */
export function TeamTable({ members, busy, onRemind }: { members: TeamMember[]; busy: string | null; /** Absent for a person who may only look. */ onRemind?: (member: TeamMember) => void }) {
  const { t } = useTranslation();
  if (members.length === 0) return <p className="people-empty">{t('people.team.empty')}</p>;
  return (
    <div className="tw">
      <table aria-label={t('people.team.tableLabel')} className="lr-table">
        <thead>
          <tr>
            <th scope="col">{t('people.team.colPerson')}</th>
            <th scope="col">{t('people.team.colCourses')}</th>
            <th scope="col">{t('people.team.colProgress')}</th>
            <th scope="col">{t('people.team.colOverdue')}</th>
            <th scope="col"><span className="ui-visually-hidden">{t('people.team.colActions')}</span></th>
          </tr>
        </thead>
        <tbody>
          {members.map((member) => (
            <tr key={member.userId}>
              <td>
                <span className="people-person">
                  <Avatar decorative firstName={member.firstName} lastName={member.lastName ?? undefined} size="sm" />
                  <span><Link to={`/admin/employee-card?user=${encodeURIComponent(member.userId)}`}>{nameOf(member)}</Link>{member.invited ? <small style={{ display: 'block', color: 'var(--color-text-muted)' }}>{t('people.team.invited')}</small> : null}</span>
                </span>
              </td>
              <td>{member.activeCoursesCount}</td>
              <td className="pgc"><ProgressBar label={nameOf(member)} value={member.completionPercent} /><b>{member.completionPercent}%</b></td>
              <td>{member.overdueCount > 0 ? <StatusBadge tone="bad">{member.overdueCount}</StatusBadge> : '—'}</td>
              <td>{member.overdueCount > 0 && onRemind ? <Button aria-label={t('people.team.remindFor', { name: nameOf(member) })} disabled={busy === member.userId} onClick={() => onRemind(member)} size="sm" type="button" variant="secondary">{t('people.team.remind')}</Button> : null}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
