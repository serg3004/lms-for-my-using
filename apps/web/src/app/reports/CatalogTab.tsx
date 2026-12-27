import { useTranslation } from 'react-i18next';

import type { TemplateInfo } from '../../shared/api/reportLibrary.js';
import { gradientOf } from '../../shared/learning.js';
import { LineIcon, type LineIconName } from '../../shared/lineIcons.js';
import { Button, EmptyState } from '../../shared/ui.js';
import { useUrlState } from '../../shared/urlState.js';

const AREA_ICONS: Record<string, LineIconName> = { people: 'users', users: 'users', courses: 'book', tests: 'task', materials: 'file', org: 'building', checks: 'clipboard' };

/** «Готовые отчёты»: the catalogue by areas with a search. */
export function CatalogTab({ templates, onMake }: { templates: TemplateInfo[]; onMake: (template: TemplateInfo) => void }) {
  const { t } = useTranslation();
  const [search, setSearch] = useUrlState('q', '');
  const needle = search.trim().toLowerCase();
  const found = templates.filter((item) => !needle || `${item.title} ${item.description}`.toLowerCase().includes(needle));
  const areas = [...new Set(found.map((item) => item.area))];
  return (
    <>
      <label className="an-search">
        <LineIcon name="search" size={16} />
        <input aria-label={t('admin.reportsPage.templateSearch')} onChange={(event) => setSearch(event.target.value)} placeholder={t('admin.reportsPage.templateSearch')} type="search" value={search} />
      </label>
      {areas.length === 0 && <EmptyState message={t('admin.reportsPage.templatesEmptyMessage')} title={t('admin.reportsPage.templatesEmpty')} />}
      {areas.map((area) => {
        const items = found.filter((item) => item.area === area);
        const icon = AREA_ICONS[area] ?? 'chart';
        return (
          <section className="an-area" key={area}>
            <h3><LineIcon name={icon} size={16} /> {items[0]!.areaLabel}</h3>
            <div className="an-cards">
              {items.map((item) => (
                <article className="an-card" key={item.id}>
                  <div className="an-report-head">
                    <span aria-hidden="true" style={{ background: gradientOf(item.id) }}><LineIcon name={icon} size={20} /></span>
                    <div><h4>{item.title}</h4><p>{item.description}</p></div>
                  </div>
                  <footer>
                    <small>{t('admin.reportsPage.columnCount', { count: item.columns.length })}</small>
                    <Button onClick={() => onMake(item)} size="sm" type="button"><LineIcon name="play" size={14} /> {t('admin.reportsPage.make')}</Button>
                  </footer>
                </article>
              ))}
            </div>
          </section>
        );
      })}
    </>
  );
}
