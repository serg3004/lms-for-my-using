import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { saveCompetency } from '../../shared/api/org-structure-admin.js';
import { Button } from '../../shared/ui.js';
import { WindowFrame } from '../../shared/windowFrame.js';
import { useOrg } from './orgContext.js';

export type CompetencyDraft = { id?: string; name: string; courseIds: string[] };

/** «Новая компетенция»: the name and the courses that give it. */
export function CompetencyDialog({ competency, courses, onClose, onSaved }: { competency: CompetencyDraft; courses: { id: string; title: string }[]; onClose: () => void; onSaved: () => void }) {
  const { t } = useTranslation();
  const { act } = useOrg();
  const [name, setName] = useState(competency.name);
  const [courseIds, setCourseIds] = useState(competency.courseIds);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!name.trim()) return;
    if (await act(() => saveCompetency({ id: competency.id, name: name.trim(), courseIds }))) {
      onSaved();
      onClose();
    }
  }

  return (
    <WindowFrame
      footer={<>
        <Button onClick={onClose} type="button" variant="secondary">{t('common.cancel', 'Cancel')}</Button>
        <Button form="org-competency" type="submit">{t('admin.groups.save', 'Save')}</Button>
      </>}
      onClose={onClose}
      open
      title={competency.id ? t('admin.competencies.edit', 'Edit competency') : t('admin.competencies.add', 'New competency')}
    >
      <form className="og-body" id="org-competency" onSubmit={(event) => { void save(event); }} style={{ padding: 0 }}>
        <label className="og-field">{t('admin.groups.fieldName', 'Name')}<input maxLength={120} onChange={(event) => setName(event.target.value)} placeholder={t('org.comp.namePlaceholder')} required value={name} /></label>
        <h3 className="og-sub">{t('admin.competencies.coursesLegend', 'Courses that give it')}</h3>
        <div className="og-list">
          {courses.map((course) => (
            <label className="og-check" key={course.id}>
              <input checked={courseIds.includes(course.id)} onChange={(event) => setCourseIds((current) => (event.target.checked ? [...current, course.id] : current.filter((id) => id !== course.id)))} type="checkbox" />
              <span>{course.title}</span>
            </label>
          ))}
        </div>
      </form>
    </WindowFrame>
  );
}
