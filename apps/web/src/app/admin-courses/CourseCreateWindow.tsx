import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { clearFieldError, type FormValidationErrors } from '../../shared/formValidation.js';
import { Button } from '../../shared/ui.js';
import { WindowFrame } from '../../shared/windowFrame.js';
import { CourseCreateFields } from './CourseCreateFields.js';
import { createCourseFromForm, createErrorText, titleProblem } from './createFromForm.js';

type SubmitState = { status: 'idle' } | { status: 'submitting' } | { status: 'error'; message: string };

/** Stage 28.3: the «Создать курс» window of the reference: a title, a short description and one of the eight cover colours. */
export function CourseCreateWindow({ open, organizationId, folderId, onClose, onCreated }: {
  open: boolean;
  organizationId: string;
  folderId: string | null;
  onClose: () => void;
  onCreated: () => void;
}) {
  const { t } = useTranslation();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [color, setColor] = useState<string | null>(null);
  const [submit, setSubmit] = useState<SubmitState>({ status: 'idle' });
  const [errors, setErrors] = useState<FormValidationErrors<'title'>>({});

  // A window that is opened again starts empty.
  const [wasOpen, setWasOpen] = useState(false);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) { setTitle(''); setDescription(''); setColor(null); setSubmit({ status: 'idle' }); setErrors({}); }
  }

  async function handleCreate(event: React.FormEvent) {
    event.preventDefault();
    const trimmed = title.trim();
    const problem = titleProblem(trimmed, t);
    setErrors(problem ? { title: problem } : {});
    if (problem) return;
    setSubmit({ status: 'submitting' });
    try {
      await createCourseFromForm({ organizationId, title: trimmed, description, color, folderId });
      onCreated();
    } catch (error) {
      setSubmit({ status: 'error', message: createErrorText(error, t) });
    }
  }

  return (
    <WindowFrame
      footer={<>
        <Button onClick={onClose} type="button" variant="secondary">{t('common.cancel', 'Cancel')}</Button>
        <Button disabled={submit.status === 'submitting'} form="course-create-form" type="submit" variant="primary">
          {submit.status === 'submitting' ? t('common.saving', 'Saving...') : t('admin.courses.create', 'Create course')}
        </Button>
      </>}
      onClose={onClose}
      open={open}
      title={t('admin.courses.create', 'Create course')}
    >
      <form id="course-create-form" noValidate onSubmit={(event) => void handleCreate(event)}>
        <CourseCreateFields
          color={color} description={description} error={errors.title} onColor={setColor} onDescription={setDescription}
          onTitle={(next) => { setTitle(next); setErrors((current) => clearFieldError(current, 'title')); }} title={title} t={t}
        />
        {submit.status === 'error' ? <p className="learner-quiz__submit-error" role="alert">{submit.message}</p> : null}
      </form>
    </WindowFrame>
  );
}
