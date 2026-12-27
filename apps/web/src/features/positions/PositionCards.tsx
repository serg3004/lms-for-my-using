import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { PositionOverview } from '../../shared/api/organizationWorkspace.js';
import { LineIcon } from '../../shared/lineIcons.js';
import { Button } from '../../shared/ui.js';
import type { PublishedCourse } from './PositionDialog.js';

/** The search appears only when the list is too long to see at once. */
const SEARCH_FROM = 12;

type Props = {
  positions: PositionOverview[];
  courses: PublishedCourse[];
  onEdit: (position: PositionOverview) => void;
  onApply: (position: PositionOverview) => void;
  onRestore: (position: PositionOverview) => void;
};

export function PositionCards({ positions, courses, onEdit, onApply, onRestore }: Props) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const titles = new Map(courses.map((course) => [course.id, course.title]));
  const active = positions.filter((position) => position.status === 'active');
  const archived = positions.filter((position) => position.status !== 'active');
  const wanted = query.trim().toLowerCase();
  const shown = wanted ? active.filter((position) => `${position.title} ${position.code}`.toLowerCase().includes(wanted)) : active;

  return (
    <div className="og-pos">
      {active.length > SEARCH_FROM ? (
        <label className="og-search">
          <LineIcon name="search" size={18} />
          <input aria-label={t('org.pos.search')} onChange={(event) => setQuery(event.target.value)} placeholder={t('org.pos.search')} type="search" value={query} />
        </label>
      ) : null}
      {active.length === 0 ? <p className="og-empty">{t('admin.positions.empty', 'No positions found.')}</p> : null}
      <div>
        {shown.map((position) => (
          <article aria-label={position.title} className="hd-card og-pos__card" key={position.id}>
            <div><b>{position.title}</b><small>{t('org.groups.count', { count: position.people })}</small></div>
            <div className="og-pos__courses">
              {position.courses.length
                ? position.courses.map((course) => <span className="hd-badge hd-badge--info" key={course.id}>{course.title || titles.get(course.courseId)}</span>)
                : <small>{t('org.pos.noCourses')}</small>}
            </div>
            <div className="og-actions">
              <Button onClick={() => onEdit(position)} size="sm" type="button" variant="secondary">{t('org.pos.editCourses')}</Button>
              <Button onClick={() => onApply(position)} size="sm" type="button" variant="secondary">{t('org.pos.apply')}</Button>
            </div>
          </article>
        ))}
      </div>
      {archived.length ? (
        <details className="og-more hd-card og-pad">
          <summary>{t('org.more.archiveList', { count: archived.length })}</summary>
          <ul className="og-people">
            {archived.map((position) => (
              <li key={position.id}>
                <div><b>{position.title}</b></div>
                <Button onClick={() => onRestore(position)} size="sm" type="button" variant="secondary">{t('org.types.restore')}</Button>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}
