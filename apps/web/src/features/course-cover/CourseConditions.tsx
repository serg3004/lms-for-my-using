import { useEffect, useState, type Dispatch, type SetStateAction } from 'react';
import { useTranslation } from 'react-i18next';

import { listCoursePrerequisites, listCourses, setCoursePrerequisites, updateCourse, type RequiredCourse } from '../../shared/api/courses.js';
import { ApiClientError } from '../../shared/apiClient.js';
import { Button, Card } from '../../shared/ui.js';

type Props = { courseId: string; strictOrder: boolean; certValidMonths: number | null; selfEnrollment: boolean };
type Save = { status: 'idle' } | { status: 'saving' } | { status: 'saved' } | { status: 'error'; message: string };

function Condition({ checked, label, onChange }: { checked: boolean; label: string; onChange: (checked: boolean) => void }) {
  return (
    <label style={{ display: 'flex', gap: 8, alignItems: 'center', margin: '0 0 12px' }}>
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

function Prerequisites({ options, chosen, onChange }: { options: RequiredCourse[]; chosen: Set<string>; onChange: Dispatch<SetStateAction<Set<string>>> }) {
  const { t } = useTranslation();
  return (
    <fieldset style={{ border: 0, padding: 0, margin: '0 0 12px' }}>
      <legend style={{ fontSize: 'var(--text-sm)', marginBottom: 6 }}>{t('admin.courseConditions.prerequisites', 'Pass these courses first')}</legend>
      {options.length === 0 ? <p className="td-meta" style={{ margin: 0 }}>{t('admin.courseConditions.noOthers', 'There are no other courses yet.')}</p>
        : <div style={{ display: 'grid', gap: 4, maxHeight: 180, overflowY: 'auto' }}>
          {options.map((course) => <label key={course.id} style={{ display: 'flex', gap: 8, alignItems: 'center', minHeight: 32 }}>
            <input type="checkbox" checked={chosen.has(course.id)} onChange={(event) => onChange((current) => { const next = new Set(current); if (event.target.checked) next.add(course.id); else next.delete(course.id); return next; })} />
            <span style={{ overflowWrap: 'anywhere' }}>{course.title}</span>
          </label>)}
        </div>}
    </fieldset>
  );
}

/** Stage 27.6: the conditions of a course: courses to pass first, the strict order of lessons, how long a certificate stays valid; stage 28.10: self-enrollment. */
export function CourseConditions({ courseId, strictOrder, certValidMonths, selfEnrollment }: Props) {
  const { t } = useTranslation();
  const [strict, setStrict] = useState(strictOrder);
  const [selfEnroll, setSelfEnroll] = useState(selfEnrollment);
  const [months, setMonths] = useState(certValidMonths ? String(certValidMonths) : '');
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [options, setOptions] = useState<RequiredCourse[]>([]);
  const [save, setSave] = useState<Save>({ status: 'idle' });

  useEffect(() => { setStrict(strictOrder); setMonths(certValidMonths ? String(certValidMonths) : ''); setSelfEnroll(selfEnrollment); }, [strictOrder, certValidMonths, selfEnrollment]);
  useEffect(() => {
    let live = true;
    Promise.all([listCoursePrerequisites(courseId), listCourses({ pageSize: 100 })]).then(([required, all]) => {
      if (!live) return;
      setChosen(new Set(required.map((course) => course.id)));
      setOptions(all.items.filter((course) => course.id !== courseId).map((course) => ({ id: course.id, title: course.title })));
    }).catch(() => { if (live) setSave({ status: 'error', message: t('admin.courseConditions.loadError', 'Unable to load the conditions.') }); });
    return () => { live = false; };
  }, [courseId, t]);

  const monthsValue = months.trim() === '' ? null : Number(months);
  const monthsInvalid = monthsValue !== null && (!Number.isInteger(monthsValue) || monthsValue < 1 || monthsValue > 120);

  async function onSave(event: React.FormEvent) {
    event.preventDefault();
    if (monthsInvalid) return;
    setSave({ status: 'saving' });
    try {
      await updateCourse(courseId, { strictOrder: strict, certValidMonths: monthsValue, selfEnrollmentEnabled: selfEnroll });
      await setCoursePrerequisites(courseId, [...chosen]);
      setSave({ status: 'saved' });
    } catch (error) {
      setSave({ status: 'error', message: error instanceof ApiClientError ? error.message : t('admin.courseConditions.saveError', 'Unable to save the conditions.') });
    }
  }

  return <Card style={{ marginBottom: 20 }}>
    <div className="ds-card__title">{t('admin.courseConditions.title', 'Conditions')}</div>
    <form onSubmit={(event) => void onSave(event)}>
      <Prerequisites chosen={chosen} onChange={setChosen} options={options} />
      <Condition checked={strict} label={t('admin.courseConditions.strict', 'Lessons open one after another')} onChange={setStrict} />
      <Condition checked={selfEnroll} label={t('admin.courseConditions.selfEnrollment', 'Learners can enroll themselves')} onChange={setSelfEnroll} />
      <label style={{ display: 'grid', gap: 4, margin: '0 0 12px' }}>
        <span>{t('admin.courseConditions.months', 'Certificate is valid for, months')}</span>
        <input aria-invalid={monthsInvalid} inputMode="numeric" max={120} min={1} placeholder={t('admin.courseConditions.unlimited', 'No limit')} style={{ maxWidth: 160 }} type="number" value={months} onChange={(event) => setMonths(event.target.value)} />
        <span className="td-meta">{monthsInvalid ? t('admin.courseConditions.monthsInvalid', 'Enter a whole number from 1 to 120, or leave it empty.') : t('admin.courseConditions.monthsHint', 'When it ends, the learner gets an assignment to pass the course again.')}</span>
      </label>
      {save.status === 'error' ? <p role="alert" style={{ color: 'var(--color-danger)' }}>{save.message}</p> : null}
      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <Button variant="primary" size="sm" type="submit" disabled={save.status === 'saving' || monthsInvalid}>{save.status === 'saving' ? t('admin.courseBuilder.saving', 'Saving...') : t('admin.courseBuilder.save', 'Save')}</Button>
        {save.status === 'saved' ? <span style={{ fontSize: 13, color: 'var(--color-success)' }}>{t('admin.courseBuilder.saved', 'Saved ✓')}</span> : null}
      </div>
    </form>
  </Card>;
}
