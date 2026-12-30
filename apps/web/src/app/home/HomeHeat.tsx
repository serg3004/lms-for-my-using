import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';

import type { AdminHome } from '../../shared/api/adminHome.js';
import { TableWrap } from '../../shared/tableWrap.js';

/** «Карта обучения»: departments × courses, the average progress as a coloured cell (the number is always written; a pair without people is a dash). */
export function HomeHeat({ heat }: { heat: AdminHome['heatmap'] }) {
  const { t } = useTranslation();
  const empty = heat.departments.length === 0 || heat.courses.length === 0;
  return (
    <section aria-labelledby="hm-heat" className="hd-card">
      <div className="hd-card__head"><div><h2 className="hd-card__title" id="hm-heat">{t('admin.home.heat.title', 'Learning map')}</h2><small>{t('admin.home.heat.hint')}</small></div></div>
      <div className="hd-card__body">
        {empty ? <p className="hd-empty">{t('admin.home.heat.empty')}</p> : (
          <TableWrap className="hd-heat-wrap">
            <table className="hd-heat">
              <thead>
                <tr><td />{heat.courses.map((course) => <th key={course.id} scope="col" title={course.title}>{course.title}</th>)}</tr>
              </thead>
              <tbody>
                {heat.departments.map((department, row) => (
                  <tr key={department.id}>
                    <th scope="row">{department.name}</th>
                    {heat.courses.map((course, column) => {
                      const value = heat.cells[row]?.[column] ?? null;
                      return value === null ? <td className="hd-heat__none" key={course.id}>—</td> : <td className="hd-heat__cell" key={course.id} style={{ '--p': value } as CSSProperties}>{value}%</td>;
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
        )}
      </div>
    </section>
  );
}
