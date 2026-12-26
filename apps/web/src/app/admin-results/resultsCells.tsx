import { Avatar } from '../../shared/ui.js';
import { findUserLabel } from './resultsExport.js';
import type { User } from './types.js';

/** The person of a row: the circle with the initials and the name, which opens the employee card when `link` is set. */
export function ResultPerson({ users, userId, note, link }: { users: User[]; userId: string; note?: string; link?: boolean }) {
  const user = users.find((item) => item.id === userId);
  const inner = (
    <>
      <span aria-hidden="true" className="rs-av"><Avatar firstName={user?.firstName ?? findUserLabel(users, userId)} lastName={user?.lastName || undefined} size="sm" /></span>
      <span><b>{findUserLabel(users, userId)}</b>{note ? <small>{note}</small> : null}</span>
    </>
  );
  return link ? <a className="lr-person as-person" href={`/admin/employee-card?user=${encodeURIComponent(userId)}`}>{inner}</a> : <span className="lr-person as-person">{inner}</span>;
}

/** A thin bar with the percent after it; `tone` colours it. */
export function ScoreBar({ value, tone }: { value: number; tone?: 'ok' | 'bad' }) {
  return <span className="as-progress"><i aria-hidden="true"><b className={tone ? `rs-bar--${tone}` : undefined} style={{ width: `${value}%` }} /></i><strong>{value}%</strong></span>;
}
