import type { TFunction } from 'i18next';
import { COVER_COLORS } from '@lms/shared/constants/course-cover';

/** The fields of the window «Создать курс»: the title, a short description and one of the eight cover colours. */
export function CourseCreateFields({ title, description, color, error, onTitle, onDescription, onColor, t }: {
  title: string; description: string; color: string | null; error?: string;
  onTitle: (next: string) => void; onDescription: (next: string) => void; onColor: (next: string) => void; t: TFunction;
}) {
  return (
    <>
      <div className="lr-field">
        <label htmlFor="course-title">{t('admin.courses.form.title', 'Course title')}</label>
        <input
          aria-describedby={error ? 'course-title-error' : undefined}
          aria-invalid={Boolean(error)}
          className="lr-input"
          id="course-title"
          maxLength={160}
          onChange={(event) => onTitle(event.target.value)}
          placeholder={t('learn.courses.titlePh')}
          type="text"
          value={title}
        />
        {error ? <small id="course-title-error" role="alert">{error}</small> : null}
      </div>

      <div className="lr-field">
        <label htmlFor="course-description">{t('admin.courses.form.description', 'Description')}</label>
        <textarea className="lr-input" id="course-description" maxLength={1000} onChange={(event) => onDescription(event.target.value)} placeholder={t('learn.courses.descPh')} rows={3} value={description} />
      </div>

      <div className="lr-field">
        <span>{t('learn.courses.coverColor')}</span>
        <div className="lr-fcols lr-fcols--chips">
          {COVER_COLORS.slice(0, 8).map((value, index) => (
            <button aria-label={t('learn.courses.coverColorN', { n: index + 1 })} aria-pressed={(color ?? 'purple') === value} className={`lr-ccb cover--${value}`} key={value} onClick={() => onColor(value)} type="button" />
          ))}
        </div>
      </div>
    </>
  );
}
