import type { TFunction } from 'i18next';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { BuilderConfig, BuilderResult } from '../../shared/api/analytics.js';
import { AdminPageHeader } from '../../shared/adminPage.js';
import { CsvWindow } from '../../shared/csvWindow.js';
import { formatDate } from '../../shared/formatDate.js';
import { useToast } from '../../shared/learning.js';
import { LineIcon } from '../../shared/lineIcons.js';
import { NameWindow } from '../../shared/nameWindow.js';
import { Button, PageState } from '../../shared/ui.js';
import { BuilderChartView } from './BuilderChartView.js';
import { BuilderControls, CHART_ICONS, dimKey } from './BuilderControls.js';
import { DATASETS, DEFAULT_BUILDER, fromPreset, PRESETS, shownItems, type ShownItem } from './builderModel.js';
import { SavedReports } from './SavedReports.js';
import { useBuilder } from './useBuilder.js';

type Words = { measure: string; unit: string };

function Tiles({ result, items, words }: { result: BuilderResult; items: ShownItem[]; words: Words }) {
  const { t } = useTranslation();
  const delta = result.previous === null || result.records === 0 ? null : Math.round((result.total - result.previous) * 10) / 10;
  const best = items.reduce<ShownItem | null>((found, item) => (!found || item.value > found.value ? item : found), null);
  const worst = items.reduce<ShownItem | null>((found, item) => (!found || item.value < found.value ? item : found), null);
  const extreme = (key: 'highest' | 'lowest', item: ShownItem | null) => (
    <div><b>{item?.label ?? '—'}</b><span>{t(`analytics.builder.${key}`)}{item ? `: ${item.value}${words.unit}` : ''}</span></div>
  );
  return (
    <div className="an-tiles">
      <div>
        <b>{result.total}{words.unit}</b>
        <span>{t('analytics.builder.total', { measure: words.measure })}</span>
        {delta !== null && <em className={delta >= 0 ? 'is-up' : 'is-down'}>{delta >= 0 ? '▲' : '▼'} {t('analytics.builder.previous', { value: Math.abs(delta) })}</em>}
      </div>
      <div><b>{result.records}</b><span>{t('analytics.builder.recordsTile')}</span></div>
      {extreme('highest', best)}
      {extreme('lowest', worst)}
    </div>
  );
}

/** «Назначения · за 30 дней · Курс: Безопасность» under the title of the report. */
function caption(config: BuilderConfig, t: TFunction, language: string): string {
  const period = config.period === 'custom' && config.from && config.to
    ? `${formatDate(config.from, language)} — ${formatDate(config.to, language)}`
    : t(`analytics.builder.caption.${config.period}`);
  const only = config.filterDim && config.filterValue ? ` · ${t(dimKey(config.ds, config.filterDim))}: ${config.filterValue}` : '';
  return `${t(`analytics.ds.${config.ds}`)} · ${period}${only}`;
}

function unitWord(config: BuilderConfig, t: TFunction): string {
  const unit = DATASETS[config.ds].measures[config.measure];
  if (unit === 'percent') return '%';
  return unit ? ` ${t(`analytics.unit.${unit}`)}` : '';
}

/** Stage 28.6: «Конструктор отчётов»: ready sets of choices, the choices, the numbers, the picture and the saved reports. */
export function BuilderView() {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const builder = useBuilder(i18n.language.slice(0, 2), () => toast.show(t('analytics.saved.error'), 'error'));
  const [dialog, setDialog] = useState<'export' | 'save' | null>(null);
  const { config, result } = builder;
  const words = { measure: t(`analytics.measure.${config.ds}.${config.measure}`), unit: unitWord(config, t) };
  const dim = t(dimKey(config.ds, config.dim));
  const items = result ? shownItems(result, config, i18n.language) : [];
  const actions = <>
    <Button disabled={!result} onClick={() => setDialog('export')} type="button" variant="secondary"><LineIcon name="download" size={16} /> {t('analytics.export')}</Button>
    <Button onClick={() => setDialog('save')} type="button"><LineIcon name="save" size={16} /> {t('analytics.saved.save')}</Button>
  </>;
  return (
    <>
      <AdminPageHeader eyebrow={t('analytics.builder.eyebrow')} primary={actions} subtitle={t('analytics.builder.subtitle')} title={t('analytics.builder.title')} />
      <div className="an-presets">
        {PRESETS.map((preset) => (
          <button key={preset.key} onClick={() => { builder.open(fromPreset(preset), t(`analytics.preset.${preset.key}`)); toast.show(t('analytics.builder.built', { name: t(`analytics.preset.${preset.key}`) })); }} type="button">
            <LineIcon name={CHART_ICONS[preset.chart]} size={16} /> <span>{t(`analytics.preset.${preset.key}`)}</span>
          </button>
        ))}
      </div>
      <BuilderControls config={config} filterValues={result?.filterValues ?? []} onChange={builder.change} />
      {builder.failed && <PageState message={t('analytics.loadError')} title={t('analytics.builder.title')} variant="error" />}
      {!result && !builder.failed && <PageState message={t('analytics.loading')} variant="loading" />}
      {result && <>
        <Tiles items={items} result={result} words={words} />
        <section className="an-card an-report">
          <header><h2>{builder.title || `${words.measure} — ${dim.toLowerCase()}`}</h2><small>{caption(config, t, i18n.language)}</small></header>
          {items.length === 0 ? (
            <div className="an-empty">
              <b>{t('analytics.builder.noData')}</b>
              <p>{t('analytics.builder.noDataHint')}</p>
              <Button onClick={() => builder.open(DEFAULT_BUILDER, '')} size="sm" type="button" variant="secondary">{t('analytics.builder.reset')}</Button>
            </div>
          ) : <BuilderChartView config={config} items={items} measure={words.measure} result={result} unit={words.unit} />}
        </section>
      </>}
      <SavedReports items={builder.saved} onDelete={(item) => void builder.remove(item)} onOpen={(item) => { builder.open(item.config, item.name); window.scrollTo?.(0, 0); }} />
      {dialog === 'export' && <CsvWindow fileName="report" onClose={() => setDialog(null)} rows={[[dim, words.measure, t('analytics.builder.records')], ...items.map((item) => [item.label, item.value, item.count])]} title={t('analytics.builder.exportTitle')} />}
      {dialog === 'save' && (
        <NameWindow
          hint={t('analytics.saved.hint')}
          initial={builder.title || t('analytics.builder.defaultName', { measure: words.measure, dim: dim.toLowerCase() })}
          label={t('analytics.saved.name')}
          onClose={() => setDialog(null)}
          onSave={(name) => void builder.save(name).then((ok) => { if (ok) { setDialog(null); toast.show(t('analytics.saved.done')); } })}
          required={t('analytics.saved.nameRequired')}
          saveLabel={t('analytics.boards.save')}
          title={t('analytics.saved.save')}
        />
      )}
      {toast.node}
    </>
  );
}
