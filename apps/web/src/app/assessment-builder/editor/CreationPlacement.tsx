import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { assessmentPresentationSchema, type AssessmentPresentation } from '@lms/shared/assessment-presentation';
import { assessmentPolicySchema, type AssessmentPolicy } from '@lms/shared/assessment-policy';
import { FormField } from '../../../shared/adminPage.js';
import { getCurrentUser } from '../../../shared/api/auth.js';
import { ApiClientError, apiRequest } from '../../../shared/apiClient.js';
import { PageState } from '../../../shared/ui.js';
import { mapAssessmentForm, type emptyAssessmentForm } from '../model.js';
import { useAssessmentBuilder } from '../useAssessmentBuilder.js';

type Props = {
  onChange: () => void;
  form: ReturnType<typeof emptyAssessmentForm>;
  policy: AssessmentPolicy;
  presentation?: AssessmentPresentation;
  material?: string | null;
  onCreated: (id: string) => void;
  onError: (errors: string[]) => void;
};

/** The body of the request that creates the test, or nothing while a setting is not valid. */
function creationBody({ form, policy, presentation, material }: Props) {
  const values = mapAssessmentForm(form, `assessment-${crypto.randomUUID()}`);
  const parsed = assessmentPolicySchema.safeParse(policy);
  if (!values || !parsed.success || !assessmentPresentationSchema.optional().safeParse(presentation).success) return null;
  if ((values.maxAttempts ?? 0) > 10 || (values.timeLimitMinutes ?? 0) > 600) return null;
  return {
    ...values, presentation, material, ...(Object.keys(parsed.data).length ? { policy: parsed.data } : {}), status: 'draft', description: values.description ?? undefined,
    maxAttempts: values.maxAttempts ?? undefined, passMessage: values.passMessage ?? undefined, failMessage: values.failMessage ?? undefined,
  };
}

/** Where a new test is created: in a course and lesson, or on its own. */
function usePlacement(props: Props) {
  const { t } = useTranslation();
  const builder = useAssessmentBuilder(t);
  const { loadState, selectedCourseId, selectedLessonId } = builder;
  const [standalone, setStandalone] = useState(false);
  const [saving, setSaving] = useState(false);
  const courses = loadState.status === 'loaded' ? loadState.courses : [];
  const course = courses.find((item) => item.id === selectedCourseId);
  const independent = standalone || !courses.length || props.form.mode === 'survey';
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (saving || loadState.status !== 'loaded') return;
    const body = creationBody(props);
    if (!body) {
      props.onError([t('assessments.policy.invalidSettings')]);
      return;
    }
    setSaving(true);
    props.onError([]);
    try {
      const organizationId = independent ? (await getCurrentUser()).organizationId : course?.organizationId;
      const result = await apiRequest<{ id: string }>('/assessments', {
        method: 'POST',
        body: JSON.stringify({ ...body, organizationId, courseId: independent ? undefined : selectedCourseId, lessonId: independent ? undefined : selectedLessonId || undefined }),
      });
      props.onCreated(result.id);
    } catch (error) {
      props.onError([t(error instanceof ApiClientError && error.status === 409
        ? 'admin.assessmentBuilder.assessmentExists' : 'admin.assessmentBuilder.saveError')]);
    } finally {
      setSaving(false);
    }
  }
  return { ...builder, courses, independent, saving, setStandalone, submit };
}

function PlacementFields({ placement, props }: { placement: ReturnType<typeof usePlacement>; props: Props }) {
  const { t } = useTranslation();
  const { loadState, selectedCourseId, selectedLessonId, selectCourse, setSelectedLessonId, courses, independent } = placement;
  if (loadState.status !== 'loaded') {
    return <PageState variant={loadState.status === 'loading' ? 'loading' : 'error'}
      message={loadState.status === 'loading' ? t('admin.assessmentBuilder.loading') : loadState.message} />;
  }
  return <>
    <label className="admin-checkbox-field">
      <input type="checkbox" checked={independent} disabled={!courses.length || placement.saving || props.form.mode === 'survey'} onChange={(event) => {
        placement.setStandalone(event.target.checked);
        props.onChange();
      }} />{t('assessments.standalone.label')}
    </label>
    {!independent && <>
      <FormField id="assessment-editor-course" label={t('admin.assessmentBuilder.course')}>
        <select id="assessment-editor-course" value={selectedCourseId} onChange={(event) => { selectCourse(event.target.value); props.onChange(); }}>
          {courses.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
        </select>
      </FormField>
      <FormField id="assessment-editor-lesson" label={t('admin.assessmentBuilder.lesson')}>
        <select id="assessment-editor-lesson" value={selectedLessonId} onChange={(event) => { setSelectedLessonId(event.target.value); props.onChange(); }}>
          <option value="">{t('admin.assessmentBuilder.noLesson')}</option>
          {loadState.lessons.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
        </select>
      </FormField>
    </>}
  </>;
}

export function CreationPlacement(props: Props) {
  const placement = usePlacement(props);
  return <form id="assessment-editor-create" className="admin-form" onSubmit={placement.submit}>
    <PlacementFields placement={placement} props={props} />
  </form>;
}
