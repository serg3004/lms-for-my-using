import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { LineIcon } from '../../shared/lineIcons.js';
import { Button } from '../../shared/ui.js';
import { departmentPath } from './model.js';
import { useOrg } from './orgContext.js';

const HITS = 6;

/** The row above the tabs: the search of a department and «Перенести сотрудников». */
export function OrgSearch({ onFound }: { onFound: () => void }) {
  const { t } = useTranslation();
  const { index, select, openTransfer } = useOrg();
  const [query, setQuery] = useState('');
  const wanted = query.trim().toLowerCase();
  const hits = wanted ? index.departments.filter((department) => department.name.toLowerCase().includes(wanted)).slice(0, HITS) : [];

  return (
    <>
      <div className="og-bar">
        <label className="og-search">
          <LineIcon name="search" size={18} />
          <input aria-label={t('org.search')} onChange={(event) => setQuery(event.target.value)} placeholder={t('org.search')} type="search" value={query} />
        </label>
        <Button onClick={() => openTransfer()} size="sm" type="button" variant="secondary"><LineIcon name="users" size={16} />{t('org.transferPeople')}</Button>
      </div>
      {hits.length ? (
        <div className="og-chips">
          {hits.map((department) => (
            <button className="og-chip" key={department.id} onClick={() => { select(department.id); setQuery(''); onFound(); }} type="button">
              <LineIcon name="sitemap" size={14} />{departmentPath(index, department.id)}
            </button>
          ))}
        </div>
      ) : null}
    </>
  );
}
