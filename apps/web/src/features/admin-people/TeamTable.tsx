import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

import type { ManagerTeamSummary } from '../../shared/api/manager.js';
import { Avatar, Badge, Button, DataTable, ProgressBar, type Column } from '../../shared/ui.js';

export type TeamMember = ManagerTeamSummary['members'][number];
const nameOf = (member: TeamMember) => [member.lastName, member.firstName].filter(Boolean).join(' ');

/** The table of «Моя команда»: person, courses, progress, overdue, and «Напомнить» for the people who are late. */
export function TeamTable({ members, busy, onRemind }: { members: TeamMember[]; busy: string | null; onRemind: (member: TeamMember) => void }) {
  const { t } = useTranslation();
  const columns: Column<TeamMember>[] = [
    { key: 'person', label: t('people.team.colPerson'), priority: 'primary', render: (member) => <span className="people-person"><Avatar decorative firstName={member.firstName} lastName={member.lastName ?? undefined} size="sm" /><Link to={`/admin/employee-card?user=${encodeURIComponent(member.userId)}`}>{nameOf(member)}</Link></span> },
    { key: 'courses', label: t('people.team.colCourses'), priority: 'secondary', align: 'end', render: (member) => member.activeCoursesCount },
    { key: 'progress', label: t('people.team.colProgress'), priority: 'secondary', render: (member) => <span className="people-progress"><ProgressBar label={nameOf(member)} value={member.completionPercent} /><span>{member.completionPercent}%</span></span> },
    { key: 'overdue', label: t('people.team.colOverdue'), priority: 'secondary', render: (member) => <Badge variant={member.overdueCount > 0 ? 'overdue' : 'done'}>{member.overdueCount}</Badge> },
    { key: 'remind', label: t('people.team.colActions'), priority: 'primary', render: (member) => member.overdueCount > 0 ? <Button aria-label={t('people.team.remindFor', { name: nameOf(member) })} disabled={busy === member.userId} onClick={() => onRemind(member)} size="sm" type="button" variant="secondary">{t('people.team.remind')}</Button> : null },
  ];

  return (
    <DataTable
      columns={columns}
      emptyMessage={t('people.team.empty')}
      keyExtractor={(member) => member.userId}
      label={t('people.team.tableLabel')}
      responsiveDetails={{ label: t('people.team.details'), expandLabel: (member) => t('people.team.expand', { name: nameOf(member) }), collapseLabel: (member) => t('people.team.collapse', { name: nameOf(member) }) }}
      rows={members}
    />
  );
}
