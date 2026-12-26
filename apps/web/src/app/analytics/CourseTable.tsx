import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { NamedCounts } from '../../shared/api/analytics.js';
import { CsvWindow } from '../../shared/csvWindow.js';
import { LineIcon } from '../../shared/lineIcons.js';
import { Button, TableWrap } from '../../shared/ui.js';

/** «Показатели по курсам» under the dashboard with «Скачать CSV». */
export function CourseTable({ courses }: { courses: NamedCounts[] }) {
  const { t } = useTranslation();
  const [exporting, setExporting] = useState(false);
  const head = [t('analytics.table.course'), t('analytics.table.assigned'), t('analytics.table.done'), t('analytics.table.score')];
  const rows = courses.map((course) => [course.name, course.assigned, `${course.percent}%`, course.avgScore === null ? '—' : `${course.avgScore}%`]);
  return (
    <section className="an-card an-table">
      <header>
        <h2>{t('analytics.table.title')}</h2>
        <Button onClick={() => setExporting(true)} size="sm" type="button" variant="secondary"><LineIcon name="download" size={14} /> {t('analytics.table.csv')}</Button>
      </header>
      <TableWrap>
        <table className="ds-data-table">
          <thead><tr>{head.map((label) => <th key={label} scope="col">{label}</th>)}</tr></thead>
          <tbody>
            {courses.map((course, index) => (
              <tr key={course.id}>{rows[index]!.map((cell, column) => <td key={head[column]}>{column === 0 ? <b>{cell}</b> : cell}</td>)}</tr>
            ))}
          </tbody>
        </table>
      </TableWrap>
      {courses.length === 0 && <p className="an-empty">{t('analytics.noData')}</p>}
      {exporting && <CsvWindow fileName="courses" onClose={() => setExporting(false)} rows={[head, ...rows]} title={t('analytics.export')} />}
    </section>
  );
}
