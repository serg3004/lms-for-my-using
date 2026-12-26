import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import type { BuilderConfig } from '../../shared/api/analytics.js';
import { Segmented } from '../../shared/learning.js';
import type { LineIconName } from '../../shared/lineIcons.js';
import { CHARTS, DATASETS } from './builderModel.js';

export const CHART_ICONS: Record<BuilderConfig['chart'], LineIconName> = { hbar: 'list', bar: 'chart', line: 'trend', donut: 'target', table: 'grid', heat: 'layers' };

export const dimKey = (ds: string, dim: string) => (dim === 'month' ? `analytics.dim.month_${ds}` : `analytics.dim.${dim}`);

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="an-field"><span>{label}</span>{children}</label>;
}

type Props = { config: BuilderConfig; filterValues: string[]; onChange: (patch: Partial<BuilderConfig>) => void };

function Periods({ config, onChange }: Pick<Props, 'config' | 'onChange'>) {
  const { t } = useTranslation();
  return (
    <div className="an-field">
      <label>
        <span>{t('analytics.filters.period')}</span>
        <select onChange={(event) => onChange({ period: event.target.value as BuilderConfig['period'] })} value={config.period}>
          {(['0', '30', '90', '180', '365', 'custom'] as const).map((period) => <option key={period} value={period}>{t(`analytics.builder.period.${period}`)}</option>)}
        </select>
      </label>
      {config.period === 'custom' && (
        <span className="an-range">
          <input aria-label={t('analytics.builder.from')} max={config.to || undefined} onChange={(event) => onChange({ from: event.target.value || undefined })} type="date" value={config.from ?? ''} />
          <input aria-label={t('analytics.builder.to')} min={config.from || undefined} onChange={(event) => onChange({ to: event.target.value || undefined })} type="date" value={config.to ?? ''} />
        </span>
      )}
    </div>
  );
}

/** The card of choices of the report builder. */
export function BuilderControls({ config, filterValues, onChange }: Props) {
  const { t } = useTranslation();
  const set = DATASETS[config.ds];
  const dims = (skip = '') => set.dims.filter((dim) => dim !== skip).map((dim) => <option key={dim} value={dim}>{t(dimKey(config.ds, dim))}</option>);
  return (
    <section className="an-card an-build">
      <div className="an-build__fields">
        <Field label={t('analytics.builder.data')}>
          <select onChange={(event) => onChange({ ds: event.target.value as BuilderConfig['ds'] })} value={config.ds}>
            {Object.keys(DATASETS).map((ds) => <option key={ds} value={ds}>{t(`analytics.ds.${ds}`)}</option>)}
          </select>
        </Field>
        <Field label={t('analytics.builder.measure')}>
          <select onChange={(event) => onChange({ measure: event.target.value })} value={config.measure}>
            {Object.keys(set.measures).map((measure) => <option key={measure} value={measure}>{t(`analytics.measure.${config.ds}.${measure}`)}</option>)}
          </select>
        </Field>
        <Field label={t('analytics.builder.dim')}>
          <select onChange={(event) => onChange({ dim: event.target.value })} value={config.dim}>{dims()}</select>
        </Field>
        <Field label={t('analytics.builder.dim2')}>
          <select onChange={(event) => onChange({ dim2: event.target.value })} value={config.dim2}>
            <option value="">{t('analytics.builder.noSplit')}</option>
            {dims(config.dim)}
          </select>
        </Field>
        <Periods config={config} onChange={onChange} />
        <div className="an-field">
          <span>{t('analytics.builder.only')}</span>
          <span className="an-range">
            <select aria-label={t('analytics.builder.only')} onChange={(event) => onChange({ filterDim: event.target.value, filterValue: '' })} value={config.filterDim}>
              <option value="">{t('analytics.builder.everything')}</option>
              {dims()}
            </select>
            {config.filterDim && (
              <select aria-label={t('analytics.builder.value')} onChange={(event) => onChange({ filterValue: event.target.value })} value={config.filterValue}>
                <option value="">{t('analytics.builder.choose')}</option>
                {filterValues.map((value) => <option key={value} value={value}>{value}</option>)}
              </select>
            )}
          </span>
        </div>
      </div>
      <div className="an-build__view">
        <Segmented label={t('analytics.builder.chart')} onChange={(chart) => onChange({ chart })} options={CHARTS.map((chart) => ({ value: chart, label: t(`analytics.chart.${chart}`), icon: CHART_ICONS[chart] }))} value={config.chart} />
        <label className="an-build__top">
          <span>{t('analytics.builder.show')}</span>
          <select onChange={(event) => onChange({ top: event.target.value as BuilderConfig['top'] })} value={config.top}>
            {(['5', '10', '20', '0'] as const).map((top) => <option key={top} value={top}>{t(`analytics.builder.top.${top}`)}</option>)}
          </select>
        </label>
        <Segmented label={t('analytics.builder.sort')} onChange={(sort) => onChange({ sort })} options={(['desc', 'asc', 'name'] as const).map((sort) => ({ value: sort, label: t(`analytics.builder.sortBy.${sort}`) }))} value={config.sort} />
      </div>
    </section>
  );
}
