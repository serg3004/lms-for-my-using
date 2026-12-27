import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { LineIcon } from '../../shared/lineIcons.js';
import { DepartmentCard } from './DepartmentCard.js';
import { departmentStats, personName, progressTone } from './model.js';
import { useOrg } from './orgContext.js';

/** «Схема»: blocks with the head, the people and the share of finished courses; branches fold. */
export function ChartTab() {
  const { t } = useTranslation();
  const { index, selectedId, select } = useOrg();
  const [folded, setFolded] = useState<Set<string>>(new Set());
  const chosen = selectedId ? index.byId.get(selectedId) : undefined;

  const fold = (id: string) => setFolded((current) => {
    const next = new Set(current);
    if (!next.delete(id)) next.add(id);
    return next;
  });

  const branch = (parent: string | null) => index.children(parent).map((department) => {
    const stats = departmentStats(index, department.id);
    const head = department.headId ? index.personById.get(department.headId) : undefined;
    const nested = index.children(department.id).length;
    const closed = folded.has(department.id);
    return (
      <li key={department.id}>
        <button aria-current={selectedId === department.id} className="og-node" onClick={() => select(department.id)} type="button">
          <b>{department.name}</b>
          <small>{head ? personName(head) : t('org.chart.noHead')}</small>
          <span><LineIcon name="users" size={14} /> {stats.people}</span>
          <span aria-hidden="true" className={`hd-bar hd-bar--${progressTone(stats)}`}><i style={{ width: `${stats.percent}%` }} /></span>
          <small>{t('org.chart.trained', { percent: stats.percent })}{stats.overdue ? ` · ${t('org.chart.overdue', { count: stats.overdue })}` : ''}</small>
        </button>
        {nested ? (
          <button aria-expanded={!closed} className="og-fold" onClick={() => fold(department.id)} type="button">
            <LineIcon name={closed ? 'plus' : 'x'} size={12} />{t(closed ? 'org.chart.unfold' : 'org.chart.fold', { count: nested })}
          </button>
        ) : null}
        {nested && !closed ? <ul>{branch(department.id)}</ul> : null}
      </li>
    );
  });

  return (
    <div className="og-stack">
      <section className="hd-card">
        <header className="og-head"><div><h2>{t('org.chart.title')}</h2><small>{t('org.chart.hint')}</small></div></header>
        <div className="og-chart"><ul>{branch(null)}</ul></div>
      </section>
      {chosen ? <DepartmentCard department={chosen} key={chosen.id} /> : null}
    </div>
  );
}
