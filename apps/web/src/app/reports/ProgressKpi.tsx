import { useTranslation } from 'react-i18next';

import type { ProgressResponse } from '../../shared/api/reportLibrary.js';

const TILES = ['passed', 'failed', 'inProgress', 'notStarted', 'overdue'] as const;

/** The ring «Обученность» and the five numbers beside it. */
export function ProgressKpi({ kpi }: { kpi: ProgressResponse['kpi'] }) {
  const { t } = useTranslation();
  const length = 2 * Math.PI * 40;
  const tone = kpi.percent >= 70 ? 'success' : kpi.percent >= 40 ? 'warning' : 'danger';
  return (
    <section className="an-card an-progress">
      <div className="an-ring">
        <svg aria-label={`${t('admin.reportsPage.trained')}: ${kpi.percent}%`} role="img" viewBox="0 0 100 100">
          <circle className="an-ring__track" cx="50" cy="50" r="40" />
          <circle cx="50" cy="50" r="40" stroke={`var(--color-${tone})`} strokeDasharray={`${(kpi.percent / 100) * length} ${length}`} transform="rotate(-90 50 50)" />
          <text dominantBaseline="central" textAnchor="middle" x="50" y="50">{kpi.percent}%</text>
        </svg>
        <div><b>{t('admin.reportsPage.trained')}</b><small>{t('admin.reportsPage.assignmentCount', { count: kpi.assigned })}</small></div>
      </div>
      {TILES.map((key) => (
        <div className={`an-ring-tile is-${key}`} key={key}><small>{t(`admin.reportsPage.state.${key}`)}</small><b>{kpi[key]}</b></div>
      ))}
    </section>
  );
}
