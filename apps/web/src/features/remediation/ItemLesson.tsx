import { useTranslation } from 'react-i18next';

import { LessonSearch, LessonSelect } from './LessonFields.js';
import { useLessons } from './useLessons.js';

/** The lesson of one criterion of a sheet, in its settings dialog. */
export function ItemLesson({ value, onChange }: { value: string | null; onChange: (id: string | null) => void }) {
  const { t } = useTranslation();
  const lessons = useLessons();
  return <div style={{ display: 'grid', gap: 8, margin: '12px 0' }}>
    <LessonSearch lessons={lessons} />
    <LessonSelect label={t('remediation.itemLesson', 'Lesson when this criterion does not pass')} emptyLabel={t('remediation.itemSame', 'Same as for the whole sheet')}
      value={value} lessons={lessons} onChange={onChange} />
  </div>;
}
