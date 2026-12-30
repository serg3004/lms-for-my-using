import { useTranslation } from 'react-i18next';

import { Input } from '../../shared/ui.js';
import { ChecklistCheckboxOption } from '../admin-checklists/ChecklistHelpTip.js';
import type { TaskForm } from '../checklist-tasks/taskForm.js';
import { LessonSearch, LessonSelect } from './LessonFields.js';
import { lessonDays } from './remedial.js';
import { useLessons } from './useLessons.js';

/** Plan 28.11 (1): the lesson a sheet gives when something did not pass, its term and the repeat of the check. */
export function SheetLesson({ value, disabled, onChange }: { value: TaskForm; disabled: boolean; onChange: (value: TaskForm) => void }) {
  const { t } = useTranslation();
  const lessons = useLessons();
  return <div style={{ display: 'grid', gap: 10, margin: '0 0 12px' }}>
    <LessonSearch lessons={lessons} disabled={disabled} />
    <LessonSelect label={t('remediation.sheetLesson', 'Lesson when something did not pass')} emptyLabel={t('remediation.none', 'Do not assign')} value={value.remedialLongreadId}
      lessons={lessons} disabled={disabled} onChange={(remedialLongreadId) => onChange({ ...value, remedialLongreadId })} />
    <p className="admin-form__hint">{t('remediation.sheetHint', 'The checked employee gets this longread by itself. Any criterion can have its own lesson.')}</p>
    <Input label={t('remediation.days', 'Days to read the lesson')} type="number" min={1} max={365} value={value.remedialDueDays} disabled={disabled}
      style={{ minHeight: 44, maxWidth: '8rem' }} onChange={(event) => onChange({ ...value, remedialDueDays: lessonDays(event.target.value) })} />
    <ChecklistCheckboxOption label={t('remediation.recheck', 'Test again after the lesson')} hint={t('remediation.sheetRecheckHint', 'When the lesson is read, the check is assigned again.')}
      checked={value.remedialRecheck} disabled={disabled} onChange={(remedialRecheck) => onChange({ ...value, remedialRecheck })} />
  </div>;
}
