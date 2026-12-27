import { useTranslation } from 'react-i18next';

import type { ProgressResponse } from '../../shared/api/reportLibrary.js';

const TILES = ['passed', 'failed', 'inProgress', 'notStarted', 'overdue'] as const;

type Props = {
  kpi: ProgressResponse['kpi'];
  /** «Не пройдено» also switches the column of the same name in the table (the window of columns keeps the reference's list). */
  failed?: { shown: boolean; toggle: () => void };
};

/** The ring «Обученность» and the five numbers beside it. */
export function ProgressKpi({ kpi, failed }: Props) {
  const { t } = useTranslation();
  const length = 2 * Math.PI * 42;
  const tone = kpi.percent >= 70 ? 'success' : kpi.percent >= 40 ? 'warning' : 'danger';
  return (
    <section className="an-card an-progress">
      <div className="an-ring">
        <svg aria-label={`${t('admin.reportsPage.trained')}: ${kpi.percent}%`} role="img" viewBox="0 0 92 92">
          <circle className="an-ring__track" cx="46" cy="46" r="42" />
          <circle cx="46" cy="46" r="42" stroke={`var(--color-${tone})`} strokeDasharray={`${(kpi.percent / 100) * length} ${length}`} strokeLinecap="round" transform="rotate(-90 46 46)" />
          <text dominantBaseline="central" textAnchor="middle" x="46" y="46">{kpi.percent}%</text>
        </svg>
        <div><b>{t('admin.reportsPage.trained')}</b><small>{t('admin.reportsPage.assignmentCount', { count: kpi.assigned })}</small></div>
      </div>
      {TILES.map((key) => (key === 'failed' && failed ? (
        <button aria-pressed={failed.shown} className={`an-ring-tile is-${key}`} key={key} onClick={failed.toggle} title={t(failed.shown ? 'admin.reportsPage.hideFailed' : 'admin.reportsPage.showFailed')} type="button">
          <small>{t(`admin.reportsPage.state.${key}`)}</small><b>{kpi[key]}</b>
        </button>
      ) : (
        <div className={`an-ring-tile is-${key}`} key={key}><small>{t(`admin.reportsPage.state.${key}`)}</small><b>{kpi[key]}</b></div>
      )))}
    </section>
  );
}
