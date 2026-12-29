import { useTranslation } from 'react-i18next';

import { Input, Select } from '../../shared/ui.js';
import type { Lessons } from './useLessons.js';

type SelectProps = { label: string; emptyLabel: string; value: string | null; lessons: Lessons; disabled?: boolean; onChange: (id: string | null) => void };

export function LessonSelect({ label, emptyLabel, value, lessons, disabled, onChange }: SelectProps) {
  const { t } = useTranslation();
  return <Select label={label} value={value ?? ''} disabled={disabled} onChange={(event) => onChange(event.target.value || null)}>
    <option value="">{emptyLabel}</option>
    {value && !lessons.items.some((lesson) => lesson.id === value) && <option value={value}>{t('remediation.chosen', 'Chosen lesson')}</option>}
    {lessons.items.map((lesson) => <option key={lesson.id} value={lesson.id}>{lesson.title}</option>)}
  </Select>;
}

/** Search over the lessons, needed only when they do not fit one list; and a note when there are none yet. */
export function LessonSearch({ lessons, disabled }: { lessons: Lessons; disabled?: boolean }) {
  const { t } = useTranslation();
  if (lessons.search === '' && lessons.loaded && lessons.total === 0) {
    return <p className="admin-form__hint">{t('remediation.empty', 'There are no published longreads yet.')}</p>;
  }
  if (lessons.search === '' && lessons.total <= lessons.items.length) return null;
  return <Input label={t('remediation.search', 'Find a lesson')} type="search" value={lessons.search} disabled={disabled} onChange={(event) => lessons.setSearch(event.target.value)} style={{ minHeight: 44 }} />;
}
