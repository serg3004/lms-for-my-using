import { useTranslation } from 'react-i18next';

import type { BuilderConfig, BuilderResult } from '../../shared/api/analytics.js';
import { TableWrap } from '../../shared/ui.js';
import { dimKey } from './BuilderControls.js';
import { monthLabel, type ShownItem } from './builderModel.js';
import { Donut, HBars, HeatTable, LineChart, VBars } from './charts.js';

type Props = { config: BuilderConfig; result: BuilderResult; items: ShownItem[]; unit: string; measure: string };

function Heat({ config, result, items }: Pick<Props, 'config' | 'result' | 'items'>) {
  const { t, i18n } = useTranslation();
  const heat = result.heat!;
  const label = (dim: string, key: string) => (dim === 'month' ? monthLabel(key, i18n.language) : key);
  const rows = items.slice(0, 12).flatMap((item) => {
    const row = heat.rows.find((candidate) => candidate.key === item.key);
    return row ? [{ key: item.label, cells: row.cells }] : [];
  });
  return (
    <>
      <HeatTable cols={heat.cols.map((col) => label(config.dim2, col))} label={t('analytics.chart.heat')} rows={rows} />
      <p className="an-hint">{t('analytics.builder.heatHint')}</p>
    </>
  );
}

/** The chosen picture of the built report. */
export function BuilderChartView({ config, result, items, unit, measure }: Props) {
  const { t } = useTranslation();
  const bars = items.map((item) => ({ key: item.key, label: item.label, value: item.value }));
  if (config.chart === 'bar') return <VBars items={bars} unit={unit} />;
  if (config.chart === 'donut') return <Donut items={bars} label={measure} unit={unit === '%' ? '%' : ''} />;
  if (config.chart === 'line') {
    return items.length < 2 ? <p className="an-empty">{t('analytics.builder.lineNeedsTwo')}</p> : <LineChart height={260} label={measure} points={bars} unit={unit === '%' ? '%' : ''} />;
  }
  if (config.chart === 'heat' && result.heat) return <Heat config={config} items={items} result={result} />;
  const max = Math.max(1, ...items.map((item) => item.value));
  if (config.chart === 'table') {
    return (
      <TableWrap>
        <table className="ds-data-table">
          <thead><tr><th scope="col">{t(dimKey(config.ds, config.dim))}</th><th scope="col">{measure}</th><th scope="col">{t('analytics.builder.records')}</th><td /></tr></thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.key}>
                <td><b>{item.label}</b></td><td>{item.value}{unit}</td><td>{item.count}</td>
                <td><span aria-hidden="true" className="an-bar"><i style={{ width: `${(item.value / max) * 100}%` }} /></span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableWrap>
    );
  }
  return <HBars items={bars} unit={unit} />;
}
