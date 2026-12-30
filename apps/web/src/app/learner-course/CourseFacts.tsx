import { useTranslation } from 'react-i18next';

import type { CourseSummary } from '../../shared/api/types.js';
import { formatDate } from '../../shared/formatDate.js';
import { CARD } from '../../shared/portalUi.js';

function formatDuration(minutes: number | null, h: string, m: string, none: string): string {
  if (!minutes) return none;
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hrs === 0) return `${mins} ${m}`;
  if (mins === 0) return `${hrs} ${h}`;
  return `${hrs} ${h} ${mins} ${m}`;
}

/** What the course is: size, length, level, the person's date and the certificate it gives. */
export function CourseFacts({ course, dueAt, lessons }: { course: CourseSummary; dueAt: string | null; lessons: number }) {
  const { t } = useTranslation();
  const facts = [
    [t('courseDetail.factsLessons'), String(lessons)],
    [t('courseDetail.factsDuration'), formatDuration(course.durationMinutes, t('courseDetail.durationH'), t('courseDetail.durationMin'), t('courseDetail.factsNoDuration'))],
    [t('courseDetail.factsLevel'), course.category ?? t('courseDetail.factsNoDuration')],
    [t('courseDetail.detailsAuthor'), t('courseDetail.detailsNoAuthor')],
    [t('courseDetail.detailsDueAt'), dueAt ? formatDate(dueAt, undefined, { year: 'numeric', month: 'long', day: 'numeric' }) : t('courseDetail.detailsNoDueAt')],
    [t('courseDetail.detailsCertificate'), course.certValidMonths ? t('courseDetail.detailsCertificateMonths', { count: course.certValidMonths }) : t('courseDetail.detailsCertificateValue')],
  ];
  return (
    <section aria-label={t('courseDetail.aboutTitle')} style={{ ...CARD, flex: '3 1 320px', padding: 18 }}>
      <h2 style={{ margin: '0 0 8px', fontSize: 16 }}>{t('courseDetail.aboutTitle')}</h2>
      {facts.map(([label, value]) => (
        <div className="info-row" key={label}>
          <span className="info-row__label">{label}</span>
          <span>{value}</span>
        </div>
      ))}
    </section>
  );
}
