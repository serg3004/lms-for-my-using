import { useTranslation } from 'react-i18next';

import type { ReportConfig, ReportPeriod } from '../../shared/api/reportLibrary.js';
import { PERIODS, periodProblem, withPeriod } from './model.js';

const FALLBACK: Record<ReportPeriod, string> = { all: 'All time', '7': '7 days', '30': '30 days', '90': '90 days', '365': 'Year', week: 'This week', pweek: 'Last week', month: 'This month', pmonth: 'Last month', year: 'This year', custom: 'Own period' };

type Props = {
  /** Shown as a row of chips (the home page) instead of a list. */
  chips?: boolean; config: ReportConfig; onChange: (config: ReportConfig) => void; label?: string; periods?: readonly ReportPeriod[] };

/** The period of a report: a preset counted back from today, or two days chosen by hand («Свой период»). */
export function PeriodSelect({ config, onChange, label, periods = PERIODS, chips = false }: Props) {
  const { t } = useTranslation();
  const problem = periodProblem(config);
  const name = label ?? t('admin.reportsPage.periodLabel', 'Period');
  return (
    <span className="rp-period">
      {chips ? (
        <span aria-label={name} className="hm-chips" role="group">
          {periods.map((period) => <button aria-pressed={config.period === period} key={period} onClick={() => onChange(withPeriod(config, period))} type="button">{t(`admin.reportsPage.period.${period}`, FALLBACK[period])}</button>)}
        </span>
      ) : <label className="rp-field">
        <span>{name}</span>
        <select onChange={(event) => onChange(withPeriod(config, event.target.value as ReportPeriod))} value={config.period}>
          {periods.map((period) => <option key={period} value={period}>{t(`admin.reportsPage.period.${period}`, FALLBACK[period])}</option>)}
        </select>
      </label>}
      {config.period === 'custom' && (
        <>
          <label className="rp-field">
            <span>{t('admin.reportsPage.periodFrom', 'From')}</span>
            <input max={config.to || undefined} onChange={(event) => onChange({ ...config, from: event.target.value || undefined })} type="date" value={config.from ?? ''} />
          </label>
          <label className="rp-field">
            <span>{t('admin.reportsPage.periodTo', 'To')}</span>
            <input min={config.from || undefined} onChange={(event) => onChange({ ...config, to: event.target.value || undefined })} type="date" value={config.to ?? ''} />
          </label>
          {problem && <span className="rp-problem" role="alert">{problem === 'order' ? t('admin.reportsPage.periodOrder', 'The start day is after the end day.') : t('admin.reportsPage.periodIncomplete', 'Choose both days.')}</span>}
        </>
      )}
    </span>
  );
}
