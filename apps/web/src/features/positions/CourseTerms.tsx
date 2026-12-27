import { useTranslation } from 'react-i18next';

import type { PositionCourseRequirement } from '../../shared/api/position-courses.js';

export type Terms = { requirement: PositionCourseRequirement; dueDays: string };

/** For every chosen course: whether it is obligatory and in how many days it must be finished. */
export function CourseTerms({ courseIds, courses, terms, onChange }: { courseIds: string[]; courses: { id: string; title: string }[]; terms: Record<string, Terms>; onChange: (next: Record<string, Terms>) => void }) {
  const { t } = useTranslation();
  if (courseIds.length === 0) return null;
  return (
    <ul className="og-people">
      {courses.filter((course) => courseIds.includes(course.id)).map((course) => {
        const value = terms[course.id] ?? { requirement: 'REQUIRED' as const, dueDays: '' };
        const set = (next: Partial<Terms>) => onChange({ ...terms, [course.id]: { ...value, ...next } });
        return (
          <li key={course.id}>
            <div><b>{course.title}</b></div>
            <select aria-label={t('org.pos.requirementOf', { name: course.title })} className="og-in og-in--short" onChange={(event) => set({ requirement: event.target.value as PositionCourseRequirement })} value={value.requirement}>
              <option value="REQUIRED">{t('org.pos.required')}</option>
              <option value="OPTIONAL">{t('org.pos.optional')}</option>
            </select>
            <input aria-label={t('org.pos.daysOf', { name: course.title })} className="og-in og-in--short" max={3650} min={1} onChange={(event) => set({ dueDays: event.target.value })} placeholder={t('org.pos.days')} type="number" value={value.dueDays} />
          </li>
        );
      })}
    </ul>
  );
}
